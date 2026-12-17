import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { getPayload, TypedUser } from 'payload'
import React from 'react'
import { SiteNav } from '@/components/SiteNav'
import { AccessPanel } from '@/components/frontend/Editorial'
import { frontendContext } from '@/lib/frontendContext'
import { formatDate } from '@/lib/formatDate'
import { StatusBadge } from '@/components/StatusBadge'
import { trademarkStatusPill } from '@/lib/statusPill'

export const dynamic = 'force-dynamic'

export default async function TrademarkDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { payload, user, canRead } = await frontendContext()

  return (
    <>
      <SiteNav />
      <div className="page-wide">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href="/trademarks">Trademarks</Link>
        </nav>
        {!canRead ? (
          <AccessPanel
            title="See this filing"
            description="Subscribers can see the mark, its owner, goods and status, and follow it to the USPTO record."
            signedIn={!!user}
          />
        ) : (
          <TrademarkDetail payload={payload} id={id} user={user} />
        )}
      </div>
    </>
  )
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

async function TrademarkDetail({
  payload,
  id,
  user,
}: {
  payload: Awaited<ReturnType<typeof getPayload>>
  id: string
  user: TypedUser | null
}) {
  const trademark = await payload
    .findByID({ collection: 'trademarks', id, depth: 1, user, overrideAccess: false })
    .catch(() => null)
  if (!trademark) notFound()

  const image = trademark.image && typeof trademark.image === 'object' ? trademark.image : null
  const usptoUrl = trademark.serialNumber
    ? `https://tsdr.uspto.gov/#caseNumber=${trademark.serialNumber}&caseType=SERIAL_NO&searchType=statusSearch`
    : null

  return (
    <>
      <header className="edition-article-header">
        <p className="edition-meta">
          <StatusBadge status={trademarkStatusPill(trademark)} />
          {trademark.class ? ` Class ${trademark.class}` : null}
          {trademark.serialNumber ? `, serial ${trademark.serialNumber}` : null}
        </p>
        <h1>{trademark.title}</h1>
        {trademark.owner && <p className="edition-deck">{trademark.owner}</p>}
      </header>
      <div className="edition-content-grid">
        <div>
          {image?.url ? (
            <figure className="edition-trademark-image">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.url} alt={image.alt || `${trademark.title} mark`} />
            </figure>
          ) : (
            <p className="muted">No design image is recorded for this filing.</p>
          )}
          {trademark.goods && (
            <section className="edition-section edition-trademark-goods">
              <h2>Goods and services</h2>
              <p>{trademark.goods}</p>
            </section>
          )}
          {usptoUrl && (
            <a href={usptoUrl} target="_blank" rel="noreferrer" className="btn btn-secondary">
              View the USPTO record ↗
            </a>
          )}
        </div>
        <aside>
          <dl className="edition-facts">
            <Fact label="Owner address" value={trademark.ownerAddress} />
            <Fact
              label="Style and design"
              value={
                trademark.style || trademark.design
                  ? [trademark.style, trademark.design].filter(Boolean).join(', ')
                  : null
              }
            />
            <Fact label="Filed" value={trademark.filedDate ? formatDate(trademark.filedDate) : null} />
            <Fact
              label="Published"
              value={trademark.publishedDate ? formatDate(trademark.publishedDate) : null}
            />
            <Fact
              label="Registered"
              value={
                trademark.registeredDate
                  ? `${formatDate(trademark.registeredDate)}${trademark.registrationNumber ? `, no. ${trademark.registrationNumber}` : ''}`
                  : null
              }
            />
            <Fact
              label="Cancelled"
              value={trademark.cancelledDate ? formatDate(trademark.cancelledDate) : null}
            />
            <Fact
              label="Renewed"
              value={
                trademark.renewedDate
                  ? `${formatDate(trademark.renewedDate)}${trademark.renewal?.owner ? `, by ${trademark.renewal.owner}` : ''}`
                  : null
              }
            />
          </dl>
        </aside>
      </div>
    </>
  )
}
