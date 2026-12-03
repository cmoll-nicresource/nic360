import type { CollectionConfig } from 'payload'

import { ADMIN_GROUPS } from '@/config/adminGroups'

export const Media: CollectionConfig = {
  slug: 'media',
  admin: {
    group: ADMIN_GROUPS.media,
    useAsTitle: 'alt',
    // The filename column shows the image thumbnail, in the list and in "Choose Media".
    defaultColumns: ['filename', 'alt', 'mimeType', 'filesize', 'updatedAt'],
  },
  access: {
    read: () => true,
  },
  upload: {
    // Images for avatars/thumbnails, PDFs for trademark filings/sponsor logos,
    // and CSVs archived from each dataset import.
    mimeTypes: ['image/*', 'application/pdf', 'text/csv'],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      required: true,
    },
  ],
}
