import React from 'react'
import { cx } from './ui'

// The app's few icons, drawn on a 14px grid in the house's technical style: 1px hairlines, square ends, crisp
// edges, no fills but for the one mark that carries state. They take the colour of the text around them.

const Svg = ({ children, className, size = 14 }: { children: React.ReactNode; className?: string; size?: number }) => (
  <svg
    aria-hidden
    width={size}
    height={size}
    viewBox="0 0 14 14"
    fill="none"
    stroke="currentColor"
    strokeWidth="1"
    strokeLinecap="square"
    shapeRendering="crispEdges"
    className={cx('shrink-0', className)}
  >
    {children}
  </svg>
)

/** A trade: two lanes, one each way, with square heads. */
export const TradeIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <path d="M1.5 4.5h10M9.5 2.5l2 2-2 2" />
    <path d="M12.5 9.5h-10M4.5 7.5l-2 2 2 2" />
  </Svg>
)

/** Something being put together: a frame with a cross at its centre, as on a drafting sheet. */
export const BuildIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <path d="M1.5 4V1.5H4M10 1.5h2.5V4M12.5 10v2.5H10M4 12.5H1.5V10" />
    <path d="M7 4.5v5M4.5 7h5" />
  </Svg>
)

/** Send: an arrow straight up, in the heavier stroke a glyph on a filled button takes (Assistant GM's send gem). */
export const SendIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <path d="M7 11.5v-9M3.5 6 7 2.5 10.5 6" strokeWidth="1.6" shapeRendering="geometricPrecision" />
  </Svg>
)

/** Stop: a filled square, the one fill here, as it marks a state (an answer being written). */
export const StopIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <path d="M4 4h6v6H4z" fill="currentColor" stroke="none" />
  </Svg>
)

/** Add one more: a plus in a square. */
export const AddIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <rect x="1.5" y="1.5" width="11" height="11" />
    <path d="M7 4.5v5M4.5 7h5" />
  </Svg>
)

/** Opens a detail: an arrow out of a corner. */
export const OpenIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <path d="M5.5 2.5h-3v9h9v-3" />
    <path d="M8 2.5h3.5V6M11.5 2.5 6.5 7.5" />
  </Svg>
)

/** Goes to another page: a shaft and a square head, pointing right. On the half-pixel, so the shaft is one pixel. */
export const ArrowIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <path d="M2.5 7.5h9M8.5 4.5l3 3-3 3" />
  </Svg>
)

/**
 * The show and hide sidebar control: a window with its sidebar ruled off, the rule on a half-pixel like the frame so
 * both are one device pixel. `open` shades the sidebar side, so the icon says which state it is in.
 */
export const PanelIcon = ({ className, size = 16, open }: { className?: string; size?: number; open?: boolean }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="miter" className={cx('shrink-0', className)}>
    <path
      d="M1.5 2.5H6.5v11H1.5Z"
      fill="currentColor"
      stroke="none"
      className="motion-safe:transition-opacity motion-safe:duration-ff-reveal motion-safe:ease-ff-out"
      style={{ opacity: open ? 0.22 : 0 }}
    />
    <rect x="1.5" y="2.5" width="13" height="11" />
    <path d="M6.5 2.5v11" />
  </svg>
)

/** The playoffs: two lines of a bracket joining into the one that goes on, to a square for the winner. */
export const BracketIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <path d="M1.5 3.5h4v7h-4M5.5 7h4" />
    <rect x="9.5" y="5.5" width="3" height="3" />
  </Svg>
)

/** An insight: a bulb cut in facets, on a neck and a base rule, with the filament rising into it. */
export const BulbIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <path d="M4.5 10.5v-2l-2-2v-3l2-2h5l2 2v3l-2 2v2Z" />
    <path d="M7 10.5V7M5.5 12.5h3" />
  </Svg>
)

/** An instruction: an i in a square, as AddIcon draws its plus. */
export const InfoIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <rect x="1.5" y="1.5" width="11" height="11" />
    <path d="M7 6.5V10" />
    <rect x="6.5" y="3.5" width="1" height="1" fill="currentColor" stroke="none" />
  </Svg>
)

/**
 * Assistant GM's mark, a headset. Each size has its own pixel grid so every straight edge sits on a half-pixel and
 * renders one device pixel wide; on 16 it fills PanelIcon's box, so the two sit level in the phone's top bar.
 */
const HEADSET: Record<12 | 14 | 16, string[]> = {
  12: ['M1.5 8V7a4.5 4.5 0 0 1 9 0v1', 'M1.5 7.5h2v2h-2zM8.5 7.5h2v2h-2z', 'M2.5 9.5v1H5'],
  14: ['M1.5 9V8a5.5 5.5 0 0 1 11 0v1', 'M1.5 8.5h3v3h-3zM9.5 8.5h3v3h-3z', 'M3.5 11.5v1H6'],
  16: ['M1.5 10V9a6.5 6.5 0 0 1 13 0v1', 'M1.5 9.5h3v3h-3zM11.5 9.5h3v3h-3z', 'M3.5 12.5v1H7'],
}
/** The capsule, on whole pixels: x, y of a 2×2 square. */
const CAPSULE: Record<12 | 14 | 16, [number, number]> = { 12: [5, 10], 14: [6, 11], 16: [7, 12] }

export const HeadsetIcon = ({ className, size = 14 }: { className?: string; size?: number }) => {
  const grid = size >= 15 ? 16 : size >= 13 ? 14 : 12
  const [cx_, cy] = CAPSULE[grid]
  return (
    <svg aria-hidden width={size} height={size} viewBox={`0 0 ${grid} ${grid}`} fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="square" strokeLinejoin="miter" className={cx('shrink-0', className)}>
      {HEADSET[grid].map((d) => (
        <path key={d} d={d} />
      ))}
      <rect x={cx_} y={cy} width="2" height="2" fill="currentColor" stroke="none" />
    </svg>
  )
}

/**
 * The AI mark that rides after Assistant GM's name: a four-point star with a small one off its shoulder, in the
 * accent. Drawn on a 12px grid with both stars' axes on pixel centres, so at 12px (the size beside 13-15px text) each
 * tip is one whole pixel column or row, not two half-grey ones. Solid; it holds still: the work log says when the GM
 * is working.
 */
export const Sparkle = ({ className, size = 12, title }: { className?: string; size?: number; title?: string }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 12 12"
    role={title ? 'img' : undefined}
    aria-label={title}
    aria-hidden={title ? undefined : true}
    className={cx('shrink-0 text-ff-accent', className)}
  >
    <path d="M5.5 1.5Q6.1 5.9 10.5 6.5Q6.1 7.1 5.5 11.5Q4.9 7.1 0.5 6.5Q4.9 5.9 5.5 1.5Z" fill="currentColor" />
    <path d="M10.5 0Q10.75 1.25 12 1.5Q10.75 1.75 10.5 3Q10.25 1.75 9 1.5Q10.25 1.25 10.5 0Z" fill="currentColor" />
  </svg>
)

// The round ones below (clover, gear, sun, moon) are drawn at geometric precision: crisp edges would stair-step their curves.

/** Luck: a four-leaf clover drawn for 12px, its leaves' seams on whole pixel columns and rows. */
const LEAF = 'M0 0C-1.31-.9-2.38-1.89-1.8-2.87C-1.31-3.61-.41-3.44 0-2.62C.41-3.44 1.31-3.61 1.8-2.87C2.38-1.89 1.31-.9 0 0Z'
export const CloverIcon = ({ className, size = 12 }: { className?: string; size?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="square" strokeLinejoin="round" className={cx('shrink-0', className)}>
    <g transform="translate(5.5 4.5)">
      {[-45, 45, 135, 225].map((r) => (
        <path key={r} transform={`rotate(${r})`} d={LEAF} />
      ))}
    </g>
    <path d="M5.5 7.5c0 1.6.9 2.7 2.5 3.3" />
  </svg>
)

/**
 * Settings: a six-tooth gear around an open hub, on HistoryIcon's grid and stroke (1px, square caps, mitred corners),
 * its top tooth on the vertical axis, flat tips and straight flanks so it stays sharp at 14px.
 */
export const GearIcon = ({ className, size = 14 }: { className?: string; size?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="square" strokeLinejoin="miter" className={cx('shrink-0', className)}>
    <path d="M5.55 2.74L6 1.08h2l.45 1.66 1.51.87 1.66-.43 1 1.73-1.21 1.22v1.74l1.21 1.22-1 1.73-1.66-.43-1.51.87L8 12.92H6l-.45-1.66-1.51-.87-1.66.43-1-1.73 1.21-1.22V6.13L1.38 4.91l1-1.73 1.66.43Z" />
    <circle cx="7" cy="7" r="1.75" />
  </svg>
)

/** Past conversations: a clock face whose rim turns back, with a square-cornered arrow where it starts and square hands. */
export const HistoryIcon = ({ className, size = 14 }: { className?: string; size?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="square" strokeLinejoin="miter" className={cx('shrink-0', className)}>
    <path d="M1.75 7A5.25 5.25 0 1 0 3.29 3.29" />
    <path d="M1.5 1.75v2.5h2.5" />
    <path d="M7 4.5V7h2.5" />
  </svg>
)

/** Reload the league: a rim that turns forward, with a square-cornered arrow where it ends (HistoryIcon's mirror, no hands). */
export const ReloadIcon = ({ className, size = 14 }: { className?: string; size?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="square" strokeLinejoin="miter" className={cx('shrink-0', className)}>
    <path d="M12.25 7A5.25 5.25 0 1 1 10.71 3.29" />
    <path d="M12.5 1.75v2.5H10" />
  </svg>
)

/** Follow the device: a monitor on its stand. */
export const SystemIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <rect x="1.5" y="2.5" width="11" height="7.5" />
    <path d="M5 12.5h4M7 10v2.5" />
  </Svg>
)

/** Light mode: a sun, a ring with eight rays. */
export const SunIcon = ({ className, size = 14 }: { className?: string; size?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="square" className={cx('shrink-0', className)}>
    <circle cx="7" cy="7" r="2.5" />
    <path d="M7 1v1.5M7 11.5V13M1 7h1.5M11.5 7H13M2.75 2.75l1.06 1.06M10.19 10.19l1.06 1.06M2.75 11.25l1.06-1.06M10.19 3.81l1.06-1.06" />
  </svg>
)

/** Dark mode: a crescent. */
export const MoonIcon = ({ className, size = 14 }: { className?: string; size?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1" className={cx('shrink-0', className)}>
    <path d="M11.5 8.6A5 5 0 1 1 5.4 2.5a4 4 0 0 0 6.1 6.1Z" />
  </svg>
)

/** Three dots: a menu of further options. */
export const MoreIcon = ({ className, size = 14 }: { className?: string; size?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 14 14" fill="currentColor" shapeRendering="crispEdges" className={cx('shrink-0', className)}>
    <rect x="2" y="6" width="2" height="2" />
    <rect x="6" y="6" width="2" height="2" />
    <rect x="10" y="6" width="2" height="2" />
  </svg>
)

/** A card cut into one-line rows: the Trades page's Summary view. Framed like its two siblings, so it never reads as a menu's three bars. */
export const RowsIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <path d="M1.5 1.5h11v11h-11zM1.5 5.17h11M1.5 8.83h11" />
  </Svg>
)

/** A card with two columns over a strip: the Trades page's Players view. */
export const CardIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <path d="M1.5 1.5h11v11h-11zM7 1.5v6M1.5 7.5h11" />
  </Svg>
)

/** A card that runs on into bars: the Trades page's Breakdown view. */
export const DetailIcon = ({ className, size }: { className?: string; size?: number }) => (
  <Svg className={className} size={size}>
    <path d="M1.5 1.5h11v11h-11zM1.5 5.5h11" />
    <path d="M4 10.5v-2M6.5 10.5v-3M9 10.5v-1.5M11 10.5v-2.5" />
  </Svg>
)

/** Dismiss: two hairlines crossed. */
export const CloseIcon = ({ className, size = 14 }: { className?: string; size?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="square" className={cx('shrink-0', className)}>
    <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" />
  </svg>
)

const CHEVRON_TURN ={ down: undefined, up: 'rotate(180 7 7)', left: 'rotate(90 7 7)', right: 'rotate(-90 7 7)' } as const

/** How far an expander's chevron turns as it opens: a down one flips up, a right one turns to point down. */
const OPEN_TURN = { down: '180deg', up: '180deg', left: '-90deg', right: '90deg' } as const

/** The app's one chevron: an open line V for every expander, dropdown, pager and "go" hint. Takes the text colour;
 *  point it with `dir`. Give an expander's or a dropdown's chevron `open`, and it turns as the thing it controls
 *  opens and closes, on the shared reveal timing (`ff-turn`), the same everywhere. A native <details> turns it with
 *  `className="ff-turn group-open:[rotate:180deg]"`. */
export const ChevronIcon = ({ dir = 'down', open, className, size = 12 }: { dir?: keyof typeof CHEVRON_TURN; open?: boolean; className?: string; size?: number }) => (
  <svg
    aria-hidden
    width={size}
    height={size}
    viewBox="0 0 14 14"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="square"
    className={cx('inline-block shrink-0', open != null && 'ff-turn', className)}
    style={open ? { rotate: OPEN_TURN[dir] } : undefined}
  >
    <path d="M3 5.25l4 4 4-4" transform={CHEVRON_TURN[dir]} />
  </svg>
)

/** The house's square, hairline glyphs for the builder's own controls. */
export const Glyph = ({ d, size = 14 }: { d: string; size?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="square" className="shrink-0">
    <path d={d} />
  </svg>
)
export const CLOSE = 'M3.5 3.5l7 7M10.5 3.5l-7 7'
export const MINIMIZE = 'M3 10.5h8'
