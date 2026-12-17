import { billProgress, type BillProgressInput } from './billProgress'

export type StatusVariant = 'blue' | 'amber' | 'green' | 'grey'
export type StatusPill = { label: string; variant: StatusVariant }

/** A bill's status pill, read the same way as its progress track (see billProgress). */
export function billStatusPill(bill: BillProgressInput): StatusPill {
  const progress = billProgress(bill)
  if (progress.stopped) return { label: progress.label, variant: 'grey' }
  if (progress.stage === progress.stages.length - 1) return { label: progress.label, variant: 'green' }
  if (progress.kind === 'bill' && progress.stage >= 2) return { label: progress.label, variant: 'amber' }
  return { label: progress.label, variant: 'blue' }
}

/** Trademark lifecycle is unambiguous from its own dated fields. */
export function trademarkStatusPill(trademark: {
  registeredDate?: string | null
  cancelledDate?: string | null
  publishedDate?: string | null
}): StatusPill {
  if (trademark.cancelledDate) return { label: 'Cancelled', variant: 'grey' }
  if (trademark.registeredDate) return { label: 'Registered', variant: 'green' }
  if (trademark.publishedDate) return { label: 'Published', variant: 'blue' }
  return { label: 'Filed', variant: 'blue' }
}
