import { beforeEach, describe, expect, it } from 'vitest'
import { resetWording } from './format'
import { type SummaryFigures, issueSummary } from './summary'

const base = (): SummaryFigures => ({
  yr: 2026, mo: 9,
  balance: { month: 92_300_000, prevMonth: 81_000_000, ytd: 750_000_000, prevYtd: 700_000_000 },
  exports: { month: 120_000_000, lastYear: 100_000_000 },
  imports: { month: 27_700_000, lastYear: 30_000_000 },
  trq: { filled: 15_285_326.12, quota: 150_700_000, quotaYear: '2026/2027', releaseDate: '2026-12-07', periodLabel: 'ignored' },
  otherParts: ['Exports of Leaf Tobacco', 'Imports of Smokers’ Accessories'],
})

describe('Trade Barometer issue summary', () => {
  beforeEach(() => resetWording())

  it('writes finished paragraphs from the Part 1 figures', () => {
    expect(issueSummary(base())).toEqual([
      'In September 2026, the US tobacco industry recorded a trade surplus of $92.3 million, compared with a surplus of $81.0 million in August 2026. '
        + 'For the first nine months of 2026, the surplus totaled $750.0 million, up over 7.1 percent from $700.0 million a year earlier.',
      'Tobacco exports (leaf and products) were valued at $120.0 million, up 20.0 percent compared with September 2025, while general imports of $27.7 million were down almost 7.7 percent.',
      'As of the CBP Commodity Status Report dated December 7, 2026, over 10.1 percent of the 2026/2027 tobacco leaf tariff-rate quota had been filled (15.3 million kilograms of 150.7 million kilograms).',
      'The full report also covers exports of leaf tobacco and imports of smokers’ accessories, with detail by country.',
    ])
  })

  it('names a switch between surplus and deficit instead of computing a percentage across it', () => {
    const f = base()
    f.balance = { month: -5_000_000, prevMonth: 4_000_000, ytd: -20_000_000, prevYtd: 30_000_000 }
    const [p] = issueSummary(f)
    expect(p).toContain('trade deficit of $5.0 million, compared with a surplus of $4.0 million in August 2026')
    expect(p).toContain('the deficit totaled $20.0 million, compared with a surplus of $30.0 million a year earlier.')
  })

  it('handles January (no separate year-to-date) and December (full year)', () => {
    const jan = { ...base(), mo: 1 }
    const [p] = issueSummary(jan)
    expect(p).toContain('compared with a surplus of $81.0 million in December 2025.')
    expect(p).not.toContain('For ')
    expect(issueSummary({ ...base(), mo: 12 })[0]).toContain('For calendar year 2026, the surplus totaled')
  })

  it('describes new or vanished trade without invalid percentages', () => {
    const f = base()
    f.exports = { month: 1_000_000, lastYear: 0 }
    f.imports = { month: 0, lastYear: 0 }
    const text = issueSummary(f).join(' ')
    expect(text).toContain('up from none compared with September 2025')
    expect(text).toContain('were unchanged at zero')
    expect(text).not.toMatch(/NaN|Infinity/)
  })

  it('falls back to the period label for manual TRQ inputs and omits the parts line when empty', () => {
    const f = { ...base(), otherParts: [] }
    f.trq = { ...f.trq, releaseDate: undefined, periodLabel: 'September 13 through December 7, 2026' }
    const paras = issueSummary(f)
    expect(paras).toHaveLength(3)
    expect(paras[2]).toMatch(/^For the period of September 13 through December 7, 2026, over 10.1 percent/)
  })
})
