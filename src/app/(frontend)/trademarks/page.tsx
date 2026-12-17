import Link from 'next/link'
import type { getPayload, TypedUser } from 'payload'
import React from 'react'
import { SiteNav } from '@/components/SiteNav'
import { EditorialPhoto } from '@/components/frontend/EditorialPhoto'
import { AccessPanel } from '@/components/frontend/Editorial'
import { frontendContext } from '@/lib/frontendContext'
import { TrademarkFilterBar } from '@/components/TrademarkFilterBar'
import { formatDate } from '@/lib/formatDate'
import { searchColumnsForIds, sortByIdOrder } from '@/lib/fullTextSearch'
import { PAGE_SIZE, parsePage } from '@/lib/pagination'
import { Pagination } from '@/components/Pagination'
import { StatusBadge } from '@/components/StatusBadge'
import { trademarkStatusPill } from '@/lib/statusPill'
import {
  parseTrademarkFilters,
  trademarkFiltersToQueryString,
  trademarkWhere,
} from '@/lib/trademarkFilters'
import type { Trademark } from '@/payload-types'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Trademarks',
  description:
    'New tobacco and nicotine trademark filings, renewals and cancellations from the USPTO, updated every week.',
}

export default async function TrademarksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const resolvedSearchParams = await searchParams
  const filters = parseTrademarkFilters(resolvedSearchParams)
  const page = parsePage(resolvedSearchParams.page)

  const { payload, user, canRead } = await frontendContext()
  const published = { _status: { equals: 'published' as const } }
  const [{ totalDocs: totalTrademarks }, latest] = await Promise.all([
    payload.count({ collection: 'trademarks', where: published, overrideAccess: true }),
    // Only the date of the newest filing: a count, never a mark, for visitors.
    payload.find({
      collection: 'trademarks',
      where: { and: [published, { publishedDate: { exists: true } }] },
      sort: '-publishedDate',
      limit: 1,
      depth: 0,
      select: { publishedDate: true },
      overrideAccess: true,
    }),
  ])
  const latestDate = latest.docs[0]?.publishedDate
  const latestCount = latestDate
    ? (
        await payload.count({
          collection: 'trademarks',
          where: { and: [published, { publishedDate: { equals: latestDate } }] },
          overrideAccess: true,
        })
      ).totalDocs
    : 0

  return (
    <>
      <SiteNav />
      <div className="header-band header-band--photographic">
        <div className="header-band-inner">
          <div>
            <h1>Trademarks</h1>
            <p>
              New tobacco and nicotine trademark filings, renewals and cancellations from the USPTO,
              updated every week.
            </p>
          </div>
          <span className="header-band-meta">
            {totalTrademarks.toLocaleString()} filings
            {latestDate ? `, latest ${formatDate(latestDate)}` : ''}
          </span>
          <EditorialPhoto
            photo="stamp"
            className="editorial-header-photo"
            decorative
            eager
            sizes="(max-width: 700px) 100vw, 360px"
          />
        </div>
      </div>
      <div className="page-wide">
        {!canRead ? (
          <AccessPanel
            title="Browse the filings"
            description="Subscribers can search every tobacco and nicotine mark by brand, owner and goods, see each mark’s design and status, and follow it to the USPTO record."
            signedIn={!!user}
          >
            <TrademarkPreview latestDate={latestDate} latestCount={latestCount} />
          </AccessPanel>
        ) : (
          <TrademarkTable payload={payload} filters={filters} page={page} user={user} />
        )}
      </div>
    </>
  )
}

/** The table's real shape with no marks in it, and the size of the latest weekly batch. */
function TrademarkPreview({ latestDate, latestCount }: { latestDate?: string | null; latestCount: number }) {
  return (
    <>
      {latestDate && (
        <p className="edition-access-figure">
          <strong>{latestCount.toLocaleString()}</strong> new filings in the USPTO Gazette of{' '}
          {formatDate(latestDate)}
        </p>
      )}
      <table className="edition-skeleton-table" aria-hidden="true">
        <thead>
          <tr>
            <th>Brand name</th>
            <th>Owner</th>
            <th>Status</th>
            <th>Class</th>
          </tr>
        </thead>
        <tbody>
          {[0, 1, 2, 3].map((row) => (
            <tr key={row}>
              {[0, 1, 2, 3].map((cell) => (
                <td key={cell}>
                  <i />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

async function TrademarkTable({
  payload,
  filters,
  page,
  user,
}: {
  payload: Awaited<ReturnType<typeof getPayload>>
  filters: ReturnType<typeof parseTrademarkFilters>
  page: number
  user: TypedUser | null
}) {
  const baseWhere = trademarkWhere(filters)
  let trademarks: Trademark[] = []
  let totalDocs = 0
  let totalPages = 1

  if (filters.keyword) {
    const rankedIds = await searchColumnsForIds(
      payload,
      'trademarks',
      ['title', 'owner', 'goods'],
      filters.keyword,
    )
    if (rankedIds.length > 0) {
      const { docs } = await payload.find({
        collection: 'trademarks',
        where: { and: [baseWhere, { id: { in: rankedIds } }].filter((w) => Object.keys(w).length) },
        depth: 1,
        limit: 100,
        user,
        overrideAccess: false,
      })
      trademarks = sortByIdOrder(docs, rankedIds)
      totalDocs = trademarks.length
    }
  } else {
    const result = await payload.find({
      collection: 'trademarks',
      where: baseWhere,
      depth: 1,
      sort: '-publishedDate',
      limit: PAGE_SIZE,
      page,
      user,
      overrideAccess: false,
    })
    trademarks = result.docs
    totalDocs = result.totalDocs
    totalPages = result.totalPages
  }

  const queryString = trademarkFiltersToQueryString(filters)

  return (
    <div className="edition-news-layout">
      <aside className="edition-filter-column">
        <TrademarkFilterBar basePath="/trademarks" filters={filters} />
      </aside>
      <section>
      <div className="edition-results-heading">
        <span>{filters.keyword ? `Search results for “${filters.keyword}”` : 'Most recently published first'}</span>
        <span>{totalDocs.toLocaleString()} filings</span>
      </div>
      <div className="edition-trademark-results">
        <table className="trademark-table">
          <thead>
            <tr>
              <th></th>
              <th>Brand name</th>
              <th>Owner</th>
              <th>Status</th>
              <th>Class</th>
              <th>Published</th>
            </tr>
          </thead>
          <tbody>
            {trademarks.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  No trademarks match these filters.
                </td>
              </tr>
            )}
            {trademarks.map((t) => {
              const image = t.image && typeof t.image === 'object' ? t.image : null
              return (
                <tr key={t.id}>
                  <td>
                    {image?.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={image.url}
                        alt=""
                        style={{ width: 32, height: 32, objectFit: 'contain' }}
                      />
                    ) : null}
                  </td>
                  <td>
                    <Link href={`/trademarks/${t.id}`}>{t.title}</Link>
                  </td>
                  <td>{t.owner || '—'}</td>
                  <td>
                    <StatusBadge status={trademarkStatusPill(t)} />
                  </td>
                  <td>{t.class || '—'}</td>
                  <td className="tnum">{t.publishedDate ? formatDate(t.publishedDate) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>

        <div className="trademark-cards">
          {trademarks.length === 0 && <p className="muted">No trademarks match these filters.</p>}
          {trademarks.map((t) => {
            const image = t.image && typeof t.image === 'object' ? t.image : null
            return (
              <Link key={t.id} href={`/trademarks/${t.id}`} className="trademark-card">
                {image?.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={image.url} alt="" />
                ) : (
                  <div style={{ width: 48, height: 48, flexShrink: 0 }} />
                )}
                <div className="trademark-card-body">
                  <h3>{t.title}</h3>
                  <div className="excerpt-meta">{t.owner || '—'}</div>
                  <div style={{ marginTop: 4 }}>
                    <StatusBadge status={trademarkStatusPill(t)} />
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      </div>
      {!filters.keyword && (
        <Pagination
          basePath={`/trademarks${queryString ? `?${queryString}` : ''}`}
          page={page}
          totalPages={totalPages}
          totalDocs={totalDocs}
          pageSize={PAGE_SIZE}
        />
      )}
      </section>
    </div>
  )
}
