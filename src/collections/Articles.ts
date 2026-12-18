import type { CollectionConfig } from 'payload'

import { anyoneCanReadTeaser, canReadFullContent, staffCanWrite } from '@/access/excerptAccess'
import { indexTermFields } from '@/fields/indexTerms'
import { ingestionField } from '@/fields/ingestion'
import { lastModifiedField } from '@/fields/lastModified'
import { EDITORIAL_LIST_COLUMNS } from '@/config/editorialLists'
import { ADMIN_GROUPS } from '@/config/adminGroups'
import { buildSearchTextHook } from '@/hooks/buildSearchText'
import { serializeClipperRecords } from '@/lib/clipperWriteLock'

export const Articles: CollectionConfig = {
  slug: 'articles',
  defaultSort: '-sourceDate',
  labels: { singular: 'News Item', plural: 'News' },
  admin: {
    group: ADMIN_GROUPS.tracking,
    useAsTitle: 'title',
    defaultColumns: EDITORIAL_LIST_COLUMNS.articles,
    description: 'News found across the internet; we take the title and a preview and index it.',
  },
  versions: {
    drafts: true,
  },
  access: {
    read: anyoneCanReadTeaser,
    create: staffCanWrite,
    update: staffCanWrite,
    delete: staffCanWrite,
  },
  hooks: {
    beforeOperation: [serializeClipperRecords],
    beforeChange: [buildSearchTextHook(['excerpt'])],
  },
  fields: [
    lastModifiedField(),
    {
      name: 'title',
      label: 'Article title',
      type: 'text',
      required: true,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'source',
          label: 'Source title',
          type: 'relationship',
          relationTo: 'sources',
        },
        {
          name: 'sourceDate',
          label: 'Source date',
          type: 'date',
        },
      ],
    },
    {
      name: 'sourceUrl',
      label: 'Source link',
      type: 'text',
    },
    {
      name: 'excerpt',
      label: 'Article excerpt',
      type: 'richText',
      required: true,
      access: {
        read: canReadFullContent,
      },
    },
    ...indexTermFields(),
    {
      name: 'socialPreview',
      type: 'group',
      label: 'Original social preview',
      access: { read: canReadFullContent },
      admin: { description: 'Captured by N360 News Clipper and kept when the excerpt is edited. Image URLs reference the publisher’s original image.' },
      fields: [
        { name: 'description', type: 'textarea' },
        { name: 'imageUrl', type: 'text', label: 'Preview image URL' },
      ],
    },
    ingestionField(),
    {
      name: 'searchText',
      type: 'text',
      admin: { hidden: true },
      access: { read: () => false },
    },
  ],
}
