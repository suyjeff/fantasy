import type { ReactNode } from 'react'
import { cx } from './cx'
import { fmt, fmtSigned } from './format'

export const Muted = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cx('text-ff-muted', className)}>{children}</span>

/** A number set in the mono face, optionally signed and colored by direction. */
export const Num = ({
  value,
  digits = 1,
  signed = false,
  tone,
  suffix,
  className,
}: {
  value: number | null | undefined
  digits?: number
  signed?: boolean
  /** auto: green up, red down. none: ink. */
  tone?: 'auto' | 'none'
  suffix?: ReactNode
  className?: string
}) => {
  const shown = value == null || Number.isNaN(value) ? null : Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value
  const color = (tone ?? (signed ? 'auto' : 'none')) === 'auto' && shown ? (shown > 0 ? 'text-ff-pos' : 'text-ff-neg') : shown === 0 && signed ? 'text-ff-muted' : ''
  return (
    <span className={cx('num', color, className)}>
      {signed ? fmtSigned(value, digits) : fmt(value, digits)}
      {suffix != null && shown != null && <span className="text-ff-muted">{suffix}</span>}
    </span>
  )
}

export const Label = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cx('ff-label', className)}>{children}</span>
/** A number or formula set in prose: mono, on a faint chip, so it reads as data rather than words. */
export const N = ({ children, tone }: { children: ReactNode; tone?: 'pos' | 'neg' | 'accent' }) => (
  <span className={cx('num whitespace-nowrap bg-ff-sunken px-1 py-px text-[0.92em]', tone === 'pos' ? 'text-ff-pos' : tone === 'neg' ? 'text-ff-neg' : tone === 'accent' ? 'text-ff-accent' : 'text-ff-text')}>{children}</span>
)

/**
 * A plain list of sentences, one per item, in a panel with no padding. Like Reasons, a hairline runs the full width
 * between items (none under the last) so each reads as its own line of thought; the padding sits on the items so the
 * rule reaches both edges.
 */
export const Sentences = ({ children, measure, className }: { children: ReactNode; /** Keep the text to a 90ch measure while the rules still run the full width. */ measure?: boolean; className?: string }) => (
  <ul className={cx('divide-y divide-ff-line text-12.5 leading-[1.45] text-ff-text2 [&>li]:px-3 [&>li]:py-2', measure && '[&>li]:pe-[max(0.75rem,calc(100%-90ch))]', className)}>{children}</ul>
)

/** Small key/value grid for detail panes. */
export const KV = ({ items, cols = 2 }: { items: [ReactNode, ReactNode][]; cols?: number }) => (
  <dl className={cx('grid gap-x-4 gap-y-2', cols === 3 ? 'grid-cols-3' : cols === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2')}>
    {items.map(([k, v], i) => (
      <div key={i} className="min-w-0">
        <dt className="truncate text-11 text-ff-muted">{k}</dt>
        <dd className="num truncate text-13 text-ff-text">{v}</dd>
      </div>
    ))}
  </dl>
)
