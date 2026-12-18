import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Payload } from 'payload'
import { UNIFIED_CLIPPER_ORIGIN, UNIFIED_CLIPPER_REDIRECT } from '@/config/extension'
import { richText, richTextPlain } from './billClip'

/** A NEW disposable local database only. Schema push is intentional here.
 * Run with CLIPPER_EDITOR_INTEGRATION=1 and TEST_DATABASE_URI pointing to a
 * freshly created nic360_e2e_test database; never use a working database. */
describe.skipIf(process.env.CLIPPER_EDITOR_INTEGRATION !== '1')('Clipper editor against real Payload/Postgres', () => {
  let payload: Payload, token: string, post: typeof import('@/app/api/extension/records/route').POST
  let articleId: number, researchId: number, productId: number
  const request = async (input: Record<string, unknown>) => {
    const response = await post(new Request('http://127.0.0.1:3100/api/extension/records', { method: 'POST', headers: { origin: UNIFIED_CLIPPER_ORIGIN, authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(input) }))
    return { status: response.status, data: await response.json() }
  }
  const read = async (kind = 'news', id = articleId) => (await request({ op: 'read', kind, id })).data.record
  beforeAll(async () => {
    const local = new URL(process.env.TEST_DATABASE_URI || 'invalid:')
    if (!['localhost', '127.0.0.1', '[::1]'].includes(local.hostname) || local.pathname !== '/nic360_e2e_test') throw new Error('A disposable local nic360_e2e_test database is required')
    Object.assign(process.env, { DATABASE_URI: local.href, TEST_DATABASE_URI: local.href, E2E_TEST_MODE: '1', NODE_ENV: 'development', PAYLOAD_SECRET: 'editor-isolated-test-only', EMAIL_SAFE_MODE: 'on', EMAIL_SAFE_MODE_REDIRECT_TO: 'sink@example.invalid', E2E_SMTP_URL: '', SITE_URL: 'http://127.0.0.1:3100', SES_ACCESS_KEY_ID: '', SES_SECRET_ACCESS_KEY: '', STRIPE_SECRET_KEY: '', S3_BUCKET: '', MAILCHIMP_API_KEY: '' })
    const { Pool } = await import('pg')
    const check = new Pool({ connectionString: local.href })
    try { expect((await check.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public'")).rows[0].n, 'Refusing to push a schema into an existing database').toBe(0) } finally { await check.end() }
    const { getPayload } = await import('payload')
    const { postgresAdapter } = await import('@payloadcms/db-postgres')
    const config = await (await import('@/payload.config')).default
    config.db = { ...postgresAdapter({ pool: { connectionString: local.href }, push: true }), allowIDOnCreate: false, name: 'postgres' }
    payload = await getPayload({ config, cron: false, disableOnInit: true })
    await payload.db.pool.query(await readFile('migration/extensionConnections.sql', 'utf8'))
    const staff = await payload.create({ collection: 'staff', overrideAccess: true, data: { name: 'Editor test', role: 'editor', email: 'editor-test@example.invalid', password: randomBytes(32).toString('hex') } })
    const { issueClipperCode, exchangeClipperCode, pkceChallenge } = await import('./clipperAuth')
    const verifier = randomBytes(32).toString('base64url')
    const callback = await issueClipperCode(payload, staff.id, { redirect_uri: UNIFIED_CLIPPER_REDIRECT, code_challenge: pkceChallenge(verifier), state: randomBytes(32).toString('base64url') })
    token = (await exchangeClipperCode(payload, { code: new URL(callback).searchParams.get('code')!, code_verifier: verifier, redirect_uri: UNIFIED_CLIPPER_REDIRECT }))!.token
    const formatted = richText('Keep my rich formatting.'); formatted.root.children[0].children[0].format = 1
    articleId = (await payload.create({ collection: 'articles', overrideAccess: true, data: { title: 'Published original', excerpt: formatted, sourceUrl: 'https://news.example/integration', _status: 'published' } })).id
    productId = (await payload.create({ collection: 'products', overrideAccess: true, data: { name: 'Test product' } })).id
    const journal = await payload.create({ collection: 'journals', overrideAccess: true, data: { name: 'Test journal' } })
    researchId = (await payload.create({ collection: 'research', overrideAccess: true, draft: true, data: { title: 'Research original', authors: 'First; Second', publishedDate: '2026-01-01', journal: journal.id, body: richText('Research body.'), doiLink: '10.1234/integration', sourceUrl: 'https://research.example/integration', _status: 'draft' } })).id
    post = (await import('@/app/api/extension/records/route')).POST
  }, 120000)
  afterAll(async () => { await payload?.destroy() }, 30000)

  it('matches canonical URLs and DOI while disclosing only metadata', async () => {
    const news = await request({ op: 'match', kind: 'news', sourceUrl: 'https://news.example/integration?utm_source=test#section' })
    expect(news.status).toBe(200); expect(news.data.records.map((r: { id: number }) => r.id)).toContain(articleId)
    expect(news.data.records[0]).not.toHaveProperty('values')
    const research = await request({ op: 'match', kind: 'research', sourceUrl: '', doiLink: 'https://doi.org/10.1234/INTEGRATION' })
    expect(research.data.records.map((r: { id: number }) => r.id)).toContain(researchId)
  })
  it('updates selected draft fields, preserves rich text and the published copy', async () => {
    const record = await read(), before = await payload.findByID({ collection: 'articles', id: articleId, draft: false, depth: 0 })
    const result = await request({ op: 'update', kind: 'news', id: articleId, revision: record.revision, fields: ['title', 'excerptText', 'productIds'], values: { title: 'Reviewed draft title', excerptText: record.values.excerptText, productIds: [productId], sourceUrl: 'https://ignored.example' } })
    expect(result.status, JSON.stringify(result.data)).toBe(200)
    const draft = await payload.findByID({ collection: 'articles', id: articleId, draft: true, depth: 0 })
    expect(draft.title).toBe('Reviewed draft title'); expect(draft.excerpt).toEqual(before.excerpt); expect(draft.products).toEqual([productId]); expect(draft.sourceUrl).toBe(before.sourceUrl)
    expect((await payload.findByID({ collection: 'articles', id: articleId, draft: false })).title).toBe('Published original')
  })
  it('rejects stale CMS edits and serializes racing extension updates', async () => {
    const old = await read()
    await payload.update({ collection: 'articles', id: articleId, draft: true, data: { title: 'CMS title' } })
    const update = { op: 'update', kind: 'news', id: articleId, revision: old.revision, fields: ['title'], values: { title: 'Extension title' } }
    expect((await request(update)).status).toBe(409)
    update.revision = (await read()).revision
    const race = await Promise.all([request(update), request(update)])
    expect(race.map(r => r.status).sort()).toEqual([200, 409])
  })
  it('makes CMS operations wait on the same advisory lock', async () => {
    const held = await payload.db.pool.connect()
    await held.query('BEGIN'); await held.query('SELECT pg_advisory_xact_lock(36043, 1)')
    let settled = false
    const write = payload.update({ collection: 'articles', id: articleId, draft: true, data: { title: 'CMS after lock' } }).finally(() => { settled = true })
    try {
      let waiting = false
      for (let attempt = 0; attempt < 100; attempt++) {
        if ((await held.query("SELECT 1 FROM pg_locks WHERE locktype='advisory' AND classid=36043 AND objid=1 AND NOT granted")).rowCount) { waiting = true; break }
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      expect(waiting).toBe(true); expect(settled).toBe(false)
    } finally { await held.query('ROLLBACK'); held.release() }
    await write; expect((await read()).title).toBe('CMS after lock')
  })
  it('updates Research authors in order without replacing unselected body or DOI', async () => {
    const record = await read('research', researchId)
    const result = await request({ op: 'update', kind: 'research', id: researchId, revision: record.revision, fields: ['authors'], values: { authors: 'Third; Fourth', body: 'Ignored', doiLink: '' } })
    expect(result.status, JSON.stringify(result.data)).toBe(200)
    const saved = await payload.findByID({ collection: 'research', id: researchId, draft: true })
    expect(saved.authors).toBe('Third; Fourth'); expect(richTextPlain(saved.body)).toBe('Research body.'); expect(saved.doiLink).toBe('https://doi.org/10.1234/integration')
  })
})
