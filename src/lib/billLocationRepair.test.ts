import { describe, expect, it } from 'vitest'

import {
  legacyBillStatesFromAddressRows,
  planBillLocationRepair,
  type RepairBill,
  type RepairLocation,
} from './billLocationRepair'

const NORTH_AMERICA = 1
const US = 2
const GEORGIA_NATION = 3
const CANADA = 4
const COLORADO = 10
const GEORGIA_STATE = 11
const NEW_YORK = 12
const ONTARIO = 20

const locations: RepairLocation[] = [
  { id: NORTH_AMERICA, name: 'North America', level: 'region', parent: null },
  { id: US, name: 'United States', level: 'country', parent: NORTH_AMERICA },
  { id: GEORGIA_NATION, name: 'Georgia', level: 'country', parent: null },
  { id: CANADA, name: 'Canada', level: 'country', parent: NORTH_AMERICA },
  { id: COLORADO, name: 'Colorado', level: 'state', parent: US },
  { id: GEORGIA_STATE, name: 'Georgia', level: 'state', parent: US },
  { id: NEW_YORK, name: 'New York', level: 'state', parent: US },
  { id: ONTARIO, name: 'Ontario', level: 'state', parent: CANADA },
]

const bill = (overrides: Partial<RepairBill>): RepairBill => ({
  id: 1,
  source: 'migration',
  legacyId: '100',
  title: 'Concerns Tobacco',
  billNumber: 'S.1',
  locationIds: [US],
  ...overrides,
})

const plan = (bills: RepairBill[], states: Record<string, string> = {}) =>
  planBillLocationRepair(bills, states, locations)

describe('planBillLocationRepair', () => {
  it('adds the state recorded in the old state column', () => {
    const result = plan([bill({})], { '100': 'New York' })
    expect(result.changes).toEqual([{ billId: 1, reason: 'legacy-state', add: [NEW_YORK], remove: [] }])
  })

  it('adds the United States too when the bill has no country', () => {
    const result = plan([bill({ locationIds: [] })], { '100': 'Colorado' })
    expect(result.changes[0].add).toEqual([US, COLORADO])
  })

  it('accepts an old state that agrees with the StateNet code', () => {
    const result = plan([bill({ title: 'Concerns Permits (CO26-R.19607)' })], { '100': 'Colorado' })
    expect(result.changes[0]).toMatchObject({ reason: 'legacy-state', add: [COLORADO] })
  })

  it('holds back an old state that disagrees with the StateNet code', () => {
    const result = plan([bill({ title: 'Concerns Permits (CO26-R.19607)' })], { '100': 'New York' })
    expect(result.changes).toEqual([])
    expect(result.skipped[0].reason).toMatch(/disagrees/)
  })

  it('holds back an old state on a US Congress bill', () => {
    const result = plan([bill({ title: 'Concerns Tobacco (US26-S.1)' })], { '100': 'New York' })
    expect(result.changes).toEqual([])
    expect(result.skipped).toHaveLength(1)
  })

  it('leaves bills that already have a US state', () => {
    const result = plan([bill({ locationIds: [US, NEW_YORK] })], { '100': 'Colorado' })
    expect(result.changes).toEqual([])
    expect(result.skipped).toEqual([])
  })

  it('places an unlocated bill from its StateNet code, in the title or the old bill number', () => {
    const result = plan([
      bill({ id: 1, legacyId: '1', locationIds: [], title: 'Concerns Permits (CO26-R.19607)' }),
      bill({ id: 2, legacyId: '2', locationIds: [], title: 'Old bill', billNumber: 'NY98-A.55' }),
    ])
    expect(result.changes.map((c) => [c.billId, c.reason, c.add])).toEqual([
      [1, 'title-code', [US, COLORADO]],
      [2, 'title-code', [US, NEW_YORK]],
    ])
  })

  it('tags US Congress bills with the United States only', () => {
    const result = plan([
      bill({ id: 1, locationIds: [], title: 'Concerns Tobacco (US26-S.1)' }),
      bill({ id: 2, title: 'Concerns Tobacco (US26-S.2)' }),
    ])
    expect(result.changes).toEqual([{ billId: 1, reason: 'title-code-federal', add: [US], remove: [] }])
  })

  it('leaves bills with no old state and no code untouched', () => {
    expect(plan([bill({ locationIds: [] })]).changes).toEqual([])
  })

  it('holds back a bill indexed under another country', () => {
    const result = plan([bill({ locationIds: [CANADA], title: 'Concerns Tobacco (CO26-R.1)' })])
    expect(result.changes).toEqual([])
    expect(result.skipped[0].reason).toMatch(/another country/)
  })

  it('does not treat a Canadian province as a US state', () => {
    const result = plan([bill({ locationIds: [US, ONTARIO] })], { '100': 'New York' })
    expect(result.skipped[0].reason).toMatch(/another country/)
  })

  it('swaps the nation Georgia for the state on US bills', () => {
    const result = plan([bill({ locationIds: [NORTH_AMERICA, US, GEORGIA_NATION], title: 'Concerns Tobacco (GA26-H.1)' })])
    expect(result.changes).toEqual([
      { billId: 1, reason: 'georgia', add: [GEORGIA_STATE], remove: [GEORGIA_NATION] },
    ])
  })

  it('only removes the nation when the state is already there', () => {
    const result = plan([bill({ locationIds: [US, GEORGIA_NATION, GEORGIA_STATE] })])
    expect(result.changes[0]).toMatchObject({ add: [], remove: [GEORGIA_NATION] })
  })

  it('leaves the nation Georgia alone without the United States', () => {
    expect(plan([bill({ locationIds: [GEORGIA_NATION] })]).changes).toEqual([])
  })

  it('holds back a Georgia bill whose code names another state', () => {
    const result = plan([bill({ locationIds: [US, GEORGIA_NATION], title: 'Concerns Tobacco (NY26-S.1)' })])
    expect(result.changes).toEqual([])
    expect(result.skipped).toHaveLength(1)
  })

  it('ignores bills that did not come from the migration', () => {
    const result = plan([bill({ source: 'manual', locationIds: [] , title: 'X (CO26-R.1)' })], { '100': 'Colorado' })
    expect(result.changes).toEqual([])
  })

  it('counts changes by reason', () => {
    const result = plan(
      [
        bill({ id: 1, legacyId: '1' }),
        bill({ id: 2, legacyId: '2', locationIds: [], title: 'X (CO26-R.1)' }),
        bill({ id: 3, legacyId: '3', locationIds: [US, GEORGIA_NATION] }),
      ],
      { '1': 'New York' },
    )
    expect(result.counts).toEqual({ 'legacy-state': 1, 'title-code': 1, georgia: 1 })
  })

  it('reports an unknown state name instead of guessing', () => {
    const result = plan([bill({})], { '100': 'Atlantis' })
    expect(result.changes).toEqual([])
    expect(result.skipped[0].reason).toMatch(/Atlantis/)
  })
})

describe('legacyBillStatesFromAddressRows', () => {
  it('keeps one state per old bill and reports conflicts', () => {
    const { states, conflicting } = legacyBillStatesFromAddressRows([
      { addressable_type: 'Bill', addressable_id: '1', state: 'Iowa' },
      { addressable_type: 'Bill', addressable_id: '1', state: 'Iowa' },
      { addressable_type: 'Bill', addressable_id: '2', state: '\\N' },
      { addressable_type: 'Bill', addressable_id: '3', state: ' ' },
      { addressable_type: 'Article', addressable_id: '4', state: 'Ohio' },
      { addressable_type: 'Bill', addressable_id: '5', state: 'Ohio' },
      { addressable_type: 'Bill', addressable_id: '5', state: 'Utah' },
    ])
    expect(states).toEqual({ '1': 'Iowa' })
    expect(conflicting).toEqual(['5'])
  })
})
