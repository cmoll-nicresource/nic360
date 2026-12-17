import type { BillProgress } from '@/lib/billProgress'

/**
 * Where a bill sits on its way to law. The compact form is a row of segments
 * with the status in words; the full form names every stage. Stopped bills
 * keep the stages they reached, shown in grey, with the outcome in words.
 */
export function BillProgressTrack({
  progress,
  compact = false,
}: {
  progress: BillProgress
  compact?: boolean
}) {
  const final = progress.stage === progress.stages.length - 1 && !progress.stopped
  const className = [
    'bill-progress',
    compact ? 'bill-progress--compact' : 'bill-progress--full',
    progress.stopped ? 'is-stopped' : '',
    final ? 'is-final' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const summary = progress.stopped
    ? `${progress.label} after ${progress.stages[progress.stage].toLowerCase()}`
    : progress.label
  if (compact) {
    return (
      <span className={className}>
        <span className="bill-progress-segments" aria-hidden="true">
          {progress.stages.map((stage, index) => (
            <i key={stage} data-reached={index <= progress.stage ? 'true' : undefined} />
          ))}
        </span>
        <span className="bill-progress-label">
          {progress.label}
          <span className="visually-hidden">
            , stage {progress.stage + 1} of {progress.stages.length}
          </span>
        </span>
      </span>
    )
  }
  return (
    <div className={className}>
      <ol>
        {progress.stages.map((stage, index) => (
          <li
            key={stage}
            data-reached={index <= progress.stage ? 'true' : undefined}
            aria-current={index === progress.stage ? 'step' : undefined}
          >
            <span>{stage}</span>
          </li>
        ))}
      </ol>
      {/* The current stage is already marked; words are needed only when the bill stopped. */}
      {progress.stopped && <p className="bill-progress-summary">{summary}</p>}
    </div>
  )
}
