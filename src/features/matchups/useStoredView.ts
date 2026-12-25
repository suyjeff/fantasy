import { useState } from 'react'
import { readStored, writeStored } from '@/shared/lib/storage'

export type View = 'list' | 'grid'

/** List or grid, remembered in this browser; `fallback` until one is picked. */
export const useStoredView = (key: string, fallback: View = 'list') => {
  const [view, setView] = useState<View>(() => {
    const saved = readStored(key)
    return saved === 'list' || saved === 'grid' ? saved : fallback
  })
  const pick = (v: View) => {
    setView(v)
    writeStored(key, v)
  }
  return [view, pick] as const
}
