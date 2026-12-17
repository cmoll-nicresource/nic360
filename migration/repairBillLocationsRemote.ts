/**
 * Entry for the bundled beta run of the bill location repair; built by
 * `migration/repairBillLocations.ts --remote-script`, which inlines the old
 * site's states. Prints a JSON report, including the gzipped before-state
 * snapshot, to stdout.
 *
 *   node - --preview
 *   node - --apply --expect-hash=<hash from the preview>
 */
import pg from 'pg'

import type { LegacyBillStates } from '../src/lib/billLocationRepair'
import { runBillLocationRepair } from '../src/lib/repairBillLocations'

declare const __LEGACY_STATE_IDS__: Record<string, number[]>

const legacyStates: LegacyBillStates = Object.fromEntries(
  Object.entries(__LEGACY_STATE_IDS__).flatMap(([state, ids]) => ids.map((id) => [String(id), state])),
)

async function main() {
  const apply = process.argv.includes('--apply')
  const expectedBeforeHash = process.argv
    .find((arg) => arg.startsWith('--expect-hash='))
    ?.slice('--expect-hash='.length)
  if (apply && !expectedBeforeHash) throw new Error('--apply needs --expect-hash from a preview.')
  const client = new pg.Client({ connectionString: process.env.DATABASE_URI })
  await client.connect()
  try {
    const result = await runBillLocationRepair(client, legacyStates, {
      apply,
      expectedBeforeHash,
    })
    console.log(
      JSON.stringify({
        mode: result.mode,
        beforeHash: result.preview.beforeHash,
        afterHash: 'afterHash' in result ? result.afterHash : undefined,
        ...result.preview.stats,
        changes: result.preview.changes,
        snapshotGzip: result.preview.snapshotGzip,
      }),
    )
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
