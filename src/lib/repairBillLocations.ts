import type { Client } from 'pg'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'

import {
  planBillLocationRepair,
  type LegacyBillStates,
  type RepairBill,
  type RepairLocation,
} from './billLocationRepair'

type RelRow = { id: number; order: number | null; parent_id: number; locations_id: number }

/**
 * Applies planBillLocationRepair to the bills and their latest versions.
 * Caller owns the transaction. Locks, snapshots and hashes every bill
 * location link first; applying requires the hash from a preview. Only
 * location links change: no bill fields or timestamps.
 */
export async function repairBillLocations(
  client: Client,
  legacyStates: LegacyBillStates,
  apply = false,
  expectedBeforeHash?: string,
) {
  if (apply && !expectedBeforeHash)
    throw new Error('A saved before-state hash is required before applying.')
  await client.query(
    'LOCK TABLE bills, bills_rels, _bills_v, _bills_v_rels, locations IN SHARE ROW EXCLUSIVE MODE',
  )

  const { rows: locationRows } = await client.query(
    'SELECT id, name, level, parent_id FROM locations ORDER BY id',
  )
  const locations: RepairLocation[] = locationRows.map((l) => ({
    id: l.id,
    name: l.name,
    level: l.level,
    parent: l.parent_id,
  }))
  const { rows: billRows } = await client.query(
    'SELECT id, ingestion_source, ingestion_external_id, title, bill_number FROM bills ORDER BY id',
  )
  const { rows: billRels } = await client.query<RelRow>(
    `SELECT id, "order", parent_id, locations_id FROM bills_rels
     WHERE path='locations' ORDER BY parent_id, "order", id`,
  )
  const { rows: versions } = await client.query<{ id: number; parent_id: number }>(
    'SELECT id, parent_id FROM _bills_v WHERE latest ORDER BY id',
  )
  const { rows: versionRels } = await client.query<RelRow>(
    `SELECT r.id, r."order", r.parent_id, r.locations_id FROM _bills_v_rels r
     JOIN _bills_v v ON v.id=r.parent_id AND v.latest
     WHERE r.path='version.locations' ORDER BY r.parent_id, r."order", r.id`,
  )

  const snapshot = JSON.stringify({ billRels, versions, versionRels })
  const beforeHash = createHash('sha256').update(snapshot).digest('hex')
  if (apply && expectedBeforeHash !== beforeHash)
    throw new Error('Bill locations changed since the preview; preview again.')

  const linksByBill = groupRels(billRels)
  const bills: RepairBill[] = billRows.map((b) => ({
    id: b.id,
    source: b.ingestion_source,
    legacyId: b.ingestion_external_id,
    title: b.title,
    billNumber: b.bill_number,
    locationIds: (linksByBill.get(b.id) ?? []).map((r) => r.locations_id),
  }))
  const plan = planBillLocationRepair(bills, legacyStates, locations)

  const latestVersion = new Map<number, number>()
  for (const v of versions) {
    if (latestVersion.has(v.parent_id)) throw new Error(`Bill ${v.parent_id} has two latest versions.`)
    latestVersion.set(v.parent_id, v.id)
  }
  const linksByVersion = groupRels(versionRels)

  const billEdits = { inserts: [] as RelRow[], deletes: [] as number[] }
  const versionEdits = { inserts: [] as RelRow[], deletes: [] as number[] }
  let versionsChanged = 0
  let versionsMissing = 0
  for (const change of plan.changes) {
    stage(billEdits, change.billId, linksByBill.get(change.billId) ?? [], change)
    const versionId = latestVersion.get(change.billId)
    if (!versionId) {
      versionsMissing++
      continue
    }
    if (stage(versionEdits, versionId, linksByVersion.get(versionId) ?? [], change))
      versionsChanged++
  }

  if (apply) {
    await write(client, 'bills_rels', 'locations', billEdits)
    await write(client, '_bills_v_rels', 'version.locations', versionEdits)
  }

  return {
    beforeHash,
    snapshotGzip: gzipSync(snapshot).toString('base64'),
    stats: {
      bills: bills.length,
      changes: plan.changes.length,
      byReason: plan.counts,
      linksAdded: billEdits.inserts.length,
      linksRemoved: billEdits.deletes.length,
      latestVersionsChanged: versionsChanged,
      latestVersionsMissing: versionsMissing,
      skipped: plan.skipped,
    },
    changes: plan.changes,
  }
}

function groupRels(rows: RelRow[]) {
  const grouped = new Map<number, RelRow[]>()
  for (const row of rows) {
    const list = grouped.get(row.parent_id) ?? []
    list.push(row)
    grouped.set(row.parent_id, list)
  }
  return grouped
}

/** Adds missing links after the last one and drops removed ones. Returns whether anything changed. */
function stage(
  edits: { inserts: RelRow[]; deletes: number[] },
  parentId: number,
  current: RelRow[],
  change: { add: number[]; remove: number[] },
) {
  let changed = false
  for (const row of current)
    if (change.remove.includes(row.locations_id)) {
      edits.deletes.push(row.id)
      changed = true
    }
  let order = Math.max(0, ...current.map((r) => r.order ?? 0))
  for (const locationId of change.add) {
    if (current.some((r) => r.locations_id === locationId)) continue
    edits.inserts.push({ id: 0, order: ++order, parent_id: parentId, locations_id: locationId })
    changed = true
  }
  return changed
}

async function write(
  client: Client,
  table: 'bills_rels' | '_bills_v_rels',
  path: string,
  edits: { inserts: RelRow[]; deletes: number[] },
) {
  if (edits.deletes.length)
    await client.query(`DELETE FROM ${table} WHERE path=$1 AND id = ANY($2::int[])`, [
      path,
      edits.deletes,
    ])
  if (edits.inserts.length)
    await client.query(
      `INSERT INTO ${table} ("order", parent_id, path, locations_id)
       SELECT o, p, $1, l FROM unnest($2::int[], $3::int[], $4::int[]) AS t(o, p, l)`,
      [
        path,
        edits.inserts.map((r) => r.order),
        edits.inserts.map((r) => r.parent_id),
        edits.inserts.map((r) => r.locations_id),
      ],
    )
}

/**
 * One transaction: preview, and with apply, recheck the hash, write and
 * confirm nothing is left to change. Rolls back unless applied.
 */
export async function runBillLocationRepair(
  client: Client,
  legacyStates: LegacyBillStates,
  options: { apply?: boolean; expectedBeforeHash?: string } = {},
) {
  await client.query('BEGIN')
  try {
    await client.query("SET LOCAL lock_timeout='10s'")
    await client.query("SET LOCAL statement_timeout='120s'")
    const preview = await repairBillLocations(client, legacyStates)
    if (!options.apply) {
      await client.query('ROLLBACK')
      return { mode: 'preview rolled back' as const, preview }
    }
    const expected = options.expectedBeforeHash ?? preview.beforeHash
    await repairBillLocations(client, legacyStates, true, expected)
    const after = await repairBillLocations(client, legacyStates)
    if (after.changes.length)
      throw new Error(`${after.changes.length} changes still pending after the repair.`)
    await client.query('COMMIT')
    return { mode: 'applied' as const, preview, afterHash: after.beforeHash }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  }
}
