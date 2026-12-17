import { currentEditions } from '@/lib/currentEditions'
import Link from 'next/link'
import { SiteNav } from '@/components/SiteNav'
import { AccessPanel, PublicationCover, SectionHeading } from '@/components/frontend/Editorial'
import { frontendContext } from '@/lib/frontendContext'
import { formatDate } from '@/lib/formatDate'
import { sentenceCase } from '@/lib/textCase'
export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Publications',
  description: 'Your library of industry briefings and reports.',
}
export default async function PublicationsPage() {
  const { payload, user, canRead } = await frontendContext()
  const { publications, issues } = await currentEditions()
  // Visitors see the catalog (titles and how often each is published, as in the
  // main menu); settings, archives and issues stay behind the access check.
  const catalog = canRead
    ? null
    : await payload.find({
        collection: 'publications',
        limit: 0,
        pagination: false,
        sort: 'title',
        depth: 0,
        select: { title: true, frequency: true },
        overrideAccess: true,
      })
  return (
    <>
      <SiteNav />
      <header className="header-band">
        <div className="header-band-inner">
          <div>
            <h1>Publications</h1>
            <p>
              Daily briefings, specialist reports and monthly analysis. Read the latest edition or
              any past issue.
            </p>
          </div>
          {canRead && (
            <Link href="/account" className="edition-text-link">
              Manage email preferences
            </Link>
          )}
        </div>
      </header>
      <div className="page-wide">
        {!canRead ? (
          <AccessPanel
            title="Read every edition"
            description="Subscribers read each publication on the site and by email, with the full archive of past issues."
            signedIn={!!user}
          >
            <ul className="edition-access-list">
              {catalog?.docs.map((publication) => (
                <li key={publication.id}>
                  <span>{publication.title}</span>
                  {publication.frequency && (
                    <span className="edition-meta">{sentenceCase(publication.frequency)}</span>
                  )}
                </li>
              ))}
            </ul>
          </AccessPanel>
        ) : (
          <>
            {['news', 'legislation', 'trademarks', 'research'].map((category) => {
              const docs = publications.filter((p) =>
                p.category?.includes(category as 'news' | 'legislation' | 'trademarks' | 'research'),
              )
              if (!docs.length) return null
              return (
                <section key={category} id={category} className="edition-section">
                  <SectionHeading
                    title={
                      category === 'news'
                        ? 'News and analysis'
                        : category === 'legislation'
                          ? 'Legislation'
                          : category === 'research' ? 'Industry research' : 'Trademarks'
                    }
                  />
                  <div className="edition-publication-grid">
                    {docs.map((publication) => {
                      const latest = issues.find(
                        (issue) =>
                          (typeof issue.publication === 'object'
                            ? issue.publication.id
                            : issue.publication) === publication.id,
                      )
                      return (
                        <Link
                          href={`/publications/${publication.slug}`}
                          key={publication.id}
                          className="edition-publication-card"
                        >
                          <PublicationCover publication={publication} date={latest?.issueDate} />
                          <div>
                            <span className="tag-pill">{publication.frequency}</span>
                            <h3>{publication.title}</h3>
                            <p className="muted">{publication.description}</p>
                            <p className="edition-meta">
                              {latest
                                ? `Latest edition ${formatDate(latest.issueDate)}`
                                : 'Browse the archive'}
                            </p>
                            <span className="edition-text-link">All editions</span>
                          </div>
                        </Link>
                      )
                    })}
                  </div>
                </section>
              )
            })}
            {!publications.length && <p className="muted">Published briefings will appear here.</p>}
          </>
        )}
      </div>
    </>
  )
}
