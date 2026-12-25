import { cx } from './cx'
import { pct } from './format'

/** Horizontal meter. The track is a lighter step of the fill's own hue. */
export const Meter = ({
  value,
  max,
  width = 64,
  tone = 'accent',
  thin,
  className,
}: {
  value: number
  max: number
  /** In px, or the whole line. */
  width?: number | '100%'
  tone?: 'accent' | 'neg' | 'pos'
  /** 4px instead of 6px, for a bar inside a table cell. */
  thin?: boolean
  className?: string
}) => (
  <span
    aria-hidden
    className={cx('inline-block shrink-0 overflow-hidden align-middle', thin ? 'h-1' : 'h-1.5', tone === 'accent' ? 'bg-ff-accent/15' : tone === 'neg' ? 'bg-ff-neg/15' : 'bg-ff-pos/15', className)}
    style={{ width }}
  >
    {/* Scaled, not resized, so a change animates without reflowing the row. */}
    <span
      className={cx('block h-full origin-left motion-safe:transition-transform motion-safe:duration-ff-reveal motion-safe:ease-ff-out', tone === 'accent' ? 'bg-ff-accent' : tone === 'neg' ? 'bg-ff-neg' : 'bg-ff-pos')}
      style={{ transform: `scaleX(${Math.max(0, Math.min(1, max ? value / max : 0))})` }}
    />
  </span>
)

/** Two sides' chances as one bar: the first side's share in the first series colour, the rest in the second. */
export const WinBar = ({ p, height = 'h-1.5' }: { p: number | null; height?: string }) =>
  p == null ? (
    <span className={cx('flex-1 bg-ff-line', height)} />
  ) : (
    <span className={cx('flex flex-1 gap-px', height)} role="img" aria-label={`Win odds ${pct(p)} to ${pct(1 - p)}`}>
      <span className="h-full bg-ff-s1" style={{ flexBasis: `${p * 100}%` }} />
      <span className="h-full flex-1 bg-ff-s2" />
    </span>
  )

/** The shade of a probability cell, as in the seed tables: faint at a few percent, near-solid accent at a certainty. */
export const probShade = (p: number) => (p > 0.004 ? `rgb(var(--ff-accent) / ${Math.min(0.95, 0.1 + p * 1.6).toFixed(2)})` : undefined)

/** A bar that grows either way from a centre tick: for values with a natural middle, like 50%. */
export const CenterMeter = ({ value, width = 64 }: { value: number; width?: number }) => {
  const v = Math.max(-1, Math.min(1, value))
  return (
    <span className="relative inline-block h-1.5 shrink-0 bg-ff-accent/15 align-middle" style={{ width }}>
      <span className={cx('absolute top-0 h-1.5', v >= 0 ? 'left-1/2 bg-ff-accent' : 'right-1/2 bg-ff-neg/80')} style={{ width: `${Math.abs(v) * 50}%` }} />
      <span className="absolute -top-0.5 left-1/2 h-2.5 w-px -translate-x-1/2 bg-ff-muted/70" />
    </span>
  )
}
