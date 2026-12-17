import { getPayload } from 'payload'
import config from '@/payload.config'
import { authenticateClipper } from '@/lib/clipperAuth'
import { extensionCorsHeaders, extensionOptionsResponse } from '@/lib/extensionCors'
export const OPTIONS = extensionOptionsResponse
export async function POST(request: Request) {
  const headers = extensionCorsHeaders(request.headers.get('origin'))
  try {
    const payload = await getPayload({ config })
    const user = await authenticateClipper(payload, request, 'recent')
    if (!user) return Response.json({ error: 'Connect N360 Clipper with a staff account.' }, { status: 401, headers })
    const common = { sort: '-updatedAt', depth: 0, limit: 20, draft: true, user, overrideAccess: false as const }
    const [news, research, bills] = await Promise.all([
      payload.find({ ...common, collection: 'articles', where: { 'ingestion.source': { equals: 'extension' } }, select: { title: true, updatedAt: true, _status: true } }),
      payload.find({ ...common, collection: 'research', where: { 'ingestion.source': { equals: 'extension' } }, select: { title: true, updatedAt: true, _status: true } }),
      payload.find({ ...common, collection: 'bills', where: { or: [{ stateNetId: { exists: true } }, { 'ingestion.source': { equals: 'extension' } }] }, select: { title: true, billNumber: true, updatedAt: true, _status: true } }),
    ])
    const map = (kind: string, collection: string, docs: { id: number; title: string; updatedAt: string; _status?: string | null }[]) => docs.map(d => ({ kind, id: d.id, title: d.title, updatedAt: d.updatedAt, status: d._status, editUrl: `/admin/collections/${collection}/${d.id}` }))
    const items = [...map('news', 'articles', news.docs), ...map('research', 'research', research.docs), ...map('bills', 'bills', bills.docs)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 20)
    return Response.json({ items }, { headers })
  } catch (error) {
    console.error('Extension recent items failed', error)
    return Response.json({ error: 'Could not load recent items.' }, { status: 500, headers })
  }
}
