import { getPayload, type Where } from 'payload'
import config from '@/payload.config'
import { authenticateClipper } from '@/lib/clipperAuth'
import { extensionCorsHeaders, extensionOptionsResponse } from '@/lib/extensionCors'
import { clipHttpUrl, clipPublishedDate } from '@/lib/extensionClip'
import { clipRecord, recordRevision } from '@/lib/clipperRecord'
import { clipperTerms } from '@/lib/clipperTerms'
import { richTextPlain } from '@/lib/billClip'
import { lexicalFromParagraphs } from '@/lib/lexical'
import { normalizeDoi } from '@/lib/research/doi'
import { inPayloadTransaction } from '@/lib/payloadTransaction'
import { lockClipperRecords } from '@/lib/clipperWriteLock'

export const OPTIONS = extensionOptionsResponse
const fail = (message: string, status = 400): never => { throw Object.assign(new Error(message), { status }) }
function text(value: unknown, max: number, required = false): string {
  if (typeof value !== 'string' || value.length > max || required && !value.trim()) return fail('A field is missing, invalid or too long.')
  return value.trim()
}
export async function POST(request: Request) {
  const headers = extensionCorsHeaders(request.headers.get('origin'))
  try {
    const payload = await getPayload({ config })
    const user = await authenticateClipper(payload, request, 'unified')
    if (!user) return Response.json({ error: 'Reconnect N360 Clipper to use this workflow.' }, { status: 401, headers })
    const raw = await request.text()
    if (raw.length > 1_000_000) fail('This request is too large.')
    const input = JSON.parse(raw)
    if (!input || typeof input !== 'object' || !['news', 'research'].includes(input.kind)) fail('Choose News or Research.')
    const kind = input.kind as 'news' | 'research', collection = kind === 'news' ? 'articles' : 'research'
    if (input.op === 'match' || input.op === 'search') {
      const or: Where[] = []
      if (input.op === 'match') {
        const url = clipHttpUrl(input.sourceUrl)
        if (url) or.push({ sourceUrl: { equals: url } }, { sourceUrl: { equals: String(input.sourceUrl).trim() } })
        if (kind === 'research') {
          const doi = normalizeDoi(input.doiLink)
          if (doi) or.push({ doiKey: { equals: doi.toLowerCase() } })
        }
      } else {
        const q = text(input.query, 200, true)
        if (q.length < 3) fail('Enter at least three characters.')
        or.push({ title: { contains: q } }, { sourceUrl: { contains: q } })
      }
      const docs = or.length ? (await payload.find({ collection, where: { or }, draft: true, depth: 0, limit: 20, sort: '-updatedAt', user, overrideAccess: false, select: { title: true, sourceUrl: true, updatedAt: true, _status: true } })).docs : []
      return Response.json({ records: docs.map(d => ({ id: d.id, title: d.title, status: d._status, updatedAt: d.updatedAt, sourceUrl: d.sourceUrl, editUrl: `/admin/collections/${collection}/${d.id}` })) }, { headers })
    }
    if (!['read', 'update'].includes(input.op) || !Number.isSafeInteger(input.id) || input.id <= 0) fail('Choose an existing record.')
    if (input.op === 'read') {
      const doc = (await payload.find({ collection, where: { id: { equals: input.id } }, draft: true, depth: 0, limit: 1, user, overrideAccess: false })).docs[0]
      if (!doc) fail('That record is no longer available.', 404)
      return Response.json({ record: clipRecord(doc, kind) }, { headers })
    }
    const record = await inPayloadTransaction(payload, async req => {
      req.user = user; req.context = {}
      await lockClipperRecords(req)
      const doc = (await payload.find({ collection, where: { id: { equals: input.id } }, draft: true, depth: 0, limit: 1, user, req, overrideAccess: false })).docs[0]
      if (!doc) fail('That record is no longer available.', 404)
      if (input.revision !== recordRevision(doc)) fail('This item changed since you reviewed it. Load it again before saving. Your local wording is kept.', 409)
      const values = input.values
      const allowed = kind === 'news' ? ['title', 'sourceDate', 'excerptText', 'imageUrl', 'locationIds', 'primarySubjectId', 'subjectIds', 'productIds', 'sectorIds'] : ['title', 'authors', 'publishedDate', 'doiLink', 'body', 'journalId']
      if (!values || typeof values !== 'object' || !Array.isArray(input.fields) || !input.fields.length || input.fields.some((f: unknown) => typeof f !== 'string' || !allowed.includes(f))) fail('Choose the fields to update.')
      const picked = new Set<string>(input.fields), data: Record<string, unknown> = {}
      if (picked.has('title')) data.title = text(values.title, 1000, true)
      if (kind === 'news') {
        if (picked.has('sourceDate')) data.sourceDate = clipPublishedDate(values.sourceDate) || null
        if (picked.has('excerptText')) { const value = text(values.excerptText, 10000); if (value !== richTextPlain('excerpt' in doc ? doc.excerpt : null)) data.excerpt = lexicalFromParagraphs(value.split(/\n\s*\n/)) }
        if (picked.has('imageUrl')) {
          const value = text(values.imageUrl, 4096), imageUrl = clipHttpUrl(value, true)
          if (value && !imageUrl) fail('The image must have a valid HTTPS URL.')
          data.socialPreview = { ...('socialPreview' in doc ? doc.socialPreview : {}), imageUrl: imageUrl || null }
        }
        Object.assign(data, await clipperTerms(payload, Object.fromEntries([...picked].filter(f => f.endsWith('Ids') || f === 'primarySubjectId').map(f => [f, values[f]])), user, req))
      } else {
        if (picked.has('authors')) data.authors = text(values.authors, 20000)
        if (picked.has('publishedDate')) data.publishedDate = clipPublishedDate(values.publishedDate) || null
        if (picked.has('doiLink')) data.doiLink = normalizeDoi(values.doiLink) || null
        if (picked.has('body')) { const value = text(values.body, 300000); if (value !== richTextPlain('body' in doc ? doc.body : null)) data.body = lexicalFromParagraphs(value.split(/\n\s*\n/)) }
        if (picked.has('journalId')) {
          const journal = Number(values.journalId)
          if (values.journalId === '' || values.journalId == null) data.journal = null
          else {
            if (!Number.isSafeInteger(journal) || journal <= 0 || !(await payload.find({ collection: 'journals', where: { id: { equals: journal } }, depth: 0, limit: 1, user, req, overrideAccess: false })).docs.length) fail('Choose an existing journal.')
            data.journal = journal
          }
        }
      }
      const updated = await payload.update({ collection, id: doc.id, data, draft: true, depth: 0, user, req, overrideAccess: false })
      return clipRecord(updated, kind)
    })
    return Response.json({ record, id: record.id, editUrl: record.editUrl }, { headers })
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Could not process this record.' }, { status: error && typeof error === 'object' && 'status' in error ? Number(error.status) : 400, headers })
  }
}
