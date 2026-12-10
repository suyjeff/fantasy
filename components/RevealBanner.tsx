import React, { useRef, useState, type CSSProperties } from 'react'
import type { Analysis } from '../lib/analysis'
import { countdown, dropsLabel, type Recap } from '../lib/recap'
import { byKeyboard, cx, motionMs } from './ui'
import { ChevronIcon, CloseIcon } from './icons'
import { useNow } from './useReveal'

// The way back into the weekly power-rank reveal: a themed banner on the Power page and a smaller one at the
// foot of the sidebar. Once a week has unlocked both are buttons that replay it. Before then, from the week's first
// kickoff to 6 AM Eastern on the Tuesday, they only say when it drops: no ranks, nothing to open. Drawn in the
// reveal's own language: hairline drafting shapes, a dot grid, the gold crown. Styles live in fantasy.css
// (.ff-rv-banner).

/** The crown's geometry in a 32×24 box, shared with the share card (RevealShare.tsx), which draws it on a canvas. */
export const CROWN_PATH = 'M5 20V9.5l5.75 4.75L16 6l5.25 8.25L27 9.5V20Z'
export const CROWN_BAND = 'M6.5 17H25.5'
/** Centres of the diamonds at the three tips. */
export const CROWN_NODES: [number, number][] = [
  [5, 8.5],
  [16, 4.75],
  [27, 8.5],
]
export const CROWN_NODE_R = 1.9

/**
 * The No. 1 crown: a gold band with three points, a diamond at each tip and one hairline across the band. `drawing`
 * traces the outline in, then fills it. Kept geometric and crisp so it reads at 15px on a row and at 96px on stage.
 */
export const Crown = ({
  size = 24,
  drawing,
  outline,
  delay = 0,
  className,
  title,
}: {
  size?: number
  drawing?: boolean
  /** Dashed and unfilled: a crown not yet awarded (the week's reveal is on its way). */
  outline?: boolean
  delay?: number
  className?: string
  title?: string
}) => (
  <svg
    width={size}
    height={(size * 24) / 32}
    viewBox="0 0 32 24"
    className={cx('ff-rv-crown shrink-0 overflow-visible', drawing && 'is-drawing', outline && 'is-outline', className)}
    style={{ '--d': `${delay}ms` } as CSSProperties}
    role={title ? 'img' : undefined}
    aria-label={title}
    aria-hidden={title ? undefined : true}
    shapeRendering="geometricPrecision"
  >
    <path className="ff-rv-crown-body" d={CROWN_PATH} />
    <path className="ff-rv-crown-band" d={CROWN_BAND} strokeWidth={1} />
    <path className="ff-rv-crown-line" pathLength={1} strokeWidth={1.25} d={CROWN_PATH} />
    {CROWN_NODES.map(([x, y]) => (
      <path key={x} className="ff-rv-crown-node" d={`M${x} ${y - CROWN_NODE_R}L${x + CROWN_NODE_R} ${y}L${x} ${y + CROWN_NODE_R}L${x - CROWN_NODE_R} ${y}Z`} />
    ))}
  </svg>
)

/** One line on the reveal for the banners: where you landed, or who is on top. */
const headline = (recap: Recap, analysis: Analysis) => {
  const top = recap.teams[0]
  const topName = top ? analysis.teamById[top.rosterId]?.name : null
  const mine = analysis.myRosterId != null ? recap.byId[analysis.myRosterId] : null
  return { top, topName, mine }
}

/**
 * The rank change as a small coloured arrow beside its number: up in the positive ink, down in the negative, a muted
 * dash when it held. The arrow is a drawn shape, so it stays crisp at 11px; the label is for screen readers.
 */
const Move = ({ move, className }: { move: number; className?: string }) => {
  if (move === 0)
    return (
      <span className={cx('inline-flex items-center gap-0.5 align-middle text-ff-muted', className)} role="img" aria-label="unchanged">
        <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" className="shrink-0">
          <path d="M2 5H8" stroke="currentColor" strokeWidth="1.5" fill="none" />
        </svg>
      </span>
    )
  const up = move > 0
  return (
    <span className={cx('inline-flex items-center gap-0.5 align-middle', up ? 'text-ff-pos' : 'text-ff-neg', className)} role="img" aria-label={up ? `up ${move}` : `down ${-move}`}>
      <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" className="shrink-0">
        <path d={up ? 'M5 9V1.5M1.75 4.75L5 1.5L8.25 4.75' : 'M5 1V8.5M1.75 5.25L5 8.5L8.25 5.25'} stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="square" />
      </svg>
      <span aria-hidden className="num font-medium">
        {Math.abs(move)}
      </span>
    </span>
  )
}

/** Hairline drafting shapes for the banner's right side. */
const Drafting = ({ rulerOnly }: { /** Just the ruler: for the sidebar card, whose words run the full width. */ rulerOnly?: boolean }) => (
  <svg aria-hidden className="pointer-events-none absolute inset-y-0 right-0 h-full w-[240px] max-w-[60%] overflow-visible" viewBox="0 0 240 76" preserveAspectRatio="xMaxYMid slice">
    {/* A ruler along the bottom. */}
    <g>
      {Array.from({ length: 22 }, (_, i) => (
        <path key={i} className="ff-rv-ink" d={`M${20 + i * 10} ${i % 5 === 0 ? 66 : 70}V74`} />
      ))}
    </g>
    {/* Kept left of the trailing control, so nothing is drawn under its label; phones, with no room beside the
        words, keep only the ruler. */}
    <g className={rulerOnly ? 'hidden' : 'max-sm:hidden'}>
    <rect className="ff-rv-ink" x={40.5} y={14.5} width={28} height={28} />
    <rect className="ff-rv-ink" x={48.5} y={22.5} width={12} height={12} />
    <path className="ff-rv-ink" d="M0 28.5H40M54.5 42V60" strokeDasharray="2 3" />
    <rect className="ff-rv-ink-fill" x={52.5} y={26.5} width={4} height={4} />
    {/* A small rank trace: up, up, down, up to the top. */}
    <path className="ff-rv-ink" d="M84 54L94 46L104 50L114 30L124 22" />
    {[
      [84, 54],
      [94, 46],
      [104, 50],
      [114, 30],
      [124, 22],
    ].map(([x, y]) => (
      <rect key={x} className="ff-rv-ink-fill" x={x - 1.5} y={y - 1.5} width={3} height={3} />
    ))}
    <text x={84} y={12} className="font-mono" fontSize={8} letterSpacing="0.08em" style={{ fill: 'rgb(var(--ff-text2))' }}>
      RK·Δ
    </text>
    </g>
  </svg>
)

/** A week on its way: which, and when it unlocks (6 AM Eastern on the Tuesday). */
export type RevealPending = { week: number; gate: Date }

/** "Drops Tue 6 AM ET", and the time left while there is any. */
const dropText = (pending: RevealPending, now: number) => ({ when: dropsLabel(pending.gate), left: countdown(pending.gate, now) })

/** The crown's box on the Power page's banner, with registration ticks at two corners. */
const CrownBox = ({ outline }: { outline?: boolean }) => (
  <span className="relative flex h-11 w-11 shrink-0 items-center justify-center border border-ff-accent/50 bg-ff-panel/60">
    <span aria-hidden className="absolute -left-px -top-px h-1.5 w-1.5 border-l border-t border-ff-accent" />
    <span aria-hidden className="absolute -bottom-px -right-px h-1.5 w-1.5 border-b border-r border-ff-accent" />
    <span>
      <Crown size={26} outline={outline} />
    </span>
  </span>
)

/**
 * The Power page's banner, under the tabs: the latest week's reveal to replay, or, while the next one is on its way,
 * when it drops (with the last one still a tap away).
 */
export const PowerBanner = ({ recap, pending, analysis, onOpen }: { recap: Recap | null; pending: RevealPending | null; analysis: Analysis; onOpen: () => void }) => {
  // Only a pending banner keeps time, for its countdown.
  const now = useNow(30000, !!pending)
  if (pending) {
    const { when, left } = dropText(pending, now)
    return (
      <div className="ff-rv-banner is-pending flex min-h-[72px] w-full items-center gap-3 px-3 py-2.5 sm:gap-4 sm:px-4" title="Unlocks for everyone in the league at once">
        <Drafting />
        <CrownBox outline />
        <span className="relative min-w-0 flex-1 leading-tight">
          <span className="block font-mono text-[10.5px] uppercase tracking-[0.1em] text-ff-text2">Week {pending.week} power rank</span>
          <span className="mt-1 block truncate text-[15px] font-medium sm:text-[16px]">Drops {when}</span>
          {left && <span className="num mt-0.5 block font-mono text-[11.5px] text-ff-text2">{left}</span>}
        </span>
        {recap && (
          <button
            type="button"
            onClick={onOpen}
            className="ff-rv-replay relative flex h-11 shrink-0 items-center gap-1.5 border border-ff-accent/60 bg-ff-panel/50 px-2.5 font-mono text-[11px] uppercase tracking-[0.08em] sm:h-8"
            aria-label={`Replay the week ${recap.week} power rank reveal`}
          >
            <span className="max-sm:hidden">Replay</span> wk {recap.week}
            <ChevronIcon dir="right" />
          </button>
        )}
      </div>
    )
  }
  if (!recap) return null
  const { top, topName, mine } = headline(recap, analysis)
  return (
    <button type="button" onClick={onOpen} className="ff-rv-banner group flex min-h-[72px] w-full items-center gap-3 px-3 py-2.5 text-left sm:gap-4 sm:px-4">
      <Drafting />
      <CrownBox />
      <span className="relative min-w-0 flex-1 leading-tight">
        <span className="block font-mono text-[10.5px] uppercase tracking-[0.1em] text-ff-text2">
          Week {recap.week} power rank
        </span>
        <span className="mt-1 block truncate text-[15px] font-medium sm:text-[16px]">
          {mine ? (
            <>
              You&apos;re No. {mine.rankAfter} <Move move={mine.move} className="ml-0.5 text-[13px]" />
              {top && top.rosterId !== mine.rosterId && topName && <span className="font-normal text-ff-text2 max-sm:hidden">, {topName} is No. 1</span>}
            </>
          ) : (
            <>{topName} is No. 1</>
          )}
        </span>
        {mine && top && top.rosterId !== mine.rosterId && topName && <span className="mt-0.5 block truncate text-[12px] text-ff-text2 sm:hidden">{topName} is No. 1</span>}
      </span>
      <span className="relative flex h-8 shrink-0 items-center gap-1.5 border border-ff-accent/60 bg-ff-panel/50 px-2.5 font-mono text-[11px] uppercase tracking-[0.08em] max-sm:hidden">
        Replay
        <ChevronIcon dir="right" />
      </span>
      <ChevronIcon dir="right" size={14} className="relative sm:hidden" />
    </button>
  )
}

/**
 * The sidebar's card, above your team: the latest reveal to replay, or when the next one drops. It can be put away
 * (`onDismiss`): it folds shut, and focus moves on to the row below so a keyboard user is not dropped on the page.
 */
export const NavBanner = ({
  recap,
  pending,
  analysis,
  onOpen,
  onDismiss,
  onLeave,
  bare,
}: {
  recap: Recap | null
  pending: RevealPending | null
  analysis: Analysis
  onOpen: () => void
  onDismiss?: () => void
  /** Told as it starts to go, in place of moving focus to your team: the card stack moves the next card up and focus to it. */
  onLeave?: () => void
  /** Just the card, for the sidebar's card stack (playoffs/SideCards), which frames it. */
  bare?: boolean
}) => {
  // Only a pending card keeps time, for its countdown.
  const now = useNow(30000, !!pending)
  const [folded, setFolded] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const dismiss = () => {
    // The next control down (your team) takes focus before this one goes, unless the stack has another card for it.
    if (onLeave) onLeave()
    else box.current?.closest('[data-sidebar-body]')?.querySelector<HTMLElement>('[data-sidebar-foot] button')?.focus({ preventScroll: true })
    setFolded(true)
    // It fades and drops away (ff-leave), then goes; from the keyboard it goes at once.
    if (byKeyboard()) onDismiss?.()
    else window.setTimeout(() => onDismiss?.(), motionMs('quick'))
  }
  const close = onDismiss && (
    <button
      type="button"
      onClick={dismiss}
      data-stack-x=""
      aria-label={pending ? `Hide until week ${pending.week}'s power rank drops` : `Hide until the next power rank drops`}
      title="Hide until the next one drops"
      // 32px drawn (44 on phones), 40px to the pointer: the extra reaches out past the card's corner into its margin.
      className="absolute right-0 top-0 z-10 flex h-8 w-8 items-center justify-center text-ff-muted transition-colors before:absolute before:-right-1 before:-top-1 before:h-10 before:w-10 hover:text-ff-text focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent max-md:h-11 max-md:w-11 max-md:before:hidden"
    >
      <CloseIcon size={12} />
    </button>
  )

  let card: React.ReactNode = null
  if (pending) {
    const { when, left } = dropText(pending, now)
    card = (
      <div className="ff-rv-banner is-pending flex min-h-[92px] w-full flex-col justify-between gap-2 p-3" title="Unlocks for everyone in the league at once">
        <Drafting rulerOnly />
        <span className="relative block pr-6 font-mono text-[9.5px] uppercase tracking-[0.1em] text-ff-text2">Wk {pending.week} power rank</span>
        <span className="relative flex min-w-0 items-center gap-2.5">
          <Crown size={24} outline />
          <span className="min-w-0 flex-1 truncate text-[14px] font-medium leading-tight">Drops {when}</span>
        </span>
        {/* The same three rows as the unlocked card: the countdown where its second line sits, and the last unlocked
            week a tap away where its Replay sits. The teaser itself is not a control. */}
        <span className="relative flex min-h-[15px] min-w-0 items-center justify-between gap-2 text-[11.5px] text-ff-text2">
          <span className="num min-w-0 truncate font-mono text-[10.5px]">{left}</span>
          {recap && (
            <button
              type="button"
              onClick={onOpen}
              // The name starts with the words on it (voice control) and says what it replays.
              aria-label={`Replay wk ${recap.week} power rank`}
              // 31px tall to the pointer (41 on phones) around a 10px label: down into the card's padding (the card clips
              // at its edge), and on phones up over the empty end of the row above.
              className="relative flex shrink-0 items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] transition-colors before:absolute before:-inset-x-2 before:-inset-y-2 hover:text-ff-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ff-text max-md:before:-bottom-3 max-md:before:-top-[14px]"
            >
              Replay wk {recap.week}
              <ChevronIcon dir="right" size={10} />
            </button>
          )}
        </span>
      </div>
    )
  } else if (recap) {
    const { top, topName, mine } = headline(recap, analysis)
    card = (
      <button
        type="button"
        onClick={onOpen}
        className="ff-rv-banner flex min-h-[92px] w-full flex-col justify-between gap-2 p-3 text-left"
        // The name starts with the words on the card, so asking for it by what it says (voice control) finds it.
        aria-label={`Wk ${recap.week} power rank: ${mine ? `You're No. ${mine.rankAfter}, ${mine.move === 0 ? 'unchanged' : mine.move > 0 ? `up ${mine.move}` : `down ${-mine.move}`}` : `${topName} is No. 1`}. Replay the reveal.`}
      >
        <Drafting rulerOnly />
        <span className="relative block pr-6 font-mono text-[9.5px] uppercase tracking-[0.1em] text-ff-text2">Wk {recap.week} power rank</span>
        <span className="relative flex min-w-0 items-center gap-2.5">
          <span>
            <Crown size={24} />
          </span>
          <span className="min-w-0 flex-1 truncate text-[14px] font-medium leading-tight">
            {mine ? (
              <>
                You&apos;re No. {mine.rankAfter} <Move move={mine.move} className="ml-0.5 text-[11px]" />
              </>
            ) : (
              <>{topName} is No. 1</>
            )}
          </span>
        </span>
        <span className="relative flex min-w-0 items-center justify-between gap-2 text-[11.5px] text-ff-text2">
          <span className="min-w-0 truncate">{mine && top && top.rosterId !== mine.rosterId && topName ? `${topName} is No. 1` : 'See how the week moved'}</span>
          <span className="flex shrink-0 items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em]">
            Replay
            <ChevronIcon dir="right" size={10} />
          </span>
        </span>
      </button>
    )
  }
  if (!card) return null
  return (
    <div ref={box} className={cx('ff-leave', bare ? 'relative' : 'shrink-0 border-t border-ff-line p-2', folded && 'is-gone')}>
      <div className="relative">
        {card}
        {close}
      </div>
    </div>
  )
}
