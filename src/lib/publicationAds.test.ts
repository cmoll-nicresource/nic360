import { describe, expect, it } from 'vitest'

import {
  adChoiceIds,
  adSlotCount,
  adsForSlots,
  buildActiveAdsWhere,
  isAdSlotBeforeIndex,
  isValidAdWindow,
  planAdSlots,
  unresolvedAdSlotsMessage,
} from './publicationAds'

describe('adSlotCount', () => {
  it('has no slots for an empty issue', () => {
    expect(adSlotCount(0)).toBe(0)
    expect(adSlotCount(-1)).toBe(0)
  })

  it('matches the worked example: 1 slot for 1 item, up to 3 slots for 5 items', () => {
    expect(adSlotCount(1)).toBe(1)
    expect(adSlotCount(2)).toBe(1)
    expect(adSlotCount(3)).toBe(2)
    expect(adSlotCount(4)).toBe(2)
    expect(adSlotCount(5)).toBe(3)
    expect(adSlotCount(6)).toBe(3)
  })
})

describe('isAdSlotBeforeIndex', () => {
  it('places slots before items 0, 2, 4… (i.e. story 1, 3, 5…)', () => {
    expect(isAdSlotBeforeIndex(0)).toBe(true)
    expect(isAdSlotBeforeIndex(1)).toBe(false)
    expect(isAdSlotBeforeIndex(2)).toBe(true)
    expect(isAdSlotBeforeIndex(3)).toBe(false)
    expect(isAdSlotBeforeIndex(4)).toBe(true)
  })
})

describe('isValidAdWindow', () => {
  it('accepts an end date on or after the start date', () => {
    expect(isValidAdWindow('2026-01-01', '2026-01-31')).toBe(true)
    expect(isValidAdWindow('2026-01-01', '2026-01-01')).toBe(true)
  })

  it('rejects an end date before the start date', () => {
    expect(isValidAdWindow('2026-01-31', '2026-01-01')).toBe(false)
  })
})

describe('buildActiveAdsWhere', () => {
  it('filters by publication and an active campaign window', () => {
    const now = new Date('2026-06-15T00:00:00.000Z')
    expect(buildActiveAdsWhere(42, now)).toEqual({
      and: [
        { publication: { equals: 42 } },
        { startDate: { less_than_equal: '2026-06-15T00:00:00.000Z' } },
        { endDate: { greater_than_equal: '2026-06-15T00:00:00.000Z' } },
      ],
    })
  })
})

describe('planAdSlots', () => {
  const ad = (id: number, rank: number, advertiser = `Ad ${id}`) => ({ id, rank, advertiser })

  it('fills one slot per rank, low rank first, regardless of input order', () => {
    const slots = planAdSlots([ad(3, 2), ad(1, 1), ad(5, 3)], 3)
    expect(slots.map((s) => s.ad?.id)).toEqual([1, 3, 5])
  })

  it('caps at the issue’s slot count', () => {
    expect(planAdSlots([ad(1, 1), ad(2, 2), ad(3, 3)], 2).map((s) => s.rank)).toEqual([1, 2])
    expect(planAdSlots([ad(1, 1)], 0)).toEqual([])
  })

  it('treats ads that share a rank as alternatives for one slot, not extra slots', () => {
    const slots = planAdSlots([ad(1, 1, 'Mon/Wed/Fri'), ad(2, 1, 'Tue/Thu'), ad(3, 2)], 2)
    expect(slots).toHaveLength(2)
    expect(slots[0].options.map((o) => o.id)).toEqual([1, 2])
    expect(slots[0].ad).toBeNull()
    expect(slots[1].ad?.id).toBe(3)
  })

  it('keeps every alternative of the last slot even past the cap', () => {
    const slots = planAdSlots([ad(1, 1), ad(2, 1), ad(3, 1), ad(4, 2)], 1)
    expect(slots).toHaveLength(1)
    expect(slots[0].options.map((o) => o.id)).toEqual([1, 2, 3])
  })

  it('applies the editor’s choice for a shared rank', () => {
    const slots = planAdSlots([ad(1, 1), ad(2, 1), ad(3, 2)], 2, [2])
    expect(slots.map((s) => s.ad?.id)).toEqual([2, 3])
  })

  it('ignores choices for ads that are no longer options', () => {
    const slots = planAdSlots([ad(1, 1), ad(2, 1)], 1, [9])
    expect(slots[0].ad).toBeNull()
  })

  it('needs no choice when a shared rank is down to one active ad', () => {
    expect(planAdSlots([ad(2, 1)], 1, [1])[0].ad?.id).toBe(2)
  })
})

describe('adsForSlots', () => {
  it('shows the first option for a slot still awaiting a choice', () => {
    const slots = planAdSlots([{ id: 4, rank: 1 }, { id: 2, rank: 1 }, { id: 7, rank: 2 }], 2)
    expect(adsForSlots(slots).map((a) => a.id)).toEqual([2, 7])
  })
})

describe('unresolvedAdSlotsMessage', () => {
  it('is null when every slot is settled', () => {
    const slots = planAdSlots([{ id: 1, rank: 1, advertiser: 'A' }, { id: 2, rank: 1, advertiser: 'B' }], 1, [1])
    expect(unresolvedAdSlotsMessage(slots)).toBeNull()
    expect(unresolvedAdSlotsMessage([])).toBeNull()
  })

  it('names each open slot and its advertisers', () => {
    const slots = planAdSlots(
      [
        { id: 1, rank: 1, advertiser: 'Acme' },
        { id: 2, rank: 1, advertiser: 'Bolt' },
        { id: 3, rank: 2, advertiser: 'Cole' },
        { id: 4, rank: 3, advertiser: 'Dune' },
        { id: 5, rank: 3, advertiser: 'Echo' },
      ],
      3,
    )
    expect(unresolvedAdSlotsMessage(slots)).toBe(
      'Choose which ad runs in ad slot 1 (rank 1: Acme or Bolt) and ad slot 3 (rank 3: Dune or Echo) under “Ads in this issue”, then save the issue.',
    )
  })
})

describe('adChoiceIds', () => {
  it('reads ids from stored or populated values and drops junk', () => {
    expect(adChoiceIds([1, { id: 2 }])).toEqual([1, 2])
    expect(adChoiceIds(null)).toEqual([])
    expect(adChoiceIds([Number.NaN, 1.5] as number[])).toEqual([])
  })
})
