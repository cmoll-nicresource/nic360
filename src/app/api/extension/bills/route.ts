import { billClipRoute } from '@/lib/billClipService'
export { extensionOptionsResponse as OPTIONS } from '@/lib/extensionCors'
export const POST = (request: Request) => billClipRoute(request, 'create')
