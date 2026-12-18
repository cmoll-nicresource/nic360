'use client'

import { useField, useFormFields } from '@payloadcms/ui'
import React, { useEffect, useState } from 'react'

import { adChoiceIds, adSlotCount, PDF_REPORT_AD_ITEM_CAP } from '@/lib/publicationAds'

type AdOption = { id: number; advertiser: string; imageUrl: string | null; endDate: string }
type Slot = { rank: number; options: AdOption[] }

/** How many items size this issue's ad slots, from the live form (mirrors issueAdItemCount). */
function useItemCount(): number {
  return useFormFields(([fields]) => {
    const format = fields.format?.value
    if (format === 'story-list') return Array.isArray(fields.stories?.value) ? fields.stories.value.length : 0
    if (format === 'pdf-report') return PDF_REPORT_AD_ITEM_CAP
    if (format === 'story-digest') return 1
    if (format !== 'excerpt-list') return 0
    let count = 0
    for (const [path, field] of Object.entries(fields))
      if (/^sections\.\d+\.items$/.test(path) && Array.isArray(field?.value)) count += field.value.length
    return count
  })
}

function placement(format: unknown, index: number): string {
  if (format === 'story-list') return ` · before story ${index * 2 + 1}`
  if (format === 'excerpt-list') return ` · before item ${index * 2 + 1}`
  if (format === 'story-digest') return ' · after the PDF contents'
  return ''
}

/**
 * The issue's ad slots. Where two or more active ads share a rank (sold by
 * day of the week), the editor picks the one that runs in this issue; the
 * issue can't be sent until every such slot has a choice.
 */
export function IssueAdChoices({ path = 'adChoices' }: { path?: string }) {
  const { value, setValue } = useField<(number | { id: number })[] | null>({ path })
  const format = useFormFields(([fields]) => fields.format?.value)
  const publication = useFormFields(([fields]) => fields.publication?.value)
  const publicationId =
    publication && typeof publication === 'object' && 'id' in publication ? Number(publication.id) : Number(publication)
  const issueDate = useFormFields(([fields]) => fields.issueDate?.value)
  const date = typeof issueDate === 'string' ? issueDate : ''
  const slotCount = adSlotCount(useItemCount())
  const key = publicationId && slotCount ? `${publicationId}:${slotCount}:${date}` : ''
  // The response is tagged with the request it answers, so a stale one is never shown.
  const [loaded, setLoaded] = useState<{ key: string; slots: Slot[]; error: string } | null>(null)

  useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    const query = new URLSearchParams({ publication: String(publicationId), slots: String(slotCount) })
    if (date) query.set('date', date)
    fetch(`/api/publication-issues/ad-slots?${query}`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Unable to load ads.')
        setLoaded({ key, slots: data.slots, error: '' })
      })
      .catch((err) => {
        if (!controller.signal.aborted)
          setLoaded({ key, slots: [], error: err instanceof Error ? err.message : 'Unable to load ads.' })
      })
    return () => controller.abort()
  }, [key, publicationId, slotCount, date])

  const current = !key ? { slots: [] as Slot[], error: '' } : loaded?.key === key ? loaded : null
  const slots = current ? current.slots : null
  const error = current?.error ?? ''
  const chosen = adChoiceIds(value)
  const choose = (slot: Slot, adId: number) => {
    const others = new Set(slot.options.map((ad) => ad.id))
    setValue([...chosen.filter((id) => !others.has(id)), adId])
  }

  return (
    <div className="nic-ad-choices field-type">
      <label className="field-label">Ads in this issue</label>
      {error && <p className="nic-ad-choices__error" role="alert">{error}</p>}
      {!error && slots === null && <p className="nic-ad-choices__help">Loading ads…</p>}
      {!error && slots?.length === 0 && (
        <p className="nic-ad-choices__help">
          {slotCount ? 'No active ads for this publication.' : 'Ad slots appear once the issue has content.'}
        </p>
      )}
      {!error && !!slots?.length && (
        <>
          <p className="nic-ad-choices__help">
            Uses the ads active today, each showing its artwork for this issue’s date. When ads share a rank (sold by day of the week), choose the one that runs in this issue.
          </p>
          <ol className="nic-ad-choices__slots">
            {slots.map((slot, index) => {
              const shared = slot.options.length > 1
              const pick = shared ? slot.options.find((ad) => chosen.includes(ad.id)) : slot.options[0]
              return (
                <li key={slot.rank} className={`nic-ad-choices__slot${shared && !pick ? ' is-open' : ''}`}>
                  <div className="nic-ad-choices__slot-head">
                    <strong>Ad slot {index + 1}</strong>
                    <span>
                      rank {slot.rank}
                      {placement(format, index)}
                    </span>
                    {shared && !pick && <span className="nic-ad-choices__needed">Choose one before sending</span>}
                  </div>
                  <div className="nic-ad-choices__options" role={shared ? 'radiogroup' : undefined}>
                    {slot.options.map((ad) => (
                      <label key={ad.id} className={`nic-ad-choices__option${pick?.id === ad.id ? ' is-picked' : ''}`}>
                        {shared && (
                          <input
                            type="radio"
                            name={`${path}-slot-${slot.rank}`}
                            checked={pick?.id === ad.id}
                            onChange={() => choose(slot, ad.id)}
                          />
                        )}
                        {/* eslint-disable-next-line @next/next/no-img-element -- small admin thumbnail */}
                        {ad.imageUrl && <img src={ad.imageUrl} alt="" />}
                        <span>{ad.advertiser}</span>
                      </label>
                    ))}
                  </div>
                </li>
              )
            })}
          </ol>
        </>
      )}
    </div>
  )
}
