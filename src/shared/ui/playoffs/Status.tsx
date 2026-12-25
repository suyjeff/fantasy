// A team's place in the playoffs as a table cell, the same in every table that marks who is still alive.

import type { TeamPlayoffs } from '@/engine/playoffMode'
import { Crown } from '../RevealBanner'
import { Stat, cx, odds } from '@/shared/ds'
import { usePlayoffs, type Playoffs } from '@/shared/hooks/usePlayoffs'
import { placeName } from './BracketBoard'

/** "Semis", "Bye", "Out, quarters", "Toilet bowl", the champion's crown: alive in ink, a bye in gold, out greyed. */
export const PlayoffStatus = ({ s, className }: { s: TeamPlayoffs | null; className?: string }) => {
  if (!s) return <span className="text-ff-muted">–</span>
  if (s.kind === 'champion')
    return (
      <span className={cx('inline-flex items-center gap-1 text-ff-text', className)}>
        <Crown size={12} />
        {s.label}
      </span>
    )
  return <span className={cx('whitespace-nowrap', s.kind === 'alive' ? 'text-ff-text' : s.kind === 'bye' ? 'ff-po-nav' : 'text-ff-muted', className)}>{s.label}</span>
}

/** The row class for a team out of the title race: greyed, so the teams still playing for it stand out. */
export const outRow = (s: TeamPlayoffs | null) => (s && (s.kind === 'out' || s.kind === 'bowl') ? 'ff-po-out' : '')

/**
 * A team's playoffs as one figure, in place of its playoff odds once the bracket is set: title odds while it is alive
 * (this round and its odds to advance under them), its place once it is out, and in the toilet bowl the odds of last.
 */
export const PlayoffStat = ({ rosterId, inset }: { rosterId: number; inset?: 'sheet' }) => {
  const p = usePlayoffs()
  const s = p.status(rosterId)
  if (!s) return null
  if (s.kind === 'bowl') {
    const last = p.losers?.toilet ? p.bowl?.title[rosterId] : null
    return <Stat inset={inset} label="Playoffs" value={s.label} sub={last != null && p.winners?.champion == null ? `${odds(last)} to finish last` : 'missed the cut'} />
  }
  if (s.kind === 'out') return <Stat inset={inset} label="Playoffs" value="Out" sub={s.label.startsWith('Out, ') ? `lost in the ${s.label.slice(5)}` : `finished ${s.label}`} />
  if (s.kind === 'champion') return <Stat inset={inset} label="Playoffs" value="Champion" sub={`#${s.seed} seed`} />
  return (
    <Stat
      inset={inset}
      label="Title odds"
      value={odds(s.title)}
      meter={s.title}
      sub={s.kind === 'bye' ? 'bye this round' : s.win != null ? `${odds(s.win)} to advance` : s.label}
    />
  )
}

export type GameStakes = { kind: 'title' | 'bye' | 'place' | 'last'; label: string; value: string; sub: string; /** The title odds riding on the game, for sorting. */ gap: number }

/**
 * What a team's game this week is for, once the bracket is set: alive, the title odds a win carries (a loss ends it);
 * on a bye, its title odds; out, the place its placement game decides; in a toilet bowl, its odds of finishing last.
 * Null with no game and nothing to say.
 */
export const gameStakes = (p: Playoffs, t: number, name: (t: number) => string): GameStakes | null => {
  const s = p.status(t)
  if (!s || s.kind === 'champion' || p.winners?.champion != null) return null
  if (s.kind === 'bye') return { kind: 'bye', label: 'Title odds', value: odds(s.title), sub: 'bye this week', gap: 0 }
  if (s.kind === 'alive' && s.win != null && s.win > 0) {
    const ifWin = Math.min(1, s.title / s.win)
    return { kind: 'title', label: 'Title with a win', value: odds(ifWin), sub: `${odds(s.title)} now · a loss ends it`, gap: ifWin }
  }
  const g = s.game
  if (!g || g.state === 'final') return null
  if (s.kind === 'out' && g.place != null && p.winners) return { kind: 'place', label: 'At stake', value: placeName(p.winners, g.place), sub: s.opp != null ? `vs ${name(s.opp)}` : '', gap: 0 }
  if (s.kind === 'bowl' && p.losers?.toilet) {
    const last = p.bowl?.title[t] ?? 0
    return { kind: 'last', label: 'Last place', value: odds(last), sub: 'a win keeps you out of it', gap: 0 }
  }
  return null
}

/** The stakes in a line: "34% title with a win", "12% to finish last", else `place`. `num`: the figure's classes. */
export const StakeText = ({ s, num, place }: { s: GameStakes; num: string; place: string }) =>
  s.kind === 'title' || s.kind === 'last' ? (
    <>
      <span className={cx('num', num)}>{s.value}</span> {s.kind === 'title' ? 'title with a win' : 'to finish last'}
    </>
  ) : (
    place
  )
