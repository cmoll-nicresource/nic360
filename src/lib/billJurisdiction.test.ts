import { describe, expect, it } from 'vitest'

import {
  billDisplayNumber,
  billDisplayTitle,
  billJurisdiction,
  billJurisdictionCode,
  parseStateCode,
  stateBillWhere,
  stateTitleCodes,
} from './billJurisdiction'

const country = { name: 'United States', level: 'country' }
const region = { name: 'North America', level: 'region' }

describe('billJurisdiction', () => {
  it('uses the state code when the bill is indexed only under the country', () => {
    expect(
      billJurisdiction({
        title: 'Concerns Tobacco Festival Permits (CO26-R.19607)',
        governmentLevel: 'State/Province',
        locations: [country],
      }),
    ).toBe('Colorado')
  })

  it('prefers an indexed state over the country listed first', () => {
    expect(
      billJurisdiction({
        title: 'A Bill That Would Tax Vapor Products',
        locations: [country, region, { name: 'Ohio', level: 'state' }],
      }),
    ).toBe('Ohio')
  })

  it('reads the code from the bill number on old records', () => {
    expect(billJurisdiction({ title: 'Defines tobacconists', billNumber: 'LA98-S.55' })).toBe('Louisiana')
    expect(billJurisdiction({ title: '105th Congress', billNumber: 'US98-S.1725' })).toBe('US Congress')
  })

  it('says a state bill is state level when the state is unknown, instead of naming the country alone', () => {
    expect(
      billJurisdiction({ title: 'A Bill That Would Ban Flavors', governmentLevel: 'State/Province', locations: [country] }),
    ).toBe('United States, state level')
    expect(billJurisdiction({ title: 'A Bill', locations: [country] })).toBe('United States')
    expect(billJurisdiction({ title: 'A Bill' })).toBe('Jurisdiction not recorded')
  })

  it('ignores codes that are not US jurisdictions and unpopulated relationships', () => {
    expect(billJurisdictionCode({ title: 'Something (ZZ26-H.1)' })).toBeNull()
    expect(billJurisdiction({ title: 'Something (ZZ26-H.1)', locations: [3, country] })).toBe('United States')
  })
})

describe('billDisplayTitle', () => {
  it('drops the trailing StateNet code', () => {
    expect(billDisplayTitle('Prohibits Disposable Vaporizers (PR26-H.1465)')).toBe('Prohibits Disposable Vaporizers')
  })

  it('keeps other parentheses and never returns an empty title', () => {
    expect(billDisplayTitle('Tobacco 21 (Smoking Age) Act')).toBe('Tobacco 21 (Smoking Age) Act')
    expect(billDisplayTitle('(NY26-A.1)')).toBe('(NY26-A.1)')
    expect(billDisplayTitle(null)).toBe('')
  })
})

describe('stateTitleCodes', () => {
  it('lists one code per session year', () => {
    expect(stateTitleCodes('CO', 2025, 2026)).toEqual(['(CO25-', '(CO26-'])
  })
})

describe('state filter', () => {
  it('accepts only US jurisdiction codes', () => {
    expect(parseStateCode('co')).toBe('CO')
    expect(parseStateCode(['NJ', 'NY'])).toBe('NJ')
    expect(parseStateCode('US')).toBeNull()
    expect(parseStateCode('zz')).toBeNull()
    expect(parseStateCode(undefined)).toBeNull()
  })

  it('matches the indexed state or any session-year title code', () => {
    const where = stateBillWhere('CO', 12, 2026)
    expect(where.or).toContainEqual({ title: { contains: '(CO10-' } })
    expect(where.or).toContainEqual({ title: { contains: '(CO26-' } })
    expect(where.or).toContainEqual({ locations: { in: [12] } })
    expect(stateBillWhere('CO', null, 2026).or).toHaveLength(17)
  })
})

describe('billDisplayNumber', () => {
  it('drops the StateNet code from old migrated numbers', () => {
    expect(billDisplayNumber('US97-S.830')).toBe('S.830')
    expect(billDisplayNumber('LA98-S.55')).toBe('S.55')
  })
  it('leaves current numbers and empty values alone', () => {
    expect(billDisplayNumber('H.1465')).toBe('H.1465')
    expect(billDisplayNumber('AB-12')).toBe('AB-12')
    expect(billDisplayNumber(null)).toBe('')
  })
})
