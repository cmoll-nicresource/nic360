import { beforeEach, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ auth: vi.fn(), get: vi.fn(), find: vi.fn(), update: vi.fn(), lock: vi.fn() }))
vi.mock('payload', () => ({ getPayload: m.get }))
vi.mock('@/payload.config', () => ({ default: {} }))
vi.mock('@/lib/clipperAuth', () => ({ authenticateClipper: m.auth }))
vi.mock('@/lib/payloadTransaction', () => ({ inPayloadTransaction: async (_: unknown, fn: (req: object) => Promise<unknown>) => fn({}) }))
vi.mock('@/lib/clipperWriteLock', () => ({ lockClipperRecords: m.lock }))
import { POST } from './route'
import { recordRevision } from '@/lib/clipperRecord'
import { lexicalFromText } from '@/lib/lexical'
import { UNIFIED_CLIPPER_ORIGIN } from '@/config/extension'
const user = { id: 9, collection: 'staff', role: 'editor' }
const doc = { id: 4, title: 'Original title', excerpt: lexicalFromText('Formatted excerpt.'), locations: [1], _status: 'published', updatedAt: '2026-12-01T00:00:00Z', sourceUrl: 'https://news.example/item', createdAt: '2026-01-01T00:00:00Z' }
const request = (body: object) => new Request('https://site.example/api/extension/records', { method: 'POST', headers: { origin: UNIFIED_CLIPPER_ORIGIN }, body: JSON.stringify(body) })
beforeEach(() => { vi.resetAllMocks(); m.get.mockResolvedValue(m); m.auth.mockResolvedValue(user); m.find.mockResolvedValue({ docs: [doc] }); m.update.mockImplementation(async ({ data }) => ({ ...doc, ...data, _status: 'draft' })) })
it('requires unified authentication before reading records', async () => {
  m.auth.mockResolvedValue(null)
  expect((await POST(request({ kind: 'news', op: 'search', query: 'Title' }))).status).toBe(401)
  expect(m.find).not.toHaveBeenCalled()
})
it('checks canonical source URLs and returns only bounded metadata before editing', async () => {
  const response = await POST(request({ kind: 'news', op: 'match', sourceUrl: 'https://news.example/item?utm_source=clip#fragment' }))
  expect(response.status).toBe(200)
  const data = await response.json()
  expect(data.records[0]).toMatchObject({ id: 4, status: 'published' })
  expect(data.records[0]).not.toHaveProperty('excerpt')
  expect(m.find.mock.calls[0][0]).toMatchObject({ limit: 20, depth: 0, draft: true, user, overrideAccess: false, where: { or: expect.arrayContaining([{ sourceUrl: { equals: 'https://news.example/item' } }]) } })
})
it('requires a real query and never runs an unbounded search', async () => {
  expect((await POST(request({ kind: 'news', op: 'search', query: 'a' }))).status).toBe(400)
  expect(m.find).not.toHaveBeenCalled()
  expect((await POST(request({ kind: 'news', op: 'search', query: 'title' }))).status).toBe(200)
  expect(m.find.mock.calls[0][0].limit).toBe(20)
})
it('saves selected fields as a draft while retaining unchanged rich formatting', async () => {
  const response = await POST(request({ kind: 'news', op: 'update', id: 4, revision: recordRevision(doc as never), fields: ['title', 'excerptText'], values: { title: 'Reviewed title', excerptText: 'Formatted excerpt.', sourceUrl: 'https://evil.example', _status: 'published' } }))
  expect(response.status, JSON.stringify(await response.clone().json())).toBe(200)
  expect(m.lock).toHaveBeenCalledTimes(1)
  expect(m.update.mock.calls[0][0]).toMatchObject({ id: 4, draft: true, user, overrideAccess: false, data: { title: 'Reviewed title' } })
  expect(m.update.mock.calls[0][0].data).not.toHaveProperty('excerpt')
  expect(m.update.mock.calls[0][0].data).not.toHaveProperty('sourceUrl')
  expect(m.update.mock.calls[0][0].data).not.toHaveProperty('_status')
})
it('rejects stale updates and forbidden field names without writing', async () => {
  for (const extra of [{ revision: 'stale', fields: ['title'] }, { revision: recordRevision(doc as never), fields: ['_status'] }]) {
    const response = await POST(request({ kind: 'news', op: 'update', id: 4, values: { title: 'Changed' }, ...extra }))
    expect(response.status).toBe(extra.revision === 'stale' ? 409 : 400)
  }
  expect(m.update).not.toHaveBeenCalled()
})
it('returns a missing record without exposing another collection', async () => {
  m.find.mockResolvedValue({ docs: [] })
  expect((await POST(request({ kind: 'news', op: 'read', id: 4 }))).status).toBe(404)
  expect((await POST(request({ kind: 'staff', op: 'read', id: 4 }))).status).toBe(400)
})
