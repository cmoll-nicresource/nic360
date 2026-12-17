import Link from 'next/link'
import type { Bill } from '@/payload-types'
import { billDisplayTitle, billJurisdiction, billDisplayNumber } from '@/lib/billJurisdiction'
import { billProgress } from '@/lib/billProgress'
import { formatDate } from '@/lib/formatDate'
import { BillProgressTrack } from './BillProgress'

/** One bill in a list: where it is from, its number, title and how far it has moved. */
export function BillRow({ bill, compact = false }: { bill: Bill; compact?: boolean }) {
  return (
    <Link href={`/bills/${bill.id}`} className={`edition-bill-row${compact ? ' edition-bill-row--compact' : ''}`}>
      <span className="edition-meta">
        <strong>{billJurisdiction(bill)}</strong>
        {bill.billNumber && <span className="tnum">{billDisplayNumber(bill.billNumber)}</span>}
        {bill.billDate && <time dateTime={bill.billDate}>{formatDate(bill.billDate)}</time>}
      </span>
      <h3>{billDisplayTitle(bill.title)}</h3>
      <BillProgressTrack progress={billProgress(bill)} compact />
    </Link>
  )
}
