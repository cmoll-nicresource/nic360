import { getPayload } from 'payload'
import config from '@/payload.config'
import { authenticateClipper } from '@/lib/clipperAuth'
import { extensionCorsHeaders, extensionOptionsResponse } from '@/lib/extensionCors'
import { normalizeDoi } from '@/lib/research/doi'
import { clipPublishedDate } from '@/lib/extensionClip'
export const OPTIONS = extensionOptionsResponse
export async function POST(request: Request) {
  const headers = extensionCorsHeaders(request.headers.get('origin'))
  try {
    const payload = await getPayload({ config })
    if (!await authenticateClipper(payload, request, 'unified')) return Response.json({ error: 'Reconnect N360 Clipper.' }, { status: 401, headers })
    const raw = await request.text()
    if (raw.length > 4096) throw new Error('This DOI request is too large.')
    const input = JSON.parse(raw), doiLink = normalizeDoi(input?.doiLink)
    if (!doiLink || doiLink.length > 600) throw new Error('Enter a valid DOI first.')
    const doi = new URL(doiLink).pathname.slice(1)
    const response = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, { redirect: 'error', signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'Nicotine360-Clipper/1.1 (https://nicotine360.org)' } })
    if (!response.ok) throw new Error(response.status === 404 ? 'No Crossref record was found for this DOI.' : 'Crossref is unavailable. Try again later.')
    const reader = response.body?.getReader()
    if (!reader) throw new Error('No DOI response was received.')
    const chunks: Uint8Array[] = []; let size = 0
    try { for (;;) { const next = await reader.read(); if (next.done) break; size += next.value.length; if (size > 2_000_000) throw new Error('The DOI response is too large.'); chunks.push(next.value) } } finally { await reader.cancel() }
    const message = JSON.parse(Buffer.concat(chunks).toString('utf8')).message
    const parts = (message['published-online'] || message.published || message['published-print'])?.['date-parts']?.[0]
    let publishedDate = ''
    if (parts?.length === 3 && parts.every(Number.isInteger)) {
      try { publishedDate = clipPublishedDate(parts.map((n: number, i: number) => String(n).padStart(i ? 2 : 4, '0')).join('-'))?.slice(0,10) || '' } catch { /* Keep usable metadata when the supplied calendar date is invalid. */ }
    }
    const authors = Array.isArray(message.author) ? message.author.map((a: { given?: string; family?: string; name?: string }) => a.name || [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean).join('; ') : ''
    return Response.json({ metadata: { title: String(message.title?.[0] || '').slice(0,1000), authors: authors.slice(0,20000), publishedDate, doiLink, journal: String(message['container-title']?.[0] || '').slice(0,1000) }, source: `https://api.crossref.org/works/${encodeURIComponent(doi)}` }, { headers })
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : 'Could not retrieve DOI metadata.' }, { status: 400, headers }) }
}
