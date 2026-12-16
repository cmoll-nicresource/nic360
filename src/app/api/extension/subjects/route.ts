import { billClipRoute } from '@/lib/billClipService'
export { extensionOptionsResponse as OPTIONS } from '@/lib/extensionCors'
export const GET = (request: Request) => billClipRoute(request, 'subjects')
export const POST = GET
