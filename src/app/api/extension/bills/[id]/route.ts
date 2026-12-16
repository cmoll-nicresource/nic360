import { billClipRoute } from '@/lib/billClipService'
export { extensionOptionsResponse as OPTIONS } from '@/lib/extensionCors'
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return billClipRoute(request, 'get', (await context.params).id)
}
export const POST = GET
