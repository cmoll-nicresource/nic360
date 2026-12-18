/** Preview is rolled back by default; use --apply before deploying to an existing database. */
import 'dotenv/config'
import fs from 'node:fs/promises'
import pg from 'pg'

async function main() {
  if (!process.env.DATABASE_URI) throw new Error('DATABASE_URI is required')
  const source = await fs.readFile(new URL('./publicationAdArtworks.sql', import.meta.url), 'utf8')
  const apply = process.argv.includes('--apply')
  const client = new pg.Client({ connectionString: process.env.DATABASE_URI })
  await client.connect()
  try {
    await client.query(apply ? source : source.replace(/COMMIT;\s*$/, 'ROLLBACK;'))
    const { rows } = await client.query(
      `SELECT (SELECT count(*) FROM public.publication_ads)::int AS ads,
              (SELECT count(DISTINCT _parent_id) FROM public.publication_ads_artworks)::int AS with_artwork`,
    ).catch(() => ({ rows: [] as { ads: number; with_artwork: number }[] }))
    if (rows[0]) console.log(`${rows[0].with_artwork} of ${rows[0].ads} ads have artwork.`)
    console.log(apply ? 'Publication ad artworks applied.' : 'Publication ad artworks preview succeeded and rolled back.')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    await client.end()
  }
}
main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
