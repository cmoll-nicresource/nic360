import Link from 'next/link'
import type { Where } from 'payload'
import { SiteNav } from '@/components/SiteNav'
import { EditorialPhoto } from '@/components/frontend/EditorialPhoto'
import { LegislationNav } from '@/components/frontend/LegislationNav'
import { BillRow } from '@/components/frontend/BillRow'
import { ExcerptFilterBar } from '@/components/ExcerptFilterBar'
import { Pagination } from '@/components/Pagination'
import { frontendContext } from '@/lib/frontendContext'
import {
  excerptFiltersToQueryString,
  excerptWhere,
  parseExcerptFilters,
} from '@/lib/excerptFilters'
import { US_JURISDICTIONS, parseStateCode, stateBillWhere } from '@/lib/billJurisdiction'
import { searchColumnsForIds, sortByIdOrder } from '@/lib/fullTextSearch'
import { PAGE_SIZE, parsePage } from '@/lib/pagination'
import type { Bill } from '@/payload-types'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Legislation',
  description:
    'State, federal and international bills and regulations on tobacco and nicotine, tracked through StateNet.',
}

export default async function BillsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const resolvedSearchParams = await searchParams
  const filters = parseExcerptFilters(resolvedSearchParams)
  const state = parseStateCode(resolvedSearchParams.state)
  const page = parsePage(resolvedSearchParams.page)
  const { payload, user, canRead } = await frontendContext()

  const [
    { docs: sectors },
    { docs: products },
    { docs: subjects },
    { docs: locations },
    { totalDocs: totalBills },
  ] = await Promise.all([
    payload.find({ collection: 'sectors', limit: 100, sort: 'name', overrideAccess: true }),
    payload.find({ collection: 'products', limit: 100, sort: 'name', overrideAccess: true }),
    payload.find({ collection: 'subjects', limit: 200, sort: 'name', overrideAccess: true }),
    payload.find({ collection: 'locations', limit: 0, pagination: false, sort: 'name', overrideAccess: true }),
    payload.count({ collection: 'bills', where: { _status: { equals: 'published' } }, overrideAccess: true }),
  ])

  const stateName = state ? US_JURISDICTIONS[state] : null
  const stateLocation = stateName
    ? locations.find((l) => l.level === 'state' && l.name === stateName)
    : null
  const conditions: Where[] = [excerptWhere(filters, 'billDate')]
  if (state) conditions.push(stateBillWhere(state, stateLocation?.id ?? null, new Date().getFullYear() + 1))
  const baseWhere: Where = { and: conditions.filter((w) => Object.keys(w).length) }

  let bills: Bill[] = []
  let totalDocs = 0
  let totalPages = 1

  if (filters.keyword) {
    const rankedIds = await searchColumnsForIds(
      payload,
      'bills',
      ['title', 'bill_number', 'search_text'],
      filters.keyword,
    )
    if (rankedIds.length > 0) {
      const { docs } = await payload.find({
        collection: 'bills',
        where: { and: [baseWhere, { id: { in: rankedIds } }] },
        depth: 1,
        limit: 100,
        user,
        overrideAccess: false,
      })
      bills = sortByIdOrder(docs, rankedIds)
      totalDocs = bills.length
    }
  } else {
    const result = await payload.find({
      collection: 'bills',
      where: baseWhere,
      depth: 1,
      sort: '-billDate',
      limit: PAGE_SIZE,
      page,
      user,
      overrideAccess: false,
    })
    bills = result.docs
    totalDocs = result.totalDocs
    totalPages = result.totalPages
  }

  const query = new URLSearchParams(excerptFiltersToQueryString(filters))
  if (state) query.set('state', state)
  const queryString = query.toString()
  const withoutState = excerptFiltersToQueryString(filters)

  return (
    <>
      <SiteNav />
      <header className="header-band header-band--photographic">
        <div className="header-band-inner">
          <div>
            <h1>Legislation</h1>
            <p>
              State, federal and international bills and regulations on tobacco and nicotine,
              tracked through StateNet.
              {!canRead && ' Subscribers can read each bill’s abstract and full text.'}
            </p>
          </div>
          <span className="header-band-meta">{totalBills.toLocaleString()} bills tracked</span>
          <EditorialPhoto
            photo="chamber"
            className="editorial-header-photo"
            decorative
            eager
            sizes="(max-width: 700px) 100vw, 360px"
          />
        </div>
      </header>
      <div className="page-wide">
        <LegislationNav active="bills" />
        <div className="edition-news-layout">
          <aside className="edition-filter-column">
            <ExcerptFilterBar
              basePath="/bills"
              sectors={sectors}
              products={products}
              subjects={subjects}
              locations={locations}
              filters={filters}
            />
          </aside>
          <section>
            <div className="edition-results-heading">
              <span>
                {filters.keyword
                  ? `Search results for “${filters.keyword}”`
                  : stateName
                    ? `Bills from ${stateName}`
                    : 'Most recent first'}
              </span>
              <span>{totalDocs.toLocaleString()} bills</span>
            </div>
            {stateName && (
              <p className="filter-summary">
                <span className="filter-pill">
                  {stateName}
                  <a
                    href={`/bills${withoutState ? `?${withoutState}` : ''}`}
                    aria-label={`Remove ${stateName} filter`}
                  >
                    ×
                  </a>
                </span>
              </p>
            )}
            {bills.map((bill) => (
              <BillRow key={bill.id} bill={bill} />
            ))}
            {!bills.length && (
              <div className="edition-empty">
                <h2>No bills match these filters.</h2>
                <p>Try a broader keyword or remove a filter.</p>
                <Link href="/bills">Show all bills</Link>
              </div>
            )}
            {!filters.keyword && (
              <Pagination
                basePath={`/bills${queryString ? `?${queryString}` : ''}`}
                page={page}
                totalPages={totalPages}
                totalDocs={totalDocs}
                pageSize={PAGE_SIZE}
              />
            )}
          </section>
        </div>
      </div>
    </>
  )
}
