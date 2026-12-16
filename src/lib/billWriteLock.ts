import type { CollectionBeforeOperationHook, PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import { transactionDb } from '@/lib/payloadTransaction'

/** Shared by CMS writes and the clipper, before either reads the latest draft.
 * A single short transaction lock is sufficient for this small editorial team. */
export async function lockBillWrites(req: PayloadRequest) {
  await transactionDb(req.payload, await req.transactionID).execute(sql`SELECT pg_advisory_xact_lock(36041, 1)`)
}

export const serializeBillWrites: CollectionBeforeOperationHook = async ({ operation, req }) => {
  if (['create', 'update', 'delete', 'restoreVersion'].includes(operation) && await req.transactionID)
    await lockBillWrites(req)
}
