import { getPayload } from 'payload'
import config from '@/payload.config'
import { authenticateClipper } from '@/lib/clipperAuth'
import { CLIPPER_CLIENTS } from '@/config/extension'
import { extensionCorsHeaders, extensionOptionsResponse } from '@/lib/extensionCors'
export const OPTIONS = extensionOptionsResponse
export async function POST(request: Request) {
  const headers = extensionCorsHeaders(request.headers.get('origin'))
  const payload = await getPayload({ config })
  const user = await authenticateClipper(payload, request, 'unified')
  if (!user || user.collection !== 'staff') return Response.json({ error: 'Connect N360 Clipper with a staff account.' }, { status: 401, headers })
  return Response.json({ user: { id: user.id, name: user.name, role: user.role }, capabilities: CLIPPER_CLIENTS.find(c => c.kind === 'unified')!.capabilities }, { headers })
}
