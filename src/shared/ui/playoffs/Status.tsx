// A team's place in the playoffs as a table cell, the same in every table that marks who is still alive.

import type { TeamPlayoffs } from '@/engine/playoffMode'
import { Crown } from '../RevealBanner'
import { Stat, cx, odds } from '@/shared/ds'
import type { GameStakes } from '@/engine/bracketBoard'
import { usePlayoffs } from '@/shared/hooks/usePlayoffs'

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

/** The stakes in a line: "34% title with a win", "12% to finish last", else `place`. `num`: the figure's classes. */
export const StakeText = ({ s, num, place }: { s: GameStakes; num: string; place: string }) =>
  s.kind === 'title' || s.kind === 'last' ? (
    <>
      <span className={cx('num', num)}>{s.value}</span> {s.kind === 'title' ? 'title with a win' : 'to finish last'}
    </>
  ) : (
    place
  )
