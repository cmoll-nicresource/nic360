import type { DateField } from 'payload'

/** Customize the existing automatic timestamp's admin label. */
export const lastModifiedField = (): DateField => ({
  name: 'updatedAt',
  type: 'date',
  label: 'Last modified',
  index: true,
  admin: { disableBulkEdit: true, hidden: true },
})
