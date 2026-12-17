/**
 * Plans the repair of migrated bills' state index terms.
 *
 * The old site stored a bill's place in separate `state`, `country` and
 * `continent` columns of its `addresses` table; the location migration read
 * only `country`. So bills whose state was in the `state` column arrived
 * indexed under "United States" alone, and "Georgia" typed in the country
 * column matched the nation before the US state. Bills the old site never
 * located can still be placed from their StateNet code, "(CO26-R.19607)".
 *
 * Rules, for migrated bills only:
 * 1. Tagged with the nation Georgia and the United States: swap the nation
 *    for the state.
 * 2. No US state yet, and the old `state` column names one: add it (and the
 *    United States if missing). A StateNet code that names a different
 *    jurisdiction stops the change for review.
 * 3. No US state yet and no old state: add the state named by the StateNet
 *    code, or the United States alone for a US Congress code.
 *
 * Existing terms are never removed except the mistaken Georgia nation.
 */
import { billJurisdictionCode, US_JURISDICTIONS } from './billJurisdiction'

export type RepairLocation = { id: number; name: string; level: string; parent: number | null }

export type RepairBill = {
  id: number
  source: string | null
  legacyId: string | null
  title: string | null
  billNumber: string | null
  locationIds: number[]
}

/** Old bill id -> the state named in the old `addresses.state` column. */
export type LegacyBillStates = Record<string, string>

export type BillLocationRepairReason = 'georgia' | 'legacy-state' | 'title-code' | 'title-code-federal'

export type BillLocationChange = {
  billId: number
  reason: BillLocationRepairReason
  add: number[]
  remove: number[]
}

export type BillLocationSkip = { billId: number; reason: string }

export function planBillLocationRepair(
  bills: RepairBill[],
  legacyStates: LegacyBillStates,
  locations: RepairLocation[],
) {
  const unitedStates = locations.find((l) => l.level === 'country' && l.name === 'United States')
  if (!unitedStates) throw new Error('The United States location is missing.')
  const usStates = new Map(
    locations
      .filter((l) => l.level === 'state' && l.parent === unitedStates.id)
      .map((l) => [l.name, l.id]),
  )
  const usStateIds = new Set(usStates.values())
  // Countries other than the US, and their states or provinces.
  const foreign = new Set(
    locations
      .filter(
        (l) =>
          (l.level === 'country' && l.id !== unitedStates.id) ||
          (l.level === 'state' && l.parent !== unitedStates.id),
      )
      .map((l) => l.id),
  )
  const georgiaNation = locations.find((l) => l.level === 'country' && l.name === 'Georgia')?.id

  const changes: BillLocationChange[] = []
  const skipped: BillLocationSkip[] = []

  const record = (result: BillLocationChange | BillLocationSkip) => {
    if ('add' in result) changes.push(result)
    else skipped.push(result)
  }

  const stateChange = (
    bill: RepairBill,
    stateName: string,
    reason: BillLocationRepairReason,
  ): BillLocationChange | BillLocationSkip => {
    const stateId = usStates.get(stateName)
    if (!stateId) return { billId: bill.id, reason: `No US state location named ${stateName}` }
    const add = [unitedStates.id, stateId].filter((id) => !bill.locationIds.includes(id))
    return { billId: bill.id, reason, add, remove: [] }
  }

  for (const bill of bills) {
    if (bill.source !== 'migration') continue
    const ids = bill.locationIds

    if (georgiaNation && ids.includes(georgiaNation) && ids.includes(unitedStates.id)) {
      const legacy = bill.legacyId ? legacyStates[bill.legacyId] : undefined
      const code = billJurisdictionCode(bill)
      if ((legacy && legacy !== 'Georgia') || (code && code !== 'GA')) {
        skipped.push({ billId: bill.id, reason: 'Tagged Georgia, but other data names another place' })
        continue
      }
      const stateId = usStates.get('Georgia')
      if (!stateId) throw new Error('The US state Georgia location is missing.')
      changes.push({
        billId: bill.id,
        reason: 'georgia',
        add: ids.includes(stateId) ? [] : [stateId],
        remove: [georgiaNation],
      })
      continue
    }

    if (ids.some((id) => usStateIds.has(id))) continue
    const code = billJurisdictionCode(bill)
    const legacy = bill.legacyId ? legacyStates[bill.legacyId] : undefined
    if (!legacy && !code) continue
    if (ids.some((id) => foreign.has(id))) {
      skipped.push({ billId: bill.id, reason: 'Indexed under another country' })
      continue
    }

    if (legacy) {
      if (code && (code === 'US' || US_JURISDICTIONS[code] !== legacy)) {
        skipped.push({
          billId: bill.id,
          reason: `Old state ${legacy} disagrees with StateNet code ${code}`,
        })
        continue
      }
      record(stateChange(bill, legacy, 'legacy-state'))
      continue
    }

    if (code === 'US') {
      if (!ids.includes(unitedStates.id))
        changes.push({
          billId: bill.id,
          reason: 'title-code-federal',
          add: [unitedStates.id],
          remove: [],
        })
      continue
    }

    record(stateChange(bill, US_JURISDICTIONS[code!], 'title-code'))
  }

  const counts = changes.reduce<Record<string, number>>((all, change) => {
    all[change.reason] = (all[change.reason] || 0) + 1
    return all
  }, {})
  return { changes, skipped, counts }
}

/** Reads `state` values for bills from the old dump's `addresses` COPY rows. */
export function legacyBillStatesFromAddressRows(rows: Record<string, string>[]) {
  const found = new Map<string, Set<string>>()
  for (const row of rows) {
    if (row.addressable_type !== 'Bill') continue
    const state = row.state
    if (!state || state === '\\N' || !state.trim()) continue
    const set = found.get(row.addressable_id) ?? new Set<string>()
    set.add(state.trim())
    found.set(row.addressable_id, set)
  }
  const states: LegacyBillStates = {}
  const conflicting: string[] = []
  for (const [id, set] of found) {
    if (set.size === 1) states[id] = [...set][0]
    else conflicting.push(id)
  }
  return { states, conflicting }
}
