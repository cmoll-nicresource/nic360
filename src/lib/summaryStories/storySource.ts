/**
 * The line under each Executive Summary story: its sources and the story's
 * date, e.g. "Source: Reuters · Dec 7, 2026". Shared by the daily email/web
 * edition and the weekly PDF so both read the same.
 */
export type StorySourceRef = { name?: string | null; url?: string | null }

/** Story date as a US Eastern calendar date: Tobacco Reporter posts are dated in New York. */
export function storyDateLabel(publishedAt: string | null | undefined): string {
  if (!publishedAt) return ''
  const date = new Date(publishedAt)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' })
}

/** Named sources only, trimmed, in order. */
export function namedSources<T extends StorySourceRef>(sources: readonly T[] | null | undefined): (T & { name: string })[] {
  return (sources ?? [])
    .map((source) => ({ ...source, name: (source.name ?? '').trim() }))
    .filter((source) => source.name)
}

/** "Source" or "Sources", or null when there are none (the date then stands alone). */
export function sourceLabel(count: number): string | null {
  return count === 0 ? null : count === 1 ? 'Source' : 'Sources'
}
