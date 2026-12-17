import Link from 'next/link'
import { notFound } from 'next/navigation'
import { SiteNav } from '@/components/SiteNav'
import { DatasetGrid } from '@/components/DatasetGrid'
import { AccessPanel } from '@/components/frontend/Editorial'
import { frontendContext } from '@/lib/frontendContext'
import { datasetPreview } from '@/lib/datasetPreview'
import { formatDate } from '@/lib/formatDate'
import type { Dataset } from '@/payload-types'
export const dynamic = 'force-dynamic'
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const { payload } = await frontendContext()
  const { docs } = await payload.find({
    collection: 'datasets',
    where: { slug: { equals: slug } },
    select: { title: true, description: true },
    limit: 1,
    depth: 0,
    overrideAccess: false,
  })
  return docs[0] ? { title: docs[0].title, description: docs[0].description || undefined } : {}
}

const CATEGORY_LABELS: Record<string, string> = {
  policy: 'Policy and tax',
  markets: 'Markets',
  trade: 'Trade',
}

/** The dataset's real columns and size, with no values: what a Premium subscriber would open. */
function DatasetStructure({ dataset }: { dataset: Dataset }) {
  const shown = dataset.columns.slice(0, 5)
  const rest = dataset.columns.slice(5)
  const rows = dataset.lastImport?.rowCount
  return (
    <>
      <p className="edition-access-figure">
        {rows ? (
          <>
            <strong>{rows.toLocaleString()}</strong> records in {dataset.columns.length} columns
          </>
        ) : (
          <>
            <strong>{dataset.columns.length}</strong> columns
          </>
        )}
      </p>
      <table className="edition-skeleton-table">
        <caption className="visually-hidden">Columns in {dataset.title}</caption>
        <thead>
          <tr>
            {shown.map((column) => (
              <th key={column.key || column.label} scope="col">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody aria-hidden="true">
          {[0, 1, 2, 3].map((row) => (
            <tr key={row}>
              {shown.map((column) => (
                <td key={column.key || column.label}>
                  <i />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!!rest.length && (
        <p className="edition-meta">Also: {rest.map((column) => column.label).join(', ')}.</p>
      )}
    </>
  )
}
export default async function DatasetViewerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const { payload, user, canReadData } = await frontendContext()
  const { docs } = await payload.find({
    collection: 'datasets',
    where: { slug: { equals: slug } },
    limit: 1,
    overrideAccess: false,
  })
  const dataset = docs[0]
  if (!dataset) notFound()
  const preview = await datasetPreview(dataset)
  return (
    <>
      <SiteNav />
      <div className="page-wide">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href="/datasets">Data</Link>
          <span className="sep">/</span>
          <Link href={`/datasets#${dataset.category}`}>
            {CATEGORY_LABELS[dataset.category || ''] || 'Datasets'}
          </Link>
        </nav>
        <header className="edition-dataset-heading">
          <h1>{dataset.title}</h1>
          <p className="edition-deck">{dataset.description}</p>
          <div className="edition-data-coverage">
            {preview?.first && (
              <span>
                Data coverage:{' '}
                {preview.first === preview.last
                  ? preview.first
                  : `${preview.first}–${preview.last}`}
              </span>
            )}
            {!!preview?.countries && <span>{preview.countries} countries</span>}
            {dataset.lastImport?.importedAt && (
              <span>Dataset updated {formatDate(dataset.lastImport.importedAt)}</span>
            )}
          </div>
        </header>
        {canReadData ? (
          <DatasetGrid datasetId={String(dataset.id)} />
        ) : (
          <AccessPanel
            premium
            signedIn={!!user}
            title="Open the full table"
            description="Premium subscribers can chart and compare records, filter by country and year, and download the complete dataset as CSV or Excel."
          >
            <DatasetStructure dataset={dataset} />
          </AccessPanel>
        )}
      </div>
    </>
  )
}
