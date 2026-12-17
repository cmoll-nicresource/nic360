import { beforeEach, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ auth: vi.fn(), find: vi.fn(), get: vi.fn() }))
vi.mock('payload', () => ({ getPayload: m.get }))
vi.mock('@/payload.config', () => ({ default: {} }))
vi.mock('@/lib/clipperAuth', () => ({ authenticateClipper: m.auth }))
import { POST as bootstrap } from './bootstrap/route'
import { POST as catalogs } from './catalogs/route'
import { POST as recent } from './recent/route'
import { UNIFIED_CLIPPER_ORIGIN } from '@/config/extension'
const request = () => new Request('https://site.example/api/extension', { method: 'POST', headers: { origin: UNIFIED_CLIPPER_ORIGIN } })
beforeEach(() => { vi.resetAllMocks(); m.get.mockResolvedValue(m); m.auth.mockResolvedValue({ id: 12, collection: 'staff', name: 'Editor', role: 'editor' }) })
it('denies reads without scoped authentication before reading collections', async () => {
  m.auth.mockResolvedValue(null)
  for (const route of [bootstrap, catalogs, recent]) expect((await route(request())).status).toBe(401)
  expect(m.find).not.toHaveBeenCalled()
})
it('returns staff identity and the unified approval capabilities', async () => {
  const response = await bootstrap(request())
  expect(await response.json()).toMatchObject({ user: { id: 12, name: 'Editor' }, capabilities: expect.arrayContaining(['news', 'research', 'bills']) })
  expect(m.auth.mock.calls[0][2]).toBe('unified')
  expect(response.headers.get('access-control-allow-origin')).toBe(UNIFIED_CLIPPER_ORIGIN)
})
it('shares existing catalogs using staff access without creating taxonomy', async () => {
  m.find.mockImplementation(async ({ collection }) => ({ docs: collection === 'locations' ? [{ id: 1, name: 'United States', level: 'country' }] : collection === 'subjects' ? [{ id: 2, name: 'Taxation' }] : [{ id: 3, name: 'Journal', homepage: 'https://journal.example' }] }))
  const response = await catalogs(request()), data = await response.json()
  expect(data.locations).toHaveLength(1); expect(data.subjects).toHaveLength(1); expect(data.journals).toHaveLength(1)
  expect(m.auth.mock.calls[0][2]).toBe('catalogs')
  expect(m.find.mock.calls.every(([args]) => args.overrideAccess === false && args.user.id === 12 && args.pagination === false)).toBe(true)
})
it('bounds recent metadata, sorts across collections and includes linked migrated bills', async () => {
  m.find.mockImplementation(async ({ collection }) => ({ docs: Array.from({ length: 10 }, (_, i) => ({ id: i + 1, title: `${collection} ${i}`, updatedAt: `2026-12-${String(collection === 'bills' ? 16 : collection === 'research' ? 15 : 14).padStart(2, '0')}T12:${String(i).padStart(2, '0')}:00Z`, _status: 'draft', fullText: 'must not expose this' })) }))
  const response = await recent(request()), { items } = await response.json()
  expect(items).toHaveLength(20); expect(items[0]).toMatchObject({ kind: 'bills', id: 10, editUrl: '/admin/collections/bills/10' })
  expect(items.at(-1).kind).toBe('research')
  expect(JSON.stringify(items)).not.toContain('fullText')
  const billQuery = m.find.mock.calls.find(([args]) => args.collection === 'bills')![0]
  expect(billQuery.where.or).toContainEqual({ stateNetId: { exists: true } })
  expect(m.find.mock.calls.every(([args]) => args.limit === 20 && args.depth === 0 && args.draft && args.overrideAccess === false)).toBe(true)
})
