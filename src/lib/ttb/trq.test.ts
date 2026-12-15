import fs from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import layout from './fixtures/cbp-tobacco-layout.json'
import { CBP_LISTING_URL, cbpCandidateDates, cbpPostedDate, cbpReportUrl, cbpReportUrls, cbpSearchDates, parseCbpListing, fetchLatestTrq, fetchTrqForMonth, lastDayOfMonth, parseCbpPdf, parseTobaccoRows, type PdfText, type Trq } from './trq'
import { resolveReportInputs } from './reportInputs'

const date = '2026-10-13'
const now = new Date('2026-10-15T15:00:00Z')
const fixture = () => structuredClone(layout) as PdfText[][]
const raw = (day: string) => fs.readFileSync(`src/lib/ttb/fixtures/cbp-${day}.pdf`)
const expected: Trq = { periodLabel: 'Fixture', quotaYear: '2026/2027', rows: [{ country: 'Brazil', quota: 80200000, imported: 736386 }] }

describe('CBP tobacco extraction', () => {
  it.each([
    ['2026-10-05', 498786, 202400, 403991.44],
    ['2026-10-13', 736386, 625600, 491096.34],
  ] as const)('extracts the actual %s PDF with precise quantities and correct quota period', async (day, brazil, guatemala, eu) => {
    const result = await parseCbpPdf(raw(day), day)
    expect(result.rows).toHaveLength(11)
    expect(result.rows.find(r => r.country === 'Brazil')?.imported).toBe(brazil)
    expect(result.rows.find(r => r.country === 'Guatemala')?.imported).toBe(guatemala)
    expect(result.rows.find(r => r.country.includes('EUROC'))?.imported).toBe(eu)
    expect(result.rows.find(r => r.country === 'Others')?.imported).toBe(2523834.6)
    expect(result.rows.reduce((sum, r) => sum + r.quota, 0)).toBe(150700000)
    expect(result.rows.reduce((sum, r) => sum + r.imported, 0)).toBeCloseTo(day === '2026-10-13' ? 5434602.3 : 4686697.4, 2)
    expect(result.quotaYear).toBe('2026/2027')
    expect(result.periodLabel).toContain('September 13, 2026')
    expect(result.source?.releaseDate).toBe(day)
    expect(result.source?.excluded).toEqual(['CANADA', 'ISRAEL', 'MEXICO'])
    expect(result.source?.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(result.rows.find(r => r.country === 'Argentina')?.imported).toBe(0)
  })

  it('takes the release date from the PDF when CBP posts it a day late (December 7 report at a 26_1208 URL)', async () => {
    const result = await parseCbpPdf(raw('2026-12-08'), '2026-12-08')
    expect(result.source).toMatchObject({ releaseDate: '2026-12-07', postedDate: '2026-12-08', quotaPeriod: '202701', url: cbpReportUrl('2026-12-08') })
    expect(result.periodLabel).toBe('September 13, 2026 through December 7, 2026 (CBP release date)')
    expect(result.rows).toHaveLength(11)
    expect(result.rows.reduce((sum, r) => sum + r.quota, 0)).toBe(150700000)
    expect(result.rows.reduce((sum, r) => sum + r.imported, 0)).toBeCloseTo(15285326.12, 2)
    expect(result.rows.find(r => r.country === 'Brazil')?.imported).toBe(5706248)
  })

  it('reads the December 14 layout: smaller page, a wrapped "Effective Begin / Date" heading and a split printed date', async () => {
    const result = await parseCbpPdf(raw('2026-12-14'), '2026-12-14', 'https://www.cbp.gov/sites/default/files/2026-12/commodity_status_report_weekly_dec_14_.pdf')
    expect(result.source).toMatchObject({ releaseDate: '2026-12-14', quotaPeriod: '202701', effectiveBegin: '2026-09-13' })
    expect(result.rows).toHaveLength(11)
    expect(result.rows.find(r => r.country === 'Argentina')).toEqual({ country: 'Argentina', quota: 10750000, imported: 1501434 })
    expect(result.rows.reduce((sum, r) => sum + r.quota, 0)).toBe(150700000)
    expect(result.rows.reduce((sum, r) => sum + r.imported, 0)).toBeCloseTo(17012176.7, 2)
  })

  it('accepts a posting up to seven days after the printed date and rejects anything else', () => {
    expect(parseTobaccoRows(fixture(), '2026-10-13').releaseDate).toBe(date)
    expect(parseTobaccoRows(fixture(), '2026-10-20').releaseDate).toBe(date)
    expect(() => parseTobaccoRows(fixture(), '2026-10-21')).toThrow(/does not fit its 2026-10-21 posting/)
    expect(() => parseTobaccoRows(fixture(), '2026-10-12')).toThrow(/does not fit/)
  })

  it('rejects a missing, malformed or ambiguous printed report date', () => {
    const missing = fixture()
    missing[0] = missing[0].filter(t => t.text !== 'October 13, 2026')
    expect(() => parseTobaccoRows(missing, date)).toThrow(/date not found/)
    const malformed = fixture()
    malformed[0].find(t => t.text === 'October 13, 2026')!.text = 'October 32, 2026'
    expect(() => parseTobaccoRows(malformed, date)).toThrow(/date not found/)
    const ambiguous = fixture()
    const printed = ambiguous[0].find(t => t.text === 'October 13, 2026')!
    ambiguous[0].push({ ...printed, y: printed.y - 15, text: 'October 12, 2026' })
    expect(() => parseTobaccoRows(ambiguous, date)).toThrow(/2 candidates/)
  })

  function editRow(pages: PdfText[][], country: string, text: string, change: string) {
    const p = pages.find(p => p.some(t => t.text === country && t.x > 350 && t.x < 440))!
    const anchor = p.find(t => t.text === country && t.x > 350 && t.x < 440)!
    const cell = p.find(t => Math.abs(t.y - anchor.y) < 1 && t.text === text)!
    cell.text = change
  }

  it('ignores Tobacco under FTA IDs beginning 99 and non-Tobacco rows beginning 24', () => {
    const pages = fixture()
    expect(pages.flat().some(t => t.text.startsWith('991824'))).toBe(true)
    const p = pages[3]
    const anchor = p.find(t => t.text === 'ARGENTINA')!
    const extra = p.filter(t => Math.abs(t.y - anchor.y) < 1).map(t => ({ ...t, y: t.y + 10000, text: t.text === 'Tobacco' ? 'Other commodity' : t.text }))
    p.push(...extra)
    expect(parseTobaccoRows(pages, date).rows).toHaveLength(11)
  })

  it.each([
    ['KG', 'LB'], ['736386', 'bad'], ['0.92%', '92.00%'], ['09/13/2027', '09/13/2025'],
  ])('rejects changed units, quantities, percentages or dates: %s -> %s', (from, to) => {
    const pages = fixture()
    editRow(pages, 'BRAZIL', from, to)
    expect(() => parseTobaccoRows(pages, date)).toThrow()
  })

  it('rejects partial tables, duplicated countries and a report dated after its posting', () => {
    const pages = fixture()
    editRow(pages, 'BRAZIL', 'BRAZIL', 'ARGENTINA')
    expect(() => parseTobaccoRows(pages, date)).toThrow(/duplicate/)
    expect(() => parseTobaccoRows(fixture().slice(0, 3), date)).toThrow(/found 0/)
    expect(() => parseTobaccoRows(fixture(), '2026-10-05')).toThrow(/does not fit/)
  })

  it('rejects missing headers and changed exclusions', () => {
    const pages = fixture()
    pages[0] = pages[0].filter(t => t.text !== 'Allocated')
    expect(() => parseTobaccoRows(pages, date)).toThrow(/header changed/)
    const excluded = fixture()
    editRow(excluded, 'CANADA', 'EXCL', 'OPEN')
    expect(() => parseTobaccoRows(excluded, date)).toThrow(/exclusion changed/)
  })
})

describe('CBP release lookup', () => {
  const pdf = () => new Response('%PDF-fixture', { headers: { 'content-type': 'application/pdf' } })
  const missing = () => new Response('', { status: 404 })

  it('finds the Tuesday holiday release and tries dates newest first', async () => {
    const fetcher = vi.fn(async (input: string | URL | Request) => String(input).includes('26_1013_') ? pdf() : missing())
    const parse = vi.fn().mockResolvedValue(expected)
    expect(await fetchLatestTrq(now, fetcher, parse)).toBe(expected)
    expect(fetcher.mock.calls.map(([u]) => String(u))).toEqual([CBP_LISTING_URL, ...['2026-10-15', '2026-10-14', '2026-10-13'].flatMap(cbpReportUrls)])
    expect(parse.mock.calls[0][1]).toBe('2026-10-13')
  })

  it('falls back to the previous week if Monday and holiday Tuesday have not been posted', async () => {
    const fetcher = vi.fn(async (input: string | URL | Request) => String(input).includes('26_1005_') ? pdf() : missing())
    const parse = vi.fn().mockResolvedValue(expected)
    await fetchLatestTrq(new Date('2026-10-13T15:00:00Z'), fetcher, parse)
    expect(parse.mock.calls[0][1]).toBe('2026-10-05')
    expect(fetcher.mock.calls).toHaveLength(1 + 9 * 3) // listing page, then three file names a day
  })

  it('crosses month/year boundaries, uses Eastern dates and never requests a future day', () => {
    const dates = cbpCandidateDates(new Date('2027-01-01T02:00:00Z'))
    expect(dates[0]).toBe('2026-12-31')
    expect(dates).toHaveLength(14)
    expect(cbpReportUrl('2027-01-04')).toContain('/2027-01/27_0104_')
    expect(cbpReportUrl('2026-12-28')).toContain('/2026-12/26_1228_')
    expect(() => cbpReportUrl('2026-02-30')).toThrow()
  })

  it('fails visibly after a bounded 14-day search', async () => {
    const fetcher = vi.fn(async () => missing())
    await expect(fetchLatestTrq(now, fetcher)).rejects.toThrow("dated on or before 2026-10-15 found (checked CBP's listing page and postings 2026-10-02 to 2026-10-15)")
    expect(fetcher).toHaveBeenCalledTimes(1 + 14 * 3)
  })

  it.each([403, 500])('reports HTTP %s instead of silently selecting an older release', async status => {
    const parse = vi.fn()
    const fetcher = vi.fn(async (input: string | URL | Request) => String(input).includes('26_1015_') ? new Response('', { status }) : pdf())
    await expect(fetchLatestTrq(now, fetcher, parse)).rejects.toThrow(String(status))
    expect(parse).not.toHaveBeenCalled()
  })

  it('reports timeouts, HTML and oversized downloads as source failures', async () => {
    await expect(fetchLatestTrq(now, vi.fn().mockRejectedValue(new Error('Timed out')))).rejects.toThrow(/Timed out/)
    await expect(fetchLatestTrq(now, vi.fn(async () => new Response('<html>not a PDF</html>')))).rejects.toThrow(/not a PDF/)
    await expect(fetchLatestTrq(now, vi.fn(async () => new Response('%PDF-', { headers: { 'content-length': '6000000' } })))).rejects.toThrow(/size limit/)
  })

  it('does not hide a malformed newest PDF by falling back to an older one', async () => {
    const parse = vi.fn().mockRejectedValue(new Error('Changed tobacco headers'))
    await expect(fetchLatestTrq(now, vi.fn(async () => pdf()), parse)).rejects.toThrow(/Changed tobacco headers/)
    expect(parse).toHaveBeenCalledOnce()
  })

  it('keeps manual TRQ inputs and enriches the other source independently', async () => {
    const usTrade = { exports: { month: 1, prevMonth: 1, ytd: 1, prevYtd: 1 }, imports: { month: 2, prevMonth: 2, ytd: 2, prevYtd: 2 } }
    const usLoader = vi.fn().mockResolvedValue(usTrade), trqLoader = vi.fn().mockResolvedValue(expected)
    const result = await resolveReportInputs({ trq: expected }, 2026, 8, usLoader, trqLoader)
    expect(result.inputs.trq).toBe(expected)
    expect(result.inputs.usTrade).toBe(usTrade)
    expect(trqLoader).not.toHaveBeenCalled()
    const failure = await resolveReportInputs({ usTrade }, 2026, 8, usLoader, vi.fn().mockRejectedValue(new Error('Blocked')))
    expect(failure.inputs.usTrade).toBe(usTrade)
    expect(failure.inputs.trq).toBeUndefined()
    expect(failure.notes[0]).toMatch(/TRQ.*Blocked.*generation requires/)
    const success = await resolveReportInputs({ usTrade }, 2026, 8, usLoader, trqLoader)
    expect(success.inputs.trq).toBe(expected)
    expect(success.notes).toEqual([])
    expect(trqLoader).toHaveBeenCalledWith(2026, 8)
  })
})

describe('CBP release matching the report month', () => {
  const pdf = () => new Response('%PDF-fixture', { headers: { 'content-type': 'application/pdf' } })
  const missing = () => new Response('', { status: 404 })
  const generatedDec15 = new Date('2026-12-15T15:00:00Z')
  const F = 'https://www.cbp.gov/sites/default/files'
  /** Report file URL -> date printed on it; `listing` is what CBP's listing page links. */
  const cbp = (files: Record<string, string>, listing: string[] = []) => {
    const html = listing.map(u => `<a href="${u.replace('https://www.cbp.gov', '')}">Report</a>`).join('')
    const fetcher = vi.fn(async (input: string | URL | Request) =>
      String(input) === CBP_LISTING_URL ? new Response(`<html>${html}</html>`) : files[String(input)] ? pdf() : missing())
    const parse = vi.fn(async (_bytes: Uint8Array, posted?: string, url?: string): Promise<Trq> => ({ ...expected, source: {
      url: url!, releaseDate: files[url!], postedDate: posted, retrievedAt: '', sha256: '',
      quotaId: '', quotaPeriod: '', effectiveBegin: '', effectiveEnd: '', excluded: [],
    } }))
    return { fetcher, parse }
  }

  it('finds the month end, including leap years and December', () => {
    expect(lastDayOfMonth(2026, 9)).toBe('2026-09-30')
    expect(lastDayOfMonth(2028, 2)).toBe('2028-02-29')
    expect(lastDayOfMonth(2026, 12)).toBe('2026-12-31')
  })

  it('searches postings from a week after month end back 13 days before it', () => {
    const dates = cbpSearchDates('2026-09-30', generatedDec15)
    expect(dates[0]).toBe('2026-10-07')
    expect(dates.at(-1)).toBe('2026-09-17')
    expect(dates).toHaveLength(21)
  })

  it('never requests a posting later than today', () => {
    const dates = cbpSearchDates('2026-12-31', generatedDec15)
    expect(dates[0]).toBe('2026-12-15')
    expect(dates).toHaveLength(14)
  })

  it('knows both CBP file-name styles and the dates they encode', () => {
    expect(cbpReportUrls('2026-10-26')).toEqual([
      `${F}/2026-10/26_1026_commodity_status_report.pdf`,
      `${F}/2026-10/commodity_status_report_weekly_oct_26.pdf`,
      `${F}/2026-10/commodity_status_report_weekly_oct_26_.pdf`,
    ])
    expect(cbpPostedDate(`${F}/2026-12/commodity_status_report_weekly_dec_14_.pdf`)).toBe('2026-12-14')
    expect(cbpPostedDate(`${F}/2026-11/commodity_status_report_weekly_nov_2.pdf`)).toBe('2026-11-02')
    expect(cbpPostedDate(`${F}/2027-01/commodity_status_report_weekly_dec_28.pdf`)).toBe('2026-12-28')
    expect(cbpPostedDate(`${F}/2026-12/26_1208_commodity_status_report.pdf`)).toBe('2026-12-08')
    expect(cbpPostedDate(`${F}/2026-12/26_1208_commodity_status_report_0.pdf`)).toBe('2026-12-08')
    expect(cbpPostedDate(`${F}/2026-02/commodity_status_report_weekly_feb_30.pdf`)).toBeUndefined()
    expect(cbpPostedDate(`${F}/2026-12/something_else.pdf`)).toBeUndefined()
  })

  it("reads the report links on CBP's listing page", () => {
    const html = `<a href="/sites/default/files/2026-12/commodity_status_report_weekly_dec_14_.pdf">Dec 14</a>
      <a href="https://www.cbp.gov/sites/default/files/2026-12/26_1208_commodity_status_report.pdf">Dec 8</a>
      <a href="/sites/default/files/2026-02/tobacco_historical_fill_2022-2025_0.pdf">Other</a>
      <a href="/sites/default/files/2026-12/26_1208_commodity_status_report.pdf">again</a>`
    expect(parseCbpListing(html)).toEqual([
      `${F}/2026-12/commodity_status_report_weekly_dec_14_.pdf`, `${F}/2026-12/26_1208_commodity_status_report.pdf`,
    ])
  })

  it("takes the newest report from CBP's listing page even when its file name is irregular", async () => {
    const dec14 = `${F}/2026-12/commodity_status_report_weekly_dec_14_.pdf`, dec8 = `${F}/2026-12/26_1208_commodity_status_report.pdf`
    const { fetcher, parse } = cbp({ [dec14]: '2026-12-14', [dec8]: '2026-12-07' }, [dec14, dec8])
    const trq = await fetchLatestTrq(generatedDec15, fetcher, parse)
    expect(trq.source).toMatchObject({ url: dec14, releaseDate: '2026-12-14', postedDate: '2026-12-14' })
  })

  it('uses the last September report (Sept 28), skipping the October 5 report posted inside the window', async () => {
    const files = { [cbpReportUrl('2026-10-05')]: '2026-10-05', [cbpReportUrl('2026-09-28')]: '2026-09-28', [cbpReportUrl('2026-09-21')]: '2026-09-21' }
    const { fetcher, parse } = cbp(files, [`${F}/2026-12/26_1208_commodity_status_report.pdf`])
    const trq = await fetchTrqForMonth(2026, 9, generatedDec15, fetcher, parse)
    expect(trq.source?.releaseDate).toBe('2026-09-28')
    // The listing's December report is skipped without downloading: its name dates it after the window.
    expect(parse.mock.calls.map(c => c[1])).toEqual(['2026-10-05', '2026-09-28'])
  })

  it('finds late-October reports that only exist under the weekly_oct_26 file name', async () => {
    const files = { [`${F}/2026-11/commodity_status_report_weekly_nov_2.pdf`]: '2026-11-02', [`${F}/2026-10/commodity_status_report_weekly_oct_26.pdf`]: '2026-10-26' }
    const { fetcher, parse } = cbp(files)
    const trq = await fetchTrqForMonth(2026, 10, generatedDec15, fetcher, parse)
    expect(trq.source).toMatchObject({ releaseDate: '2026-10-26', postedDate: '2026-10-26' })
  })

  it('accepts a month-end report that CBP posted the following month', async () => {
    const { fetcher, parse } = cbp({ [cbpReportUrl('2026-10-06')]: '2026-10-05', [cbpReportUrl('2026-10-01')]: '2026-09-28' })
    const trq = await fetchTrqForMonth(2026, 9, generatedDec15, fetcher, parse)
    expect(trq.source).toMatchObject({ releaseDate: '2026-09-28', postedDate: '2026-10-01' })
  })

  it("still searches file names when CBP's listing page is unavailable", async () => {
    const { parse } = cbp({ [cbpReportUrl('2026-09-28')]: '2026-09-28' })
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      if (String(input) === CBP_LISTING_URL) throw new Error('listing timed out')
      return String(input) === cbpReportUrl('2026-09-28') ? pdf() : missing()
    })
    expect((await fetchTrqForMonth(2026, 9, generatedDec15, fetcher, parse)).source?.releaseDate).toBe('2026-09-28')
  })

  it('fails visibly when no report in the window is printed on or before month end', async () => {
    const { fetcher, parse } = cbp({ [cbpReportUrl('2026-10-05')]: '2026-10-05' })
    await expect(fetchTrqForMonth(2026, 9, generatedDec15, fetcher, parse)).rejects.toThrow('dated on or before 2026-09-30 found')
  })

  it('parses a real report found without a dated file name', async () => {
    const url = `${F}/2026-12/example.pdf`
    const trq = await parseCbpPdf(raw('2026-12-08'), undefined, url)
    expect(trq.source).toMatchObject({ url, releaseDate: '2026-12-07', postedDate: undefined })
  })
})
