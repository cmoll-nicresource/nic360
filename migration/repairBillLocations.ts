/**
 * Restores migrated bills' US state index terms. See docs/bill-location-repair.md.
 *
 *   pnpm exec tsx migration/repairBillLocations.ts                 # preview, save backup, roll back
 *   pnpm exec tsx migration/repairBillLocations.ts --apply         # preview, apply, verify, commit
 *   pnpm exec tsx migration/repairBillLocations.ts --remote-script # write tmp/bill-location-repair-remote.js
 *
 * The old site's states come from old-db/truecms.sql.gz, which only exists
 * locally. --remote-script bundles them with the repair into one script that
 * runs inside the beta app container (see the doc for the command).
 */
import 'dotenv/config'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import readline from 'node:readline'
import zlib from 'node:zlib'
import pg from 'pg'

import { legacyBillStatesFromAddressRows } from '../src/lib/billLocationRepair'
import { runBillLocationRepair } from '../src/lib/repairBillLocations'

async function readLegacyStates() {
  const input = fs.createReadStream('old-db/truecms.sql.gz').pipe(zlib.createGunzip())
  const lines = readline.createInterface({ input, crlfDelay: Infinity })
  let columns: string[] = []
  const rows: Record<string, string>[] = []
  for await (const line of lines) {
    if (!columns.length) {
      if (line.startsWith('COPY public.addresses ('))
        columns = line.slice(line.indexOf('(') + 1, line.indexOf(')')).split(', ')
      continue
    }
    if (line === '\\.') break
    const fields = line.split('\t')
    if (fields[columns.indexOf('addressable_type')] !== 'Bill') continue
    rows.push(Object.fromEntries(columns.map((column, i) => [column, fields[i]])))
  }
  lines.close()
  input.destroy()
  const result = legacyBillStatesFromAddressRows(rows)
  if (result.conflicting.length)
    throw new Error(`Old bills with two states: ${result.conflicting.join(', ')}`)
  return result.states
}

/** Old bill ids grouped by state name, sorted: much smaller to ship than one entry per bill. */
function idsByState(states: Record<string, string>) {
  const grouped: Record<string, number[]> = {}
  for (const [id, state] of Object.entries(states)) (grouped[state] ??= []).push(Number(id))
  for (const ids of Object.values(grouped)) ids.sort((a, b) => a - b)
  return grouped
}

async function writeRemoteScript(states: Record<string, string>) {
  const esbuild = createRequire(createRequire(import.meta.url).resolve('tsx'))('esbuild')
  const outfile = path.join('tmp', 'bill-location-repair-remote.js')
  await esbuild.build({
    entryPoints: ['migration/repairBillLocationsRemote.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    minify: true,
    external: ['pg'],
    define: { __LEGACY_STATE_IDS__: JSON.stringify(idsByState(states)) },
    outfile,
  })
  const gz = zlib.gzipSync(fs.readFileSync(outfile), { level: 9 })
  fs.writeFileSync(outfile + '.gz.b64', gz.toString('base64'))
  console.log(`Wrote ${outfile} and ${outfile}.gz.b64 (${gz.length} bytes gzipped)`)
}

async function main() {
  const states = await readLegacyStates()
  console.log(`Old site states recorded for ${Object.keys(states).length} bills.`)
  if (process.argv.includes('--remote-script')) return writeRemoteScript(states)

  const client = new pg.Client({ connectionString: process.env.DATABASE_URI })
  await client.connect()
  try {
    const apply = process.argv.includes('--apply')
    const result = await runBillLocationRepair(client, states, { apply })
    const stamp = Date.now()
    fs.mkdirSync('migration/data', { recursive: true })
    const backup = `migration/data/bill-locations-local-before-${stamp}.json.gz`
    fs.writeFileSync(backup, Buffer.from(result.preview.snapshotGzip, 'base64'), { mode: 0o600 })
    const report = {
      mode: result.mode,
      backup,
      beforeHash: result.preview.beforeHash,
      afterHash: 'afterHash' in result ? result.afterHash : undefined,
      ...result.preview.stats,
      changes: result.preview.changes,
    }
    const reportPath = `migration/data/bill-locations-local-${apply ? 'applied' : 'preview'}-${stamp}.json`
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))
    const { changes: _changes, skipped, ...summary } = report
    console.log(JSON.stringify({ ...summary, skipped: skipped.length, report: reportPath }, null, 2))
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
