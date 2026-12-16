import { beforeEach, expect, it, vi } from 'vitest'
import type { Bill } from '@/payload-types'
import { BILL_CLIPPER_ORIGIN } from '@/config/extension'
import { fullBill, digest, richText } from './billClip'
const m = vi.hoisted(() => ({ get: vi.fn(), auth: vi.fn(), find: vi.fn(), create: vi.fn(), update: vi.fn(), lock: vi.fn(), bills: [] as unknown[] }))
vi.mock('payload', () => ({ getPayload: m.get }))
vi.mock('@/payload.config', () => ({ default: {} }))
vi.mock('@/lib/clipperAuth', () => ({ authenticateClipper: m.auth }))
vi.mock('@/lib/billWriteLock', () => ({ lockBillWrites: m.lock }))
vi.mock('@/lib/payloadTransaction', () => ({ inPayloadTransaction: async (_: unknown, work: (req: unknown) => unknown) => work({ payload: m, transactionID: 'fixture' }) }))
import { billClipRoute } from './billClipService'

const stateNetId = 'WI/2025000/A/211', stateNetUrl = `https://sn.lexisnexis.com/usa/legislation/${stateNetId}/overview`
const version = (plain = 'Full text.\n\nSecond paragraph.') => ({ label: 'Enrolled', date: '2025-11-19', plain, marked: plain, html: `<p>${plain}</p>`, sha256: digest(plain) })
const existing = () => ({ id: 7, title: 'Editorial title', billNumber: 'WI25-A.211', billType: 'Bill', billDate: '2025-04-23',
  abstract: richText('Current summary.'), fullText: richText('Old text.'), _status: 'published', stateNetId,
  carriedBy: 'Gustafson (R-055)', products: [4], sectors: [5], actions: [{ id: 'a1', date: '2025-04-23', action: 'Introduced by', actor: 'Gustafson (R-055)' }],
  createdAt: '2025-04-23T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }) as Bill
const createBody = () => ({ stateNetId, stateNetUrl, billNumber: 'WI25-A.211', locationId: 3, title: 'Reviewed new title', summary: 'New summary', sponsor: 'Gustafson (R-055)',
  primarySubjectId: 1, secondarySubjectIds: [2], introducedDate: '2025-04-23', approvedDate: '', effectiveDates: ['2026-07-01', '2026-01-01'], actions: [], dismissedActionKeys: [], textVersion: version(), checkedThrough: '2025-12-05' })
const request = (body?: unknown) => new Request('https://site.example/api/extension/bills', { method: body === undefined ? 'GET' : 'POST',
  headers: { origin: BILL_CLIPPER_ORIGIN, authorization: 'Bearer fixture' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
const updateBody = (extra = {}) => ({ stateNetId, stateNetUrl, revision: fullBill(m.bills[0] as Bill).revision, ...extra })

beforeEach(() => {
  vi.resetAllMocks(); m.bills = [existing()]; m.get.mockResolvedValue(m)
  m.auth.mockResolvedValue({ id: 1, collection: 'staff', role: 'editor' })
  m.find.mockImplementation(async ({ collection, where, select }) => {
    if (collection === 'locations') return { docs: [{ id: 3 }] }
    if (collection === 'subjects') return { docs: [{ id: 1, name: 'RETAIL' }, { id: 2, name: 'Licensing', parent: 1 }] }
    return { docs: select ? m.bills : m.bills.filter(b => (b as Bill).id === where.id.equals) }
  })
  m.create.mockImplementation(async ({ data }) => ({ ...data, id: 9 }))
  m.update.mockImplementation(async ({ data }) => ({ ...(m.bills[0] as Bill), ...data }))
})
it('rejects unauthorized requests before reading bills or starting a write', async () => {
  m.auth.mockResolvedValue(null)
  expect((await billClipRoute(request(createBody()), 'create')).status).toBe(401)
  expect(m.auth).toHaveBeenCalledWith(m, expect.any(Request), 'bills')
  expect(m.find).not.toHaveBeenCalled(); expect(m.lock).not.toHaveBeenCalled()
})
it('maps reviewed new bill data to a draft and preserves all effective dates', async () => {
  m.bills = []
  const response = await billClipRoute(request({ ...createBody(), _status: 'published' }), 'create')
  expect(response.status).toBe(200)
  const saved = m.create.mock.calls[0][0]
  expect(saved).toMatchObject({ draft: true, overrideAccess: false, user: { collection: 'staff' } })
  expect(saved.data).toMatchObject({ _status: 'draft', carriedBy: 'Gustafson (R-055)', locations: [3], primarySubject: 1, subjects: [2], billDate: '2025-04-23', effectiveDate: '2026-01-01', stateNetId })
  expect(saved.data.stateNet.effectiveDates).toEqual(['2026-01-01', '2026-07-01'])
  expect((await response.json()).bill.textVersion.plain).toBe(version().plain)
  expect(response.headers.get('Access-Control-Allow-Origin')).toBe(BILL_CLIPPER_ORIGIN)
  expect(m.lock.mock.invocationCallOrder[0]).toBeLessThan(m.find.mock.invocationCallOrder[0])
})
it('returns a duplicate without creating or editing an existing published bill', async () => {
  const response = await billClipRoute(request(createBody()), 'create')
  expect(await response.json()).toMatchObject({ duplicate: true, bill: { id: 7 } })
  expect(m.create).not.toHaveBeenCalled(); expect(m.update).not.toHaveBeenCalled()
})
it('permits incomplete source text or dates in a draft without inventing either', async () => {
  m.bills = []
  const response = await billClipRoute(request({ ...createBody(), textVersion: null, introducedDate: '' }), 'create')
  expect(response.status).toBe(200)
  expect(m.create.mock.calls[0][0].data.fullText).toBeUndefined()
  expect(m.create.mock.calls[0][0].data.billDate).toBeUndefined()
})
it('rejects a stale revision before editing any field', async () => {
  const response = await billClipRoute(request(updateBody({ revision: 'stale' })), 'actions', '7')
  expect(response.status).toBe(409); expect(m.update).not.toHaveBeenCalled()
})
it('adds keyed actions once, retains existing actors, keeps reviewed-through monotonic and updates only chosen dates', async () => {
  const original = m.bills[0] as Bill
  original.checkedThrough = '2026-05-01'
  original.approvalDate = '2025-07-01'
  const action = { date: '2025-12-05', text: 'Vetoed by GOVERNOR.', stateNetKey: '2025-12-05|vetoed by governor' }
  const response = await billClipRoute(request(updateBody({ actions: [action, action], milestones: { effectiveDates: ['2026-07-01'] }, checkedThrough: '2025-12-05', dismissedActionKeys: ['2025-07-03|read'] })), 'actions', '7')
  expect(await response.json()).toMatchObject({ added: 1 })
  const saved = m.update.mock.calls[0][0]
  expect(saved.data.actions).toHaveLength(2)
  expect(saved.data.actions[0]).toMatchObject({ actor: 'Gustafson (R-055)' })
  expect(saved.data.checkedThrough).toBe('2026-05-01')
  expect(saved.data.approvalDate).toBeUndefined()
  expect(saved.data._status).toBe('draft'); expect(saved.draft).toBe(true)
  m.bills = [{ ...original, ...saved.data }]
  const again = await billClipRoute(request(updateBody({ actions: [action], milestones: {}, dismissedActionKeys: [] })), 'actions', '7')
  expect(await again.json()).toMatchObject({ added: 0 })
})
it('keeps unchanged summary formatting when saving text or changing only the title', async () => {
  const original = m.bills[0] as Bill
  original.abstract.root.children[0].children = [{ type: 'text', text: 'Current summary.', format: 1 }]
  const response = await billClipRoute(request(updateBody({ textVersion: version(), title: 'A new title', summary: 'Current summary.', summaryChanged: true })), 'versions', '7')
  expect(response.status).toBe(200)
  const saved = m.update.mock.calls[0][0].data
  expect(saved.title).toBe('A new title'); expect(saved.abstract).toBeUndefined()
  expect(saved.products).toBeUndefined(); expect(saved.sectors).toBeUndefined()
  expect(saved.fullText.root.children).toHaveLength(2)
})
it('saves an edited summary regardless of the client changed flag', async () => {
  const response = await billClipRoute(request(updateBody({ textVersion: version(), title: 'Editorial title', summary: 'Updated summary', summaryChanged: false })), 'versions', '7')
  expect(response.status).toBe(200)
  expect(m.update.mock.calls[0][0].data.abstract).toEqual(richText('Updated summary'))
})
it('refuses linking a record already bound to another source session or duplicating a link', async () => {
  const otherId = 'WI/2025001/A/211'
  expect((await billClipRoute(request({ ...updateBody(), stateNetId: otherId, stateNetUrl: stateNetUrl.replace(stateNetId, otherId) }), 'link', '7')).status).toBe(409)
  m.bills = [existing(), { ...existing(), id: 8 }]
  expect((await billClipRoute(request(updateBody()), 'link', '7')).status).toBe(409)
  expect(m.update).not.toHaveBeenCalled()
})
it('rejects nested primary subjects and unknown taxonomy references', async () => {
  m.bills = []
  expect((await billClipRoute(request({ ...createBody(), primarySubjectId: 2, secondarySubjectIds: [] }), 'create')).status).toBe(400)
  m.find.mockResolvedValue({ docs: [] })
  expect((await billClipRoute(request(createBody()), 'create')).status).toBe(400)
  expect(m.create).not.toHaveBeenCalled()
})
it('validates match requests from source keys instead of trusting supplied identities', async () => {
  const response = await billClipRoute(request({ bills: [{ stateNetId, identity: { state: 'CA', number: '999' } }] }), 'match')
  expect(await response.json()).toMatchObject({ results: [{ stateNetId, bill: { id: 7 } }] })
  expect((await billClipRoute(request({ bills: Array(101).fill({ stateNetId }) }), 'match')).status).toBe(400)
})
