import type { CollectionConfig } from 'payload'

import { staffCanWrite } from '@/access/excerptAccess'
import { ADMIN_GROUPS } from '@/config/adminGroups'
import { artworkSettingsProblem, isValidAdWindow } from '@/lib/publicationAds'

export const PublicationAds: CollectionConfig = {
  slug: 'publication-ads',
  labels: { singular: 'Publication Ad', plural: 'Publication Ads' },
  admin: {
    group: ADMIN_GROUPS.publishing,
    useAsTitle: 'advertiser',
    defaultColumns: ['advertiser', 'publication', 'rank', 'artworkMode', 'startDate', 'endDate'],
    description:
      'Image ads sold per publication. While its campaign is active, a ranked ad rotates into the slot before story 1, 3, 5… of every issue sent (rank 1 fills the earliest slot). Ads sold by day of the week share a rank: the editor picks which one runs in each issue. An ad can hold several artworks: choose the one that runs, or let them cycle weekly, semi-monthly or monthly.',
  },
  access: {
    read: staffCanWrite,
    create: staffCanWrite,
    update: staffCanWrite,
    delete: staffCanWrite,
  },
  fields: [
    {
      name: 'advertiser',
      type: 'text',
      required: true,
      admin: { description: "Internal label (the sponsor's name) — not shown to users." },
    },
    { name: 'publication', type: 'relationship', relationTo: 'publications', required: true },
    {
      name: 'link',
      label: 'Click-through link',
      type: 'text',
      required: true,
      validate: (value: string | null | undefined) => {
        if (!value) return 'A click-through link is required.'
        return value.startsWith('http://') || value.startsWith('https://') ? true : 'Must be a full http(s) URL.'
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'rank',
          type: 'number',
          required: true,
          admin: {
            description:
              'Lower rank fills the earlier slot (before story 1, then 3, then 5…). Give ads that alternate by day the same rank; the editor chooses one per issue.',
          },
        },
        { name: 'startDate', type: 'date', required: true },
        {
          name: 'endDate',
          type: 'date',
          required: true,
          validate: (
            value: Date | string | null | undefined,
            { siblingData }: { siblingData: { startDate?: Date | string | null } },
          ) => {
            if (!value || !siblingData?.startDate) return true
            return isValidAdWindow(siblingData.startDate, value) ? true : 'End date must be on or after the start date.'
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'artworkMode',
          label: 'Which artwork runs',
          type: 'select',
          required: true,
          defaultValue: 'manual',
          options: [
            { label: 'The one I choose', value: 'manual' },
            { label: 'Cycle through them', value: 'cycle' },
          ],
        },
        {
          name: 'cycleEvery',
          label: 'Change artwork',
          type: 'select',
          options: [
            { label: 'Weekly (each Monday)', value: 'weekly' },
            { label: 'Semi-monthly (1st and 16th)', value: 'semi-monthly' },
            { label: 'Monthly (1st of the month)', value: 'monthly' },
          ],
          admin: { condition: (data) => data?.artworkMode === 'cycle' },
          validate: (value: string | null | undefined, { siblingData }: { siblingData: { artworkMode?: string } }) =>
            siblingData?.artworkMode === 'cycle' && !value ? 'Choose how often the artwork changes.' : true,
        },
      ],
    },
    {
      name: 'artworks',
      type: 'array',
      required: true,
      minRows: 1,
      labels: { singular: 'Artwork', plural: 'Artworks' },
      admin: {
        initCollapsed: false,
        description:
          'Each issue shows one artwork. When cycling, the first artwork runs in the week, half-month or month the campaign starts, then the next in each period after, in this order (drag to reorder). Artwork is picked by the issue date, so an issue’s preview, email and web page match.',
        components: { RowLabel: './components/admin/AdArtworkRowLabel#AdArtworkRowLabel' },
      },
      // Read the rows from `data`: in admin form state an array field's own value is its row count.
      validate: (_value: unknown, { data }: { data: { artworkMode?: string; artworks?: { current?: boolean | null }[] } }) =>
        artworkSettingsProblem(Array.isArray(data?.artworks) ? data.artworks : [], data?.artworkMode) ?? true,
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'image', type: 'upload', relationTo: 'media', required: true },
            {
              name: 'label',
              type: 'text',
              admin: { description: 'Optional, for staff — e.g. “Holiday creative”.' },
            },
            {
              name: 'current',
              label: 'Running now',
              type: 'checkbox',
              defaultValue: false,
              admin: {
                condition: (data) => data?.artworkMode !== 'cycle',
                components: { Field: './components/admin/AdArtworkRunningToggle#AdArtworkRunningToggle' },
              },
            },
          ],
        },
      ],
    },
    {
      name: 'artworkSchedule',
      type: 'ui',
      admin: {
        condition: (data) => data?.artworkMode === 'cycle',
        components: { Field: './components/admin/AdArtworkSchedule#AdArtworkSchedule' },
      },
    },
    {
      name: 'stats',
      type: 'group',
      admin: {
        position: 'sidebar',
        description:
          'Filled in automatically. "Impressions" counts issue sends this ad was placed in (not user-level opens — Mailchimp doesn\'t give us per-recipient delivery counts the way SES does).',
      },
      fields: [
        { name: 'impressions', type: 'number', defaultValue: 0, admin: { readOnly: true } },
        { name: 'clicks', type: 'number', defaultValue: 0, admin: { readOnly: true } },
      ],
    },
  ],
}
