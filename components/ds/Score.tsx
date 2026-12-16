import type { ReactNode } from 'react'
import { cx } from './cx'
import { fmt, fmtSigned } from './format'

/** Banked: a side's points from games already over, with more of its games still to come and none under way. */
export type PtsKind = 'proj' | 'live' | 'final' | 'banked'

const PTS_TITLE: Record<PtsKind, string> = { proj: 'Projected', live: 'Live: game under way', final: 'Final', banked: 'Scored so far, more games to play' }

/**
 * A fantasy score, marked by what it is, the same way everywhere: a final score in solid ink; a live one with a
 * small square that pulses; a projection lighter, with a dotted underline (an estimate, not a result). Screen
 * readers hear the kind as a word.
 */
export const Pts = ({
  value,
  kind,
  digits = 1,
  quiet,
  className,
}: {
  value: number | null | undefined
  kind: PtsKind
  digits?: number
  /** A ScoreState beside it already says final or live: leave the word to it, so it is heard once. */
  quiet?: boolean
  className?: string
}) => (
  <span className={cx('num whitespace-nowrap', kind === 'proj' ? 'ff-proj' : 'text-ff-text', className)} title={PTS_TITLE[kind]}>
    {kind === 'live' && <span aria-hidden className="ff-live-dot" />}
    {fmt(value, digits)}
    {!(quiet && (kind === 'live' || kind === 'final')) && (
      <span className="sr-only">{kind === 'proj' ? ' projected' : kind === 'live' || kind === 'banked' ? ' so far' : ' final'}</span>
    )}
  </span>
)

/** One player's game this week as it stands: the score to show, its kind, and his projection as the yardstick. */
export type WeekState = {
  kind: 'proj' | 'live' | 'final'
  value: number
  proj: number
  /** A game under way: the quarter and clock, when ESPN answers. */
  clock?: string | null
  /** A game under way: what he has plus his projection for the time left. */
  heading?: number | null
}

/** A game's state as a small square tag: FINAL, or LIVE (the clock when known). Nothing before kickoff. */
export const ScoreState = ({ kind, clock, className }: { kind: PtsKind; clock?: string | null; className?: string }) =>
  kind !== 'live' && kind !== 'final' ? null : (
    <span
      className={cx(
        'inline-flex shrink-0 items-center whitespace-nowrap px-[3px] font-mono text-9 font-semibold uppercase leading-13 tracking-[0.04em]',
        kind === 'live' ? 'bg-ff-pos/12 text-ff-pos' : 'bg-ff-text/[0.07] text-ff-text2',
        className,
      )}
    >
      {/* A clock alone does not say live to a screen reader. */}
      {kind === 'live' && clock && <span className="sr-only">live, </span>}
      {kind === 'live' ? clock || 'live' : 'final'}
    </span>
  )

/** How far a final score landed from its projection: green over, red under, muted when level. One tone everywhere. */
export const ScoreDelta = ({ d, title, className }: { d: number; title?: string; className?: string }) => (
  <span className={cx('num', Math.abs(d) < 0.05 ? 'text-ff-muted' : d > 0 ? 'text-ff-pos' : 'text-ff-neg', className)} title={title}>
    {fmtSigned(d)}
  </span>
)

/** The box-score line under a player's name once his game is on: one size and tone wherever it appears. */
export const BOX_LINE = 'font-mono text-10.5 leading-[1.35] text-ff-text2'

/**
 * A player's score this week, read the same way in every table and scorecard. Before kickoff it is his projection,
 * with `pre` under it (his range, say). Once his game starts it is what he has scored, in solid ink, over a line that
 * says where it stands: LIVE with the clock and where he is heading, or FINAL with how far he beat or missed his
 * projection. The projection stays beside it, muted, as the yardstick; `short` drops it where room is tight, and
 * `state={false}` drops the LIVE/FINAL mark in a list that shares one game and says its state once above it.
 */
export const WeekScore = ({ s, pre, align = 'right', short, state = true, className }: { s: WeekState; pre?: ReactNode; align?: 'left' | 'right'; short?: boolean; state?: boolean; className?: string }) => {
  const d = s.value - s.proj
  return (
    <span className={cx('inline-flex flex-col leading-tight', align === 'right' ? 'items-end' : 'items-start', className)}>
      <Pts value={s.value} kind={s.kind} quiet className={s.kind === 'proj' ? undefined : 'font-medium'} />
      {s.kind === 'proj' ? (
        pre != null ? <span className="mt-0.5 font-mono text-10 text-ff-muted">{pre}</span> : null
      ) : !state && s.kind === 'live' && s.heading == null && short ? (
        // Nothing to say on this line, but it keeps its height, so the row matches its neighbours.
        <span className="mt-0.5 font-mono text-10">{'\u00a0'}</span>
      ) : (
        <span className="mt-0.5 inline-flex items-center gap-1 whitespace-nowrap font-mono text-10 text-ff-muted">
          {state && <ScoreState kind={s.kind} clock={s.clock} />}
          {s.kind === 'final' ? (
            <ScoreDelta d={d} title={`Against a projection of ${fmt(s.proj)}`} />
          ) : s.heading != null ? (
            <span className="ff-proj num text-ff-text2" title="On pace for: what he has plus his projection for the time left">
              →{fmt(s.heading)}
            </span>
          ) : null}
          {!short && (
            <span className="ff-proj ff-ws-of num" title={`Projected ${fmt(s.proj)} before kickoff`}>
              {s.kind === 'final' ? 'proj' : 'of'} {fmt(s.proj)}
            </span>
          )}
        </span>
      )}
    </span>
  )
}

/** The key to Pts, for a page that mixes the three. */
export const PtsKey = ({ className }: { className?: string }) => (
  <span className={cx('inline-flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-10.5 text-ff-muted', className)}>
    <span className="inline-flex items-center gap-1 text-ff-text">
      12.4 <ScoreState kind="final" />
    </span>
    <span className="inline-flex items-center gap-1 text-ff-text">
      <span>
        <span aria-hidden className="ff-live-dot is-key" />
        8.0
      </span>
      <ScoreState kind="live" />
    </span>
    <span className="ff-proj">14.1 projected</span>
  </span>
)
