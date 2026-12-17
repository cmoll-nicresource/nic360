import { describe, expect, it } from 'vitest'

import { billActionLabel, billProgress } from './billProgress'

const stage = (input: Parameters<typeof billProgress>[0]) => {
  const p = billProgress(input)
  return { stage: p.stages[p.stage], stopped: p.stopped, label: p.label }
}

describe('billProgress', () => {
  it('reads the StateNet status texts in use', () => {
    expect(stage({ statusText: 'In Committee' }).stage).toBe('In committee')
    expect(stage({ statusText: 'In House' }).stage).toBe('Introduced')
    expect(stage({ statusText: 'Reported From Committee' }).stage).toBe('In committee')
    expect(stage({ statusText: 'Passed House' }).stage).toBe('Passed one chamber')
    expect(stage({ statusText: 'Passed Senate' }).stage).toBe('Passed one chamber')
    expect(stage({ statusText: 'Passed Both Houses and Reenrolled' }).stage).toBe('Passed both chambers')
    expect(stage({ statusText: 'To governor' }).stage).toBe('Passed both chambers')
    expect(stage({ statusText: 'Approved: Act No. 2023-110' }).stage).toBe('Enacted')
    expect(stage({ statusText: 'Signed by the Governor' }).stage).toBe('Enacted')
  })

  it('does not count a committee vote as a chamber vote', () => {
    expect(stage({ statusText: 'Passed First Committee' }).stage).toBe('In committee')
    expect(stage({ statusText: 'Passed Subcommittee' }).stage).toBe('In committee')
  })

  it('records where a failed bill stopped', () => {
    expect(stage({ statusText: 'Died in Committee' })).toEqual({ stage: 'In committee', stopped: true, label: 'Failed' })
    expect(stage({ statusText: 'Vetoed' })).toEqual({ stage: 'Passed both chambers', stopped: true, label: 'Vetoed' })
    expect(stage({ statusText: 'Failed', actions: [{ action: 'PASSED' }] })).toMatchObject({
      stage: 'Passed one chamber',
      stopped: true,
    })
  })

  it('treats a line-item veto as enacted law', () => {
    expect(stage({ statusText: 'Line Item Vetoed by Governor' })).toMatchObject({ stage: 'Enacted', stopped: false })
  })

  it('lets dates and milestones outrank free text', () => {
    expect(stage({ statusText: 'In Committee', effectiveDate: '2026-01-01' }).stage).toBe('Enacted')
    expect(stage({ milestone: 'passed-two-chambers' }).stage).toBe('Passed both chambers')
  })

  it('falls back to the recorded actions when the status text is empty', () => {
    expect(stage({ actions: [{ action: 'Introduced by' }, { action: 'Referred to' }] }).stage).toBe('In committee')
    expect(stage({ actions: [{ action: 'PASSED' }] }).stage).toBe('Passed one chamber')
    expect(stage({ actions: [{ action: 'PASSED' }, { action: 'PASSED' }] }).stage).toBe('Passed both chambers')
    expect(stage({ actions: [{ action: 'Pass Recommendation' }] }).stage).toBe('In committee')
    expect(stage({}).stage).toBe('Introduced')
  })

  it('tracks regulations on their own stages', () => {
    expect(billProgress({ billType: 'Regulation', statusText: 'Proposed Rule' })).toMatchObject({
      kind: 'regulation',
      label: 'Proposed',
    })
    expect(billProgress({ statusText: 'Final proposal up for review', billType: 'Regulation' }).label).toBe(
      'Under review',
    )
    expect(billProgress({ statusText: 'Rule Adoption' }).label).toBe('Adopted')
  })
})

describe('billActionLabel', () => {
  it('completes action names that lost their sponsor or committee', () => {
    expect(billActionLabel('Introduced by')).toBe('Introduced')
    expect(billActionLabel('Referred to')).toBe('Referred to committee')
    expect(billActionLabel('To Governor -')).toBe('Sent to governor')
  })

  it('keeps the actor when one is recorded', () => {
    expect(billActionLabel('Introduced by', 'Sen. Smith')).toBe('Introduced by Sen. Smith')
  })

  it('stops all-caps actions from shouting and leaves the rest alone', () => {
    expect(billActionLabel('PASSED')).toBe('Passed')
    expect(billActionLabel('Public Hearing Scheduled')).toBe('Public Hearing Scheduled')
    expect(billActionLabel('')).toBe('')
  })
})
