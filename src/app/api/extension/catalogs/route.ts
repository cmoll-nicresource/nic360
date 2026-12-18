import { getPayload } from 'payload'
import config from '@/payload.config'
import { authenticateClipper } from '@/lib/clipperAuth'
import { extensionCorsHeaders, extensionOptionsResponse } from '@/lib/extensionCors'
import { clipLocationCatalog } from '@/lib/extensionClip'
import { subjectCatalog } from '@/lib/billClip'
export const OPTIONS = extensionOptionsResponse
export async function POST(request: Request) {
  const headers = extensionCorsHeaders(request.headers.get('origin'))
  try {
    const payload = await getPayload({ config })
    const user = await authenticateClipper(payload, request, 'catalogs')
    if (!user) return Response.json({ error: 'Connect N360 Clipper with a staff account.' }, { status: 401, headers })
    const [locations, subjects, journals, products, sectors] = await Promise.all([
      payload.find({ collection: 'locations', pagination: false, limit: 0, depth: 0, sort: 'name', user, overrideAccess: false }),
      payload.find({ collection: 'subjects', pagination: false, limit: 0, depth: 0, sort: 'name', user, overrideAccess: false }),
      payload.find({ collection: 'journals', pagination: false, limit: 0, depth: 0, sort: 'name', select: { name: true, homepage: true }, user, overrideAccess: false }),
      payload.find({ collection: 'products', pagination: false, limit: 0, depth: 0, sort: 'name', select: { name: true }, user, overrideAccess: false }),
      payload.find({ collection: 'sectors', pagination: false, limit: 0, depth: 0, sort: 'name', select: { name: true }, user, overrideAccess: false }),
    ])
    return Response.json({ locations: clipLocationCatalog(locations.docs), subjects: subjectCatalog(subjects.docs), journals: journals.docs, products: products.docs, sectors: sectors.docs }, { headers })
  } catch (error) {
    console.error('Extension catalogs failed', error)
    return Response.json({ error: 'Could not load editorial catalogs.' }, { status: 500, headers })
  }
}
