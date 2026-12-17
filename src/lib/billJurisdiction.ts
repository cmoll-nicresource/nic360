/**
 * Where a bill comes from, for display.
 *
 * Most migrated state bills are indexed only under "United States" (the
 * country), and others carry the whole country > region > state chain, so the
 * first linked location is usually the country. StateNet titles end with a
 * code that names the state and session year, e.g. "(CO26-R.19607)". Display
 * prefers an indexed state, then that code, and only then a broader location.
 */

export const US_JURISDICTIONS: Record<string, string> = {
  AL: 'Alabama',
  AK: 'Alaska',
  AZ: 'Arizona',
  AR: 'Arkansas',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DE: 'Delaware',
  DC: 'District of Columbia',
  FL: 'Florida',
  GA: 'Georgia',
  HI: 'Hawaii',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  IA: 'Iowa',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  ME: 'Maine',
  MD: 'Maryland',
  MA: 'Massachusetts',
  MI: 'Michigan',
  MN: 'Minnesota',
  MS: 'Mississippi',
  MO: 'Missouri',
  MT: 'Montana',
  NE: 'Nebraska',
  NV: 'Nevada',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NY: 'New York',
  NC: 'North Carolina',
  ND: 'North Dakota',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  PR: 'Puerto Rico',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VT: 'Vermont',
  VA: 'Virginia',
  WA: 'Washington',
  WV: 'West Virginia',
  WI: 'Wisconsin',
  WY: 'Wyoming',
}

const CODE_PATTERN = /\(([A-Z]{2})(\d{2})-[^()]+\)\s*$/
const NUMBER_PATTERN = /^([A-Z]{2})\d{2}-/

type LocationLike = { name: string; level?: string | null } | number | string | null | undefined

export type BillJurisdictionInput = {
  title?: string | null
  billNumber?: string | null
  governmentLevel?: string | null
  locations?: LocationLike[] | null
}

/** Two-letter code from the StateNet title or bill-number prefix, if it names a US jurisdiction. */
export function billJurisdictionCode(bill: Pick<BillJurisdictionInput, 'title' | 'billNumber'>) {
  const code = bill.title?.match(CODE_PATTERN)?.[1] || bill.billNumber?.match(NUMBER_PATTERN)?.[1]
  if (!code) return null
  if (code === 'US' || US_JURISDICTIONS[code]) return code
  return null
}

const LEVEL_RANK: Record<string, number> = { city: 4, state: 3, country: 2, region: 1 }

/** Old migrated numbers carry the StateNet code ("US97-S.830"); show the number alone. */
export function billDisplayNumber(billNumber: string | null | undefined): string {
  return (billNumber || '').replace(NUMBER_PATTERN, '').trim()
}

/** The jurisdiction to show for a bill, most specific first. */
export function billJurisdiction(bill: BillJurisdictionInput): string {
  const locations = (bill.locations || []).filter(
    (l): l is { name: string; level?: string | null } => typeof l === 'object' && l !== null,
  )
  const specific = [...locations].sort(
    (a, b) => (LEVEL_RANK[b.level || ''] || 0) - (LEVEL_RANK[a.level || ''] || 0),
  )[0]
  if (specific && (LEVEL_RANK[specific.level || ''] || 0) >= LEVEL_RANK.state) return specific.name
  const code = billJurisdictionCode(bill)
  if (code === 'US') return 'US Congress'
  if (code) return US_JURISDICTIONS[code]
  if (specific) {
    return bill.governmentLevel === 'State/Province' ? `${specific.name}, state level` : specific.name
  }
  if (bill.governmentLevel === 'Federal') return 'Federal'
  if (bill.governmentLevel === 'State/Province') return 'State level'
  return 'Jurisdiction not recorded'
}

/**
 * The title without its trailing StateNet code, which repeats the
 * jurisdiction and bill number shown beside it.
 */
export function billDisplayTitle(title: string | null | undefined): string {
  const value = (title || '').trim()
  const stripped = value.replace(CODE_PATTERN, '').trim()
  return stripped || value
}

/** Title codes a state's bills can carry, e.g. "(CO26-" for each session year. */
export function stateTitleCodes(code: string, fromYear: number, toYear: number) {
  const codes: string[] = []
  for (let year = fromYear; year <= toYear; year++) {
    codes.push(`(${code}${String(year % 100).padStart(2, '0')}-`)
  }
  return codes
}

/** A `?state=` value, if it names a US state, DC or Puerto Rico. */
export function parseStateCode(value: string | string[] | undefined | null): string | null {
  const code = (Array.isArray(value) ? value[0] : value)?.trim().toUpperCase()
  return code && US_JURISDICTIONS[code] ? code : null
}

/**
 * Payload `where` for one state's bills: indexed under the state, or carrying
 * its StateNet title code from any session year since 2010.
 */
export function stateBillWhere(code: string, stateLocationId: number | null, toYear: number) {
  return {
    or: [
      ...stateTitleCodes(code, 2010, toYear).map((prefix) => ({ title: { contains: prefix } })),
      ...(stateLocationId ? [{ locations: { in: [stateLocationId] } }] : []),
    ],
  }
}
