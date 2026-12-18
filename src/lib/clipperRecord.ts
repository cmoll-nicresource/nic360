import { createHash } from 'node:crypto'
import type { Article, Research } from '@/payload-types'
import { richTextPlain } from './billClip'

export type ClipRecord = Article | Research
export const recordRevision = (doc: ClipRecord) => createHash('sha256').update(JSON.stringify(doc)).digest('hex')
export const termId = (value: unknown): number | null => typeof value === 'number' ? value : value && typeof value === 'object' && 'id' in value ? Number(value.id) : null
export const termIds = (value: unknown) => Array.isArray(value) ? value.map(termId).filter((id): id is number => id != null) : []
export function clipRecord(doc: ClipRecord, kind: 'news' | 'research') {
  const common = { id: doc.id, kind, title: doc.title, status: doc._status, updatedAt: doc.updatedAt, revision: recordRevision(doc), sourceUrl: doc.sourceUrl, editUrl: `/admin/collections/${kind === 'news' ? 'articles' : 'research'}/${doc.id}` }
  if (kind === 'news') {
    const a = doc as Article
    return { ...common, values: { title: a.title, sourceDate: a.sourceDate?.slice(0, 10) || '', excerptText: richTextPlain(a.excerpt), imageUrl: a.socialPreview?.imageUrl || '', locationIds: termIds(a.locations), primarySubjectId: termId(a.primarySubject) || '', subjectIds: termIds(a.subjects), productIds: termIds(a.products), sectorIds: termIds(a.sectors) } }
  }
  const r = doc as Research
  return { ...common, values: { title: r.title, authors: r.authors || '', publishedDate: r.publishedDate?.slice(0, 10) || '', doiLink: r.doiLink || '', body: richTextPlain(r.body), journalId: termId(r.journal) || '' } }
}
