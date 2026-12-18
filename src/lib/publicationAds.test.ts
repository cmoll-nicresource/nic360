import { describe, expect, it } from 'vitest'

import type { PublicationAd } from '@/payload-types'

import {
  adChoiceIds,
  adSlotCount,
  adsForSlots,
  artworkPeriodIndex,
  artworkPeriodStart,
  artworkSchedule,
  artworkSettingsProblem,
  buildActiveAdsWhere,
  cycleArtworkIndex,
  isAdSlotBeforeIndex,
  isValidAdWindow,
  pickAdArtwork,
  placeAd,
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

// December 2026: Mondays fall on Nov 30, Dec 7, 14, 21 and 28.
const day = (date: string) => `${date}T05:00:00.000Z` // midnight US Eastern, as the admin date picker stores it
const iso = (date: Date) => date.toISOString().slice(0, 10)

describe('artwork cycle periods', () => {
  it('starts weeks on Monday, half-months on the 1st and 16th, months on the 1st', () => {
    expect(iso(artworkPeriodStart(artworkPeriodIndex(day('2026-12-02'), 'weekly'), 'weekly'))).toBe('2026-11-30')
    expect(iso(artworkPeriodStart(artworkPeriodIndex(day('2026-12-06'), 'weekly'), 'weekly'))).toBe('2026-11-30')
    expect(iso(artworkPeriodStart(artworkPeriodIndex(day('2026-12-07'), 'weekly'), 'weekly'))).toBe('2026-12-07')
    expect(iso(artworkPeriodStart(artworkPeriodIndex(day('2026-12-15'), 'semi-monthly'), 'semi-monthly'))).toBe('2026-12-01')
    expect(iso(artworkPeriodStart(artworkPeriodIndex(day('2026-12-16'), 'semi-monthly'), 'semi-monthly'))).toBe('2026-12-16')
    expect(iso(artworkPeriodStart(artworkPeriodIndex(day('2027-02-28'), 'monthly'), 'monthly'))).toBe('2027-02-01')
  })

  it('numbers periods consecutively across month and year ends', () => {
    expect(artworkPeriodIndex(day('2027-01-01'), 'semi-monthly') - artworkPeriodIndex(day('2026-12-31'), 'semi-monthly')).toBe(1)
    expect(artworkPeriodIndex(day('2027-01-04'), 'weekly') - artworkPeriodIndex(day('2027-01-03'), 'weekly')).toBe(1)
    expect(artworkPeriodIndex(day('2027-01-15'), 'monthly') - artworkPeriodIndex(day('2026-12-31'), 'monthly')).toBe(1)
  })
})

describe('cycleArtworkIndex', () => {
  it('weekly: the first artwork for the week the campaign starts, then one per Monday, wrapping round', () => {
    const start = day('2026-12-02') // a Wednesday
    const at = (date: string) => cycleArtworkIndex(3, 'weekly', start, day(date))
    expect([at('2026-12-02'), at('2026-12-06'), at('2026-12-07'), at('2026-12-14'), at('2026-12-21')]).toEqual([0, 0, 1, 2, 0])
  })

  it('semi-monthly: changes on the 16th and the 1st', () => {
    const start = day('2026-12-10')
    const at = (date: string) => cycleArtworkIndex(3, 'semi-monthly', start, day(date))
    expect([at('2026-12-15'), at('2026-12-16'), at('2026-12-31'), at('2027-01-01'), at('2027-01-16')]).toEqual([0, 1, 1, 2, 0])
  })

  it('monthly: changes on the 1st, across the year end', () => {
    const start = day('2026-12-20')
    const at = (date: string) => cycleArtworkIndex(2, 'monthly', start, day(date))
    expect([at('2026-12-31'), at('2027-01-01'), at('2027-02-28'), at('2027-03-01')]).toEqual([0, 1, 0, 1])
  })

  it('shows the first artwork before the campaign starts, and always when there is only one', () => {
    expect(cycleArtworkIndex(3, 'weekly', day('2026-12-14'), day('2026-11-02'))).toBe(0)
    expect(cycleArtworkIndex(1, 'weekly', day('2026-12-01'), day('2027-06-01'))).toBe(0)
    expect(cycleArtworkIndex(0, 'monthly', day('2026-12-01'), day('2027-06-01'))).toBe(0)
  })
})

describe('pickAdArtwork', () => {
  const artworks = [{ name: 'a' }, { name: 'b', current: true }, { name: 'c' }]
  const ad = { artworks, startDate: day('2026-12-02') }

  it('manual: the artwork marked as running, else the first', () => {
    expect(pickAdArtwork({ ...ad, artworkMode: 'manual' }, day('2026-12-21'))?.name).toBe('b')
    expect(pickAdArtwork({ ...ad, artworks: artworks.map(({ name }) => ({ name, current: false })) }, day('2026-12-21'))?.name).toBe('a')
  })

  it('cycle: by the date, ignoring the running mark', () => {
    const cycling = { ...ad, artworkMode: 'cycle' as const, cycleEvery: 'weekly' as const }
    expect(pickAdArtwork(cycling, day('2026-12-03'))?.name).toBe('a')
    expect(pickAdArtwork(cycling, day('2026-12-14'))?.name).toBe('c')
  })

  it('falls back to the running mark when a cycle has no period, and to null without artwork', () => {
    expect(pickAdArtwork({ ...ad, artworkMode: 'cycle', cycleEvery: null }, day('2026-12-14'))?.name).toBe('b')
    expect(pickAdArtwork({ ...ad, artworks: [] }, day('2026-12-14'))).toBeNull()
    expect(pickAdArtwork({ ...ad, artworks: null }, day('2026-12-14'))).toBeNull()
  })
})

describe('placeAd', () => {
  const base = { id: 4, rank: 1, startDate: day('2026-12-02'), artworkMode: 'cycle', cycleEvery: 'weekly' } as const
  it('attaches the populated image of the artwork for the date', () => {
    const ad = { ...base, artworks: [{ image: { id: 1, url: '/one.png' } }, { image: { id: 2, url: '/two.png' } }] } as unknown as PublicationAd
    expect(placeAd(ad, day('2026-12-02')).artwork?.url).toBe('/one.png')
    expect(placeAd(ad, day('2026-12-08')).artwork?.url).toBe('/two.png')
  })
  it('has no artwork when the image is not populated or the ad has none', () => {
    expect(placeAd({ ...base, artworks: [{ image: 1 }] } as unknown as PublicationAd, day('2026-12-02')).artwork).toBeNull()
    expect(placeAd({ ...base, artworks: [] } as unknown as PublicationAd, day('2026-12-02')).artwork).toBeNull()
  })
})

describe('artworkSettingsProblem', () => {
  it('needs at least one artwork', () => {
    expect(artworkSettingsProblem([], 'cycle')).toMatch(/at least one/)
    expect(artworkSettingsProblem(null, 'manual')).toMatch(/at least one/)
  })
  it('manual: exactly one running artwork once there are several', () => {
    expect(artworkSettingsProblem([{}], 'manual')).toBeNull()
    expect(artworkSettingsProblem([{}, { current: true }], 'manual')).toBeNull()
    expect(artworkSettingsProblem([{}, {}], 'manual')).toMatch(/which artwork is running/)
    expect(artworkSettingsProblem([{ current: true }, { current: true }], undefined)).toMatch(/only one/)
  })
  it('cycle: running marks do not matter', () => {
    expect(artworkSettingsProblem([{ current: true }, { current: true }], 'cycle')).toBeNull()
    expect(artworkSettingsProblem([{}, {}], 'cycle')).toBeNull()
  })
})

describe('artworkSchedule', () => {
  const show = (entries: ReturnType<typeof artworkSchedule>) => entries.map((e) => `${iso(e.from)}..${iso(e.to)}:${e.artworkIndex}`)

  it('lists each period clipped to the campaign, with its artwork', () => {
    expect(show(artworkSchedule(2, 'weekly', day('2026-12-02'), day('2026-12-18'), day('2026-11-20')))).toEqual([
      '2026-12-02..2026-12-06:0',
      '2026-12-07..2026-12-13:1',
      '2026-12-14..2026-12-18:0',
    ])
  })

  it('starts from the current period and stops at the limit', () => {
    expect(show(artworkSchedule(3, 'semi-monthly', day('2026-12-10'), day('2027-12-31'), day('2027-01-20'), 2))).toEqual([
      '2027-01-16..2027-01-31:0',
      '2027-02-01..2027-02-15:1',
    ])
  })

  it('is empty for an ended campaign, a reversed window or no artwork', () => {
    expect(artworkSchedule(2, 'monthly', day('2026-10-01'), day('2026-11-30'), day('2026-12-18'))).toEqual([])
    expect(artworkSchedule(2, 'monthly', day('2026-12-01'), day('2026-11-30'), day('2026-11-01'))).toEqual([])
    expect(artworkSchedule(0, 'monthly', day('2026-12-01'), day('2027-11-30'), day('2026-11-01'))).toEqual([])
  })
})
