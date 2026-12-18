'use client'

import { useFormFields } from '@payloadcms/ui'
import React from 'react'

import { formatDate } from '@/lib/formatDate'
import { ARTWORK_CYCLES, artworkSchedule, type ArtworkCycle } from '@/lib/publicationAds'

/** The cycling ad's upcoming artwork changes, from the live form, so editors can check the rotation before saving. */
export function AdArtworkSchedule() {
  // One primitive per selector, so the component re-renders only when one of them changes.
  const cycle = useFormFields(([fields]) => fields.cycleEvery?.value as string | undefined)
  const startDate = useFormFields(([fields]) => fields.startDate?.value as string | undefined)
  const endDate = useFormFields(([fields]) => fields.endDate?.value as string | undefined)
  const count = useFormFields(([fields]) => {
    const rows = fields.artworks?.value
    return typeof rows === 'number' ? rows : Array.isArray(rows) ? rows.length : 0
  })
  const labels = useFormFields(([fields]) =>
    Array.from({ length: count }, (_, i) => (fields[`artworks.${i}.label`]?.value as string | undefined) || '').join('\u0000'),
  )

  const names = labels.split('\u0000')
  const name = (index: number) => `Artwork ${index + 1}${names[index] ? ` · ${names[index]}` : ''}`
  const valid = ARTWORK_CYCLES.includes(cycle as ArtworkCycle)

  let body: React.ReactNode
  if (!valid) body = <p className="nic-ad-choices__help">Choose how often the artwork changes to see the rotation.</p>
  else if (!startDate || !endDate) body = <p className="nic-ad-choices__help">Set the start and end dates to see the rotation.</p>
  else if (count < 2) body = <p className="nic-ad-choices__help">Add another artwork to cycle between them.</p>
  else {
    const entries = artworkSchedule(count, cycle as ArtworkCycle, startDate, endDate, new Date(), 8)
    body = entries.length ? (
      <ol className="nic-artwork-schedule__list">
        {entries.map((entry) => (
          <li key={entry.from.toISOString()}>
            <span>
              {formatDate(entry.from)} – {formatDate(entry.to)}
            </span>
            <strong>{name(entry.artworkIndex)}</strong>
          </li>
        ))}
      </ol>
    ) : (
      <p className="nic-ad-choices__help">This campaign has ended.</p>
    )
  }

  return (
    <div className="field-type nic-artwork-schedule">
      <label className="field-label">Upcoming rotation</label>
      <p className="nic-ad-choices__help">Issues dated in each period show its artwork.</p>
      {body}
    </div>
  )
}
