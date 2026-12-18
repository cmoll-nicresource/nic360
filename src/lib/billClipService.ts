import { getPayload, type Payload, type PayloadRequest, type Where } from 'payload'
import config from '@/payload.config'
import type { Bill } from '@/payload-types'
import { authenticateClipper } from '@/lib/clipperAuth'
import { extensionCorsHeaders } from '@/lib/extensionCors'
import { inPayloadTransaction } from '@/lib/payloadTransaction'
import { lockBillWrites } from '@/lib/billWriteLock'
import * as clip from '@/lib/billClip'
import { clipperTerms } from '@/lib/clipperTerms'

type Operation = 'get' | 'create' | 'match' | 'subjects' | 'link' | 'actions' | 'versions'
type BillData = Partial<Omit<Bill, 'id' | 'createdAt' | 'updatedAt'>>

async function readBill(payload: Payload, billId: number, req?: PayloadRequest) {
  const result = await payload.find({ collection: 'bills', where: { id: { equals: billId } }, draft: true, depth: 0, limit: 1, overrideAccess: true, req })
  return result.docs[0] || clip.fail('That bill no longer exists.', 404)
}

/** Read lightweight candidates, including latest drafts, without loading full text. */
async function candidates(payload: Payload, stateNetId: string, req?: PayloadRequest, billNumber?: string) {
  const who = clip.identity(stateNetId)
  const or: Where[] = [{ stateNetId: { equals: stateNetId } }, { billNumber: { contains: who.number.replace(/^0+/, '') || '0' } },
    { 'billUrl.url': { contains: `/usa/legislation/${stateNetId}` } }, { actionUrl: { contains: `/usa/legislation/${stateNetId}` } }]
  if (billNumber) or.push({ billNumber: { equals: billNumber } })
  const result = await payload.find({ collection: 'bills', where: { or }, draft: true, depth: 0, pagination: false, limit: 0, overrideAccess: true, req,
    select: { billNumber: true, title: true, _status: true, stateNetId: true, checkedThrough: true, actions: true, billType: true, billDate: true, billUrl: true, actionUrl: true, locations: true } })
  return result.docs
}

async function validateTerms(payload: Payload, body: Record<string, unknown>, req: PayloadRequest) {
  const location = clip.id(body.locationId)
  const primary = body.primarySubjectId == null || body.primarySubjectId === '' ? null : clip.id(body.primarySubjectId)
  if (!Array.isArray(body.secondarySubjectIds) || body.secondarySubjectIds.length > 100) clip.fail('Choose up to 100 secondary subjects.')
  const secondary = [...new Set((body.secondarySubjectIds as unknown[]).map(clip.id))].filter(s => s !== primary)
  const locations = await payload.find({ collection: 'locations', where: { id: { equals: location } }, limit: 1, depth: 0, req })
  if (!locations.docs.length) clip.fail('The selected location no longer exists.')
  const ids = [...secondary, ...(primary ? [primary] : [])]
  if (ids.length) {
    const subjects = await payload.find({ collection: 'subjects', where: { id: { in: ids } }, limit: ids.length, depth: 0, req })
    if (subjects.docs.length !== ids.length) clip.fail('A selected subject no longer exists.')
    if (primary && subjects.docs.find(s => s.id === primary)?.parent) clip.fail('Choose a top-level primary subject.')
  }
  const extra = await clipperTerms(payload, Object.fromEntries(['productIds', 'sectorIds'].filter(key => key in body).map(key => [key, body[key]])), req.user, req)
  return { locations: [location], primarySubject: primary, subjects: secondary, ...extra }
}

function milestoneData(value: Record<string, unknown>, meta: clip.SourceData): BillData {
  const data: BillData = {}
  if ('introducedDate' in value) data.billDate = clip.date(value.introducedDate, 'Introduced date') || undefined
  if ('approvedDate' in value) data.approvalDate = clip.date(value.approvedDate, 'Approved date') || null
  if ('effectiveDates' in value) {
    meta.effectiveDates = clip.dates(value.effectiveDates)
    data.effectiveDate = meta.effectiveDates[0] || null
  }
  return data
}

async function write(payload: Payload, user: PayloadRequest['user'], op: Operation, body: Record<string, unknown>, billId?: number) {
  const stateNetId = clip.string(body.stateNetId, 'State Net identity', 100, true)
  const who = clip.identity(stateNetId), url = clip.sourceUrl(body.stateNetUrl, stateNetId)
  return inPayloadTransaction(payload, async req => {
    req.user = user
    req.context = {}
    await lockBillWrites(req)
    const found = await candidates(payload, stateNetId, req, op === 'create' ? clip.string(body.billNumber, 'Bill number', 100, true) : undefined)
    if (op === 'create') {
      const number = clip.string(body.billNumber, 'Bill number', 100, true)
      const linked = found.find(b => b.stateNetId === stateNetId)
      const sameNumber = found.filter(b => b.billNumber.toUpperCase() === number.toUpperCase())
      const matched = clip.matchBills(found, stateNetId).bill
      const duplicate = linked || (matched && found.find(b => b.id === matched.id))
      if (duplicate) return { duplicate: true, bill: clip.fullBill(await readBill(payload, duplicate.id, req)), editUrl: clip.editUrl(duplicate.id) }
      if (sameNumber.length) clip.fail('This bill number already exists. Open and link the existing record, or use a distinct session-specific number.', 409)
      const terms = await validateTerms(payload, body, req)
      const version = body.textVersion == null ? null : clip.textVersion(body.textVersion)
      const meta: clip.SourceData = { dismissedActionKeys: clip.keys(body.dismissedActionKeys || []), facts: {} }
      // Only accept documented source facts; never save arbitrary client fields.
      const facts = body.stateNet ? clip.object(body.stateNet) : {}
      meta.facts = Object.fromEntries(['citation', 'status', 'sessionCode', 'sponsor', 'lawNumber'].map(key => [key, clip.string(facts[key], key, 4000)]))
      if (Array.isArray(facts.topics) && facts.topics.length <= 1000)
        meta.facts.topics = facts.topics.map(topic => clip.string(topic, 'Topic', 1000))
      if (Array.isArray(facts.related) && facts.related.length <= 1000)
        meta.facts.related = facts.related.map(item => { const related = clip.object(item); return { id: clip.string(related.id, 'Related identity', 100), label: clip.string(related.label, 'Related bill', 1000) } })
      const milestone = milestoneData(body, meta)
      if (version) { const { plain: _plain, ...provenance } = version; meta.textVersion = provenance }
      const doc = await payload.create({ collection: 'bills', draft: true, user, req, overrideAccess: false, data: {
        ...terms, ...milestone,
        billType: /R$/.test(who.type) ? 'Resolution' : 'Bill', billNumber: number, title: clip.string(body.title, 'Title', 1000, true),
        abstract: clip.richText(clip.string(body.summary, 'Summary', 100000)),
        fullText: version ? clip.richText(version.plain) : undefined,
        carriedBy: clip.string(body.sponsor, 'Sponsor', 1000), governmentLevel: who.state === 'US' ? 'Federal' : 'State/Province',
        session: who.special ? `${who.sessionCode} (special session)` : `${who.sessionYear} Regular`,
        billUrl: { title: 'State Net', url }, actionUrl: url, lawNumber: clip.string(facts.lawNumber, 'Law number', 1000),
        statusText: clip.string(facts.status, 'Status', 1000), latestText: version?.label,
        actions: clip.newActions(body.actions || [], []), stateNetId, stateNet: meta,
        checkedThrough: clip.date(body.checkedThrough, 'Reviewed-through date') || null,
        ingestion: { source: 'extension', externalId: stateNetId, importedAt: new Date().toISOString() }, _status: 'draft',
      } })
      return { bill: clip.fullBill(doc), editUrl: clip.editUrl(doc.id) }
    }
    const bill = await readBill(payload, billId!, req)
    if (body.revision !== clip.revision(bill)) clip.fail('This bill changed after you opened it. Read it again before saving.', 409)
    if (bill.stateNetId && bill.stateNetId !== stateNetId) clip.fail('This bill is already linked to a different State Net session.', 409)
    if (found.some(b => b.id !== bill.id && b.stateNetId === stateNetId)) clip.fail('This State Net bill is already linked to another record.', 409)
    const meta = { ...clip.sourceData(bill) }, data: BillData = { stateNetId, _status: 'draft' }
    // Keep editorial URLs and all fields outside the requested workflow intact.
    if (!bill.billUrl?.url) data.billUrl = { title: 'State Net', url }
    if (!bill.actionUrl) data.actionUrl = url
    let added = 0
    if (op === 'actions') {
      const fresh = clip.newActions(body.actions || [], bill.actions || [])
      added = fresh.length
      data.actions = [...(bill.actions || []), ...fresh].sort((a, b) => a.date.localeCompare(b.date))
      meta.dismissedActionKeys = [...new Set([...(meta.dismissedActionKeys || []), ...clip.keys(body.dismissedActionKeys || [])])]
      const through = clip.date(body.checkedThrough, 'Reviewed-through date')
      data.checkedThrough = [clip.day(bill.checkedThrough), through].sort().at(-1) || null
      Object.assign(data, milestoneData(clip.object(body.milestones || {}), meta))
    } else if (op === 'versions') {
      const version = clip.textVersion(body.textVersion), { plain, ...provenance } = version
      data.fullText = clip.richText(plain)
      const title = clip.string(body.title, 'Title', 1000, true), summary = clip.string(body.summary, 'Summary', 100000)
      if (title !== bill.title) data.title = title
      if (summary !== clip.richTextPlain(bill.abstract)) data.abstract = clip.richText(summary)
      meta.textVersion = provenance
      meta.changeNote = clip.string(body.changeNote, 'Change note', 10000)
      data.latestText = version.label
    }
    data.stateNet = meta
    const doc = await payload.update({ collection: 'bills', id: bill.id, data, draft: true, user, req, overrideAccess: false })
    return { bill: clip.fullBill(doc), editUrl: clip.editUrl(doc.id), ...(op === 'actions' ? { added } : {}) }
  })
}

export async function billClipRoute(request: Request, op: Operation, rawId?: string) {
  const headers = extensionCorsHeaders(request.headers.get('origin'))
  try {
    const payload = await getPayload({ config })
    const user = await authenticateClipper(payload, request, 'bills')
    if (!user) return Response.json({ error: 'Connect the N360 Bill Clipper with a staff account.' }, { status: 401, headers })
    const billId = rawId === undefined ? undefined : clip.id(Number(rawId))
    if (op === 'get') return Response.json({ bill: clip.fullBill(await readBill(payload, billId!)) }, { headers })
    if (op === 'subjects') {
      const subjects = await payload.find({ collection: 'subjects', depth: 0, pagination: false, limit: 0, sort: 'name', user, overrideAccess: false })
      return Response.json({ subjects: clip.subjectCatalog(subjects.docs) }, { headers })
    }
    const body = await clip.readBillBody(request)
    if (op === 'match') {
      if (!Array.isArray(body.bills) || body.bills.length > 100) clip.fail('Match up to 100 bills at a time.')
      const results = []
      const locations = await payload.find({ collection: 'locations', pagination: false, limit: 0, depth: 0, select: { name: true, parent: true }, user, overrideAccess: false })
      for (const query of body.bills as unknown[]) {
        const stateNetId = clip.string(clip.object(query).stateNetId, 'State Net identity', 100, true)
        clip.identity(stateNetId) // derive identity from the key, never trust client parsing
        results.push(clip.matchBills(await candidates(payload, stateNetId), stateNetId, locations.docs))
      }
      return Response.json({ results }, { headers })
    }
    return Response.json(await write(payload, user, op, body, billId), { headers })
  } catch (error) {
    if (error instanceof clip.BillClipError) return Response.json({ error: error.message }, { status: error.status, headers })
    console.error('Bill clipper request failed', error)
    return Response.json({ error: 'Could not save or load this bill. Try again or open it in the staff workspace.' }, { status: 500, headers })
  }
}
