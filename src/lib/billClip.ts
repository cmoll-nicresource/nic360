import { createHash } from 'node:crypto'
import sanitizeHtml from 'sanitize-html'
import type { Bill, Subject, Location } from '@/payload-types'
import { lexicalFromParagraphs } from '@/lib/lexical'
import { compareNumber, JURISDICTIONS, parseShortNumber, stateNetIdFromUrl } from '../../clipper-ext/features/bills/lib/billId.js'

export class BillClipError extends Error {
  constructor(message: string, public status = 400) { super(message) }
}
export const fail = (message: string, status = 400): never => { throw new BillClipError(message, status) }
export const digest = (value: string) => createHash('sha256').update(value).digest('hex')
export type Identity = { state: string; sessionCode: string; sessionYear: number; special: boolean; type: string; number: string }
export type TextVersion = { label: string; date: string; plain: string; marked: string; html: string; sha256: string }
export type SourceData = {
  checkedThrough?: string; dismissedActionKeys?: string[]; effectiveDates?: string[]
  textVersion?: Omit<TextVersion, 'plain'>; changeNote?: string; facts?: Record<string, unknown>
}
export type BillBriefSource = Pick<Bill, 'id' | 'billNumber' | 'title' | '_status' | 'stateNetId' | 'checkedThrough' | 'actions'> & Partial<Pick<Bill, 'billType' | 'billDate' | 'billUrl' | 'actionUrl' | 'locations'>>
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('Invalid bill data.')
  return value as Record<string, unknown>
}
export function string(value: unknown, label: string, max = 1000, required = false): string {
  if (value == null || value === '') { if (required) fail(`${label} is required.`); return '' }
  if (typeof value !== 'string' || value.length > max) return fail(`${label} is invalid or too long.`)
  const result = value.trim()
  if (required && !result) fail(`${label} is required.`)
  return result
}
export function date(value: unknown, label = 'Date'): string {
  const result = string(value, label, 10)
  if (result && (!/^\d{4}-\d{2}-\d{2}$/.test(result) || !Number.isFinite(Date.parse(result)) || new Date(result).toISOString().slice(0, 10) !== result))
    fail(`${label} must be a real YYYY-MM-DD date.`)
  return result
}
export const day = (value?: string | null) => value?.slice(0, 10) || ''
export function dates(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 100) return fail('Choose up to 100 effective dates.')
  return [...new Set(value.map(item => date(item, 'Effective date') || fail('Effective date is required.')))].sort()
}
export function id(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) return fail('Choose an existing location or subject.')
  return value
}
export function keys(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 10000) return fail('Invalid skipped actions.')
  return [...new Set(value.map(item => string(item, 'Action key', 20000, true)))]
}
export function identity(value: unknown): Identity {
  const match = /^([A-Z]{2})\/((?:19|20)\d{5})\/([A-Z]{1,4})\/(\d+[A-Z]?)$/.exec(string(value, 'State Net identity', 100, true))
  if (!match || !(match[1] in JURISDICTIONS)) return fail('Invalid State Net identity.')
  return { state: match[1], sessionCode: match[2], sessionYear: Number(match[2].slice(0, 4)), special: !match[2].endsWith('000'), type: match[3], number: match[4] }
}
export function sourceUrl(value: unknown, stateNetId: string): string {
  const raw = string(value, 'State Net URL', 4096, true)
  try {
    const url = new URL(raw)
    if (url.origin === 'https://sn.lexisnexis.com' && !url.username && !url.password &&
        (url.pathname === `/usa/legislation/${stateNetId}` || url.pathname.startsWith(`/usa/legislation/${stateNetId}/`)))
      return `${url.origin}/usa/legislation/${stateNetId}/overview`
  } catch { /* rejected below */ }
  return fail('The State Net URL must identify this bill.')
}

/** Block boundaries matter for comparisons. Preserve paragraphs, line breaks,
 * lists and table cells instead of flattening every text leaf with spaces. */
export function richTextPlain(value: unknown): string {
  type Node = { type?: string; text?: string; children?: Node[] }
  const walk = (node: Node): string => {
    if (typeof node.text === 'string') return node.text
    if (node.type === 'linebreak') return '\n'
    const separator = node.type === 'root' || node.type === 'list' ? '\n\n' : node.type === 'table' ? '\n' : node.type === 'tablerow' ? ' | ' : ''
    return (node.children || []).map(walk).join(separator)
  }
  return walk((value as { root?: Node } | null)?.root || {}).trim()
}
export const richText = (plain: string) => lexicalFromParagraphs(plain.split(/\n\s*\n/))
export function textVersion(value: unknown): TextVersion {
  const v = object(value)
  // Do not trim plain: hashes and comparisons must use the exact same text.
  if (typeof v.plain !== 'string' || v.plain.length > 6_000_000) return fail('Bill text is invalid or exceeds 6 million characters.')
  const sha256 = digest(v.plain)
  if (v.sha256 !== sha256) fail('Bill text checksum does not match. Read the bill again.')
  return { label: string(v.label, 'Text version', 1000, true), date: date(v.date, 'Text version date'), plain: v.plain,
    marked: string(v.marked, 'Marked text', 6_000_000),
    html: sanitizeHtml(string(v.html, 'Text HTML', 12_000_000), { allowedTags: ['p', 'ins', 'del'], allowedAttributes: {} }), sha256 }
}
export function sourceData(bill: Bill): SourceData { return (bill.stateNet || {}) as SourceData }
export const revision = (bill: Bill) => digest(JSON.stringify(bill))
const relationId = (value: number | { id: number } | null | undefined) => typeof value === 'object' ? value?.id : value
export const editUrl = (id: number) => `${process.env.SITE_URL || 'https://beta.nicotine360.org'}/admin/collections/bills/${id}`
export function brief(bill: BillBriefSource) {
  return { id: bill.id, billNumber: bill.billNumber, title: bill.title, status: bill._status || 'draft', editUrl: editUrl(bill.id), stateNetId: bill.stateNetId || null,
    checkedThrough: day(bill.checkedThrough), lastActionDate: (bill.actions || []).map(a => day(a.date)).sort().at(-1) || '' }
}
export function fullBill(bill: Bill) {
  const meta = sourceData(bill), plain = richTextPlain(bill.fullText), version = meta.textVersion
  const effective = day(bill.effectiveDate)
  const effectiveDates = meta.effectiveDates?.[0] === effective ? meta.effectiveDates : effective ? [effective] : []
  return { ...brief(bill), revision: revision(bill), locationId: relationId(bill.locations?.[0]) || null,
    sponsor: bill.carriedBy || '', title: bill.title, summary: richTextPlain(bill.abstract), primarySubjectId: relationId(bill.primarySubject) || null,
    secondarySubjectIds: (bill.subjects || []).map(relationId), introducedDate: day(bill.billDate), approvedDate: day(bill.approvalDate), effectiveDates,
    actions: (bill.actions || []).map(a => ({ id: a.id, date: day(a.date), text: [a.action, a.actor].filter(Boolean).join(' '), stateNetKey: a.stateNetKey || null })),
    dismissedActionKeys: meta.dismissedActionKeys || [],
    textVersion: plain ? { label: version?.sha256 === digest(plain) ? version.label : 'Nicotine360 copy', date: version?.sha256 === digest(plain) ? version.date : '', plain } : null }
}
export function matchBills(bills: BillBriefSource[], stateNetId: string, locations: Pick<Location, 'id' | 'name' | 'parent'>[] = []) {
  const who = identity(stateNetId)
  const linked = bills.filter(b => b.stateNetId === stateNetId)
  const sourceIds = (b: BillBriefSource) => [...new Set([stateNetIdFromUrl(b.billUrl?.url), stateNetIdFromUrl(b.actionUrl)].filter((v): v is string => !!v))]
  const unlinked = bills.filter(b => !b.stateNetId && b.billType !== 'Regulation')
  const sourced = unlinked.filter(b => { const ids = sourceIds(b); return ids.length === 1 && ids[0] === stateNetId })
  // A stored URL outranks a printed number. Conflicting source URLs, special
  // sessions, duplicate records and century ambiguity require a decision.
  const centuryAgrees = (b: BillBriefSource) => !b.billDate || Math.abs(Number(b.billDate.slice(0, 4)) - who.sessionYear) < 50
  const exact = who.special ? [] : unlinked.filter(b => !sourceIds(b).length && centuryAgrees(b) && compareNumber(b.billNumber, who) === 'exact')
  const strongest = linked.length ? linked : sourced.length ? sourced : exact
  const selected = strongest.length === 1 ? strongest[0] : null
  const byId = new Map(locations.map(l => [l.id, l]))
  const country = locations.find(l => l.name === 'United States' || l.name === 'United States of America')
  const states = new Map(locations.filter(l => relationId(l.parent) === country?.id).map(l => [l.id, Object.entries(JURISDICTIONS).find(([, name]) => name === l.name)?.[0]]))
  if (country) states.set(country.id, 'US')
  const locationState = (id: number | null | undefined) => {
    const seen = new Set<number>()
    while (id && !seen.has(id)) {
      seen.add(id)
      const state = states.get(id)
      if (state) return state
      id = relationId(byId.get(id)?.parent)
    }
    return undefined
  }
  const candidateReason = (b: BillBriefSource): string | null => {
    if (b.stateNetId) return b.stateNetId === stateNetId ? 'Multiple records share this State Net identity.' : null
    if (b.billType === 'Regulation') return null
    const ids = sourceIds(b)
    if (ids.length) return ids.includes(stateNetId) ? ids.length > 1 ? 'Conflicting State Net source links; verify the correct bill.' : 'Multiple records share this State Net source URL.' : null
    if (!centuryAgrees(b)) return null
    if (compareNumber(b.billNumber, who)) return 'Similar printed bill number; verify the session and jurisdiction.'
    const short = parseShortNumber(b.billNumber), expected = parseShortNumber(`${who.type}.${who.number}`)
    if (!short || !expected || short.type !== expected.type || short.number !== expected.number) return null
    const year = Number(b.billDate?.slice(0, 4))
    if (!year || year < who.sessionYear - 1 || year > who.sessionYear + 2) return null
    const known = (b.locations || []).map(relationId).map(locationState).filter(Boolean)
    const specific = known.filter(state => state !== 'US')
    if (specific.length && !specific.includes(who.state)) return null
    // Explicit foreign locations must not be suggested as US legislation.
    if ((b.locations || []).length && !known.length && (b.locations || []).every(l => byId.has(relationId(l)!))) return null
    return `Same short number; state/session need confirmation. Site bill date: ${day(b.billDate)}.`
  }
  const candidates = selected ? [] : bills.flatMap(b => { const reason = candidateReason(b); return reason ? [{ ...brief(b), matchReason: reason }] : [] })
  return { stateNetId, bill: selected ? brief(selected) : null, candidates }
}
export function subjectCatalog(subjects: Subject[]) {
  const byId = new Map(subjects.map(s => [s.id, s]))
  return subjects.map(subject => {
    const names = [subject.name], seen = new Set([subject.id])
    let parent = relationId(subject.parent)
    while (parent && !seen.has(parent)) {
      seen.add(parent)
      const ancestor = byId.get(parent)
      if (!ancestor) break
      names.unshift(ancestor.name); parent = relationId(ancestor.parent)
    }
    return { id: subject.id, label: names.join(' › '), primaryEligible: !subject.parent }
  })
}
export function newActions(value: unknown, existing: NonNullable<Bill['actions']>) {
  if (!Array.isArray(value) || value.length > 10000) return fail('Invalid bill actions.')
  const seen = new Set(existing.map(a => a.stateNetKey).filter(Boolean))
  const fresh: NonNullable<Bill['actions']> = []
  for (const item of value) {
    const row = object(item), stateNetKey = string(row.stateNetKey, 'Action key', 20000, true)
    const actionDate = date(row.date, 'Action date') || fail('Action date is required.')
    const action = string(row.text, 'Action wording', 20000, true)
    if (!stateNetKey.startsWith(`${actionDate}|`)) fail('Action key and date do not agree.')
    if (seen.has(stateNetKey)) continue
    seen.add(stateNetKey)
    fresh.push({ date: actionDate, action, stateNetKey })
  }
  return fresh
}

/** Bounded streaming read; App Router route handlers have no Pages bodyParser limit. */
export async function readBillBody(request: Request): Promise<Record<string, unknown>> {
  const max = 32 * 1024 * 1024
  if (Number(request.headers.get('content-length')) > max) return fail('This bill exceeds the 32 MB request limit.', 413)
  const reader = request.body?.getReader()
  if (!reader) return fail('Bill data is required.')
  const decoder = new TextDecoder(), chunks: string[] = []
  let bytes = 0
  try {
    for (;;) {
      const next = await reader.read()
      if (next.done) break
      bytes += next.value.byteLength
      if (bytes > max) { await reader.cancel(); return fail('This bill exceeds the 32 MB request limit.', 413) }
      chunks.push(decoder.decode(next.value, { stream: true }))
    }
    chunks.push(decoder.decode())
    return object(JSON.parse(chunks.join('')))
  } catch (error) {
    if (error instanceof BillClipError) throw error
    return fail('Invalid JSON bill data.')
  } finally { reader.releaseLock() }
}
