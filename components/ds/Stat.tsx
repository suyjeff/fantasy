import { Children, type ReactNode } from 'react'
import { CloverIcon } from './icons'
import { cx } from './cx'
import { fmtSigned, ordinal } from './format'
import { TONE_CHIP, TONE_TEXT, type Tone } from './tone'

/** A signed change as a small tinted chip: green up, red down, grey at zero. */
export const DeltaChip = ({ value, digits = 1, suffix, title }: { value: number; digits?: number; suffix?: ReactNode; title?: string }) => {
  const zero = Math.abs(value) < 0.5 * 10 ** -digits
  const tone: Tone = zero ? 'neutral' : value > 0 ? 'pos' : 'neg'
  return (
    <span title={title} className={cx('num inline-flex items-center border px-1 py-px text-11 leading-none', TONE_CHIP[tone])}>
      {fmtSigned(value, digits)}
      {suffix}
    </span>
  )
}

/** A place in the league as a stat tile's badge: "4th of 12", green in the top third, red in the bottom third. */
export const rankFlag = (rank: number, of: number): StatFlag => ({
  text: `${ordinal(rank)} of ${of}`,
  tone: rank <= Math.ceil(of / 3) ? 'pos' : rank > of - Math.ceil(of / 3) ? 'neg' : 'muted',
})

/** A tile value that stands for no value: null, or a dash or ellipsis alone (also "#–"). */
export const isStatPlaceholder = (v: ReactNode) => v == null || v === false || (typeof v === 'string' && /^#?[\s–—\-…]*$/.test(v))

/** A change against a named reference, the two always together: "+3.2 vs avg". The reference's own value goes in `title`. */
export type StatVs = { d: number; ref: ReactNode; digits?: number; suffix?: string; /** The reference's own value, for whoever wants it. */ title?: string }
/** A state worth a glance, as a small tinted badge: "6th of 12", "1 swap". An icon may lead it (luck's clover). */
export type StatFlag = { text: ReactNode; tone: Tone | 'muted'; title?: string; icon?: ReactNode }

/** The signed number takes the direction's colour, its reference stays muted beside it. */
export const Vs = ({ d, digits = 1, suffix, children, title }: { d: number; digits?: number; suffix?: string; children: ReactNode; title?: string }) => {
  const zero = Math.abs(d) < 0.5 * 10 ** -digits
  return (
    // The number holds to the first word of its reference (a no-break space); the rest may wrap in a narrow tile.
    <span title={title} className={cx(title && 'cursor-help')}>
      <span className={cx('num whitespace-nowrap', zero ? 'text-ff-text2' : d > 0 ? 'text-ff-pos' : 'text-ff-neg')}>
        {zero ? (0).toFixed(digits) : fmtSigned(d, digits)}
        {suffix}
      </span>
      {'\u00a0'}
      <span className="text-ff-muted">{children}</span>
    </span>
  )
}

/** A stat tile's badge: a hairline chip in the tone's colour. A muted flag carries no signal, so it is plain words. */
export const StatBadge = ({ flag }: { flag: StatFlag }) =>
  flag.tone === 'muted' ? (
    <span title={flag.title} className={cx('inline-flex min-w-0 items-center gap-1 text-ff-muted', flag.title && 'cursor-help')}>
      {flag.icon}
      <span className="truncate">{flag.text}</span>
    </span>
  ) : (
    <span title={flag.title} className={cx('num inline-flex h-[18px] max-w-full items-center gap-1 whitespace-nowrap border px-1 text-11 leading-none', TONE_CHIP[flag.tone], flag.title && 'cursor-help')}>
      {flag.icon}
      <span className="truncate">{flag.text}</span>
    </span>
  )

/**
 * Luck as a tile's note. Lucky (a record ahead of what the scoring earned) is a clover badge; unlucky has no clover and
 * no badge, only the words. `withNumber` puts the wins in the note, for a tile whose value is something else.
 */
export const luckNote = (luck: number, withNumber = false): { flag?: StatFlag; vs?: StatVs; sub?: ReactNode } =>
  luck >= 0.5
    ? {
        flag: {
          tone: 'pos',
          icon: <CloverIcon size={12} />,
          text: withNumber ? (
            <>
              {fmtSigned(luck, 1)} W<span className="sr-only"> lucky</span>
            </>
          ) : (
            'lucky'
          ),
        },
      }
    : luck <= -0.5
      ? withNumber
        ? { vs: { d: luck, suffix: ' W', ref: 'unlucky' } }
        : { sub: 'unlucky' }
      : {}

/**
 * A headline figure as a tile: the thing measured, its value with the unit, and at most one note under it. No
 * captions that explain: what a tile means goes in `hint`, a tooltip on the tile (and read out with its label).
 *   LABEL          the thing measured, a mono caption
 *   106.5 pts/wk   the value with its unit beside it on one baseline
 *   [6th of 12]    one note: a comparison (vs), or a badge (flag), or a short plain fact (sub), whichever is given
 *                  first. One line, never wrapped, so the tiles in a row keep one height.
 * A share can carry a meter: a short bar on the note's line, after the note, so it costs no height of its own.
 */
export const Stat = ({
  label,
  value,
  unit,
  vs,
  flag,
  sub,
  hint,
  meter,
  tone,
  inset,
  className,
}: {
  label: ReactNode
  value: ReactNode
  /** Small and muted after the value, on its baseline: "pts/wk", "%", "W". */
  unit?: ReactNode
  /** A comparison: "+2.2 vs avg". */
  vs?: StatVs
  /** A badge, for a real signal only: a rank, a count of swaps to make. */
  flag?: StatFlag
  /** A short plain fact, when there is no comparison or badge: a player's name, "no swaps". */
  sub?: ReactNode
  /** What the tile means, as a tooltip: explanations live here, not on the tile. */
  hint?: string
  /** 0–1: a short bar on the note's line, for odds and shares. */
  meter?: number
  tone?: Tone
  /** In a sheet's hairline grid: borderless, on the sheet's 16px inset. */
  inset?: 'sheet'
  className?: string
}) => {
  // A missing value ("–", "…", nothing) has no unit and nothing to compare: "– pts/wk" or "+0.0 vs avg" would read as data.
  const blank = isStatPlaceholder(value)
  const shownUnit = blank ? undefined : unit
  const shownVs = blank ? undefined : vs
  const note = shownVs ? (
    <Vs d={shownVs.d} digits={shownVs.digits} suffix={shownVs.suffix} title={shownVs.title}>
      {shownVs.ref}
    </Vs>
  ) : flag ? (
    <StatBadge flag={flag} />
  ) : sub != null && sub !== '' && sub !== false ? (
    <span className="min-w-0 truncate text-ff-muted" title={typeof sub === 'string' ? sub : undefined}>
      {sub}
    </span>
  ) : null
  return (
    <div title={hint} className={cx('flex min-w-0 flex-col bg-ff-panel py-2 sm:py-2.5', inset === 'sheet' ? 'px-4' : 'border border-ff-line px-2.5 sm:px-3', hint && 'cursor-help', className)}>
      <div className="ff-label">
        {label}
        {hint && <span className="sr-only">: {hint}</span>}
      </div>
      <div className="mt-1.5 flex min-w-0 items-baseline gap-1">
        <span className={cx('num min-w-0 text-18 font-medium leading-none tracking-[-0.02em] [overflow-wrap:anywhere] sm:text-21', tone && tone !== 'neutral' ? TONE_TEXT[tone] : 'text-ff-text')}>{value}</span>
        {shownUnit != null && <span className="shrink-0 whitespace-nowrap font-mono text-10.5 leading-none text-ff-muted">{shownUnit}</span>}
      </div>
      {(note || meter != null) && (
        <div className="mt-1.5 flex h-[18px] min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap text-11 leading-15 [&>span:first-child]:min-w-0 [&>span:first-child]:truncate">
          {note}
          {meter != null && (
            <span aria-hidden className={cx('block h-[3px] min-w-8 flex-1 bg-ff-line', note ? 'max-w-[72px]' : 'max-w-[120px]')}>
              <span className="block h-full bg-ff-accent" style={{ width: `${Math.max(0, Math.min(1, meter)) * 100}%` }} />
            </span>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * KPI row: two across on phones so labels wrap rather than cut off, and a
 * column count that divides the tiles at every width, so the hairline grid
 * never shows an empty cell. An odd tile out on phones spans the row. Every row
 * takes the tallest row's height, so the tiles share one height and their feet line up.
 */
export const StatGrid = ({ children, className }: { children: ReactNode; className?: string }) => {
  const n = Children.toArray(children).filter(Boolean).length
  const cols = n === 2 ? null : n % 3 === 0 ? (n >= 6 ? 'sm:grid-cols-3 xl:grid-cols-6' : 'sm:grid-cols-3') : n === 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : n === 5 ? 'sm:grid-cols-3 xl:grid-cols-5' : 'sm:grid-cols-3'
  // No empty cells: a short last row's final tile stretches to the edge.
  const fill = n === 5 ? 'sm:max-xl:[&>*:last-child]:col-span-2' : n % 3 === 2 && n !== 2 ? 'sm:[&>*:last-child]:col-span-2' : n % 3 === 1 && n !== 4 ? 'sm:[&>*:last-child]:col-span-3' : null
  return <div data-stat-grid="" className={cx('grid auto-rows-fr grid-cols-2 gap-px border border-ff-line bg-ff-line [&>*]:border-0', n % 2 === 1 && 'max-sm:[&>*:last-child]:col-span-2', cols, fill, className)}>{children}</div>
}

/**
 * A number that matters, sized by how much. Three steps, used sparingly:
 *   hero  the one figure a card or view is about (one per view, ideally)
 *   lg    the figures that decide something
 *   md    supporting figures
 * Everything else is plain body text, not a Figure. The unit sits small and
 * muted beside the value so the eye lands on the number.
 */
export const Figure = ({
  label,
  value,
  unit,
  sub,
  size = 'md',
  tone,
  title,
  className,
}: {
  label?: ReactNode
  value: ReactNode
  unit?: ReactNode
  sub?: ReactNode
  size?: 'hero' | 'lg' | 'md'
  tone?: 'pos' | 'neg' | 'warn' | 'accent' | 'muted'
  title?: string
  className?: string
}) => (
  <div className={cx('min-w-0', title && 'cursor-help', className)} title={title}>
    {label && <div className="ff-label truncate">{label}</div>}
    <div className={cx('flex items-baseline gap-1', !!label && (size === 'hero' ? 'mt-1' : 'mt-0.5'))}>
      <span
        className={cx(
          'num leading-none',
          size === 'hero' ? 'text-26 font-medium tracking-[-0.03em]' : size === 'lg' ? 'text-18 font-medium tracking-[-0.02em]' : 'text-14',
          tone ? TONE_TEXT[tone] : 'text-ff-text',
        )}
      >
        {value}
      </span>
      {unit && <span className="font-mono text-10 text-ff-muted">{unit}</span>}
    </div>
    {sub && <div className="mt-1 truncate text-11 leading-snug text-ff-muted">{sub}</div>}
  </div>
)
