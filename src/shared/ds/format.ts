import type { Availability } from '@/engine/availability'
import { fmtSigned, odds } from '@/shared/lib/format'
import { availabilityText } from '@/shared/lib/labels'

export * from '@/shared/lib/format'
export { isOut } from '@/shared/lib/labels'

export const fmt = (n: number | null | undefined, digits = 1) => (n === null || n === undefined || Number.isNaN(n) ? '–' : n.toFixed(digits))

/**
 * One of a simulated team's odds, settled by its clinch status: playoffs read
 * it directly; bye, final and title are only ever settled at zero, by elimination.
 */
export const simOdds = (s: { playoffs: number; bye: number; final: number; title: number; clinch: 'in' | 'out' | null } | null | undefined, key: 'playoffs' | 'bye' | 'final' | 'title') =>
  s ? odds(s[key], key === 'playoffs' ? s.clinch : s.clinch === 'out' ? 'out' : null) : '–'

/** A read on a player as a signed percent: −25%, +10%. */
export const signedPct = (p: number) => `${fmtSigned(p * 100, 0)}%`

/** How long ago a timestamp (ms) was, compactly: "40m", "5h", "3d". */
export const ago = (ms: number, now = Date.now()) => {
  const m = Math.max(0, Math.round((now - ms) / 60_000))
  return m < 60 ? `${m}m` : m < 60 * 24 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`
}

/** 128255 -> 128k, for counts where only the order of magnitude matters. */
export const compact = (n: number) => (n >= 9950 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))

/** Who holds a player, in the words every list uses (src/shared/lib/labels availabilityText). */
export const ownerLabel = (a: Availability, teamById: Record<number, { name: string } | undefined>) => availabilityText(a, (r) => teamById[r]?.name)
