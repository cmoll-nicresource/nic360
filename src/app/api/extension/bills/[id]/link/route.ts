import { billClipRoute } from '@/lib/billClipService'
export { extensionOptionsResponse as OPTIONS } from '@/lib/extensionCors'
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return billClipRoute(request, 'link', (await context.params).id)
}
