// One matchup read slot by slot: both sides' scores as they stand, who is still to play, and the odds. The Matchups page,
// its sheet, Gameday and the phone's matchup screen all read it.

import type { LeagueData } from '@/data/loadLeague'
import { odds, pct } from '@/shared/lib/format'
import type { Analysis } from './analysis'
import { deadStarters, slotName } from './lineup'
import { not, type Slate, type SlateGame, type SlateMatchup, type SlatePlayer, type SlateSide } from './slate'
import type { PtsKind, WeekNow } from './weekNow'

/** One player's score as it stands: final, live, or projected; a starter with no game this week scores nothing. */
const scoreOf = (p: SlatePlayer | undefined, proj: number): { value: number; kind: PtsKind; expect: number; proj: number } =>
  !p
    ? { value: 0, kind: 'final', expect: 0, proj: 0 }
    : p.actual != null
      ? { value: p.actual, kind: 'final', expect: p.actual, proj: p.proj }
      : p.live != null
        ? { value: p.live, kind: 'live', expect: p.expect, proj: p.proj }
        : { value: p.proj, kind: 'proj', expect: p.proj, proj: p.proj }

/** A side's starters by where their games stand: over, under way, still to come. Starters on a bye or ruled out count in none. */
export type SideCount = { final: number; live: number; left: number }

/**
 * A side's score: final once every starter's game is; live while one of them is playing; between games, what it
 * has banked; projected before the week starts.
 */
const sideKind = (c: SideCount, started: boolean): PtsKind =>
  !started ? 'proj' : c.live === 0 && c.left === 0 ? 'final' : c.live > 0 ? 'live' : 'banked'

export type SlotRow = { slot: string; a: string | null; b: string | null; sa: ReturnType<typeof scoreOf> | null; sb: ReturnType<typeof scoreOf> | null; edge: number }

/** Whether every starter's game is over on both sides. */
export const isOver = (m: { started: boolean; kindA?: PtsKind; kindB?: PtsKind }) => m.started && m.kindA === 'final' && m.kindB === 'final'
/** A side's win chance: a plain share once the games are over, and never a certainty before, however far ahead it is. */
export const winText = (m: Parameters<typeof isOver>[0], p: number | null) => (isOver(m) ? pct(p) : odds(p))

/** A matchup read for display: both sides, their score kinds, slot by slot, and the players still to decide it. */
export type MatchupRead = {
  week: number
  match: SlateMatchup
  /** Ordered as asked: `a` is the side asked for first (you, on your matchup). */
  a: SlateSide
  b: SlateSide
  /** P(a wins); null when the slate can't say. */
  p: number | null
  started: boolean
  kindA: PtsKind
  kindB: PtsKind
  /** Each side's starters: games over, under way, still to come. */
  countA: SideCount
  countB: SideCount
  /** The week as played: game clocks and box scores. */
  now: WeekNow
  /** A team's game this week, for its opponent and kickoff day (none on a bye). */
  gameOf: (team: string) => SlateGame | undefined
  rows: SlotRow[]
  deciders: SlatePlayer[]
  /** How far apart, in points expected at the end: under a game's spread, it is close. */
  close: boolean
}

/** What a matchup's headline reads: a full MatchupRead has it, and so can a forecast for a week not yet on the slate. */
export type MatchupHead = Pick<MatchupRead, 'a' | 'b' | 'p' | 'started' | 'kindA' | 'kindB' | 'countA' | 'countB' | 'close'>

/** Reads any pairing on the slate, `a` first; null for two teams who do not meet. */
export const matchupReader = ({ data, analysis, slate, week, proj, now }: { data: LeagueData; analysis: Analysis; slate: Slate; week: number; proj: Record<string, number>; now: WeekNow }) => {
  const raw = data.matchupsByWeek[week] ?? []
  const lineupOf = (rid: number) => {
    const set = raw.find((m) => m.roster_id === rid)?.starters
    return set?.length ? set : (analysis.needs[rid]?.slots.map((x) => x.starter ?? '0') ?? [])
  }
  const started = slate.games.some((g) => g.final || g.live)
  const gameOf = (team: string) => slate.games.find((g) => g.home === team || g.away === team)
  const count = (rid: number): SideCount => {
    const c = { final: 0, live: 0, left: 0 }
    for (const id of lineupOf(rid)) {
      const st = id && id !== '0' ? slate.teamState[data.players[id]?.team ?? ''] : undefined
      if (st === 'final') c.final++
      else if (st === 'live') c.live++
      // Still to play only if he is expected to: a starter ruled out (projected at nothing) has no game coming.
      else if (st === 'pre' && (slate.byId[id]?.proj ?? proj[id] ?? 0) > 0) c.left++
    }
    return c
  }
  return (aId: number, bId: number): MatchupRead | null => {
    const match = slate.matchups.find((m) => (m.a.rosterId === aId && m.b.rosterId === bId) || (m.a.rosterId === bId && m.b.rosterId === aId))
    if (!match) return null
    const flip = match.a.rosterId !== aId
    const a = flip ? match.b : match.a
    const b = flip ? match.a : match.b
    const la = lineupOf(a.rosterId)
    const lb = lineupOf(b.rosterId)
    const rows = analysis.slots.map((slot, i) => {
      const ia = la[i] && la[i] !== '0' ? la[i] : null
      const ib = lb[i] && lb[i] !== '0' ? lb[i] : null
      const sa = ia ? scoreOf(slate.byId[ia], proj[ia] ?? 0) : null
      const sb = ib ? scoreOf(slate.byId[ib], proj[ib] ?? 0) : null
      return { slot: slotName(slot.name), a: ia, b: ib, sa, sb, edge: (sa?.expect ?? 0) - (sb?.expect ?? 0) }
    })
    const deciders = [...a.starters, ...b.starters]
      .map((id) => slate.byId[id])
      .filter((x): x is SlatePlayer => !!x && x.actual == null)
      .sort((x, y) => y.swing - x.swing)
    const p = flip ? not(match.pA) : match.pA
    const countA = count(a.rosterId)
    const countB = count(b.rosterId)
    return {
      week,
      match,
      a,
      b,
      p,
      started,
      kindA: sideKind(countA, started),
      kindB: sideKind(countB, started),
      countA,
      countB,
      now,
      gameOf,
      rows,
      deciders,
      close: Math.abs(a.mu - b.mu) < Math.max(8, Math.sqrt(a.sd ** 2 + b.sd ** 2) * 0.5),
    }
  }
}

/** Who a matchup hinges on now: the player still to play who can move it most on each side ("Mahomes and Nabers"). */
export const decidedBy = (m: MatchupRead, name: (id: string) => string) => {
  const top = m.deciders[0]
  if (!top) return m.started ? 'Final' : null
  const other = m.deciders.find((x) => x.owner !== top.owner)
  return other ? `${name(top.id)} and ${name(other.id)}` : name(top.id)
}

/** Every other matchup, closest first. */
export const closestFirst = (ms: MatchupRead[]) => [...ms].sort((x, y) => Math.abs((x.p ?? 0.5) - 0.5) - Math.abs((y.p ?? 0.5) - 0.5))

/**
 * Teams starting someone who cannot score this week (bye, out, an empty slot), with what that lineup projects as set.
 * The forecast assumes the best lineup, so this explains a gap with Sleeper.
 */
export const unsetLineups = (data: LeagueData, analysis: Analysis, week: number | null) => {
  const out: Record<number, { names: string[]; asSet: number }> = {}
  const pts = week != null ? (data.projectionsByWeek[week] ?? data.horizon.find((x) => x.week === week)?.pts) : null
  if (!pts) return out
  for (const m of data.matchupsByWeek[week!] ?? []) {
    const dead = deadStarters(analysis.slots, m.starters ?? undefined, pts)
    if (!dead.length) continue
    const asSet = (m.starters ?? []).reduce((a, id) => a + (id && id !== '0' ? (pts[id] ?? 0) : 0), 0)
    out[m.roster_id] = { names: dead.map((d) => (d.id ? (data.players[d.id]?.name ?? d.id) : `empty ${d.slot.name}`)), asSet }
  }
  return out
}
