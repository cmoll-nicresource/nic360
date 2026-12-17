import Link from 'next/link'
import { SiteNav } from '@/components/SiteNav'
import { AccessPanel } from '@/components/frontend/Editorial'
import { LegislationNav } from '@/components/frontend/LegislationNav'
import { frontendContext } from '@/lib/frontendContext'
import { stateNetITracUrl } from '@/lib/stateNetITrac'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'StateNet iTrac | Legislation',
  description: 'Access the StateNet iTrac legislative portal through Nicotine360.',
}

export default async function StateNetITracPage() {
  const { user, canRead } = await frontendContext()
  const portalUrl = canRead ? stateNetITracUrl() : null
  return (
    <>
      <SiteNav />
      <header className="header-band">
        <div className="header-band-inner">
          <div>
            <h1>StateNet iTrac</h1>
            <p>The StateNet legislative portal, inside Nicotine360.</p>
          </div>
        </div>
      </header>
      <div className="page-wide">
        <LegislationNav active="itrac" />
        {!canRead ? (
          <AccessPanel
            title="Open the portal"
            description="Subscribers can search and follow legislation in StateNet iTrac without leaving the site."
            signedIn={!!user}
          />
        ) : portalUrl ? (
          <section className="itrac-portal" aria-label="StateNet iTrac portal">
            <div className="itrac-portal-toolbar">
              <h2>Legislative portal</h2>
              <a href={portalUrl} target="_blank" rel="noopener noreferrer" className="edition-text-link">
                Open in a new tab ↗
              </a>
            </div>
            <iframe src={portalUrl} title="StateNet iTrac legislative portal" loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
          </section>
        ) : (
          <div className="edition-empty">
            <h2>The legislative portal is currently unavailable.</h2>
            <p>You can continue exploring tracked legislation in the bill library.</p>
            <Link href="/bills" className="edition-text-link">Browse the bill library</Link>
          </div>
        )}
      </div>
    </>
  )
}
