import type { CollectionConfig } from 'payload'

import { anyoneCanReadTeaser, canReadFullContent, staffCanWrite } from '@/access/excerptAccess'
import { indexTermFields } from '@/fields/indexTerms'
import { ingestionField } from '@/fields/ingestion'
import { lastModifiedField } from '@/fields/lastModified'
import { EDITORIAL_LIST_COLUMNS } from '@/config/editorialLists'
import { ADMIN_GROUPS } from '@/config/adminGroups'
import { buildSearchTextHook } from '@/hooks/buildSearchText'
import { BILL_MILESTONES } from '@/config/billMilestones'
import { staffHasRole } from '@/access/staffRoles'
import { serializeBillWrites } from '@/lib/billWriteLock'

export const Bills: CollectionConfig = {
  slug: 'bills',
  defaultSort: '-billDate',
  labels: { singular: 'Legislation', plural: 'Legislation' },
  admin: {
    group: ADMIN_GROUPS.tracking,
    useAsTitle: 'title',
    defaultColumns: EDITORIAL_LIST_COLUMNS.bills,
    components: { beforeList: ['@/components/admin/BillClipperDownload#BillClipperDownload'] },
    description: 'Legislation tracked via StateNet, summarized and categorized.',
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
    beforeOperation: [serializeBillWrites],
    beforeChange: [buildSearchTextHook(['abstract', 'fullText'])],
  },
  fields: [
    lastModifiedField(),
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Content',
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'billType',
                  label: 'Bill type',
                  type: 'select',
                  required: true,
                  options: ['Bill', 'Resolution', 'Amendment', 'Executive Order', 'Regulation'],
                },
                {
                  name: 'billNumber',
                  label: 'Bill number',
                  type: 'text',
                  required: true,
                  admin: { placeholder: 'H.1434' },
                },
              ],
            },
            {
              name: 'title',
              type: 'text',
              required: true,
            },
            {
              name: 'locations',
              label: 'Location',
              type: 'relationship',
              relationTo: 'locations',
              hasMany: true,
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'session',
                  label: 'Bill session',
                  type: 'text',
                  admin: { placeholder: 'Regular' },
                },
                {
                  name: 'governmentLevel',
                  label: 'Government level',
                  type: 'select',
                  options: ['Federal', 'State/Province', 'Local', 'International'],
                },
              ],
            },
            {
              name: 'milestone',
              label: 'Milestone',
              type: 'select',
              options: BILL_MILESTONES.map((m) => ({ label: m.label, value: m.value })),
              admin: {
                description: 'Furthest point this bill has reached. Update it as the bill advances.',
              },
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'billDate',
                  label: 'Bill date',
                  type: 'date',
                  required: true,
                },
                {
                  name: 'approvalDate',
                  label: 'Approval date',
                  type: 'date',
                },
                {
                  name: 'effectiveDate',
                  label: 'Effective date',
                  type: 'date',
                },
              ],
            },
            {
              name: 'lawNumber',
              label: 'Law number',
              type: 'text',
            },
            {
              name: 'carriedBy',
              label: 'Carried by',
              type: 'text',
              admin: { description: 'Sponsor.' },
            },
            {
              name: 'actionUrl',
              label: 'Action URL',
              type: 'text',
            },
            {
              name: 'billUrl',
              label: 'Bill URL',
              type: 'group',
              fields: [
                { name: 'title', type: 'text' },
                { name: 'url', type: 'text' },
              ],
            },
            {
              name: 'abstract',
              type: 'richText',
              required: true,
              access: {
                read: canReadFullContent,
              },
            },
            {
              name: 'fullText',
              label: 'Full text',
              type: 'richText',
              required: true,
              access: {
                read: canReadFullContent,
              },
            },
          ],
        },
        {
          label: 'Index',
          fields: [
            ...indexTermFields().filter((f) => !('name' in f && f.name === 'locations')),
            {
              name: 'relatedArticles',
              label: 'Related articles',
              type: 'relationship',
              relationTo: 'articles',
              hasMany: true,
            },
            {
              name: 'latestActivity',
              label: 'Latest activity',
              type: 'text',
              admin: { placeholder: 'Proposed Rule' },
            },
            {
              name: 'latestText',
              label: 'Latest text',
              type: 'text',
              admin: { placeholder: 'Proposed' },
            },
            {
              name: 'statusText',
              label: 'Status text',
              type: 'text',
              admin: { placeholder: 'Proposed Rule' },
            },
            {
              name: 'statute',
              label: 'Statute',
              type: 'group',
              admin: { description: 'Statute title / LexisNexis link.' },
              fields: [
                { name: 'title', type: 'text' },
                { name: 'url', type: 'text' },
              ],
            },
            {
              name: 'committee',
              label: 'Location (Committee)',
              type: 'text',
              admin: { placeholder: 'N/A' },
            },
            {
              name: 'actions',
              label: 'Bill actions',
              type: 'array',
              labels: { singular: 'Action', plural: 'Actions' },
              fields: [
                { name: 'date', type: 'date', required: true },
                { name: 'action', type: 'text', required: true, admin: { placeholder: 'Introduced by' } },
                { name: 'actor', type: 'text', admin: { placeholder: 'Gomez (D)' } },
                { name: 'stateNetKey', type: 'text', admin: { readOnly: true }, access: { read: ({ req }) => staffHasRole(req.user, 'editor') } },
              ],
            },
          ],
        },
      ],
    },
    ingestionField(),
    {
      name: 'stateNetId', type: 'text', unique: true,
      admin: { position: 'sidebar', readOnly: true, description: 'Exact State Net session identity, linked by the Bill Clipper.' },
      access: { read: ({ req }) => staffHasRole(req.user, 'editor') },
    },
    {
      name: 'checkedThrough', type: 'date',
      admin: { position: 'sidebar', readOnly: true, description: 'State Net actions reviewed through this date.' },
      access: { read: ({ req }) => staffHasRole(req.user, 'editor') },
    },
    {
      name: 'stateNet', type: 'json',
      admin: { readOnly: true, description: 'Source facts, reviewed-through date, skipped actions, effective dates and current text provenance. Earlier copies are in Versions.' },
      access: { read: ({ req }) => staffHasRole(req.user, 'editor') },
    },
    {
      name: 'searchText',
      type: 'text',
      admin: { hidden: true },
      access: { read: () => false },
    },
  ],
}
