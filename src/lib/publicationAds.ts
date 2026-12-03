import type { Payload, Where } from 'payload'

import type { PublicationAd, PublicationIssue } from '@/payload-types'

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

/** An issue's ad slots: the publication's currently-active ads, ranked, with the editor's choices applied where ads share a rank. */
export async function getIssueAdSlots(
  payload: Payload,
  publicationId: number,
  slotCount: number,
  chosenAdIds: readonly number[] = [],
  now: Date = new Date(),
): Promise<AdSlotPlan<PublicationAd>[]> {
  if (slotCount <= 0) return []

  const { docs } = await payload.find({
    collection: 'publication-ads',
    where: buildActiveAdsWhere(publicationId, now),
    sort: ['rank', 'id'],
    pagination: false,
    depth: 1,
    overrideAccess: true,
  })
  return planAdSlots(docs, slotCount, chosenAdIds)
}
