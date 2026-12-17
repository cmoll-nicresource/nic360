import { SiteNav } from '@/components/SiteNav'
import { DatasetCard } from '@/components/frontend/DatasetCard'
import { SectionHeading } from '@/components/frontend/Editorial'
import { frontendContext } from '@/lib/frontendContext'
export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Data',
  description: 'Explore market, tax and trade intelligence.',
}
const categories = [
  {
    value: 'policy',
    title: 'Policy and tax',
    description: 'Excise and consumption tax rates by country and US state.',
  },
  {
    value: 'markets',
    title: 'Markets',
    description: 'Market share by brand and company, production, consumption and smokers.',
  },
  {
    value: 'trade',
    title: 'Trade',
    description: 'US imports and exports by commodity and country, and import tariffs.',
  },
]
export default async function DatasetsPage() {
  const { payload, canReadData } = await frontendContext()
  const { docs } = await payload.find({
    collection: 'datasets',
    limit: 100,
    sort: 'title',
    depth: 0,
    overrideAccess: false,
  })
  return (
    <>
      <SiteNav />
      <header className="header-band">
        <div className="header-band-inner">
          <div>
            <h1>Data</h1>
            <p>
              Market, tax and trade datasets. Compare records, filter by country and year, and
              download the complete tables.
            </p>
          </div>
          <span className="header-band-meta">
            {docs.length} datasets,{' '}
            {canReadData ? 'included in your Premium access' : 'included with Premium'}
          </span>
        </div>
      </header>
      <div className="page-wide">
        <nav className="edition-shortcuts" aria-label="Data categories">
          {categories.map((c) => (
            <a key={c.value} href={`#${c.value}`}>
              {c.title}
            </a>
          ))}
        </nav>
        {categories.map((category) => (
          <section key={category.value} id={category.value} className="edition-section">
            <SectionHeading title={category.title}>
              <p className="muted">{category.description}</p>
            </SectionHeading>
            <div className="edition-dataset-grid">
              {docs
                .filter((d) => d.category === category.value)
                .map((dataset) => (
                  <DatasetCard key={dataset.id} dataset={dataset} />
                ))}
            </div>
          </section>
        ))}
        {!docs.length && (
          <p className="muted">New datasets will appear here as they become available.</p>
        )}
      </div>
    </>
  )
}
