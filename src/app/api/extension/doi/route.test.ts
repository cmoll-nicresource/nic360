import { beforeEach, afterEach, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ auth: vi.fn(), get: vi.fn(), fetch: vi.fn() }))
vi.mock('payload', () => ({ getPayload: m.get }))
vi.mock('@/payload.config', () => ({ default: {} }))
vi.mock('@/lib/clipperAuth', () => ({ authenticateClipper: m.auth }))
import { POST } from './route'
const request = (doiLink: string) => new Request('https://site.example/api/extension/doi', { method: 'POST', body: JSON.stringify({ doiLink }) })
beforeEach(() => { vi.resetAllMocks(); m.get.mockResolvedValue({}); m.auth.mockResolvedValue({ id: 1, collection: 'staff' }); vi.stubGlobal('fetch', m.fetch) })
afterEach(() => vi.unstubAllGlobals())
it('does not contact a publisher before authentication or with an invalid DOI', async () => {
  m.auth.mockResolvedValueOnce(null)
  expect((await POST(request('10.1234/example'))).status).toBe(401)
  expect((await POST(request('https://internal.invalid/secret'))).status).toBe(400)
  expect(m.fetch).not.toHaveBeenCalled()
})
it('uses only the fixed Crossref endpoint and retains author order without inventing a day', async () => {
  m.fetch.mockResolvedValue(Response.json({ message: { title: ['Study'], author: [{ given: 'First', family: 'Author' }, { name: 'Research Group' }], 'container-title': ['Journal'], published: { 'date-parts': [[2026, 12]] } } }))
  const response = await POST(request('10.1234/example'))
  expect(response.status).toBe(200)
  expect(m.fetch.mock.calls[0][0]).toBe('https://api.crossref.org/works/10.1234%2Fexample')
  expect(m.fetch.mock.calls[0][1]).toMatchObject({ redirect: 'error' })
  expect((await response.json()).metadata).toMatchObject({ title: 'Study', authors: 'First Author; Research Group', publishedDate: '', journal: 'Journal' })
})
it('handles missing metadata without changing a draft', async () => {
  m.fetch.mockResolvedValue(new Response('', { status: 404 }))
  expect((await POST(request('10.1234/example'))).status).toBe(400)
})
it('offers usable metadata without an invalid supplied date', async () => {
  m.fetch.mockResolvedValue(Response.json({ message: { title: ['Study'], published: { 'date-parts': [[2026, 2, 31]] } } }))
  const response = await POST(request('10.1234/example'))
  expect(response.status).toBe(200)
  expect((await response.json()).metadata).toMatchObject({ title: 'Study', publishedDate: '' })
})
