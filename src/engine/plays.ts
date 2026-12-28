// The week's scores and big plays by a matchup's starters, from the plays of their games (src/data/plays): whose each one
// is, what it was worth to him in the league's scoring, and where on the field it went.

import { canBe, worthShowing, type GamePlay, type GamePlays, type PlayPart } from '@/data/plays'
import { scoreStatLine } from '@/data/scoring'
import type { PlayerMap, StatLine, TrimmedPlayer } from '@/data/types'
import { round2 } from '@/shared/lib/num'
import { isTeamUnit } from '@/shared/lib/pronoun'
import type { Slate, SlateGame } from './slate'

export type PlaySide = 'mine' | 'theirs'
export type PlayKind = 'td' | 'fg' | 'big' | 'takeaway' | 'safety'
/** `x` in yards from the scoring team's own goal line, past 100 in the end zone; `y` across from its left, 0 to 1. */
export type Spot = { x: number; y: number }
export type StarterPlay = {
  key: string
  side: PlaySide
  kind: PlayKind
  who: { id: string; points: number }[]
  points: number
  what: string
  game: string
  team: string
  /** The score after it, his team first. */
  score: [number, number]
  period: number
  clock: string
  at: number | null
  from: Spot
  to: Spot
}

/** The games under way or over with any of these starters in them. */
export const begunGames = (slate: Slate, players: PlayerMap, starters: string[]): SlateGame[] => {
  const teams = new Set(starters.map((id) => players[id]?.team))
  return slate.games.filter((g) => (g.final || g.live) && (teams.has(g.home) || teams.has(g.away)))
}

// ---------- Whose it is ----------

const isDefender = (l: StatLine) => Object.keys(l).some((k) => k.startsWith('idp_'))
const OFFENSE = new Set(['QB', 'RB', 'WR', 'TE', 'K'])
/** Whether a part of a play is this starter's. By name alone it has to be nobody else's on his team. */
const isHis = (part: PlayPart, p: TrimmedPlayer, mates: TrimmedPlayer[]) => {
  if (part.team !== p.team || part.unit !== isTeamUnit(p.pos)) return false
  if (part.unit) return true
  const known = (o: TrimmedPlayer) => part.espnId != null && o.espnId != null
  if (known(p)) return part.espnId === p.espnId
  const could = (o: TrimmedPlayer) => !known(o) && canBe(part.name, o.name) && OFFENSE.has(o.pos) !== isDefender(part.line)
  if (!could(p) || mates.some((o) => known(o) && o.espnId === part.espnId)) return false
  const twins = mates.filter(could)
  const whole = twins.length > 1 && part.full ? twins.filter((o) => canBe(part.full!, o.name)) : twins
  return whole.length === 1 && whole[0].id === p.id
}

/** His line with what Sleeper counts by position. */
const byPosition = (line: StatLine, pos: string): StatLine => {
  const of = pos.toLowerCase()
  const firsts = (line.pass_fd ?? 0) + (line.rush_fd ?? 0) + (line.rec_fd ?? 0)
  return { ...line, ...(line.rec ? { [`bonus_rec_${of}`]: line.rec } : {}), ...(firsts ? { [`bonus_fd_${of}`]: firsts } : {}), ...(line.rush_td && pos === 'QB' ? { bonus_rush_td_qb: line.rush_td } : {}) }
}

// ---------- What it was ----------

const has = (ls: StatLine[], ...keys: string[]) => ls.some((l) => keys.some((k) => l[k]))
const kindOf = (ls: StatLine[]): PlayKind =>
  has(ls, 'pass_td', 'rush_td', 'rec_td', 'st_td', 'fum_rec_td', 'def_td', 'def_st_td', 'idp_def_td') ? 'td' : has(ls, 'safe') ? 'safety' : has(ls, 'fgm') ? 'fg' : has(ls, 'int', 'idp_int', 'fum_rec', 'def_st_fum_rec', 'idp_fum_rec') ? 'takeaway' : 'big'
const most = (ls: StatLine[], ...keys: string[]) => Math.max(0, ...ls.flatMap((l) => keys.map((k) => l[k] ?? 0)))
/** The play in a few words: "40-yd TD catch", or by the passer where he is yours too. */
const wordsFor = (kind: PlayKind, ls: StatLine[]): string => {
  const td = kind === 'td' ? 'TD ' : ''
  const back = (yd: number, name: string) => (yd > 0 ? `${yd}-yd ${name} TD` : `${name.charAt(0).toUpperCase()}${name.slice(1)} TD`)
  if (kind === 'safety') return 'Safety'
  if (kind === 'fg') return `${most(ls, 'fgm_yds')}-yd field goal`
  if (kind === 'takeaway') return has(ls, 'int', 'idp_int') ? 'Interception' : 'Fumble recovery'
  if (kind === 'td') {
    if (has(ls, 'def_td', 'idp_def_td')) {
      const picked = has(ls, 'int', 'idp_int')
      const yd = most(ls, 'int_ret_yd', 'fum_ret_yd', 'idp_int_ret_yd', 'idp_fum_ret_yd')
      return picked ? back(yd, 'interception') : yd > 0 ? `${yd}-yd fumble return TD` : 'Fumble recovery TD'
    }
    if (has(ls, 'fum_rec_td')) return 'Fumble recovery TD'
    if (has(ls, 'st_td', 'def_st_td')) return most(ls, 'kr_yd', 'def_kr_yd') ? back(most(ls, 'kr_yd', 'def_kr_yd'), 'kick return') : most(ls, 'pr_yd', 'def_pr_yd') ? back(most(ls, 'pr_yd', 'def_pr_yd'), 'punt return') : 'Blocked kick TD'
  }
  if (td ? has(ls, 'pass_td') : most(ls, 'pass_yd')) return `${most(ls, 'pass_yd')}-yd ${td}pass`
  if (td ? has(ls, 'rec_td') : most(ls, 'rec_yd')) return `${most(ls, 'rec_yd')}-yd ${td}catch`
  return `${most(ls, 'rush_yd')}-yd ${td}run`
}

// ---------- Where it went ----------

/** A steady number in (0, 1) for a play, so that two through the same lane don't lie on each other. */
const scatter = (id: string, salt: string) => {
  let h = 2166136261
  for (const c of salt + id) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  return ((h >>> 0) + 0.5) / 4294967296
}
/** The goalposts stand at the back of the end zone, and a kick is held seven yards behind the snap. */
const [POSTS, HELD] = [110, 7]
const across = (y: number) => Math.min(0.94, Math.max(0.06, y))
const along = (x: number) => Math.min(100, Math.max(0, x))
const spotsOf = (p: GamePlay, team: string, kind: PlayKind, ls: StatLine[]): [Spot, Spot] => {
  const off = (salt: string, width: number) => (scatter(p.id, salt) - 0.5) * 2 * width
  // Between the hash marks.
  const from = 0.5 + off('from', 0.06)
  if (kind === 'fg') return [{ x: along(100 - p.snap - HELD), y: across(from) }, { x: POSTS, y: 0.5 + off('to', 0.02) }]
  const lane = (p.lane ?? 0.5) + off('to', 0.06)
  const over = 102 + 6 * scatter(p.id, 'over')
  const scored = kind === 'td' || kind === 'safety'
  // The offense's own, or a kicking team's.
  if (team === p.off) {
    const end = p.back?.to ?? 100 - p.snap + most(ls, 'pass_yd', 'rec_yd', 'rush_yd')
    return [{ x: along(100 - p.snap), y: across(from) }, { x: scored ? over : along(end), y: across(lane) }]
  }
  // The other team goes the other way, so its left is the offense's right. A kick starts where it was caught.
  const kicked = has(ls, 'kr_yd', 'def_kr_yd', 'pr_yd', 'def_pr_yd')
  return [{ x: along(kicked && p.back ? p.back.from : p.snap), y: across(1 - from) }, { x: scored ? over : along(p.back?.to ?? p.snap), y: across(1 - lane) }]
}

// ---------- The week's ----------

/** Every one of a matchup's plays worth showing, newest first. */
export const starterPlays = ({ games, sides, players, scoring }: { games: Record<string, GamePlays>; sides: Record<PlaySide, string[]>; players: PlayerMap; scoring: Record<string, number> }): StarterPlay[] => {
  const out: (StarterPlay & { order: number })[] = []
  const matesOf = new Map<string, TrimmedPlayer[]>()
  for (const [game, { away, home, plays }] of Object.entries(games)) {
    for (const t of [away, home]) if (!matesOf.has(t)) matesOf.set(t, Object.values(players).filter((p) => p.team === t))
    let last = 0
    plays.forEach((play) => {
      // One with no time was after the one before it.
      const order = (last = play.at ?? last + 1)
      let count = 0
      for (const side of ['mine', 'theirs'] as const) {
        for (const team of [play.off, play.off === away ? home : away]) {
          const his = sides[side].flatMap((id) => {
            const p = players[id]
            const part = p && play.parts.find((x) => worthShowing(x.line) && x.team === team && isHis(x, p, matesOf.get(team)!))
            return part ? [{ id, line: part.line, points: scoreStatLine(byPosition(part.line, p.pos), scoring) }] : []
          })
          if (!his.length) continue
          const lines = his.map((x) => x.line)
          const kind = kindOf(lines)
          const [from, to] = spotsOf(play, team, kind, lines)
          count++
          out.push({
            key: count > 1 ? `${play.id}:${count}` : play.id,
            side,
            kind,
            who: his.map(({ id, points }) => ({ id, points })).sort((a, b) => b.points - a.points || a.id.localeCompare(b.id)),
            points: round2(his.reduce((a, x) => a + x.points, 0)),
            what: wordsFor(kind, lines),
            game,
            team,
            score: team === away ? [play.away, play.home] : [play.home, play.away],
            period: play.period,
            clock: play.clock,
            at: play.at,
            from,
            to,
            order,
          })
        }
      }
    })
  }
  return out.sort((a, b) => b.order - a.order || a.key.localeCompare(b.key)).map(({ order: _, ...p }) => p)
}
