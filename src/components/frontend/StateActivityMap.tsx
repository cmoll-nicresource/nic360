import Link from 'next/link'
import type { CSSProperties } from 'react'
import { US_JURISDICTIONS } from '@/lib/billJurisdiction'
import { ACTIVITY_STEPS, STATE_TILES, activityLevel } from '@/lib/stateActivity'

/**
 * Bills per state on an equal-tile US map. Each state links to its bills, and
 * the tiles are a list, so screen readers hear "Colorado, 14 bills".
 */
export function StateActivityMap({
  counts,
  caption,
}: {
  counts: Record<string, number>
  caption: string
}) {
  const states = Object.entries(STATE_TILES).sort(([, a], [, b]) => a[1] - b[1] || a[0] - b[0])
  return (
    <figure className="state-map">
      <ul className="state-map-grid" aria-label="Bills by state">
        {states.map(([code, [column, row]]) => {
          const count = counts[code] || 0
          const name = US_JURISDICTIONS[code]
          const label = `${name}, ${count === 1 ? '1 bill' : `${count.toLocaleString()} bills`}`
          return (
            <li
              key={code}
              style={{ gridColumn: column + 1, gridRow: row + 1 } as CSSProperties}
              data-level={activityLevel(count)}
            >
              {count ? (
                <Link href={`/bills?state=${code}`} aria-label={label} title={label}>
                  <span>{code}</span>
                  <small>{count}</small>
                </Link>
              ) : (
                <span title={label}>
                  <span aria-hidden="true">{code}</span>
                  <span className="visually-hidden">{label}</span>
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <figcaption>
        <span>{caption}</span>
        <span className="state-map-legend" aria-hidden="true">
          {ACTIVITY_STEPS.map((step, index) => (
            <span key={step.label}>
              <i data-level={index} />
              {step.label}
            </span>
          ))}
        </span>
      </figcaption>
    </figure>
  )
}
