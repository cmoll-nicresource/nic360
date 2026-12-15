import { createHash } from 'node:crypto'

export interface Trq {
  periodLabel: string
  quotaYear: string
  rows: { country: string; imported: number; quota: number }[]
  source?: { url: string; releaseDate: string; postedDate?: string; retrievedAt: string; sha256: string; quotaId: string; quotaPeriod: string; effectiveBegin: string; effectiveEnd: string; excluded: string[] }
}
export interface PdfText { text: string; x: number; y: number }
const DAY = 86400000
const iso = (date: Date) => date.toISOString().slice(0, 10)
const displayDate = (date: string) => new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))

/** Today's US Eastern calendar date, independent of server TZ. */
function easternToday(now: Date): string {
  const today = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/New_York' }).format(now)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new Error('Invalid CBP lookup date')
  return today
}
const addDays = (date: string, n: number) => iso(new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY))

/** Last calendar day of a report month, e.g. 2026-09-30. */
export const lastDayOfMonth = (yr: number, mo: number) => iso(new Date(Date.UTC(yr, mo, 0)))

/**
 * URL (posting) dates to try, newest first, for a release printed on or before `through`:
 * every calendar day from 13 days before `through` (Monday is usual, but holiday releases
 * move) to a week after it (CBP sometimes posts late), never past today in US Eastern.
 */
export function cbpSearchDates(through: string, now = new Date()): string[] {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(through) || addDays(through, 0) !== through) throw new Error('Invalid CBP lookup date')
  const today = easternToday(now)
  const newest = [addDays(through, MAX_POSTING_LAG_DAYS), today].sort()[0]
  const oldest = addDays([through, today].sort()[0], -13)
  const dates: string[] = []
  for (let d = newest; d >= oldest; d = addDays(d, -1)) dates.push(d)
  return dates
}

/** The last 14 US Eastern calendar dates, newest first. */
export const cbpCandidateDates = (now = new Date()): string[] => cbpSearchDates(easternToday(now), now)

const CBP_FILES = 'https://www.cbp.gov/sites/default/files'
/** Lists the current weekly report and the four before it, whatever their file names. */
export const CBP_LISTING_URL = 'https://www.cbp.gov/document/report/commodity-status-report'
const ABBR = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const pad = (n: number | string) => String(n).padStart(2, '0')
const validDate = (date: string) => {
  const t = Date.parse(`${date}T00:00:00Z`)
  return /^20\d{2}-\d{2}-\d{2}$/.test(date) && Number.isFinite(t) && iso(new Date(t)) === date
}

export function cbpReportUrl(date: string): string {
  if (!validDate(date)) throw new Error('Invalid CBP release date')
  return `${CBP_FILES}/${date.slice(0, 7)}/${date.slice(2, 4)}_${date.slice(5, 7)}${date.slice(8, 10)}_commodity_status_report.pdf`
}

/**
 * Every file name CBP has used for a weekly report posted on `date`: "26_1208_commodity_status_report.pdf"
 * and, in some weeks, "commodity_status_report_weekly_oct_26.pdf" or "…_weekly_dec_14_.pdf".
 */
export function cbpReportUrls(date: string): string[] {
  const primary = cbpReportUrl(date)
  const stem = `${CBP_FILES}/${date.slice(0, 7)}/commodity_status_report_weekly_${ABBR[Number(date.slice(5, 7)) - 1]}_${Number(date.slice(8, 10))}`
  return [primary, `${stem}.pdf`, `${stem}_.pdf`]
}

/** The posting date a CBP file name encodes, when it follows a known pattern. */
export function cbpPostedDate(url: string): string | undefined {
  const numeric = /\/\d{4}-\d{2}\/(\d{2})_(\d{2})(\d{2})_commodity_status_report(?:_\d+)?\.pdf$/i.exec(url)
  if (numeric) {
    const date = `20${numeric[1]}-${numeric[2]}-${numeric[3]}`
    return validDate(date) ? date : undefined
  }
  const named = /\/(\d{4})-(\d{2})\/commodity_status_report_weekly_([a-z]{3})_(\d{1,2})_?(?:_\d+)?\.pdf$/i.exec(url)
  if (!named) return undefined
  const mo = ABBR.indexOf(named[3].toLowerCase()) + 1
  if (!mo) return undefined
  // The folder is the upload month: a late-December report can sit in January's folder.
  const date = `${Number(named[1]) - (mo > Number(named[2]) ? 1 : 0)}-${pad(mo)}-${pad(named[4])}`
  return validDate(date) ? date : undefined
}

/** Weekly report PDF links on CBP's listing page, in page order. */
export function parseCbpListing(html: string): string[] {
  const links = [...html.matchAll(/href="(?:https:\/\/www\.cbp\.gov)?(\/sites\/default\/files\/\d{4}-\d{2}\/[^"?#]*commodity_status_report[^"?#]*\.pdf)"/gi)]
    .map(m => `https://www.cbp.gov${m[1]}`)
  return [...new Set(links)]
}

function sourceDate(value: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value)
  if (!m) throw new Error(`Invalid CBP quota date: ${value}`)
  const date = `${m[3]}-${m[1]}-${m[2]}`
  if (iso(new Date(`${date}T00:00:00Z`)) !== date) throw new Error('Invalid CBP quota date')
  return date
}

function measure(value: string, dashIsZero = false): number {
  if (value === '-' && dashIsZero) return 0
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value)) throw new Error(`Invalid CBP quantity: ${value}`)
  const n = Number(value.replaceAll(',', ''))
  if (!Number.isFinite(n) || n > Number.MAX_SAFE_INTEGER) throw new Error('CBP quantity outside supported range')
  return n
}

const EXPECTED = ['ARGENTINA', 'BRAZIL', 'CANADA', 'CHILE', 'GUATEMALA', 'ISRAEL', 'MALAWI', 'MEXICO', 'PHILIPPINES', 'THAILAND', 'UNITED KINGDOM', 'ZIMBABWE', 'EUROC', 'OTHR']
const EXCLUDED = ['CANADA', 'ISRAEL', 'MEXICO']

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** CBP may post a report a day or more after the date printed on it. */
const MAX_POSTING_LAG_DAYS = 7

/**
 * The report's own date, printed beside its title, e.g. "December 7, 2026". PDF text may split it
 * ("December 14," then "2026"), so each line near the title is joined before matching.
 */
export function reportDate(header: PdfText[]): string {
  const titles = header.filter(t => t.text === 'Commodity Status Report')
  if (titles.length !== 1) throw new Error('CBP report title not found')
  const near = header.filter(t => Math.abs(t.y - titles[0].y) < 40 && t !== titles[0])
  const lines: PdfText[][] = []
  for (const t of near) {
    const line = lines.find(l => Math.abs(l[0].y - t.y) < 1)
    if (line) line.push(t)
    else lines.push([t])
  }
  const found = new Set(lines.flatMap(line => {
    const text = line.sort((a, b) => a.x - b.x).map(t => t.text).join(' ').replace(/\s+/g, ' ').trim()
    const m = /^([A-Z][a-z]+) (\d{1,2}), (20\d{2})$/.exec(text)
    const month = m ? MONTHS.indexOf(m[1]) + 1 : 0
    if (!m || !month) return []
    const date = `${m[3]}-${String(month).padStart(2, '0')}-${m[2].padStart(2, '0')}`
    return validDate(date) ? [date] : []
  }))
  if (found.size !== 1) throw new Error(`CBP report date not found beside its title (${found.size} candidates)`)
  return [...found][0]
}

/** Each column's full heading, spaces removed, since CBP wraps headings differently from week to week. */
const COLUMNS = ['Quota/License ID Number', 'Quota/License Commodity Description', 'Quota/License Country Name', 'Quota/License Region Code',
  'Quota Period', 'Quota Region/Country Effective Begin Date', 'Quota Region/Country Effective End Date',
  'Quota Region/Country Minimum Access Quantity', 'Quota Region/Country Maximum Quantity', 'Quota/License UOM Code',
  'Quota/License Allocated Quantity', 'Quota Region/Country Percent Filled', 'Quota Region/Country Status Code',
  'Quota Region/Country Status Date'].map(c => c.replace(/\s+/g, ''))

/**
 * Column start positions. Every heading is left-aligned and ends on the same bottom line (the one with
 * "Number"); its earlier lines sit directly above at the same x. Stacking them top to bottom gives the
 * full heading regardless of where it wraps or the page's scale.
 */
function tableColumns(header: PdfText[]): number[] {
  const ids = header.filter(t => t.text === 'Quota/License ID')
  if (ids.length !== 1) throw new Error('CBP table header changed: Quota/License ID')
  const number = header.find(t => t.text === 'Number' && Math.abs(t.x - ids[0].x) < 1 && t.y < ids[0].y)
  if (!number) throw new Error('CBP table header changed: Number')
  // The heading block is a few lines tall; the report title sits well above it.
  const lineGap = ids[0].y - number.y
  const bottom = header.filter(t => Math.abs(t.y - number.y) < 1).sort((a, b) => a.x - b.x)
  const headings = bottom.map(b => header
    .filter(t => Math.abs(t.x - b.x) < 1 && t.y > b.y - 1 && t.y < b.y + lineGap * 6)
    .sort((a, c) => c.y - a.y).map(t => t.text).join('').replace(/\s+/g, ''))
  COLUMNS.forEach((expected, i) => {
    if (headings[i] !== expected) throw new Error(`CBP table header changed: expected "${expected}", found "${headings[i] ?? 'nothing'}"`)
  })
  if (headings.length !== COLUMNS.length) throw new Error(`CBP table header changed: ${headings.length} columns`)
  return bottom.map(t => t.x)
}

/**
 * Read columns by their PDF header positions, never by whitespace alone. `postedDate` is the date in the
 * report's file name, when it has one; the printed date must then fall up to a week before it.
 */
export function parseTobaccoRows(pages: PdfText[][], postedDate?: string): Omit<Trq, 'source'> & { releaseDate: string; quotaId: string; quotaPeriod: string; effectiveBegin: string; effectiveEnd: string; excluded: string[] } {
  const header = pages[0] ?? []
  const releaseDate = reportDate(header)
  const lag = postedDate === undefined ? 0 : (Date.parse(`${postedDate}T00:00:00Z`) - Date.parse(`${releaseDate}T00:00:00Z`)) / DAY
  if (!(lag >= 0 && lag <= MAX_POSTING_LAG_DAYS)) throw new Error(`CBP report dated ${releaseDate} does not fit its ${postedDate} posting (allowed: up to ${MAX_POSTING_LAG_DAYS} days earlier)`)
  const starts = tableColumns(header)
  const records: string[][] = []
  for (const page of pages) {
    for (const anchor of page.filter(t => t.x >= starts[0] - 1 && t.x < starts[1] - 1 && /^24[A-Z0-9]+$/.test(t.text))) {
      const line = page.filter(t => t.text.trim() && Math.abs(t.y - anchor.y) < 1).sort((a, b) => a.x - b.x)
      const cells = starts.map((x, i) => line.filter(t => t.x >= x - 1 && (i === starts.length - 1 || t.x < starts[i + 1] - 1)).map(t => t.text).join(' ').trim())
      if (cells[1] === 'Tobacco') records.push(cells)
    }
  }
  if (records.length !== EXPECTED.length) throw new Error(`Expected ${EXPECTED.length} CBP tobacco rows; found ${records.length}`)
  const seen = new Set<string>(), rows: Trq['rows'] = [], excluded: string[] = []
  const [, , , , quotaPeriod, rawBegin, rawEnd] = records[0]
  const quotaId = records[0][0], effectiveBegin = sourceDate(rawBegin), effectiveEnd = sourceDate(rawEnd)
  if (!/^\d{6}$/.test(quotaPeriod) || effectiveBegin > releaseDate || effectiveEnd < releaseDate) throw new Error('CBP quota period does not cover the release date')
  for (const r of records) {
    if (r[0] !== quotaId || r[4] !== quotaPeriod || r[5] !== rawBegin || r[6] !== rawEnd || r[9] !== 'KG') throw new Error('Inconsistent CBP tobacco quota IDs, periods or units')
    const key = r[2] === '-' ? r[3] : r[2]
    if (!EXPECTED.includes(key) || seen.has(key) || (r[2] !== '-' && r[3] !== '-')) throw new Error(`Unexpected or duplicate CBP tobacco country/region: ${key}`)
    seen.add(key)
    if (EXCLUDED.includes(key)) {
      if (r[12] !== 'EXCL' || r[8] !== '-' || r[10] !== '-') throw new Error(`CBP exclusion changed for ${key}`)
      excluded.push(key)
      continue
    }
    if (!['OPEN', 'FILL', 'POTF', 'BAND', 'CLOS'].includes(r[12])) throw new Error(`Unrecognized CBP tobacco status: ${r[12]}`)
    const quota = measure(r[8]), imported = measure(r[10], true)
    if (quota <= 0 || !/^\d+(?:\.\d+)?%$/.test(r[11]) || Math.abs(imported / quota * 100 - Number(r[11].slice(0, -1))) > 0.015) throw new Error(`CBP tobacco quota/percentage mismatch: ${key}`)
    const country = key === 'OTHR' ? 'Others' : key === 'EUROC' ? 'European Union (EUROC)' : key.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
    rows.push({ country, quota, imported })
  }
  return { periodLabel: `${displayDate(effectiveBegin)} through ${displayDate(releaseDate)} (CBP release date)`,
    quotaYear: `${effectiveBegin.slice(0, 4)}/${effectiveEnd.slice(0, 4)}`, rows, releaseDate, quotaId, quotaPeriod, effectiveBegin, effectiveEnd, excluded }
}

export async function parseCbpPdf(bytes: Uint8Array, postedDate?: string, url = postedDate && cbpReportUrl(postedDate)): Promise<Trq> {
  if (!url) throw new Error('CBP report source URL is required')
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, disableFontFace: true, stopAtErrors: true })
  try {
    const doc = await task.promise
    if (doc.numPages > 40) throw new Error('CBP report exceeds supported page count')
    const pages: PdfText[][] = []
    for (let i = 1; i <= doc.numPages; i++) {
      const content = await (await doc.getPage(i)).getTextContent()
      pages.push(content.items.flatMap(t => 'str' in t && t.str.trim() ? [{ text: t.str.trim(), x: t.transform[4], y: t.transform[5] }] : []))
    }
    const { releaseDate, quotaId, quotaPeriod, effectiveBegin, effectiveEnd, excluded, ...result } = parseTobaccoRows(pages, postedDate)
    return { ...result, source: { url, releaseDate, postedDate, retrievedAt: new Date().toISOString(), sha256: createHash('sha256').update(bytes).digest('hex'), quotaId, quotaPeriod, effectiveBegin, effectiveEnd, excluded } }
  } finally {
    await task.destroy()
  }
}

const MAX_BYTES = 5_000_000
async function readPdf(response: Response): Promise<Uint8Array> {
  if (Number(response.headers.get('content-length')) > MAX_BYTES) { await response.body?.cancel(); throw new Error('CBP PDF exceeds size limit') }
  const reader = response.body?.getReader()
  if (!reader) throw new Error('CBP PDF body is empty')
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BYTES) throw new Error('CBP PDF exceeds size limit')
      chunks.push(value)
    }
  } finally { await reader.cancel() }
  const data = Buffer.concat(chunks)
  if (data.subarray(0, 5).toString() !== '%PDF-') throw new Error('CBP response is not a PDF')
  return data
}

/**
 * The newest CBP release whose printed date is on or before `through`. A bounded date lookup
 * supports holiday shifts, late postings, month/year rollover and unpublished weeks.
 */
export async function fetchTrqThrough(through: string, now = new Date(), fetcher: typeof fetch = fetch, parse = parseCbpPdf): Promise<Trq> {
  const dates = cbpSearchDates(through, now)
  const deadline = Date.now() + 45000
  const get = async (url: string) => {
    const remaining = deadline - Date.now()
    if (remaining <= 0) throw new Error('CBP release lookup timed out')
    return fetcher(url, { cache: 'no-store', signal: AbortSignal.timeout(Math.min(5000, remaining)), redirect: 'error' })
  }
  const download = async (url: string): Promise<Uint8Array | null> => {
    const response = await get(url)
    if ([404, 410].includes(response.status)) { await response.body?.cancel(); return null }
    if (!response.ok) { await response.body?.cancel(); throw new Error(`CBP request failed (${response.status}) for ${url}`) }
    return readPdf(response)
  }
  // Posted inside the window but printed after `through`: that report belongs to a later week.
  const fits = (trq: Trq) => !trq.source || trq.source.releaseDate <= through
  const latestPosting = dates[0]

  // 1. CBP's listing page links its five newest reports, whatever their file names. It is a
  //    convenience: if it cannot be read, the known file-name patterns below still apply.
  let listed: string[] = []
  try {
    const response = await get(CBP_LISTING_URL)
    if (response.ok) listed = parseCbpListing(await response.text())
    else await response.body?.cancel()
  } catch { listed = [] }
  let best: Trq | undefined
  for (const url of listed) {
    const posted = cbpPostedDate(url)
    if (posted && posted > latestPosting) continue // certainly a later week; skip the download
    const bytes = await download(url)
    if (!bytes) continue
    const trq = await parse(bytes, posted, url)
    if (fits(trq) && (!best || trq.source!.releaseDate > best.source!.releaseDate)) best = trq
  }
  // The listing holds consecutive weeks, so a fitting report there is the newest that fits.
  if (best) return best

  // 2. Older weeks: try each known file name for every posting date, newest first.
  const tried = new Set(listed)
  for (const date of dates) {
    const urls = cbpReportUrls(date).filter(url => !tried.has(url))
    const results = await Promise.allSettled(urls.map(download))
    for (let j = 0; j < results.length; j++) {
      const result = results[j]
      // Do not silently substitute an older release when a newer request is blocked,
      // times out, or returns an invalid PDF. Report a reviewable source failure.
      if (result.status === 'rejected') throw result.reason
      if (!result.value) continue
      const trq = await parse(result.value, date, urls[j])
      if (fits(trq)) return trq
    }
  }
  throw new Error(`No CBP Commodity Status Report dated on or before ${through} found (checked CBP's listing page and postings ${dates.at(-1)} to ${dates[0]})`)
}

/** The weekly release that matches a report month: the last one printed on or before its final day. */
export const fetchTrqForMonth = (yr: number, mo: number, now = new Date(), fetcher: typeof fetch = fetch, parse = parseCbpPdf) =>
  fetchTrqThrough(lastDayOfMonth(yr, mo), now, fetcher, parse)

/** The newest release available today. */
export const fetchLatestTrq = (now = new Date(), fetcher: typeof fetch = fetch, parse = parseCbpPdf) =>
  fetchTrqThrough(easternToday(now), now, fetcher, parse)
