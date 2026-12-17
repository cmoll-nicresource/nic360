import { getPayload } from 'payload'
import { NextResponse } from 'next/server'
import config from '@/payload.config'
import { staffHasRole } from '@/access/staffRoles'
import { authenticateClipper } from '@/lib/clipperAuth'
import { extensionCorsHeaders, extensionOptionsResponse } from '@/lib/extensionCors'
import { clipLocationCatalog } from '@/lib/extensionClip'
import type { Location } from '@/payload-types'
import { BILL_CLIPPER_ORIGIN, UNIFIED_CLIPPER_ORIGIN } from '@/config/extension'

export const OPTIONS = extensionOptionsResponse
// POST supports browser-extension reads with a Chrome-supplied Origin header.
export const POST = GET
export async function GET(request: Request) {
  const cors = extensionCorsHeaders(request.headers.get('origin'))
  const payload = await getPayload({ config: await config })
  const origin = request.headers.get('origin')
  const user = await authenticateClipper(payload, request, origin === UNIFIED_CLIPPER_ORIGIN ? 'unified' : origin === BILL_CLIPPER_ORIGIN ? 'bills' : 'news')
  if (!staffHasRole(user, 'editor'))
    return NextResponse.json({ error: 'Staff sign-in required.' }, { status: 401, headers: cors })
  const locations: Location[] = []
  let page = 1, more = true
  while (more) {
    const result = await payload.find({ collection: 'locations', depth: 0, limit: 500, page: page++, sort: 'name', user, overrideAccess: false })
    locations.push(...result.docs)
    more = result.hasNextPage
  }
  return NextResponse.json({ locations: clipLocationCatalog(locations) }, { headers: cors })
}
