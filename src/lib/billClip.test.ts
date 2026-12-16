import { describe, expect, it } from 'vitest'
import type { Bill, Subject } from '@/payload-types'
import { BillClipError, date, digest, fullBill, identity, matchBills, newActions, readBillBody, richText, richTextPlain, sourceUrl, subjectCatalog, textVersion } from './billClip'

const bill = (extra: Partial<Bill> = {}) => ({ id: 1, title: 'Existing title', billNumber: 'WI25-A.211', _status: 'published', ...extra }) as Bill
describe('bill identity', () => {
  it('derives session and jurisdiction from a validated key and pins the source URL', () => {
    expect(identity('WI/2025000/A/211')).toMatchObject({ state: 'WI', sessionYear: 2025, special: false })
    expect(identity('WI/2025001/A/211').special).toBe(true)
    for (const key of ['XX/2025000/A/211', 'WI/2025/A/211', 'WI/2025000/../../211']) expect(() => identity(key)).toThrow()
    expect(sourceUrl('https://sn.lexisnexis.com/usa/legislation/WI/2025000/A/211/text?tracking=yes', 'WI/2025000/A/211')).toMatch(/211\/overview$/)
    for (const url of ['https://evil.example/usa/legislation/WI/2025000/A/211', 'https://sn.lexisnexis.com/usa/legislation/WI/2025000/A/2110', 'javascript:alert(1)'])
      expect(() => sourceUrl(url, 'WI/2025000/A/211')).toThrow()
  })
  it('prefers linked records, offers ambiguous numbers and special sessions for confirmation', () => {
    const key = 'WI/2025000/A/211'
    expect(matchBills([bill()], key).bill?.id).toBe(1)
    expect(matchBills([bill({ billNumber: 'WI25-AB.211' })], key)).toMatchObject({ bill: null, candidates: [{ id: 1 }] })
    expect(matchBills([bill(), bill({ id: 2 })], key).bill).toBeNull()
    expect(matchBills([bill()], 'WI/2025001/A/211').bill).toBeNull()
    expect(matchBills([bill({ stateNetId: 'WI/2025001/A/211' })], key)).toMatchObject({ bill: null, candidates: [] })
    expect(matchBills([bill(), bill({ id: 2, stateNetId: key })], key).bill?.id).toBe(2)
  })
  it('uses exact stored reader URLs for real short-number records, including resolutions and special sessions', () => {
    expect(matchBills([bill({ billNumber: 'H.1465', billUrl: { url: 'https://sn.lexisnexis.com/usa/legislation/PR/2025000/H/1465/timeline' } })], 'PR/2025000/H/1465').bill?.id).toBe(1)
    expect(matchBills([bill({ billNumber: 'H.141', billUrl: { url: 'https://sn.lexisnexis.com/usa/legislation/DE/2025000/HCR/141/text' } })], 'DE/2025000/HCR/141').bill?.id).toBe(1)
    expect(matchBills([bill({ billNumber: 'H.1465', billUrl: { url: 'https://sn.lexisnexis.com/usa/legislation/PR/2025001/H/1465/text' } })], 'PR/2025001/H/1465').bill?.id).toBe(1)
    expect(matchBills([bill({ billUrl: { url: 'https://sn.lexisnexis.com/usa/legislation/WI/2023000/A/211/text' } })], 'WI/2025000/A/211').bill).toBeNull()
  })
  it('never assumes duplicate/conflicting source URLs or a number reused in another century', () => {
    const source = bill({ billNumber: 'H.1465', billUrl: { url: 'https://sn.lexisnexis.com/usa/legislation/PR/2025000/H/1465/timeline' } })
    expect(matchBills([source, { ...source, id: 2 }], 'PR/2025000/H/1465')).toMatchObject({ bill: null, candidates: [{ id: 1 }, { id: 2 }] })
    expect(matchBills([{ ...source, actionUrl: 'https://sn.lexisnexis.com/usa/legislation/PR/2023000/H/1465/text' }], 'PR/2025000/H/1465').bill).toBeNull()
    expect(matchBills([bill({ billNumber: 'WI97-A.578', billDate: '1997-01-01' })], 'WI/2097000/A/578').candidates).toEqual([])
  })
  it('offers PolicyNote short numbers only for manual confirmation and excludes conflicting states and regulations', () => {
    const locations = [{ id: 185, name: 'United States' }, { id: 195, name: 'New York', parent: 185 }, { id: 436, name: 'Wisconsin', parent: 185 }, { id: 5, name: 'Canada' }, { id: 7, name: 'New York City', parent: 195 }, { id: 8, name: 'Madison', parent: 436 }]
    const short = bill({ billNumber: 'S.10449', billDate: '2026-05-14', billUrl: { url: 'https://app.policynote.com/legislation/synthetic' }, locations: [185] })
    expect(matchBills([short], 'NY/2025000/S/10449', locations)).toMatchObject({ bill: null, candidates: [{ id: 1, matchReason: expect.stringContaining('confirmation') }] })
    expect(matchBills([{ ...short, locations: [7] }], 'NY/2025000/S/10449', locations).candidates).toHaveLength(1)
    for (const extra of [{ locations: [436] }, { locations: [5] }, { locations: [8] }, { billType: 'Regulation' as const }, { billDate: '2020-01-01' }])
      expect(matchBills([{ ...short, ...extra }], 'NY/2025000/S/10449', locations).candidates).toEqual([])
  })
})
it('rejects normalized impossible dates instead of accepting JavaScript rollover', () => {
  expect(date('2024-02-29')).toBe('2024-02-29')
  for (const value of ['2025-02-29', '2026-02-30', '2026-13-01', 'yesterday', 1]) expect(() => date(value)).toThrow(BillClipError)
})
it('preserves paragraph boundaries, inline text and tables in the extension projection', () => {
  expect(richTextPlain(richText('First paragraph\n\nSecond paragraph'))).toBe('First paragraph\n\nSecond paragraph')
  expect(richTextPlain({ root: { type: 'root', children: [{ type: 'paragraph', children: [{ text: 'a ' }, { text: 'link' }, { type: 'linebreak' }, { text: 'b' }] }] } })).toBe('a link\nb')
  const projected = fullBill(bill({ carriedBy: 'Gustafson (R-055)', abstract: richText('Summary'), fullText: richText('Bill text'),
    actions: [{ id: 'a1', date: '2025-04-23T00:00:00.000Z', action: 'Introduced by', actor: 'Gustafson (R-055)' }],
    effectiveDate: '2026-01-01T00:00:00.000Z', stateNet: { effectiveDates: ['2026-01-01', '2026-07-01'] } }))
  expect(projected.actions[0].text).toBe('Introduced by Gustafson (R-055)')
  expect(projected.sponsor).toBe('Gustafson (R-055)')
  expect(projected.effectiveDates).toEqual(['2026-01-01', '2026-07-01'])
  expect(projected.revision).toMatch(/^[0-9a-f]{64}$/)
})
it('sanitizes stored source markup and rejects a corrupt checksum without truncating budget bills', () => {
  const plain = 'Text paragraph.\n\n'.repeat(150000).trim()
  const value = { label: 'Enrolled', date: '2025-04-23', plain, marked: plain, html: '<p onclick="bad()">A <ins>new</ins> <del>old</del> clause<script>bad()</script></p>', sha256: digest(plain) }
  const parsed = textVersion(value)
  expect(parsed.plain).toBe(plain)
  expect(parsed.html).toBe('<p>A <ins>new</ins> <del>old</del> clause</p>')
  expect(() => textVersion({ ...value, sha256: 'wrong' })).toThrow(/checksum/)
})
it('deduplicates repeated keys within and across submissions while retaining same-day repeated events', () => {
  const first = { date: '2025-04-23', text: 'Introduced.', stateNetKey: '2025-04-23|introduced' }
  const second = { ...first, stateNetKey: first.stateNetKey + '|2' }
  const added = newActions([first, first, second], [])
  expect(added).toHaveLength(2)
  expect(newActions([first, second], added)).toEqual([])
  expect(() => newActions([{ ...first, date: '2025-04-24' }], [])).toThrow(/agree/)
})
it('labels the subject hierarchy and permits only roots as primary choices, including cycles', () => {
  const subjects = [{ id: 1, name: 'TAX' }, { id: 2, name: 'Excise', parent: 1 }, { id: 3, name: 'Loop', parent: 3 }] as Subject[]
  expect(subjectCatalog(subjects)).toEqual([
    { id: 1, label: 'TAX', primaryEligible: true }, { id: 2, label: 'TAX › Excise', primaryEligible: false }, { id: 3, label: 'Loop', primaryEligible: false },
  ])
})
it('bounds request bodies and reports malformed JSON', async () => {
  await expect(readBillBody(new Request('https://site.example', { method: 'POST', body: '[]' }))).rejects.toThrow()
  await expect(readBillBody(new Request('https://site.example', { method: 'POST', body: '{' }))).rejects.toThrow(/JSON/)
  await expect(readBillBody(new Request('https://site.example', { method: 'POST', headers: { 'content-length': String(33 * 1024 * 1024) }, body: '{}' }))).rejects.toMatchObject({ status: 413 })
})
