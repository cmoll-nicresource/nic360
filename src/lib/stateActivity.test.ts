import { describe, expect, it } from 'vitest'

import { US_JURISDICTIONS } from './billJurisdiction'
import { STATE_TILES, activityLevel, billStateCode, stateBillCounts } from './stateActivity'

describe('STATE_TILES', () => {
  it('places every state, DC and Puerto Rico on its own square', () => {
    expect(Object.keys(STATE_TILES).sort()).toEqual(Object.keys(US_JURISDICTIONS).sort())
    const cells = Object.values(STATE_TILES).map(([c, r]) => `${c},${r}`)
    expect(new Set(cells).size).toBe(cells.length)
  })
})

describe('billStateCode', () => {
  it('prefers an indexed state and falls back to the title code', () => {
    expect(billStateCode({ locations: [{ name: 'Ohio', level: 'state' }], title: 'X (NY26-A.1)' })).toBe('OH')
    expect(billStateCode({ title: 'Concerns Permits (CO26-R.19607)' })).toBe('CO')
  })

  it('leaves out federal bills and non-US states', () => {
    expect(billStateCode({ title: 'Act (US26-H.1)' })).toBeNull()
    expect(billStateCode({ locations: [{ name: 'Alberta', level: 'state' }], title: 'A Bill' })).toBeNull()
  })
})

describe('stateBillCounts', () => {
  it('counts bills per state and reports the rest', () => {
    expect(
      stateBillCounts([
        { title: 'A (NJ26-A.1)' },
        { title: 'B (NJ26-A.2)' },
        { title: 'C (WV26-H.3)' },
        { title: 'A Bill That Would Tax Vapor' },
      ]),
    ).toEqual({ counts: { NJ: 2, WV: 1 }, unattributed: 1 })
  })
})

describe('activityLevel', () => {
  it('uses fixed steps', () => {
    expect([0, 1, 4, 5, 9, 10, 19, 20, 300].map(activityLevel)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4])
  })
})
