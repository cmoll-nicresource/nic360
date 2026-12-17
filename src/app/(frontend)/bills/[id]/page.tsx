import Link from 'next/link'
import { notFound } from 'next/navigation'
import { RichText } from '@payloadcms/richtext-lexical/react'
import { SiteNav } from '@/components/SiteNav'
import { AccessPanel } from '@/components/frontend/Editorial'
import { BillProgressTrack } from '@/components/frontend/BillProgress'
import { frontendContext } from '@/lib/frontendContext'
import { formatDate } from '@/lib/formatDate'
import { billDisplayNumber, billDisplayTitle, billJurisdiction, billJurisdictionCode } from '@/lib/billJurisdiction'
import { billActionLabel, billProgress } from '@/lib/billProgress'
import { sentenceCase } from '@/lib/textCase'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { payload, user } = await frontendContext()
  const bill = await payload
    .findByID({ collection: 'bills', id, depth: 0, select: { title: true, billNumber: true }, user, overrideAccess: false })
    .catch(() => null)
  return bill ? { title: `${billDisplayTitle(bill.title)} (${billDisplayNumber(bill.billNumber)})` } : {}
}

type Term = { id: number; name: string }

/** Terms for one index group, without repeats by id or by displayed name. */
function uniqueTerms(values: unknown[], seen: Set<string>): Term[] {
  const terms: Term[] = []
  for (const value of values) {
    if (!value || typeof value !== 'object' || !('name' in value) || !('id' in value)) continue
    const term = value as Term
    const key = sentenceCase(term.name).toLocaleLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    terms.push(term)
  }
  return terms
}

export default async function BillDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { payload, user, canRead } = await frontendContext()

  const bill = await payload
    .findByID({ collection: 'bills', id, depth: 1, user, overrideAccess: false })
    .catch(() => null)
  if (!bill) notFound()

  const jurisdiction = billJurisdiction(bill)
  const stateCode = billJurisdictionCode(bill)
  const progress = billProgress(bill)
  const hasFullText =
    !!bill.fullText && Array.isArray(bill.fullText.root?.children) && bill.fullText.root.children.length > 0
  const seen = new Set<string>()
  const groups = [
    {
      label: 'Subjects',
      key: 'subject',
      terms: uniqueTerms([bill.primarySubject, ...(bill.subjects || [])], seen),
    },
    { label: 'Sectors', key: 'sector', terms: uniqueTerms(bill.sectors || [], seen) },
    { label: 'Products', key: 'product', terms: uniqueTerms(bill.products || [], seen) },
    { label: 'Locations', key: 'location', terms: uniqueTerms(bill.locations || [], seen) },
  ].filter((group) => group.terms.length)
  const actor = (action: string | null | undefined, recorded?: string | null) => {
    if (recorded) return recorded
    const name = (action || '').trim().toLowerCase()
    if (name === 'introduced by') return bill.carriedBy
    if (name === 'referred to') return bill.committee
    return null
  }
  const facts = [
    ['Sponsor', bill.carriedBy],
    ['Committee', bill.committee],
    ['Session', bill.session],
    ['Law number', bill.lawNumber],
    ['Approved', bill.approvalDate ? formatDate(bill.approvalDate) : null],
    ['Effective', bill.effectiveDate ? formatDate(bill.effectiveDate) : null],
  ].filter(([, value]) => value)

  return (
    <>
      <SiteNav />
      <div className="page-wide">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href="/bills">Legislation</Link>
          <span className="sep">/</span>
          {stateCode && stateCode !== 'US' ? (
            <Link href={`/bills?state=${stateCode}`}>{jurisdiction}</Link>
          ) : (
            <span>{jurisdiction}</span>
          )}
          <span className="sep">/</span>
          <span className="current">{billDisplayNumber(bill.billNumber)}</span>
        </nav>
        <header className="edition-article-header edition-bill-header">
          <p className="edition-meta">
            {bill.billType || 'Bill'} {billDisplayNumber(bill.billNumber)}
            {bill.billDate ? `, introduced ${formatDate(bill.billDate)}` : ''}
          </p>
          <h1>{billDisplayTitle(bill.title)}</h1>
          <BillProgressTrack progress={progress} />
        </header>
        <div className="edition-content-grid">
          <article>
            {canRead ? (
              <>
                <section className="edition-article-body">
                  <h2>Abstract</h2>
                  <RichText data={bill.abstract} />
                </section>
                {hasFullText && (
                  <section className="edition-section edition-bill-text">
                    <h2>Full text</h2>
                    <RichText data={bill.fullText} />
                  </section>
                )}
              </>
            ) : (
              <AccessPanel
                title="Read the abstract"
                description={`Subscribers can read a summary of what this ${
                  progress.kind === 'regulation' ? 'regulation' : 'bill'
                } does${hasFullText ? ', and its full text' : ''}. Its status and history are below.`}
                signedIn={!!user}
              />
            )}
            {!!bill.actions?.length && (
              <section className="edition-section">
                <h2>History</h2>
                <ol className="status-timeline">
                  {bill.actions.map((action, index) => (
                    <li key={action.id || index}>
                      <span className="status-timeline-dot" />
                      <div>
                        <div className="excerpt-meta tnum">
                          {action.date ? formatDate(action.date) : 'Date not recorded'}
                        </div>
                        <div>{billActionLabel(action.action, actor(action.action, action.actor))}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </article>
          <aside>
            {!!facts.length && (
              <dl className="edition-facts">
                {facts.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {groups.map((group) => (
              <div className="edition-topic-group" key={group.key}>
                <h3>{group.label}</h3>
                <div>
                  {group.terms.map((term) => (
                    <Link href={`/bills?${group.key}=${term.id}`} className="tag-pill" key={term.id}>
                      {sentenceCase(term.name)}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            {!groups.length && <p className="muted">This bill has not been indexed yet.</p>}
          </aside>
        </div>
      </div>
    </>
  )
}
