import Link from 'next/link'
import { redirect } from 'next/navigation'
import { SiteNav } from '@/components/SiteNav'
import { EventCard, NewsRow, SectionHeading } from '@/components/frontend/Editorial'
import { BillRow } from '@/components/frontend/BillRow'
import { StateActivityMap } from '@/components/frontend/StateActivityMap'
import { frontendContext } from '@/lib/frontendContext'
import { stateBillCounts } from '@/lib/stateActivity'
import { EditorialPhoto } from '@/components/frontend/EditorialPhoto'
export const dynamic = 'force-dynamic'
const CATEGORY_LABELS: Record<string, string> = {
  policy: 'Policy and tax',
  markets: 'Markets',
  trade: 'Trade',
}
export default async function HomePage() {
  const { payload, user, isStaff, now } = await frontendContext()
  if (user?.collection === 'users') redirect('/dashboard')
  const published = { _status: { equals: 'published' as const } }
  const yearAgo = new Date(Date.parse(now) - 365 * 24 * 60 * 60 * 1000).toISOString()
  const [
    news,
    bills,
    datasets,
    events,
    articlesCount,
    billsCount,
    trademarksCount,
    researchCount,
    recentBills,
  ] = await Promise.all([
      payload.find({
        collection: 'articles',
        where: published,
        sort: '-sourceDate',
        limit: 4,
        depth: 1,
        user,
        overrideAccess: false,
      }),
      payload.find({
        collection: 'bills',
        where: published,
        sort: '-billDate',
        limit: 3,
        depth: 1,
        user,
        overrideAccess: false,
      }),
      payload.find({
        collection: 'datasets',
        sort: '-lastImport.importedAt',
        limit: 3,
        depth: 0,
        overrideAccess: false,
      }),
      payload.find({
        collection: 'events',
        where: { and: [published, { endDate: { greater_than_equal: new Date().toISOString() } }] },
        sort: 'startsAt',
        limit: 2,
        depth: 1,
        overrideAccess: false,
      }),
      payload.count({ collection: 'articles', where: published, overrideAccess: false }),
      payload.count({ collection: 'bills', where: published, overrideAccess: false }),
      payload.count({ collection: 'trademarks', where: published, overrideAccess: true }),
      payload.count({ collection: 'research', where: published, overrideAccess: false }),
      // Titles and locations only: enough to place each bill on the state map.
      payload.find({
        collection: 'bills',
        where: { and: [published, { billDate: { greater_than_equal: yearAgo } }] },
        select: { title: true, billNumber: true, locations: true },
        depth: 1,
        pagination: false,
        limit: 0,
        user,
        overrideAccess: false,
      }),
    ])
  const { counts: stateCounts } = stateBillCounts(recentBills.docs)
  const mappedBills = Object.values(stateCounts).reduce((sum, count) => sum + count, 0)
  const stateCount = Object.keys(stateCounts).length
  return (
    <>
      <SiteNav />
      <header className="edition-home-hero">
        <div className="edition-home-hero-inner">
          <div>
            <h1>News, legislation and data for the nicotine and tobacco trade</h1>
            <p className="edition-hero-deck">
              {articlesCount.totalDocs.toLocaleString()} news reports,{' '}
              {billsCount.totalDocs.toLocaleString()} bills,{' '}
              {trademarksCount.totalDocs.toLocaleString()} trademark filings and{' '}
              {researchCount.totalDocs.toLocaleString()} research papers, searchable in one place.
            </p>
            <form action="/search" method="get" className="edition-hero-search" role="search">
              <label htmlFor="home-search" className="visually-hidden">
                Search Nicotine360
              </label>
              <input
                id="home-search"
                type="search"
                name="q"
                minLength={2}
                maxLength={160}
                placeholder="Search news, bills, data and guides"
              />
              <button type="submit" className="btn">
                Search
              </button>
            </form>
            <div className="edition-actions">
              <Link href={isStaff ? '/admin' : '/signup'} className="btn btn-access">
                {isStaff ? 'Open staff workspace' : 'Get access'}
              </Link>
              <Link href="/articles" className="edition-hero-link">
                Read the latest news
              </Link>
            </div>
            <p className="edition-hero-note">
              Published by the Nicotine Resource Consortium, a 501(c)(6) trade organization.
            </p>
          </div>
          <section className="edition-hero-map" aria-labelledby="hero-map-heading">
            <h2 id="hero-map-heading">Where new bills were introduced</h2>
            <StateActivityMap
              counts={stateCounts}
              caption={`${mappedBills.toLocaleString()} bills in ${stateCount} states and territories over the last 12 months. Select a state to see its bills.`}
            />
          </section>
        </div>
      </header>
      <div className="page-wide">
        <div className="edition-content-grid edition-home-news">
          <section>
            <SectionHeading title="Latest news" href="/articles" action="All news" />
            {news.docs.map((article) => (
              <NewsRow article={article} key={article.id} />
            ))}
          </section>
          <aside className="edition-home-policy">
            <EditorialPhoto
              photo="capitol"
              className="editorial-policy-photo"
              decorative
              sizes="(max-width: 900px) 100vw, 400px"
            />
            <SectionHeading title="New legislation" href="/bills" action="All legislation" />
            {bills.docs.map((bill) => (
              <BillRow bill={bill} key={bill.id} compact />
            ))}
            <Link href="/trademarks" className="edition-text-link">
              Weekly trademark filings
            </Link>
          </aside>
        </div>
        <section className="edition-section">
          <SectionHeading title="Market and trade data" href="/datasets" action="All datasets">
            <p className="muted">
              Market share, tax rates and international trade, with charts, complete tables and
              downloads for Premium subscribers.
            </p>
          </SectionHeading>
          <EditorialPhoto
            photo="port"
            className="editorial-trade-panorama"
            sizes="(max-width: 1200px) 100vw, 1152px"
          />
          <div className="edition-home-data-grid">
            {datasets.docs.map((dataset) => (
              <Link
                href={`/datasets/${dataset.slug}`}
                className="edition-home-data"
                key={dataset.id}
              >
                <span className="edition-eyebrow">
                  {CATEGORY_LABELS[dataset.category || ''] || 'Data'}
                </span>
                <h3>{dataset.title}</h3>
                <p>{dataset.description}</p>
              </Link>
            ))}
          </div>
        </section>
        <section className="edition-section">
          <SectionHeading title="Publications" href="/publications" action="All publications">
            <p className="muted">
              Daily, weekly and monthly briefings and reports, with every past issue.
            </p>
          </SectionHeading>
          <div className="edition-publication-topics">
            {[
              ['news', 'News & analysis', 'Industry news clippings and specialist reporting.'],
              ['legislation', 'Legislative reporting', 'Daily snapshots and weekly reports on legislative activity.'],
              ['trademarks', 'Trademark reports', 'Weekly filings and monthly trademark activity.'],
            ].map(([anchor, title, description]) => (
              <Link key={anchor} href={`/publications#${anchor}`}>
                <h3>{title}</h3>
                <p>{description}</p>

              </Link>
            ))}
          </div>
        </section>
        <section className="edition-reference-band">
          <EditorialPhoto
            photo="barn"
            className="editorial-reference-photo"
            sizes="(max-width: 600px) 100vw, 420px"
          />
          <div>
            <h2>Reference guides</h2>
            <p>
              In-depth references to the tax, trade and regulatory frameworks shaping your work.
              Browse each guide and download the resources you need.
            </p>
            <div className="edition-actions">
              <Link href="/guides" className="btn btn-secondary">
                Browse guides
              </Link>
            </div>
          </div>
        </section>
        {!!events.docs.length && (
          <section className="edition-section">
            <SectionHeading title="Upcoming events" href="/events" action="All events" />
            <div className="edition-event-grid">
              {events.docs.map((event) => (
                <EventCard event={event} key={event.id} />
              ))}
            </div>
          </section>
        )}
        <section className="edition-section edition-plans" id="membership">
          <SectionHeading title="Subscriptions">
            <p className="muted">
              Subscriptions cover a whole company. Sign up with your work email and your access
              follows your company’s plan.
            </p>
          </SectionHeading>
          <div className="edition-plan-grid">
            <div>
              <h3>Base</h3>
              <p>
                News excerpts, legislative intelligence, trademark filings and the publication
                library.
              </p>
              <ul>
                <li>Daily and specialist briefings</li>
                <li>News, legislation & trademark archives</li>
                <li>Selected reference guides</li>
              </ul>
              <a href="mailto:membership@nicotine360.org" className="btn btn-secondary">
                Discuss Base access
              </a>
            </div>
            <div>
              <h3>Premium</h3>
              <p>Everything in Base, with the data and references to take your research further.</p>
              <ul>
                <li>Market, tax & trade datasets</li>
                <li>Interactive charts and complete tables</li>
                <li>CSV, Excel and Premium reference guides</li>
              </ul>
              <a href="mailto:membership@nicotine360.org" className="btn btn-accent">
                Discuss Premium access
              </a>
            </div>
          </div>
          <p className="edition-meta">Events are open to everyone and ticketed separately.</p>
        </section>
      </div>
    </>
  )
}
