import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { buildAsgmLeague, type AsgmLeague } from '@/features/assistant/lib/league'
import { playChance } from '@/features/assistant/lib/judge'
import { gameOf, nflMatchup, opponentIn, recentGames, totalsFor, type NflMatchup } from '@/features/assistant/lib/resolve'
import type { Availability } from '@/engine/availability'
import type { Usage } from '@/engine/context'
import { lastName } from '@/shared/lib/names'
import { pronouns } from '@/shared/lib/pronoun'
import { optimalLineup } from '@/engine/lineup'
import { playerCV, sideOf } from '@/engine/oneGame'
import { positionCV } from '@/engine/slate'
import {
  MAX_PICKS,
  SET_SIZE,
  calibrate,
  comboDiff,
  comboProblem,
  decide,
  eligibleSlots,
  ifPlays,
  lateTip,
  linesFor,
  momentsOf,
  finalGame,
  scenarios,
  seatsFor,
  setKey,
  simulate,
  sumDraws,
  summarize,
  topShare,
  whyClose,
  winOdds,
  THEY,
  beats,
  lineupDraws,
  lineupDecides,
  type Facts,
  type Lines,
  type Outlook,
  type Scenario,
  type Seat,
  type Side,
  type Summary,
  type Verdict,
} from './lib/startSit'
import type { TrimmedPlayer } from '@/data/types'
import type { Reason } from '@/shared/ds'
import { useAsgmMaybe } from '@/features/assistant/AsgmProvider'
import { useAvailability } from '@/shared/hooks/useAvailability'
import { useFantasy } from '@/shared/store/fantasy'
import { useSlate } from '@/shared/hooks/useSlate'

// The page's reading of a comparison: every number it shows, worked out from the league already loaded. The math
// lives in src/features/startsit/lib/startSit; this gathers each player's week (the model's points, his chance to play, his spread, his
// game) and your lineup and matchup around them.

export type Mode = 'players' | 'combos'

/** Stadiums with a roof (fixed or, by December, mostly closed): no wind or snow there. */
const ROOFED = new Set(['ARI', 'ATL', 'DAL', 'DET', 'HOU', 'IND', 'LV', 'LAR', 'LAC', 'MIN', 'NO'])
/** From this week on, an outdoor game can bring wind and snow. */
const WINTER_WEEK = 13
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export type GameState = 'pre' | 'live' | 'final'

export type PlayerRead = {
  id: string
  player: TrimmedPlayer
  /** Sleeper's projection for the week, and the model's expectation. */
  proj: number
  exp: number
  outlook: Outlook
  facts: Facts
  sum: Summary
  lines: Lines
  own: Availability
  /** "@ GB", "vs GB", "BYE", or '' with no schedule. */
  game: string
  day: string | null
  state: GameState | null
  /** Points scored, once his game is final. */
  scored: number | null
  matchup: NflMatchup | null
  teamTotal: number | null
  usage: Usage | null
  recent: { week: number; pts: number | null; proj: number | null }[]
  /** Starting slots he can fill in this league. */
  slots: string[]
}

export type OptionRead = {
  key: string
  ids: string[]
  sum: Summary
  /** In your lineup: where he goes, who sits, the total, your odds. Null without a roster of yours. */
  seat: Seat | null
  win: number | null
  /** Share of weeks this option scores the most of the group. */
  top: number
}

export type Read = {
  week: number
  /** Your opponent this week, and your odds with the lineup you would set today. */
  opponent: number | null
  pNow: number | null
  totalNow: number | null
  players: Record<string, PlayerRead>
  options: OptionRead[]
  /** Head to head: how often the row's option outscores the column's. */
  h2h: number[][]
  verdict: Verdict | null
  /** Why it is close, when it is. */
  why: string | null
  /** What would push it each way, by option key. */
  scenarios: Scenario[]
  /** The case for the pick, when the call is clear. */
  reasons: Reason[]
  tip: string | null
  /** A combo that cannot be compared yet, and why. */
  problem: string | null
  /** Each option's simulated weeks, by key (a set's summed). */
  draws: Record<string, Float64Array>
  /** Options that project more than the call but add less to your lineup: whom each would push out, and his points. */
  outranked: { key: string; pushes: string; pts: number }[]
  /** Each player's name for labels and prose: his last name, with an initial when two in the comparison share it. */
  short: Record<string, string>
  /** Players the lineup would not start with their option (no slot for him this week, or better players at it). */
  benched: string[]
  /** What the call weighs: your lineup's week with each option, or the players alone (no roster of yours, or none
   *  of them would start for you). */
  basis: 'lineup' | 'players'
  /** None of the options would crack your lineup this week: a pure head to head. */
  outside: boolean
}

const round1 = (x: number) => Math.round(x * 10) / 10

/** The league's numbers the reading needs, built once per load. */
const useEnv = () => {
  const { data, analysis, core, models } = useFantasy('data', 'analysis', 'core', 'models')
  const asgm = useAsgmMaybe()
  const own = useMemo(() => buildAsgmLeague({ data, analysis: core, models }, analysis.myRosterId), [data, core, models, analysis.myRosterId])
  // The assistant's copy shares its memo (matchups, totals) when it is the same league.
  const lg: AsgmLeague = asgm?.league && asgm.league.data === data ? asgm.league : own
  const { slate, proj: slateProj, totals: slateTotals } = useSlate(data, core)
  const { status } = useAvailability(data, analysis)
  // The week still to decide: the slate's while any of its games is still to come, else the next one projected.
  const settled = slate.games.length > 0 && slate.games.every((g) => g.final)
  const week = settled ? (data.horizon.find((h) => h.week > slate.week)?.week ?? slate.week) : slate.week
  const onSlate = week === slate.week
  const proj = useMemo(
    () => (onSlate ? slateProj : (data.projectionsByWeek[week] ?? data.horizon.find((h) => h.week === week)?.pts ?? {})),
    [onSlate, slateProj, data.projectionsByWeek, data.horizon, week],
  )
  const totals = useMemo(() => (onSlate ? slateTotals : totalsFor(lg, week)), [onSlate, slateTotals, lg, week])
  const me = analysis.myRosterId
  const roster = useMemo(() => (me != null ? (analysis.teamById[me]?.players ?? []).filter((id) => data.players[id]) : []), [me, analysis.teamById, data.players])

  return useMemo(() => {
    const players = data.players
    const expWeek = data.horizon.find((h) => h.week === week)?.pts ?? null
    const cvOf = playerCV(analysis.values, players, positionCV(data.weekPoints, data.valueWeeks, players))
    const sigma = models.forecast?.sigma ?? models.forecastInput.sigmaFallback
    // One scale for the week, as src/engine/oneGame sets it: your projected lineup carries the league's weekly spread.
    const lineup0 = optimalLineup(
      analysis.slots,
      roster.map((id) => ({ id, fpos: players[id].fpos, pts: proj[id] ?? 0 })),
    )
    const raw = lineup0.assignments.filter((a): a is NonNullable<typeof a> => !!a && a.pts > 0).map((a) => cvOf(a.id) * Math.max(1, a.pts))
    const k = raw.length ? Math.min(2.5, Math.max(0.8, sigma / Math.sqrt(raw.reduce((s, x) => s + x * x, 0) || 1))) : 1
    const outlooks = new Map<string, Outlook>()
    const outlookOf = (id: string): Outlook => {
      const hit = outlooks.get(id)
      if (hit) return hit
      const p = players[id]
      const g = gameOf(lg, p?.team, week)
      const state = p?.team && onSlate ? (slate.teamState[p.team] ?? null) : null
      let o: Outlook
      if (!p) o = { id, pos: 'WR', team: null, opp: null, mean: 0, play: 0, sd: 0 }
      else if (state === 'final') o = { id, pos: p.pos, team: p.team, opp: g.opp, ...finalGame(data.weekPoints[week]?.[id] ?? slate.byId[id]?.actual) }
      else {
        const play = playChance(lg, id, week)
        const exp = expWeek?.[id]
        const mean = play > 0 ? (exp != null ? exp : (proj[id] ?? 0) * play) : 0
        const m = ifPlays({ mean, play })
        o = { id, pos: p.pos, team: p.team, opp: g.opp, mean, play, sd: cvOf(id) * Math.max(1, m) * k }
      }
      outlooks.set(id, o)
      return o
    }
    const moments = (id: string) => momentsOf(outlookOf(id))

    // Your game this week. On the slate's week, set to read the scoreboard's odds with the lineup you would set today;
    // a week further on, the opponent's best lineup by the same numbers.
    const match = me != null && onSlate ? slate.matchups.find((m) => m.a.rosterId === me || m.b.rosterId === me) : undefined
    const oppId = match ? (match.a.rosterId === me ? match.b.rosterId : match.a.rosterId) : me != null && !onSlate ? opponentIn(lg, me, week) : null
    const ahead = oppId != null && !match ? sideOf(analysis.slots, analysis.teamById[oppId]?.players ?? [], players, expWeek ?? proj, cvOf, sigma) : null
    const oppSide: Side | null = match ? (match.a.rosterId === me ? match.b : match.a) : ahead
    const pShown = match ? (match.a.rosterId === me ? match.pA : 1 - match.pA) : null
    const lineupInput = { slots: analysis.slots, roster, players, moments }
    const now = roster.length ? seatsFor(lineupInput, [], [[]])[0] : null
    const opp = oppSide && now ? calibrate(now.total, now.variance, { mu: oppSide.mu, sd: oppSide.sd }, pShown) : null

    return {
      data,
      analysis,
      lg,
      week,
      me,
      roster,
      proj,
      totals,
      slate,
      status,
      expWeek,
      outlookOf,
      lineupInput,
      now,
      opp,
      opponent: oppSide ? oppId : null,
      pNow: opp && now ? winOdds(now.total, now.variance, opp) : null,
    }
  }, [data, analysis, models, lg, week, onSlate, me, roster, proj, totals, slate, status])
}

type Env = ReturnType<typeof useEnv>

/** One player's week and everything said about it. */
const playerRead = (env: Env, id: string): PlayerRead | null => {
  const { data, analysis, lg, week } = env
  const p = data.players[id]
  if (!p) return null
  const outlook = env.outlookOf(id)
  const g = gameOf(lg, p.team, week)
  const sg = p.team && data.schedule?.games?.find((x) => x.week === week && (x.home === p.team || x.away === p.team))
  const date = sg && sg.date && /^\d{4}-\d{2}-\d{2}$/.test(sg.date) ? sg.date : null
  const day = date ? DAY[new Date(`${date}T12:00:00Z`).getUTCDay()] : null
  const state = p.team && env.week === env.slate.week ? (env.slate.teamState[p.team] ?? null) : null
  const ctx = data.context[id]
  const usage = data.usage[id] ?? null
  const matchup = nflMatchup(lg, id, week)
  const teamTotal = p.team ? (env.totals[p.team]?.pts ?? null) : null
  const oppTotal = g.opp ? (env.totals[g.opp]?.pts ?? null) : null
  const group = (pos: string) => (pos === 'WR' || pos === 'TE' ? 'REC' : pos)
  const teammates = p.team
    ? Object.values(data.players)
        .filter((t) => t.id !== id && t.team === p.team && group(t.pos) === group(p.pos) && /^(Questionable|Doubtful|Out)$/.test(t.injury ?? '') && (analysis.horizon.perWeek[t.id] ?? 0) >= 6)
        .sort((a, b) => (analysis.horizon.perWeek[b.id] ?? 0) - (analysis.horizon.perWeek[a.id] ?? 0))
        .map((t) => ({ name: lastName(t.name), status: t.injury! }))
    : []
  const covering = (ctx?.notes ?? []).flatMap((n) => (n.kind === 'bump' ? n.from : n.kind === 'temporary' ? n.behind : [])).map((x) => lastName(data.players[x]?.name ?? x))
  const facts: Facts = {
    id,
    name: lastName(p.name),
    pos: p.pos,
    team: p.team,
    status: p.injury,
    play: outlook.play,
    teammates,
    coveringFor: [...new Set(covering)],
    snaps: usage && usage.games >= 2 ? { season: usage.snaps, recent: usage.recentSnaps } : null,
    matchup: matchup?.dir ?? null,
    teamTotal,
    oppTotal,
    day,
    dayOrder: date ? Number(date.replace(/-/g, '')) : null,
    exposed: !!sg && !ROOFED.has(sg.home) && week >= WINTER_WEEK,
  }
  const lines = linesFor(analysis.horizonStarter[p.pos], p.pos)
  return {
    id,
    player: p,
    proj: env.proj[id] ?? 0,
    exp: outlook.mean,
    outlook,
    facts,
    sum: summarize(new Float64Array(0), lines),
    lines,
    own: env.status(id),
    game: g.bye ? 'BYE' : g.opp ? `${g.home === false ? '@' : 'vs'} ${g.opp}` : '',
    day,
    state,
    scored: state === 'final' ? outlook.mean : null,
    matchup,
    teamTotal,
    usage,
    recent: recentGames(lg, id, 3),
    slots: eligibleSlots(analysis.slots, p.fpos),
  }
}

/** The case for the pick in a clear call: a few lines, each with its sign. */
const caseFor = (v: Verdict, opt: (k: string) => OptionRead | undefined, name: (k: string) => string, facts: (k: string) => Facts[], lineup: boolean): Reason[] => {
  const a = opt(v.pick)
  const b = opt(v.next)
  if (!a || !b) return []
  const out: Reason[] = []
  out.push({ tone: 'pos', text: `${round1(v.dMean) >= 0 ? `${round1(v.dMean).toFixed(1)} more` : `${round1(-v.dMean).toFixed(1)} fewer`} ${lineup ? 'lineup points' : 'points'} expected than with ${name(v.next)}` })
  out.push({ tone: 'pos', text: lineup ? `Your lineup scores more in ${Math.round(v.pBeat * 100)}% of simulated weeks` : `Outscores ${name(v.next)} in ${Math.round(v.pBeat * 100)}% of simulated weeks` })
  if (a.sum.p10 - b.sum.p10 >= 1) out.push({ tone: 'pos', text: `Safer floor: ${Math.round(a.sum.p10)} vs ${Math.round(b.sum.p10)} in a bad week` })
  else if (b.sum.p10 - a.sum.p10 >= 1) out.push({ tone: 'neg', text: `Lower floor: ${Math.round(a.sum.p10)} vs ${Math.round(b.sum.p10)} in a bad week` })
  if (a.sum.p90 - b.sum.p90 >= 1) out.push({ tone: 'pos', text: `Higher ceiling: ${Math.round(a.sum.p90)} vs ${Math.round(b.sum.p90)}` })
  for (const f of facts(v.pick)) {
    if (f.matchup === 'favorable') out.push({ tone: 'pos', text: `${f.name} draws a soft matchup for a ${f.pos}` })
    if (f.matchup === 'unfavorable') out.push({ tone: 'neg', text: `${f.name} draws a tough matchup for a ${f.pos}` })
    if (f.status && f.play < 1) out.push({ tone: 'warn', text: `${f.name} is ${f.status.toLowerCase()}: ${Math.round(f.play * 100)}% to play` })
  }
  if (v.dWin != null && a.win != null && b.win != null && Math.abs(v.dWin) >= 0.005)
    out.push({ tone: 'pos', text: `Your win odds ${Math.round(b.win * 100)}% → ${Math.round(a.win * 100)}%` })
  return out.slice(0, 5)
}

/** The comparison read: `options` are player ids (head to head) or two sets of two (combos). */
export const useStartSitRead = (mode: Mode, ids: string[], sets: string[][]): Read => {
  const env = useEnv()
  return useMemo(() => {
    const { data, analysis } = env
    const opts = mode === 'players' ? ids.filter((id) => data.players[id]).map((id) => [id]) : sets.map((s) => s.filter((id) => data.players[id]))
    const all = [...new Set(opts.flat())]
    const players: Record<string, PlayerRead> = {}
    for (const id of all) {
      const r = playerRead(env, id)
      if (r) players[id] = r
    }
    // Short names for prose and labels: the last name, with an initial where two share one (D. Smith, G. Smith).
    const short: Record<string, string> = {}
    for (const id of all) {
      const full = data.players[id]?.name ?? id
      const ln = lastName(full)
      const twin = all.some((o) => o !== id && lastName(data.players[o]?.name ?? o) === ln)
      short[id] = twin ? `${full.trim()[0]}. ${ln}` : ln
    }
    for (const id of all) if (players[id]) players[id] = { ...players[id], facts: { ...players[id].facts, name: short[id] } }
    const draws = simulate(all.map((id) => env.outlookOf(id)))
    for (const id of all) if (players[id]) players[id] = { ...players[id], sum: summarize(draws[id], players[id].lines) }
    const problem = mode === 'combos' ? comboProblem(opts, analysis.slots, data.players) : null
    const ready = mode === 'players' ? opts.length >= 2 : !problem
    const optDraws = opts.map((o) => (o.length === 1 ? draws[o[0]] : sumDraws(o.map((id) => draws[id]))))
    const shares = optDraws.length >= 2 ? topShare(optDraws) : optDraws.map(() => 1)
    const seats = env.roster.length && opts.length ? seatsFor(env.lineupInput, all, opts) : null
    const options: OptionRead[] = opts.map((o, i) => {
      const lines = o.reduce((s, id) => ({ boom: s.boom + (players[id]?.lines.boom ?? 0), bust: s.bust + (players[id]?.lines.bust ?? 0) }), { boom: 0, bust: 0 })
      const seat = seats?.[i] ?? null
      return {
        key: mode === 'players' ? o[0] : setKey(o),
        ids: o,
        sum: o.length === 1 && players[o[0]] ? players[o[0]].sum : summarize(optDraws[i], lines),
        seat,
        win: seat && env.opp ? winOdds(seat.total, seat.variance, env.opp) : null,
        top: shares[i] ?? 0,
      }
    })
    // With a roster of yours, the call is on your lineup's week: what each option adds where it would play. Without
    // one, the players head to head.
    // When none of them would start for you (free agents, other teams' players, a reserve behind your starters), every
    // option leaves the same lineup: the lineup has nothing to say, so they go head to head on their own weeks.
    const onLineup = !!seats && lineupDecides(options.map((o) => o.seat), opts)
    const outside = !!seats && options.length >= 2 && !onLineup
    const callDraws = optDraws.map((d, i) => (onLineup && options[i].seat ? lineupDraws(d, options[i].seat!, opts[i], (id) => env.outlookOf(id).mean, (id) => draws[id]) : d))
    const callMean = (i: number) => (onLineup ? (options[i].seat?.total ?? options[i].sum.mean) : options[i].sum.mean)
    const h2h = callDraws.map((a, i) => callDraws.map((b, j) => (i === j ? 0.5 : beats(a, b))))
    const verdict = ready ? decide(options.map((o, i) => ({ key: o.key, draws: callDraws[i], mean: callMean(i), win: onLineup ? o.win : null })), env.pNow) : null
    // In a head to head, players your lineup has no slot for this week: they cannot be the call.
    // Options that score more on their own than the call, but add less where your lineup would play them: who
    // they would push out, so the page can say why.
    const outranked: Read['outranked'] = []
    if (verdict && onLineup) {
      const p = byKeyOf(options, verdict.pick)
      for (const o of options)
        if (p && o.key !== verdict.pick && o.sum.mean > p.sum.mean + 0.5 && o.seat?.slot) {
          const out = o.seat.displaces.filter((id) => !all.includes(id)).sort((x, y) => env.outlookOf(y).mean - env.outlookOf(x).mean)[0]
          if (out) outranked.push({ key: o.key, pushes: out, pts: env.outlookOf(out).mean })
        }
    }
    // Players the lineup would not start with their option: no slot for him, or better players at his spots.
    const benched = onLineup ? options.flatMap((o) => (o.seat ? o.ids.filter((id) => !o.seat!.starters.includes(id)) : [])) : []
    const byKey = (k: string) => options.find((o) => o.key === k)
    const name = (k: string) => {
      const o = byKey(k)
      return o ? o.ids.map((id) => players[id]?.facts.name ?? id).join(' + ') : k
    }
    // What sets two options apart: in a combo, only the players one set has and the other does not.
    const deciding = (k: string): Facts[] => {
      const o = byKey(k)
      if (!o) return []
      if (mode === 'players') return o.ids.map((id) => players[id]?.facts).filter((f): f is Facts => !!f)
      const other = options.find((x) => x.key !== k)
      const only = other ? comboDiff(o.ids, other.ids).onlyA : o.ids
      return only.map((id) => players[id]?.facts).filter((f): f is Facts => !!f)
    }
    let why: string | null = null
    let scen: Scenario[] = []
    let reasons: Reason[] = []
    let tip: string | null = null
    if (verdict) {
      const matchupOf = (k: string) => {
        const fs = deciding(k)
        return fs.length === 1 ? fs[0].matchup : null
      }
      if (verdict.close) {
        const pron = (k: string) => {
          const o = byKey(k)
          return o && o.ids.length === 1 ? pronouns(data.players[o.ids[0]]?.pos) : THEY
        }
        why = whyClose(verdict, Object.fromEntries(options.map((o) => [o.key, o.sum])), name, matchupOf, pron)
        scen = scenarios([
          { key: verdict.pick, players: deciding(verdict.pick) },
          { key: verdict.next, players: deciding(verdict.next) },
        ])
      } else reasons = caseFor(verdict, byKey, name, deciding, onLineup)
      const [fa] = deciding(verdict.pick)
      const [fb] = deciding(verdict.next)
      const flexOk = (f: Facts) => analysis.slots.some((s) => s.eligible.length > 1 && players[f.id] && s.eligible.some((e) => players[f.id].player.fpos.includes(e)))
      if (fa && fb) tip = lateTip(fa, fb, flexOk)
    }
    return {
      week: env.week,
      opponent: env.opponent,
      pNow: env.pNow,
      totalNow: env.now?.total ?? null,
      players,
      options,
      h2h,
      verdict,
      why,
      scenarios: scen,
      reasons,
      tip,
      problem: mode === 'combos' ? problem : null,
      draws: Object.fromEntries(options.map((o, i) => [o.key, optDraws[i]])),
      benched,
      outranked,
      short,
      basis: onLineup ? 'lineup' : 'players',
      outside,
    }
  }, [env, mode, ids, sets])
}

const byKeyOf = (options: OptionRead[], k: string) => options.find((o) => o.key === k)

// ---------- Who to compare ----------

/** The roster's closest call this week: the weakest starter in a slot a bench player could take, and that player. */
export const closestCall = (env: { slots: { name: string; eligible: string[] }[]; roster: string[]; players: Record<string, TrimmedPlayer>; pts: (id: string) => number }) => {
  const { slots, roster, players, pts } = env
  const lineup = optimalLineup(
    slots,
    roster.filter((id) => players[id]).map((id) => ({ id, fpos: players[id].fpos, pts: pts(id) })),
  )
  const starters = lineup.assignments.map((a) => a?.id ?? null)
  const bench = roster.filter((id) => players[id] && !starters.includes(id) && pts(id) > 0).sort((a, b) => pts(b) - pts(a))
  let best: { gap: number; pair: [string, string] } | null = null
  starters.forEach((s, i) => {
    if (!s) return
    for (const b of bench) {
      if (!players[b].fpos.some((f) => slots[i].eligible.includes(f))) continue
      const gap = pts(s) - pts(b)
      if (!best || gap < best.gap) best = { gap, pair: [s, b] }
      break
    }
  })
  return (best as { gap: number; pair: [string, string] } | null)?.pair ?? null
}

/**
 * Two sets to start a combo from: your two weakest starters that someone on your bench could replace, against those
 * replacements (each the best reserve for that starter's slot), so both sets fill the same two slots.
 */
export const closestCombo = (env: Parameters<typeof closestCall>[0]): [string[], string[]] | null => {
  const { slots, roster, players, pts } = env
  const lineup = optimalLineup(
    slots,
    roster.filter((id) => players[id]).map((id) => ({ id, fpos: players[id].fpos, pts: pts(id) })),
  )
  const starters = new Set(lineup.assignments.map((a) => a?.id).filter((x): x is string => !!x))
  const bench = roster.filter((id) => players[id] && !starters.has(id) && pts(id) > 0).sort((a, b) => pts(b) - pts(a))
  const options = lineup.assignments
    .map((a, i) => (a ? { id: a.id, i } : null))
    .filter((x): x is { id: string; i: number } => !!x)
    .map((x) => ({ ...x, sub: bench.find((b) => players[b].fpos.some((f) => slots[x.i].eligible.includes(f))) }))
    .filter((x): x is { id: string; i: number; sub: string } => !!x.sub)
    .sort((a, b) => pts(a.id) - pts(a.sub) - (pts(b.id) - pts(b.sub)))
  const first = options[0]
  if (!first) return null
  const second = options.find((x) => x.id !== first.id && x.sub !== first.sub) ?? (() => {
    // Both slots want the same reserve: the next best reserve that fits the second slot.
    const x = options.find((o) => o.id !== first.id)
    const alt = x && bench.find((b) => b !== first.sub && players[b].fpos.some((f) => slots[x.i].eligible.includes(f)))
    return x && alt ? { ...x, sub: alt } : undefined
  })()
  if (!second) return null
  return [
    [first.id, second.id],
    [first.sub, second.sub],
  ]
}

type Saved = { players: string[]; sets: string[][] }

const KEY = (league: string) => `ff:startsit:${league}`
const load = (league: string): Saved | null => {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY(league)) ?? 'null') as Partial<Saved> | null
    if (!raw || !Array.isArray(raw.players) || !Array.isArray(raw.sets)) return null
    return {
      players: raw.players.filter((x): x is string => typeof x === 'string').slice(0, MAX_PICKS),
      sets: [0, 1].map((i) => (Array.isArray(raw.sets?.[i]) ? (raw.sets![i] as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, SET_SIZE) : [])),
    }
  } catch {
    return null
  }
}
const save = (league: string, s: Saved) => {
  try {
    window.localStorage.setItem(KEY(league), JSON.stringify(s))
  } catch {
    // Storage blocked: the comparison lasts this visit.
  }
}

/**
 * Who is being compared, kept per league in this browser so a comparison is there when you come back. A first visit
 * opens on your roster's closest call, so the page shows a comparison from the start.
 */
export const useStartSitPicks = () => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const league = data.league.league_id
  const me = analysis.myRosterId
  const seeds = useMemo(() => {
    const roster = me != null ? (analysis.teamById[me]?.players ?? []) : []
    const h = data.horizon[0]?.pts ?? {}
    const env = { slots: analysis.slots, roster, players: data.players, pts: (id: string) => h[id] ?? 0 }
    return { call: closestCall(env), combo: closestCombo(env) }
  }, [data.horizon, data.players, analysis.slots, analysis.teamById, me])
  // Read at once, in the first render: the page only draws once the league is in, in the browser, so the saved
  // comparison is the first thing shown, never the closest call swapped for it a frame later.
  const initial = (): Saved => {
    const s = load(league)
    return s ? { players: s.players.filter((id) => data.players[id]), sets: s.sets.map((x) => x.filter((id) => data.players[id])) } : { players: seeds.call ?? [], sets: seeds.combo ?? [[], []] }
  }
  const [picks, setPicks] = useState<Saved>(initial)
  const shown = useRef(league)
  useEffect(() => {
    // Another league: its own comparison.
    if (shown.current === league) return
    shown.current = league
    setPicks(initial())
  }, [league]) // eslint-disable-line react-hooks/exhaustive-deps -- once per league: the saved comparison, or the closest call
  const update = useCallback(
    (f: (s: Saved) => Saved) =>
      setPicks((s) => {
        const next = f(s)
        save(league, next)
        return next
      }),
    [league],
  )
  return { picks, update, seeds }
}
