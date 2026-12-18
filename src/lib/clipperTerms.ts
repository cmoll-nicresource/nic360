import type { Payload, PayloadRequest } from 'payload'

export async function clipperTerms(payload: Payload, body: Record<string, unknown>, user: PayloadRequest['user'], req?: PayloadRequest) {
  const data: { locations?: number[]; primarySubject?: number | null; subjects?: number[]; sectors?: number[]; products?: number[] } = {}
  for (const [key, collection, field] of [['locationIds', 'locations', 'locations'], ['subjectIds', 'subjects', 'subjects'], ['sectorIds', 'sectors', 'sectors'], ['productIds', 'products', 'products']] as const) {
    if (!(key in body)) continue
    const value = body[key]
    if (!Array.isArray(value) || value.length > 100 || value.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new Error(`Choose valid ${collection}.`)
    const ids = [...new Set(value)] as number[]
    if (ids.length && (await payload.find({ collection, where: { id: { in: ids } }, limit: 100, depth: 0, user, req, overrideAccess: false })).docs.length !== ids.length) throw new Error(`One of the selected ${collection} no longer exists.`)
    data[field] = ids
  }
  if ('primarySubjectId' in body) {
    const id = body.primarySubjectId
    if (id == null || id === '') data.primarySubject = null
    else {
      if (!Number.isSafeInteger(id) || Number(id) <= 0) throw new Error('Choose a valid primary subject.')
      const found = await payload.find({ collection: 'subjects', where: { id: { equals: id } }, limit: 1, depth: 0, user, req, overrideAccess: false })
      if (!found.docs[0] || found.docs[0].parent) throw new Error('Choose a top-level primary subject.')
      data.primarySubject = Number(id)
    }
  }
  return data
}
