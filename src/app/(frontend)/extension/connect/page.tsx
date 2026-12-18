import { CLIPPER_CLIENTS } from '@/config/extension'
import Link from 'next/link'
import type { Metadata } from 'next'
import { frontendContext } from '@/lib/frontendContext'
import { validConnectRequest } from '@/lib/clipperAuth'
import { ConnectApproval } from './ConnectApproval'

export const metadata: Metadata = { title: 'Connect browser clipper | Nicotine360', robots: { index: false, follow: false }, referrer: 'no-referrer' }
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const input = await searchParams
  const client = CLIPPER_CLIENTS.find(client => client.redirect === input.redirect_uri)
  const clipperName = client?.name ?? 'browser clipper'
  const { user, isStaff } = await frontendContext()
  return <section aria-label={`Connect ${clipperName}`} className="card" style={{ maxWidth: 600, margin: '64px auto', padding: 32 }}>
    <p>Nicotine360 · Staff tools</p><h1>Connect {clipperName}</h1>
    {!validConnectRequest(input) ? <p>This connection request is invalid. Open the clipper options and try again.</p>
      : !isStaff ? <><p>Sign in with your Nicotine360 staff account to connect this browser.</p>
        <Link href={'/admin/login?redirect=' + encodeURIComponent('/extension/connect?' + new URLSearchParams(input).toString())}>Sign in to Nicotine360</Link></>
      : <><p>Connect as <strong>{user?.collection === 'staff' ? user.name : ''}</strong>.</p>
        <p>{client?.kind === 'unified' ? 'This browser can create draft news and research, match and read legislation, save draft bill text and timeline updates, and read editorial catalogs and recent items. Review and publish all changes in the staff workspace.' : client?.kind === 'bills' ? 'This browser can match and read legislation, read locations and subjects, and save draft bills, text and timeline updates. Review and publish changes in the staff workspace.' : client?.kind === 'research' ? 'This browser can read the journal catalog and create draft research articles. Review and publish research in the staff workspace.' : 'This browser can create draft news excerpts, read the location list, and view recent clips. Review and publish excerpts in the staff workspace.'}</p>
        {client?.kind === 'unified' && <p>This connection also lets you search and read existing news and research, review field changes, update their drafts, and look up DOI metadata. Changes to published items remain drafts until staff publish them.</p>}
        <p>The connection lasts 12 hours. You can disconnect it earlier in extension options. Your password stays on Nicotine360.</p>
        <ConnectApproval input={input} /></>}
  </section>
}
