import { currentEditions } from '@/lib/currentEditions'
import Link from 'next/link'
import { SiteNav } from '@/components/SiteNav'
import { NoSubscriptionNotice } from '@/components/NoSubscriptionNotice'
import {
  AccessPanel,
  EventCard,
  IssueCard,
  NewsRow,
  SectionHeading,
} from '@/components/frontend/Editorial'
import { frontendContext } from '@/lib/frontendContext'
import { formatDate } from '@/lib/formatDate'
import { BillRow } from '@/components/frontend/BillRow'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Your briefing' }

export default async function DashboardPage() {
  const { payload, user, plan, canRead, canReadData } = await frontendContext()
  if (user?.collection !== 'users')
    return (
      <>
        <SiteNav />
        <div className="page-wide">
          <h1>Your industry briefing</h1>
          <AccessPanel title="Your daily industry briefing." />
        </div>
      </>
    )
  if (!canRead)
    return (
      <>
        <SiteNav />
        <div className="page-wide">
          <h1>Welcome, {user.firstName}</h1>
          <NoSubscriptionNotice payload={payload} />
        </div>
      </>
    )
  const published = { _status: { equals: 'published' as const } }
  const [news, issues, bills, datasets, events] = await Promise.all([
    payload.find({
      collection: 'articles',
      where: published,
      sort: '-sourceDate',
      limit: 5,
      depth: 1,
      user,
      overrideAccess: false,
    }),
    currentEditions(),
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
      user,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'events',
      where: { and: [published, { endDate: { greater_than_equal: new Date().toISOString() } }] },
      sort: 'startsAt',
      limit: 1,
      depth: 1,
      user,
      overrideAccess: false,
    }),
  ])
  const currentIssues = issues.issues
  const executive =
    currentIssues.find((issue) =>
      /executive|daily.*summary/i.test(
        typeof issue.publication === 'object' ? issue.publication.title : '',
      ),
    ) || currentIssues[0]
  const trade = currentIssues.find(
    (issue) =>
      typeof issue.publication === 'object' &&
      issue.publication.generator === 'monthly-trade-barometer',
  )
  const rest = currentIssues.filter((issue) => issue.id !== executive?.id).slice(0, 3)
  return (
    <>
      <SiteNav />
      <div className="page-wide edition-dashboard">
        <header className="edition-welcome">
          <div>
            <p className="edition-meta">{formatDate(new Date().toISOString())}</p>
            <h1>Good to see you, {user.firstName}</h1>
            <p>The latest briefing, legislation, news and data for your subscription.</p>
          </div>
          <Link href="/account" className="edition-subscription">
            {plan === 'premium' ? 'Premium' : 'Base'} subscriber <span>Manage your preferences</span>
          </Link>
        </header>
        <nav className="edition-shortcuts" aria-label="Explore intelligence">
          {[
            ['/articles', 'News'],
            ['/bills', 'Legislation'],
            ['/trademarks', 'Trademarks'],
            ['/datasets', 'Data'],
            ['/publications', 'Publications'],
            ['/guides', 'Guides'],
            ['/events', 'Events'],
          ].map(([href, label]) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="edition-briefing-grid">
          <section>
            <SectionHeading
              title="Your latest briefing"
              href="/publications"
            />
            {executive ? (
              <IssueCard issue={executive} />
            ) : (
              <div className="edition-empty">Your latest published briefings will appear here.</div>
            )}
          </section>
          <section className="edition-policy-panel">
            <SectionHeading title="Latest legislation" href="/bills" />
            {bills.docs.length ? (
              bills.docs.map((bill) => (
                <BillRow bill={bill} key={bill.id} compact />
              ))
            ) : (
              <p className="muted">No published legislation yet.</p>
            )}
          </section>
        </div>
        <div className="edition-content-grid">
          <section>
            <SectionHeading title="Latest news" href="/articles" />
            {news.docs.map((article) => (
              <NewsRow key={article.id} article={article} summary />
            ))}
          </section>
          <aside>
            <SectionHeading
              title="New data and reports"
              href="/datasets"
            />
            {trade && <IssueCard issue={trade} />}
            {datasets.docs.map((dataset) => (
              <Link href={`/datasets/${dataset.slug}`} className="edition-update" key={dataset.id}>
                <h3>{dataset.title}</h3>
                <p className="edition-meta">
                  {dataset.lastImport?.importedAt
                    ? `Updated ${formatDate(dataset.lastImport.importedAt)}`
                    : 'Explore dataset'}
                  {!canReadData && ', included with Premium'}
                </p>
              </Link>
            ))}
            {events.docs[0] && (
              <div className="edition-aside-event">
                <SectionHeading title="Next on the calendar" href="/events" />
                <EventCard event={events.docs[0]} />
              </div>
            )}
          </aside>
        </div>
        {!!rest.length && (
          <section className="edition-section">
            <SectionHeading
              title="Latest editions"
              href="/publications"
            />
            <div className="edition-issue-grid">
              {rest.map((issue) => (
                <IssueCard key={issue.id} issue={issue} />
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  )
}
