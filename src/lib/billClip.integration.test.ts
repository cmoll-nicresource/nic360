import dotenv from 'dotenv'
import { randomBytes } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Payload } from 'payload'
import type { Staff } from '@/payload-types'
import { BILL_CLIPPER_ORIGIN, BILL_CLIPPER_REDIRECT, UNIFIED_CLIPPER_ORIGIN, UNIFIED_CLIPPER_REDIRECT } from '@/config/extension'
import { digest, fullBill, richText, richTextPlain } from './billClip'

/** Opt-in, real Payload/Postgres and real scoped credentials. Requires a local
 * nic360_e2e_test copy; never writes to the working nic360 or hosted database. */
describe.skipIf(process.env.BILL_CLIPPER_INTEGRATION !== '1')('Bill Clipper against real Payload/Postgres', () => {
  let payload: Payload, staff: Staff, token: string
  let route: typeof import('./billClipService').billClipRoute
  const created = new Set<number>()
  const clipped: { collection: 'articles' | 'research' | 'sources'; id: number }[] = []
  let sequence = 0
  const run = String(Date.now()).slice(-8)
  const text = (plain = 'Original bill text.\n\nSecond paragraph.') => ({ label: 'Introduced', date: '2089-01-01', plain, marked: plain, html: `<p>${plain}</p>`, sha256: digest(plain) })
  const body = () => {
    const number = `${run}${++sequence}`
    return { stateNetId: `WI/2089000/A/${number}`, stateNetUrl: `https://sn.lexisnexis.com/usa/legislation/WI/2089000/A/${number}/text`,
      billNumber: `WI89-A.${number}`, title: 'Synthetic integration bill', summary: 'Reviewed editorial summary.', locationId: 436,
      sponsor: 'Synthetic sponsor', primarySubjectId: null, secondarySubjectIds: [], introducedDate: '2089-01-01', approvedDate: '', effectiveDates: [],
      actions: [], dismissedActionKeys: [], checkedThrough: '', textVersion: text() }
  }
  const call = async (op: Parameters<typeof route>[1], value?: unknown, id?: number) => {
    const request = new Request('http://127.0.0.1:3100/api/extension/bills', { method: 'POST',
      headers: { origin: BILL_CLIPPER_ORIGIN, authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(value || {}) })
    const response = await route(request, op, id?.toString())
    const data = await response.json()
    if (op === 'create' && response.ok && data.bill) created.add(data.bill.id)
    return { response, data }
  }
  const read = async (id: number, draft = true) => (await payload.find({ collection: 'bills', where: { id: { equals: id } }, draft, depth: 0, limit: 1, overrideAccess: true })).docs[0]
  const change = async (id: number, source: ReturnType<typeof body>, extra: Record<string, unknown> = {}) => ({
    stateNetId: source.stateNetId, stateNetUrl: source.stateNetUrl, revision: fullBill(await read(id)).revision, ...extra,
  })

  beforeAll(async () => {
    dotenv.config()
    const local = new URL(process.env.DATABASE_URI || 'invalid:')
    if (!['localhost', '127.0.0.1', '[::1]'].includes(local.hostname)) throw new Error('Local Postgres required')
    local.pathname = '/nic360_e2e_test'
    Object.assign(process.env, { DATABASE_URI: local.href, TEST_DATABASE_URI: local.href, E2E_TEST_MODE: '1', NODE_ENV: 'production',
      PAYLOAD_SECRET: 'bill-clipper-isolated-test-only', EMAIL_SAFE_MODE: 'on', EMAIL_SAFE_MODE_REDIRECT_TO: 'sink@example.invalid', E2E_SMTP_URL: '',
      SITE_URL: 'http://127.0.0.1:3100', SES_ACCESS_KEY_ID: '', SES_SECRET_ACCESS_KEY: '', STRIPE_SECRET_KEY: '', S3_BUCKET: '', MAILCHIMP_API_KEY: '' })
    const { getPayload } = await import('payload')
    const { postgresAdapter } = await import('@payloadcms/db-postgres')
    const config = await (await import('@/payload.config')).default
    config.db = { ...postgresAdapter({ pool: { connectionString: local.href }, push: false }), allowIDOnCreate: false, name: 'postgres' }
    payload = await getPayload({ config, cron: false, disableOnInit: true })
    const actual = await payload.db.pool.query('SELECT current_database() AS name')
    expect(actual.rows[0].name).toBe('nic360_e2e_test')
    staff = await payload.create({ collection: 'staff', overrideAccess: true, data: { name: 'Bill integration fixture', role: 'editor', email: `bill-integration-${run}@example.invalid`, password: randomBytes(32).toString('hex') } })
    const { issueClipperCode, exchangeClipperCode, pkceChallenge } = await import('./clipperAuth')
    const verifier = randomBytes(32).toString('base64url')
    const callback = await issueClipperCode(payload, staff.id, { redirect_uri: BILL_CLIPPER_REDIRECT, code_challenge: pkceChallenge(verifier), state: randomBytes(32).toString('base64url') })
    const connection = await exchangeClipperCode(payload, { code: new URL(callback).searchParams.get('code')!, code_verifier: verifier, redirect_uri: BILL_CLIPPER_REDIRECT })
    expect(connection).toBeTruthy(); token = connection!.token
    route = (await import('./billClipService')).billClipRoute
  }, 120000)

  afterAll(async () => {
    try {
      for (const item of clipped) await payload.delete({ ...item, overrideAccess: true })
      for (const id of created) await payload.delete({ collection: 'bills', id, overrideAccess: true })
      if (staff) await payload.delete({ collection: 'staff', id: staff.id, overrideAccess: true })
    } finally { await payload?.destroy() }
  }, 120000)

  it('creates only one draft under simultaneous duplicate submissions', async () => {
    const source = body()
    const results = await Promise.all([call('create', source), call('create', source)])
    expect(results.map(r => r.response.status)).toEqual([200, 200])
    expect(new Set(results.map(r => r.data.bill.id)).size).toBe(1)
    expect(results.filter(r => r.data.duplicate)).toHaveLength(1)
    const saved = await read(results[0].data.bill.id)
    expect(saved._status).toBe('draft')
    expect(richTextPlain(saved.fullText)).toBe(source.textVersion.plain)
  }, 30000)

  it('adds actions once across repeat saves and keeps existing actor fields', async () => {
    const source = body(), saved = await call('create', source), id = saved.data.bill.id
    const action = { date: '2089-01-02', text: 'Passed ASSEMBLY.', stateNetKey: '2089-01-02|passed assembly' }
    const original = await read(id)
    await payload.update({ collection: 'bills', id, draft: true, overrideAccess: true, data: { actions: [{ date: '2089-01-01', action: 'Introduced by', actor: 'Original sponsor' }] } })
    for (const added of [1, 0]) {
      const result = await call('actions', await change(id, source, { actions: [action, action], dismissedActionKeys: [], checkedThrough: '2089-01-02', milestones: {} }), id)
      expect(result.response.status, JSON.stringify(result.data)).toBe(200)
      expect(result.data.added).toBe(added)
    }
    const bill = await read(id)
    expect(bill.actions).toHaveLength(2)
    expect(bill.actions![0].actor).toBe('Original sponsor')
    expect(bill.searchText).toBe(original.searchText)
    expect(bill.checkedThrough?.slice(0, 10)).toBe('2089-01-02')
  }, 30000)

  it('rejects CMS changes and racing extension edits using real transaction locks', async () => {
    const source = body(), saved = await call('create', source), id = saved.data.bill.id
    const stale = await change(id, source, { actions: [], milestones: {} })
    await payload.update({ collection: 'bills', id, draft: true, overrideAccess: true, data: { title: 'Changed in CMS' } })
    expect((await call('actions', stale, id)).response.status).toBe(409)
    const fresh = await change(id, source, { actions: [], milestones: {}, checkedThrough: '2089-01-03' })
    const racing = await Promise.all([call('actions', fresh, id), call('actions', fresh, id)])
    expect(racing.map(r => r.response.status).sort()).toEqual([200, 409])
    expect((await read(id)).title).toBe('Changed in CMS')
  }, 30000)

  it('makes CMS writes wait for the same lock before reading the latest draft', async () => {
    const source = body(), saved = await call('create', source), id = saved.data.bill.id
    const stale = await change(id, source, { actions: [], milestones: {} })
    const held = await payload.db.pool.connect()
    await held.query('BEGIN')
    await held.query('SELECT pg_advisory_xact_lock(36041, 1)')
    let settled = false
    const cmsWrite = payload.update({ collection: 'bills', id, draft: true, overrideAccess: true, data: { title: 'CMS waited for lock' } }).finally(() => { settled = true })
    try {
      let waiting = false
      for (let attempt = 0; attempt < 100; attempt++) {
        const result = await held.query("SELECT 1 FROM pg_locks WHERE locktype='advisory' AND classid=36041 AND objid=1 AND NOT granted")
        if (result.rowCount) { waiting = true; break }
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      expect(waiting).toBe(true)
      expect(settled).toBe(false)
    } finally { await held.query('ROLLBACK'); held.release() }
    await cmsWrite
    expect((await call('actions', stale, id)).response.status).toBe(409)
  }, 30000)

  it('preserves rich summaries and keeps published content intact until CMS publishing', async () => {
    const source = body(), abstract = richText('A formatted summary.')
    abstract.root.children[0].children[0].format = 1
    const published = await payload.create({ collection: 'bills', overrideAccess: true, draft: false, data: {
      billType: 'Bill', billNumber: source.billNumber, title: 'Original published title', billDate: source.introducedDate,
      abstract, fullText: richText(source.textVersion.plain), stateNetId: source.stateNetId, _status: 'published',
    } })
    created.add(published.id)
    const before = await read(published.id, false), newer = text('Amended text.\n\nA new condition.')
    newer.label = 'Amended'
    const result = await call('versions', await change(published.id, source, { textVersion: newer, title: 'Updated draft title', summary: 'A formatted summary.', summaryChanged: true, changeNote: 'Added condition.' }), published.id)
    expect(result.response.status, JSON.stringify(result.data)).toBe(200)
    const draft = await read(published.id), stillPublished = await read(published.id, false)
    expect(draft.abstract).toEqual(before.abstract)
    expect(richTextPlain(draft.fullText)).toBe(newer.plain)
    expect(stillPublished.title).toBe(before.title)
    expect(stillPublished.fullText).toEqual(before.fullText)
    await payload.update({ collection: 'bills', id: published.id, draft: false, overrideAccess: true, data: { _status: 'published' } })
    expect((await read(published.id, false)).title).toBe('Updated draft title')
    const versions = await payload.findVersions({ collection: 'bills', where: { parent: { equals: published.id } }, limit: 100, depth: 0, overrideAccess: true })
    expect(versions.docs.some(v => richTextPlain(v.version.fullText) === newer.plain)).toBe(true)
    expect(versions.docs.some(v => richTextPlain(v.version.fullText) === source.textVersion.plain)).toBe(true)
  }, 30000)

  it('saves and retrieves 2.3 million characters through the actual request parser and database', async () => {
    const source = body(), paragraph = 'A'.repeat(228)
    const plain = Array(10000).fill(paragraph).join('\n\n')
    expect(plain.length).toBe(2299998)
    source.textVersion = text(plain)
    const saved = await call('create', source)
    expect(saved.response.status, JSON.stringify(saved.data).slice(0, 500)).toBe(200)
    const loaded = await call('get', {}, saved.data.bill.id)
    expect(loaded.response.status).toBe(200)
    expect(loaded.data.bill.textVersion.plain.length).toBe(plain.length)
    expect(digest(loaded.data.bill.textVersion.plain)).toBe(source.textVersion.sha256)
  }, 120000)

  it('matches actual legacy reader URLs and offers PolicyNote short numbers for confirmation', async () => {
    const result = await call('match', { bills: [{ stateNetId: 'PR/2025000/H/1465' }, { stateNetId: 'DE/2025000/HCR/141' }, { stateNetId: 'NY/2025000/S/10449' }] })
    expect(result.response.status, JSON.stringify(result.data)).toBe(200)
    expect(result.data.results[0].bill).toMatchObject({ id: 9407, billNumber: 'H.1465' })
    expect(result.data.results[1].bill).toMatchObject({ id: 7006, billNumber: 'H.141' })
    expect(result.data.results[2].bill).toBeNull()
    expect(result.data.results[2].candidates.some((c: { id: number }) => c.id === 7775)).toBe(true)
  }, 30000)

  it('uses one real unified PKCE credential for all workflows and shared reads while preserving legacy isolation', async () => {
    const { issueClipperCode, exchangeClipperCode, pkceChallenge } = await import('./clipperAuth')
    const verifier = randomBytes(32).toString('base64url')
    const callback = await issueClipperCode(payload, staff.id, { redirect_uri: UNIFIED_CLIPPER_REDIRECT, code_challenge: pkceChallenge(verifier), state: randomBytes(32).toString('base64url') })
    const connection = await exchangeClipperCode(payload, { code: new URL(callback).searchParams.get('code')!, code_verifier: verifier, redirect_uri: UNIFIED_CLIPPER_REDIRECT })
    expect(connection?.user.id).toBe(staff.id)
    expect(connection?.capabilities).toEqual(['news', 'research', 'bills', 'unified', 'catalogs', 'recent'])
    const unifiedToken = connection!.token
    const request = (data = {}, bearer = unifiedToken, origin = UNIFIED_CLIPPER_ORIGIN) => new Request('http://127.0.0.1:3100/api/extension', { method: 'POST', headers: { origin, authorization: `Bearer ${bearer}`, 'content-type': 'application/json' }, body: JSON.stringify(data) })
    const { POST: catalogs } = await import('@/app/api/extension/catalogs/route')
    const { POST: recent } = await import('@/app/api/extension/recent/route')
    const { POST: bootstrap } = await import('@/app/api/extension/bootstrap/route')
    const { POST: news } = await import('@/app/api/extension/articles/route')
    const { POST: research } = await import('@/app/api/extension/research/route')
    for (const read of [catalogs, recent, bootstrap]) {
      expect((await read(request({}, token, BILL_CLIPPER_ORIGIN))).status).toBe(401)
      expect((await read(request({}, token))).status).toBe(401)
    }
    const taxonomy = await catalogs(request())
    expect(taxonomy.status).toBe(200)
    expect((await taxonomy.json()).locations.length).toBeGreaterThan(100)
    expect((await (await bootstrap(request())).json()).user.id).toBe(staff.id)
    const newsBody = { title: 'Synthetic unified news', sourceUrl: `https://unified-${run}.example.invalid/story`, excerptText: 'Reviewed news excerpt.', locationIds: [] }
    const newsResponse = await news(request(newsBody)), newsSaved = await newsResponse.json()
    expect(newsResponse.status, JSON.stringify(newsSaved)).toBe(200)
    clipped.push({ collection: 'articles', id: newsSaved.id })
    const sources = await payload.find({ collection: 'sources', where: { domain: { equals: `unified-${run}.example.invalid` } }, depth: 0, overrideAccess: true })
    const newsDuplicate = await news(request(newsBody))
    expect((await newsDuplicate.json()).duplicate).toBe(true)
    const researchBody = { title: 'Synthetic unified research', sourceUrl: `https://journal.example.invalid/unified-${run}`, authors: 'First Author; Second Author', doiLink: `10.9999/unified-${run}`, body: 'Reviewed abstract.', publishedDate: '2026-12-01', journalId: '' }
    const researchResponse = await research(request(researchBody)), researchSaved = await researchResponse.json()
    expect(researchResponse.status, JSON.stringify(researchSaved)).toBe(200)
    clipped.push({ collection: 'research', id: researchSaved.id }, ...sources.docs.map(s => ({ collection: 'sources' as const, id: s.id })))
    expect((await (await research(request(researchBody))).json()).duplicate).toBe(true)
    const billResponse = await route(request(body()), 'create'), billSaved = await billResponse.json()
    expect(billResponse.status, JSON.stringify(billSaved)).toBe(200)
    created.add(billSaved.bill.id)
    const { items } = await (await recent(request())).json()
    expect(items).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'news', id: newsSaved.id }), expect.objectContaining({ kind: 'research', id: researchSaved.id }), expect.objectContaining({ kind: 'bills', id: billSaved.bill.id }),
    ]))
    for (const [collection, id] of [['articles', newsSaved.id], ['research', researchSaved.id], ['bills', billSaved.bill.id]] as const) {
      expect((await payload.find({ collection, where: { id: { equals: id } }, draft: true, overrideAccess: true })).docs[0]._status).toBe('draft')
    }
    const { POST: disconnect } = await import('@/app/api/extension/disconnect/route')
    expect((await disconnect(request())).status).toBe(200)
    expect((await recent(request())).status).toBe(401)
    expect((await call('match', { bills: [] })).response.status).toBe(200)
  }, 60000)
})
