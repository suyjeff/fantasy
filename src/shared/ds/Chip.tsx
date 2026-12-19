import type { ReactNode } from 'react'
import { cx } from './cx'
import { TONE, TONE_CHIP, type Tone } from './tone'

/** A short tagged fact: a reason for or against, a status, a small count. Tone carries the meaning; text stays readable. */
export const Chip = ({
  children,
  tone = 'neutral',
  title,
  wrap,
  className,
}: {
  children: ReactNode
  tone?: Tone
  title?: string
  /** Wrap a long fact onto more lines instead of cutting it off. */
  wrap?: boolean
  className?: string
}) => (
  <span
    title={title}
    className={cx('inline-flex max-w-full items-center gap-1 whitespace-nowrap border px-1.5 py-px font-sans text-11.5 leading-18', TONE_CHIP[tone], title && 'cursor-help', className)}
  >
    <span className={cx('truncate', wrap && 'whitespace-normal')}>{children}</span>
  </span>
)

export const Badge = ({ children, tone = 'neutral', title, className }: { children: ReactNode; tone?: Tone; title?: string; className?: string }) => (
  <span title={title} className={cx('inline-flex items-center whitespace-nowrap px-1.5 font-mono text-10.5 leading-18', TONE[tone], title && 'cursor-help', className)}>
    {children}
  </span>
)

/** Position identity. The tint carries the hue; the text stays in ink. */
const POS_TINT: Record<string, string> = {
  QB: 'bg-ff-s5/20 ring-ff-s5/40',
  RB: 'bg-ff-s3/20 ring-ff-s3/40',
  WR: 'bg-ff-s1/20 ring-ff-s1/40',
  TE: 'bg-ff-s2/20 ring-ff-s2/40',
  DEF: 'bg-ff-s4/20 ring-ff-s4/40',
}

export const PosTag = ({ pos, className }: { pos: string; className?: string }) => (
  <span
    className={cx(
      'inline-flex h-[18px] w-[30px] shrink-0 items-center justify-center rounded-1 font-mono text-10 font-semibold text-ff-text ring-1 ring-inset',
      POS_TINT[pos] ?? 'bg-ff-sunken ring-ff-line',
      className,
    )}
  >
    {pos}
  </span>
)
