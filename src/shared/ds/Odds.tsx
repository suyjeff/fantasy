import type { ReactNode } from 'react'
import { oddsLabel, oddsTitle, type OddsTone } from '@/engine/behavior'
import { cx } from './cx'

/** Text colour and meter fill for a chance's band (src/engine/behavior oddsLabel): the word and its bar always share the band's colour. */
export const ODDS_TEXT: Record<OddsTone, string> = { pos: 'text-ff-pos', mid: 'text-ff-mid', warn: 'text-ff-warn', neg: 'text-ff-neg' }
export const ODDS_BAR: Record<OddsTone, string> = { pos: 'bg-ff-pos', mid: 'bg-ff-mid', warn: 'bg-ff-warn', neg: 'bg-ff-neg' }

/**
 * A chance that a manager says yes, as its band's word in the band's colour (src/engine/behavior oddsLabel): "Long shot",
 * "Likely". The word carries it, so it reads without colour; the index behind it is in the tooltip, for whoever wants it.
 */
export const OddsWord = ({ index, label, title, className }: { index: number; label?: ReactNode; /** null when a parent carries the tooltip. */ title?: string | null; className?: string }) => {
  const o = oddsLabel(index)
  return (
    <span className={cx(ODDS_TEXT[o.tone], o.strong ? 'font-semibold' : 'font-medium', className)} title={title === null ? undefined : (title ?? oddsTitle(index))}>
      {label ?? o.label}
    </span>
  )
}

/** The band's colour as a short bar, filled to the index: a glance at where in the band it sits. Decorative; the word says it. */
export const OddsMeter = ({ index, className }: { index: number; className?: string }) => (
  <span aria-hidden className={cx('block h-1 bg-ff-text/10', className)}>
    <span className={cx('block h-full', ODDS_BAR[oddsLabel(index).tone])} style={{ width: `${Math.max(4, Math.min(100, index))}%` }} />
  </span>
)
