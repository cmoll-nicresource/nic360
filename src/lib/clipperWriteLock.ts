import type { CollectionBeforeOperationHook, PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import { transactionDb } from './payloadTransaction'

export async function lockClipperRecords(req: PayloadRequest) {
  await transactionDb(req.payload, await req.transactionID).execute(sql`SELECT pg_advisory_xact_lock(36043, 1)`)
}
export const serializeClipperRecords: CollectionBeforeOperationHook = async ({ operation, req }) => {
  if (['create', 'update', 'delete', 'restoreVersion'].includes(operation) && await req.transactionID) await lockClipperRecords(req)
}
