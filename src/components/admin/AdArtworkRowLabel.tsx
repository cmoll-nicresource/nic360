'use client'

import { useFormFields, useRowLabel } from '@payloadcms/ui'
import React from 'react'

/** "Artwork 2 · Holiday creative · running now" for each row of an ad's artworks. */
export function AdArtworkRowLabel() {
  const { data, rowNumber } = useRowLabel<{ label?: string | null; current?: boolean | null }>()
  const mode = useFormFields(([fields]) => fields.artworkMode?.value)
  const parts = [`Artwork ${(rowNumber ?? 0) + 1}`]
  if (data?.label) parts.push(data.label)
  if (mode !== 'cycle' && data?.current) parts.push('running now')
  return <span>{parts.join(' · ')}</span>
}
