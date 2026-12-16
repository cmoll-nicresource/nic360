#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'

// Query from inside the existing private database service. No credentials are
// copied locally and no Payload configuration/schema-push hooks are loaded.
const root = fileURLToPath(new URL('../', import.meta.url))
const target = JSON.parse(readFileSync(new URL('../ops/database-access.json', import.meta.url), 'utf8'))
const { values } = parseArgs({ options: {
  query: { type: 'string' }, file: { type: 'string' }, help: { type: 'boolean', short: 'h' },
} })
if (values.help) {
  console.log('Read-only SQL on Nicotine360 beta through Railway SSH.\n\nnode scripts/queryRailwayDatabase.mjs --query "SELECT count(*) FROM bills"\nnode scripts/queryRailwayDatabase.mjs --file path/to/read-only-query.sql\n\nRequires a signed-in Railway CLI and registered SSH key. RAILWAY_CLI_PATH can select a CLI executable.')
  process.exit(0)
}
if (Boolean(values.query) === Boolean(values.file)) {
  console.error('Provide exactly one of --query or --file. Use --help for examples.')
  process.exit(1)
}
const sql = values.file ? readFileSync(values.file, 'utf8') : values.query
const cachedCli = fileURLToPath(new URL('../tmp/railway-cli/node_modules/@railway/cli/bin/railway.exe', import.meta.url))
const executable = process.env.RAILWAY_CLI_PATH || (process.platform === 'win32' && existsSync(cachedCli) ? cachedCli : 'railway')
console.error(`Querying ${target.site} (${target.environmentName}) through private Railway SSH.`)
const result = spawnSync(executable, [
  'ssh', '--project', target.projectId, '--environment', target.environmentId, '--service', target.databaseServiceId,
  '--', 'psql', '--no-psqlrc', '--quiet', '--no-align', '--pset', 'pager=off', '--set', 'ON_ERROR_STOP=1',
], {
  cwd: root,
  env: { ...process.env, RAILWAY_CALLER: 'skill:use-railway@1.8.1', RAILWAY_AGENT_SESSION: process.env.RAILWAY_AGENT_SESSION || `nic360-db-${process.pid}` },
  input: `BEGIN READ ONLY;\nSET LOCAL statement_timeout = '30s';\n${sql}\n;\nROLLBACK;\n`,
  stdio: ['pipe', 'inherit', 'inherit'],
  windowsHide: true,
})
if (result.error) {
  console.error(result.error.code === 'ENOENT'
    ? 'Railway CLI not found. Install @railway/cli or set RAILWAY_CLI_PATH; see docs/database-access.md.'
    : result.error.message)
}
process.exit(result.status ?? 1)
