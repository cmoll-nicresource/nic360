import Link from 'next/link'
import { SiteNav } from '@/components/SiteNav'
import { EventCard, SectionHeading } from '@/components/frontend/Editorial'
import { frontendContext } from '@/lib/frontendContext'
import { CHANNELS } from '@/config/channels'
import { formatDate } from '@/lib/formatDate'
import { SponsorMarquee } from '@/components/frontend/SponsorMarquee'
import { loadEventSponsors } from '@/lib/eventSponsors'
import { eventPath } from '@/lib/eventLinks'
export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Events',
  description: 'Nicotine360 industry forums: ATNF, GTNF and InFocus.',
}
export default async function EventsPage() {
  const { payload, now: requestTime } = await frontendContext()
  const { docs } = await payload.find({
    collection: 'events',
    where: { _status: { equals: 'published' } },
    sort: 'startsAt',
    limit: 100,
    depth: 1,
    overrideAccess: false,
  })
  const now = Date.parse(requestTime)
  const upcoming = docs.filter((e) => new Date(e.endDate).getTime() >= now)
  const past = docs.filter((e) => new Date(e.endDate).getTime() < now).reverse()
  const sponsors = await loadEventSponsors(
    payload,
    upcoming.map((event) => event.sponsors),
  )
  return (
    <>
      <SiteNav />
      <header className="header-band">
        <div className="header-band-inner">
          <div>
            <h1>Events</h1>
            <p>
              The forums we run for the nicotine and tobacco industry, in person and online. Anyone
              can register; tickets are sold separately from subscriptions.
            </p>
          </div>
        </div>
      </header>
      <div className="page-wide">
        <nav className="edition-shortcuts" aria-label="Our forums">
          {Object.values(CHANNELS).map((channel) => (
            <Link href={channel.homepagePath} key={channel.key}>
              About {channel.name}
            </Link>
          ))}
        </nav>
        <SponsorMarquee sponsors={sponsors} />
        <SectionHeading title="Upcoming events" />
        <div className="edition-event-grid">
          {upcoming.map((event) => (
            <EventCard key={event.id} event={event} />
          ))}
        </div>
        {!upcoming.length && (
          <div className="edition-empty">Our next events will be announced here.</div>
        )}
        {!!past.length && (
          <section className="edition-section">
            <SectionHeading title="Past events">
              <p className="muted">Registered attendees can watch session replays.</p>
            </SectionHeading>
            <div className="edition-past-events">
              {past.map((event) => (
                <Link href={eventPath(event)} key={event.id}>
                  <span className="edition-meta">{formatDate(event.startsAt)}</span>
                  <h3>{event.name}</h3>
                  <span>
                    {CHANNELS[event.channel].name}
                    {event.hasReplay ? ', replays available' : ''}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  )
}
