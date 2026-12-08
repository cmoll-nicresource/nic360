import { describe, expect, it } from 'vitest'

import { namedSources, sourceLabel, storyDateLabel } from './storySource'

describe('Executive Summary story source line', () => {
  it('dates stories on the US Eastern calendar', () => {
    // 9:30pm in New York on Nov 17 is already Nov 18 in UTC.
    expect(storyDateLabel('2026-11-18T02:30:00.000Z')).toBe('Nov 17, 2026')
    expect(storyDateLabel('2026-11-18T16:07:13.000Z')).toBe('Nov 18, 2026')
    // Daylight saving ends Nov 1, 2026: 11pm EST is 04:00 UTC the next day.
    expect(storyDateLabel('2026-11-02T04:00:00.000Z')).toBe('Nov 1, 2026')
  })
  it('returns no date for missing or invalid values', () => {
    expect(storyDateLabel(null)).toBe('')
    expect(storyDateLabel(undefined)).toBe('')
    expect(storyDateLabel('not a date')).toBe('')
  })
  it('keeps named sources only, trimmed and in order', () => {
    expect(namedSources([{ name: ' Reuters ', url: 'https://r' }, { name: '', url: 'https://x' }, { name: null }, { name: 'Antara' }]))
      .toEqual([{ name: 'Reuters', url: 'https://r' }, { name: 'Antara' }])
    expect(namedSources(null)).toEqual([])
  })
  it('labels one source, several sources, or none', () => {
    expect(sourceLabel(0)).toBeNull()
    expect(sourceLabel(1)).toBe('Source')
    expect(sourceLabel(3)).toBe('Sources')
  })
})
