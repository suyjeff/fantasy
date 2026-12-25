import type { CSSProperties } from 'react'

export const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ')

/** When a drawn piece starts, for the staggered entrances in styles/fantasy.css. */
export const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties
