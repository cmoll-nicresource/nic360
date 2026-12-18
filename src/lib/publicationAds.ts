import type { Payload, Where } from 'payload'

import type { Media, PublicationAd, PublicationIssue } from '@/payload-types'

/** How often a cycling ad moves to its next artwork. Periods are calendar-aligned in UTC, like every other calendar date here (see formatDate). */
export const ARTWORK_CYCLES = ['weekly', 'semi-monthly', 'monthly'] as const
export type ArtworkCycle = (typeof ARTWORK_CYCLES)[number]

const DAY_MS = 86_400_000

/**
 * A running number for the calendar period containing `date`: weeks run
 * Monday–Sunday, semi-monthly halves are the 1st–15th and 16th–end, months are
 * calendar months. Consecutive periods have consecutive numbers.
 */
export function artworkPeriodIndex(date: Date | string, cycle: ArtworkCycle): number {
  const d = new Date(date)
  const months = d.getUTCFullYear() * 12 + d.getUTCMonth()
  if (cycle === 'monthly') return months
  if (cycle === 'semi-monthly') return months * 2 + (d.getUTCDate() > 15 ? 1 : 0)
  // 1970-01-01 was a Thursday; counting from Monday 1969-12-29 makes weeks start on Monday.
  return Math.floor((Math.floor(d.getTime() / DAY_MS) + 3) / 7)
}

/** The first day (00:00 UTC) of the period with this running number; the inverse of artworkPeriodIndex. */
export function artworkPeriodStart(index: number, cycle: ArtworkCycle): Date {
  if (cycle === 'weekly') return new Date((index * 7 - 3) * DAY_MS)
  const months = cycle === 'monthly' ? index : Math.floor(index / 2)
  const day = cycle === 'semi-monthly' && index % 2 === 1 ? 16 : 1
  return new Date(Date.UTC(Math.floor(months / 12), months % 12, day))
}

/**
 * Which artwork (0-based) a cycling ad shows on `at`: the first artwork for
 * the period containing the campaign's start date, the next one each period
 * after, wrapping round. Dates before the start show the first artwork.
 */
export function cycleArtworkIndex(count: number, cycle: ArtworkCycle, startDate: Date | string, at: Date | string): number {
  if (count <= 1) return 0
  const elapsed = artworkPeriodIndex(at, cycle) - artworkPeriodIndex(startDate, cycle)
  return elapsed <= 0 ? 0 : elapsed % count
}

type ArtworkChoice = { current?: boolean | null }
type ArtworkSettings<A extends ArtworkChoice> = {
  artworks?: A[] | null
  artworkMode?: 'manual' | 'cycle' | null
  cycleEvery?: ArtworkCycle | null
  startDate: Date | string
}

/** The artwork an ad shows on `at`: by its cycle, or the one marked as running (else the first). Null when it has none. */
export function pickAdArtwork<A extends ArtworkChoice>(ad: ArtworkSettings<A>, at: Date | string): A | null {
  const artworks = ad.artworks ?? []
  if (!artworks.length) return null
  if (ad.artworkMode === 'cycle' && ad.cycleEvery)
    return artworks[cycleArtworkIndex(artworks.length, ad.cycleEvery, ad.startDate, at)]
  return artworks.find((artwork) => artwork.current) ?? artworks[0]
}

/** What's wrong with an ad's artwork settings, or null. Shared by the collection's validation and its tests. */
export function artworkSettingsProblem(
  artworks: readonly ArtworkChoice[] | null | undefined,
  mode: string | null | undefined,
): string | null {
  const rows = artworks ?? []
  if (!rows.length) return 'Add at least one artwork.'
  if (mode === 'cycle') return null
  const running = rows.filter((artwork) => artwork.current).length
  if (running > 1) return 'Mark only one artwork as running.'
  if (!running && rows.length > 1) return 'Mark which artwork is running now.'
  return null
}

export type ArtworkScheduleEntry = { from: Date; to: Date; artworkIndex: number }

/**
 * The cycle's upcoming periods within the campaign, from the one containing
 * `from` (or the start, if later), at most `limit` of them. Each period is
 * clipped to the campaign's start and end dates.
 */
export function artworkSchedule(
  count: number,
  cycle: ArtworkCycle,
  startDate: Date | string,
  endDate: Date | string,
  from: Date | string,
  limit = 6,
): ArtworkScheduleEntry[] {
  if (count <= 0) return []
  const start = new Date(startDate)
  const end = new Date(endDate)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return []
  const first = Math.max(artworkPeriodIndex(start, cycle), artworkPeriodIndex(from, cycle))
  const last = artworkPeriodIndex(end, cycle)
  const entries: ArtworkScheduleEntry[] = []
  for (let index = first; index <= last && entries.length < limit; index++) {
    const periodFrom = artworkPeriodStart(index, cycle)
    const periodTo = new Date(artworkPeriodStart(index + 1, cycle).getTime() - DAY_MS)
    entries.push({
      from: periodFrom < start ? start : periodFrom,
      to: periodTo > end ? end : periodTo,
      artworkIndex: cycleArtworkIndex(count, cycle, start, periodFrom < start ? start : periodFrom),
    })
  }
  return entries
}

/** An ad placed in an issue, with the artwork it shows there. */
export type PlacedAd = PublicationAd & { artwork: Media | null }

/** What the email and web renderers need from a placed ad. */
export type RenderableAd = Pick<PlacedAd, 'id' | 'artwork'>

/** Attaches the artwork each ad shows on `at` (the issue's date). */
export function placeAd(ad: PublicationAd, at: Date | string): PlacedAd {
  const image = pickAdArtwork(ad, at)?.image
  return { ...ad, artwork: image && typeof image === 'object' ? image : null }
}

/** How many ad slots an issue has: one before item 1, then one more every 2 items after. */
export function adSlotCount(itemCount: number): number {
  if (itemCount <= 0) return 0
  return Math.ceil(itemCount / 2)
}

// pdf-report issues have no story list to slot ads between, so they allow a
// flat handful of ad slots instead of a real item count.
export const PDF_REPORT_AD_ITEM_CAP = 10

/** The item count that sizes an issue's ad slots (see adSlotCount). */
export function issueAdItemCount(issue: Pick<PublicationIssue, 'format' | 'sections' | 'stories'>): number {
  if (issue.format === 'excerpt-list') return (issue.sections ?? []).reduce((n, s) => n + (s.items?.length ?? 0), 0)
  if (issue.format === 'story-list') return issue.stories?.length ?? 0
  if (issue.format === 'pdf-report') return PDF_REPORT_AD_ITEM_CAP
  // The weekly story PDF carries one advertiser (after its contents); the email shows the same ad.
  if (issue.format === 'story-digest') return 1
  return 0
}

/** True if an ad slot falls immediately before the item at this 0-indexed position (before item 0, 2, 4, …). Shared by the email and web renderers so both place ads the same way. */
export function isAdSlotBeforeIndex(index: number): boolean {
  return index % 2 === 0
}

/** A campaign's start date must be on or before its end date. */
export function isValidAdWindow(startDate: Date | string, endDate: Date | string): boolean {
  return new Date(startDate).getTime() <= new Date(endDate).getTime()
}

export function buildActiveAdsWhere(publicationId: number, now: Date): Where {
  const iso = now.toISOString()
  return {
    and: [
      { publication: { equals: publicationId } },
      { startDate: { less_than_equal: iso } },
      { endDate: { greater_than_equal: iso } },
    ],
  }
}

/**
 * One ad slot of an issue. Ads that share a rank are alternatives for the
 * same slot (e.g. the Daily Executive Summary's top slot sold Mon/Wed/Fri to
 * one advertiser and Tue/Thu to another): the editor picks one per issue.
 */
export type AdSlotPlan<T extends { id: number; rank: number }> = {
  rank: number
  /** The active ads at this rank, lowest id first. */
  options: T[]
  /** The ad that runs here: the only option, or the editor's choice; null while a choice is still needed. */
  ad: T | null
}

/**
 * Groups ranked ads into an issue's slots, low rank first, capped at
 * `slotCount` slots. A slot with several ads at the same rank takes the one
 * named in `chosenAdIds`, or stays unresolved.
 */
export function planAdSlots<T extends { id: number; rank: number }>(
  ads: readonly T[],
  slotCount: number,
  chosenAdIds: readonly number[] = [],
): AdSlotPlan<T>[] {
  const chosen = new Set(chosenAdIds)
  const sorted = [...ads].sort((a, b) => a.rank - b.rank || a.id - b.id)
  const slots: AdSlotPlan<T>[] = []
  for (const ad of sorted) {
    const last = slots.at(-1)
    if (last && last.rank === ad.rank) last.options.push(ad)
    else if (slots.length < slotCount) slots.push({ rank: ad.rank, options: [ad], ad: null })
    else break
  }
  for (const slot of slots)
    slot.ad = slot.options.length === 1 ? slot.options[0] : (slot.options.find((ad) => chosen.has(ad.id)) ?? null)
  return slots
}

/** The ads to render, one per slot. A slot still awaiting a choice shows its first option, so previews and the web edition never leave a gap. */
export function adsForSlots<T extends { id: number; rank: number }>(slots: readonly AdSlotPlan<T>[]): T[] {
  return slots.map((slot) => slot.ad ?? slot.options[0])
}

/** What the editor still has to choose before the issue can be sent, or null when every slot is settled. */
export function unresolvedAdSlotsMessage(
  slots: readonly AdSlotPlan<{ id: number; rank: number; advertiser: string }>[],
): string | null {
  const open = slots.flatMap((slot, index) =>
    slot.ad ? [] : [`ad slot ${index + 1} (rank ${slot.rank}: ${slot.options.map((ad) => ad.advertiser).join(' or ')})`],
  )
  if (!open.length) return null
  return `Choose which ad runs in ${open.join(' and ')} under “Ads in this issue”, then save the issue.`
}

/** The ad ids stored in an issue's `adChoices`, whether populated or not. */
export function adChoiceIds(value: readonly (number | { id: number })[] | null | undefined): number[] {
  return (value ?? []).flatMap((entry) => {
    const id = typeof entry === 'object' && entry ? entry.id : entry
    return typeof id === 'number' && Number.isSafeInteger(id) ? [id] : []
  })
}

/**
 * An issue's ad slots: the publication's currently-active ads, ranked, with
 * the editor's choices applied where ads share a rank. Each ad carries the
 * artwork it shows on the issue's date, so a preview, the send and the web
 * edition of one issue all show the same artwork.
 */
export async function getIssueAdSlots(
  payload: Payload,
  publicationId: number,
  slotCount: number,
  chosenAdIds: readonly number[] = [],
  { issueDate, now = new Date() }: { issueDate?: Date | string | null; now?: Date } = {},
): Promise<AdSlotPlan<PlacedAd>[]> {
  if (slotCount <= 0) return []

  const { docs } = await payload.find({
    collection: 'publication-ads',
    where: buildActiveAdsWhere(publicationId, now),
    sort: ['rank', 'id'],
    pagination: false,
    depth: 1,
    overrideAccess: true,
  })
  const artworkDate = issueDate && !Number.isNaN(new Date(issueDate).getTime()) ? issueDate : now
  return planAdSlots(
    docs.map((ad) => placeAd(ad, artworkDate)),
    slotCount,
    chosenAdIds,
  )
}
