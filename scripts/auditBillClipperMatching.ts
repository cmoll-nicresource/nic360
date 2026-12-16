import 'dotenv/config'
import pg from 'pg'
import fs from 'node:fs/promises'
import type { Bill, Location } from '../src/payload-types'
import { matchBills } from '../src/lib/billClip'
import { JURISDICTIONS, parseSiteNumber, parseShortNumber, stateNetIdFromUrl } from '../leg-ext/lib/billId.js'

/** Read-only inventory of real site formats and source identities. No uncertain
 * links are backfilled; reports contain source paths without query parameters. */
async function main() {
  const uri = new URL(process.env.DATABASE_URI || 'invalid:')
  if (!['localhost', '127.0.0.1', '[::1]'].includes(uri.hostname) || uri.pathname !== '/nic360')
    throw new Error('This audit requires the existing local nic360 database.')
  const client = new pg.Client({ connectionString: uri.href, connectionTimeoutMillis: 5000, statement_timeout: 30000 })
  await client.connect()
  try {
    await client.query('BEGIN READ ONLY')
    const rows = (await client.query(`SELECT b.id,b.title,b.bill_number,b.bill_date,b.bill_type,b.state_net_id,b.action_url,b.bill_url_url,
      coalesce((SELECT json_agg(r.locations_id) FROM bills_rels r WHERE r.parent_id=b.id AND r.path='locations' AND r.locations_id IS NOT NULL),'[]'::json) AS locations
      FROM bills b ORDER BY b.id`)).rows
    const locations = (await client.query('SELECT id,name,parent_id AS parent FROM locations')).rows as Pick<Location, 'id' | 'name' | 'parent'>[]
    const bills = rows.map(r => ({ id: r.id, title: r.title, billNumber: r.bill_number, billDate: r.bill_date?.toISOString(),
      billType: r.bill_type, stateNetId: r.state_net_id, actionUrl: r.action_url, billUrl: { url: r.bill_url_url }, locations: r.locations })) as Bill[]
    const byLocation = new Map(locations.map(l => [l.id, l]))
    const usa = locations.find(l => l.name === 'United States')!
    const isUSLocation = (id: number) => {
      const seen = new Set<number>()
      while (id && !seen.has(id)) { if (id === usa.id) return true; seen.add(id); const p = byLocation.get(id)?.parent; id = typeof p === 'object' ? p?.id || 0 : p || 0 }
      return false
    }
    const usBills = bills.filter(b => b.billType !== 'Regulation' && (
      (b.locations || []).some(id => typeof id === 'number' && isUSLocation(id)) ||
      (String(b.billNumber).match(/^([A-Z]{2})\d{2}-/)?.[1] || '') in JURISDICTIONS || stateNetIdFromUrl(b.billUrl?.url)))
    const sourceCases = []
    for (const b of usBills) {
      const ids = [...new Set([stateNetIdFromUrl(b.billUrl?.url), stateNetIdFromUrl(b.actionUrl)].filter(Boolean))]
      if (ids.length !== 1) continue
      const key = ids[0]!, number = key.split('/').at(-1)!
      const pool = bills.filter(row => row.stateNetId === key || row.billNumber.includes(number) || row.billUrl?.url?.includes(`/usa/legislation/${key}`) || row.actionUrl?.includes(`/usa/legislation/${key}`))
      const matched = matchBills(pool, key, locations)
      sourceCases.push({ id: b.id, billNumber: b.billNumber, stateNetId: key, matchedId: matched.bill?.id || null, candidateIds: matched.candidates.map(c => c.id) })
    }
    const prefixed = usBills.filter(b => /^([A-Z]{2})\d{2}-/.test(b.billNumber))
    const short = usBills.filter(b => parseShortNumber(b.billNumber))
    const shortGroups = new Map<string, number[]>()
    for (const b of short) { const k = b.billNumber.toUpperCase(); shortGroups.set(k, [...(shortGroups.get(k) || []), b.id]) }
    const manual = ['NY/2025000/S/10449', 'NY/2025000/A/4905'].map(key => {
      const result = matchBills(bills.filter(b => b.billNumber.includes(key.split('/').at(-1)!)), key, locations)
      return { stateNetId: key, automaticId: result.bill?.id || null, candidates: result.candidates.map(c => ({ id: c.id, billNumber: c.billNumber, reason: c.matchReason })) }
    })
    const report = { generatedAt: new Date().toISOString(), database: 'localhost/nic360', totalRecords: bills.length,
      nonRegulationUSRecords: usBills.length, prefixedUSNumbers: prefixed.length, shortUSNumbers: short.length,
      parsedPrefixedUSNumbers: prefixed.filter(b => parseSiteNumber(b.billNumber)).length,
      unsupportedPrefixedExamples: prefixed.filter(b => !parseSiteNumber(b.billNumber)).map(b => ({ id: b.id, billNumber: b.billNumber })),
      otherUSNumbers: usBills.length - prefixed.length - short.length,
      repeatedShortNumbers: [...shortGroups.values()].filter(g => g.length > 1).length,
      repeatedShortNumberRecords: [...shortGroups.values()].filter(g => g.length > 1).reduce((sum, g) => sum + g.length, 0),
      exactReaderSourceRecords: sourceCases.length, exactReaderSourceMatches: sourceCases.filter(c => c.matchedId === c.id).length,
      sourceCases, manualExamples: manual }
    await fs.mkdir('tmp/bill-clipper', { recursive: true })
    await fs.writeFile('tmp/bill-clipper/matching-audit.json', JSON.stringify(report, null, 2) + '\n')
    console.log(JSON.stringify(report, null, 2))
    await client.query('ROLLBACK')
    if (report.exactReaderSourceMatches !== report.exactReaderSourceRecords || manual.some(c => c.automaticId))
      throw new Error('Matching audit found an incorrect or unsafe automatic match.')
  } finally { await client.end() }
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
