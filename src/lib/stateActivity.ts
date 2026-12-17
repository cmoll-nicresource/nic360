import { US_JURISDICTIONS, billJurisdictionCode, type BillJurisdictionInput } from './billJurisdiction'

/**
 * Tile positions for a US map where every state is one equal square, so small
 * states stay readable and clickable. [column, row] on an 11 x 8 grid.
 */
export const STATE_TILES: Record<string, [number, number]> = {
  AK: [0, 0], ME: [10, 0],
  VT: [9, 1], NH: [10, 1],
  WA: [0, 2], ID: [1, 2], MT: [2, 2], ND: [3, 2], MN: [4, 2], IL: [5, 2], WI: [6, 2], MI: [7, 2], NY: [8, 2], RI: [9, 2], MA: [10, 2],
  OR: [0, 3], NV: [1, 3], WY: [2, 3], SD: [3, 3], IA: [4, 3], IN: [5, 3], OH: [6, 3], PA: [7, 3], NJ: [8, 3], CT: [9, 3],
  CA: [0, 4], UT: [1, 4], CO: [2, 4], NE: [3, 4], MO: [4, 4], KY: [5, 4], WV: [6, 4], VA: [7, 4], MD: [8, 4], DE: [9, 4],
  AZ: [1, 5], NM: [2, 5], KS: [3, 5], AR: [4, 5], TN: [5, 5], NC: [6, 5], SC: [7, 5], DC: [8, 5],
  OK: [3, 6], LA: [4, 6], MS: [5, 6], AL: [6, 6], GA: [7, 6],
  HI: [0, 7], TX: [3, 7], FL: [8, 7], PR: [10, 7],
}

const CODE_BY_NAME = Object.fromEntries(
  Object.entries(US_JURISDICTIONS).map(([code, name]) => [name.toLowerCase(), code]),
)

/** The US state (or DC/PR) a bill belongs to, from its indexed state or its StateNet code. */
export function billStateCode(bill: BillJurisdictionInput): string | null {
  for (const location of bill.locations || []) {
    if (typeof location === 'object' && location?.level === 'state') {
      const code = CODE_BY_NAME[location.name.toLowerCase()]
      if (code) return code
    }
  }
  const code = billJurisdictionCode(bill)
  return code && code !== 'US' ? code : null
}

/** Bills per state; bills whose state cannot be identified are counted separately. */
export function stateBillCounts(bills: BillJurisdictionInput[]) {
  const counts: Record<string, number> = {}
  let unattributed = 0
  for (const bill of bills) {
    const code = billStateCode(bill)
    if (code) counts[code] = (counts[code] || 0) + 1
    else unattributed++
  }
  return { counts, unattributed }
}

/** Fixed, legend-friendly steps, so a shade means the same thing every month. */
export const ACTIVITY_STEPS = [
  { min: 0, label: 'None' },
  { min: 1, label: '1–4' },
  { min: 5, label: '5–9' },
  { min: 10, label: '10–19' },
  { min: 20, label: '20 or more' },
] as const

export function activityLevel(count: number) {
  let level = 0
  ACTIVITY_STEPS.forEach((step, index) => {
    if (count >= step.min) level = index
  })
  return level
}
