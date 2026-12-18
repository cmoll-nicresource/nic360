'use client'

import { useField, useForm } from '@payloadcms/ui'
import React from 'react'

const RUNNING_PATH = /^artworks\.\d+\.current$/

/**
 * "Running now" for one of an ad's artworks. Only one artwork runs at a time,
 * so choosing this one clears the mark on the others.
 */
export function AdArtworkRunningToggle({ path }: { path: string }) {
  const { value, setValue } = useField<boolean>({ path })
  const { dispatchFields, getFields } = useForm()

  const choose = () => {
    for (const [otherPath, field] of Object.entries(getFields()))
      if (otherPath !== path && RUNNING_PATH.test(otherPath) && field?.value)
        dispatchFields({ type: 'UPDATE', path: otherPath, value: false })
    setValue(true)
  }

  return (
    <div className="field-type nic-artwork-running">
      <label className={`nic-artwork-running__option${value ? ' is-running' : ''}`}>
        <input type="radio" checked={Boolean(value)} onChange={choose} />
        <span>{value ? 'Running now' : 'Run this one'}</span>
      </label>
    </div>
  )
}
