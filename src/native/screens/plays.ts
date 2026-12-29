// The week's scores and big plays by your starters and theirs, on a field and in a list. The plays come with `readPlays`.

import { begunGames, starterPlays, type StarterPlay } from '@/engine/plays'
import type { SlateSide } from '@/engine/slate'
import { round2 } from '@/shared/lib/num'
import { playerRef, signed, teamRef } from '../refs'
import { once, weekOf, type Session } from '../session'
import type { PlaysSide, PlaysSlice } from '../types'
import { myMatchup } from './week'

/** How long after its end a game's plays are taken as settled: the last ones are still being put in words. */
const SETTLES = 10 * 60_000

const sidesOf = (s: Session) => {
  const m = myMatchup(s)
  return m && { mine: m.a, theirs: m.b }
}
const begun = (s: Session) => {
  const x = sidesOf(s)
  return x ? begunGames(weekOf(s).slate, s.data.players, [...x.mine.starters, ...x.theirs.starters]) : []
}
/** The games whose plays the screen is made of, once the scoreboard has said which they are. */
export const playGames = (s: Session): { key: string; event: string; over: boolean }[] =>
  begun(s).flatMap((g) => {
    const at = `${g.away}@${g.home}`
    const c = s.live.casts[at]
    return c?.id ? [{ key: g.key, event: c.id, over: c.state === 'post' && Date.now() - (s.live.ends[at] ?? Infinity) > SETTLES }] : []
  })

const clockOf = (p: StarterPlay) => `${p.period > 4 ? 'OT' : `Q${p.period}`} ${p.clock}`.trim()

export const plays = (s: Session): PlaysSlice => {
  const { week } = weekOf(s)
  const sides = sidesOf(s)
  if (!sides) return { week, mine: null, theirs: null, plays: [], waiting: 0 }
  const games = begun(s)
  const read = games.filter((g) => s.plays[g.key])
  const all = once(s, 'plays', () =>
    starterPlays({
      games: Object.fromEntries(read.map((g) => [g.key, s.plays[g.key]])),
      sides: { mine: sides.mine.starters, theirs: sides.theirs.starters },
      players: s.data.players,
      scoring: s.data.league.scoring_settings ?? {},
    }),
  )
  const total = (side: 'mine' | 'theirs', x: SlateSide): PlaysSide => {
    const own = all.filter((p) => p.side === side)
    const big = own.filter((p) => p.kind === 'big' || p.kind === 'takeaway').length
    return { team: teamRef(s, x.rosterId), points: signed(round2(own.reduce((a, p) => a + p.points, 0))), scores: own.length - big, big }
  }
  return {
    week,
    mine: total('mine', sides.mine),
    theirs: total('theirs', sides.theirs),
    plays: all.map((p) => ({
      key: p.key,
      side: p.side,
      kind: p.kind,
      who: p.who.map((x) => ({ player: playerRef(s, x.id), points: signed(x.points) })),
      points: signed(p.points),
      what: p.what,
      game: { key: p.game, team: p.team, score: p.score.join('-') },
      clock: clockOf(p),
      at: p.at,
      from: p.from,
      to: p.to,
    })),
    waiting: games.length - read.length,
  }
}
