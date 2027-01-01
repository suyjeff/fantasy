// The League tab: the power rank and its reveal, the standings, the playoff race with its what-ifs, the bracket and a team.

import { bowlName, currentRound, isUpset, onPath, type BGame, type Bracket, type BracketOdds } from '@/engine/bracket'
import { boardOrder, sideRead, sourceText } from '@/engine/bracketBoard'
import { whoIsIn } from '@/engine/bracketView'
import { lockKey, type SimTeam } from '@/engine/forecast'
import { slotName } from '@/engine/lineup'
import { gameWinProb } from '@/engine/playoffPaths'
import { CHAOS, raceLeads, raceOrder, setupKey, topGames, topSeed, type Chaos } from '@/engine/playoffPicks'
import { bowlRace, gameFacts, oddsCols, oddsRows, recapRound, titleRows } from '@/engine/playoffRoad'
import { seasonStories, simInputFor, simulateOnce, type Part } from '@/engine/playoffSim'
import { DEFAULT_POWER_WEIGHTS } from '@/engine/power'
import { COMPONENTS, eloRank, forecastRank, standingsOrder } from '@/engine/powerTable'
import { revealSeenKey, type RecapGame } from '@/engine/recap'
import { recapSource, revealAsked, revealRead } from '@/engine/reveal'
import { benchIds, rosterRows } from '@/engine/roster'
import { bankOdds } from '@/engine/seasonBank'
import { nextGameOf } from '@/engine/sheets'
import { fmt, ordinal, recordText } from '@/shared/lib/format'
import { readStored } from '@/shared/lib/storage'
import { appUrl } from '../../../workers/grades/src/links'
import { chance, count, dollars, fig, hold, holdFor, maybeTeam, NONE, playerRef, reasonParts, rosterId, said, share, signed, simChance, teamRef, titled } from '../refs'
import { aheadWeek, holdOf, once, playoffsOf, weekOf, type Session } from '../session'
import type { BracketDraw, BracketGame, BracketSide, BracketSlice, Figure, MethodSlice, PathsSlice, PlayedSeasonSlice, PowerSlice, RaceLine, RaceSlice, RevealSlice, RevealTeam, RoundRecapSlice, StandingsSlice, TeamSlice, WhatIfSlice } from '../types'
import { fact, perWeek, posRankOf, scoutOf } from './team'
import { liveChance, placesOf, playoffHead, score, scoreNow } from './week'

const record = (s: Session, id: number) => (s.analysis.seasonById[id] ? recordText(s.analysis.seasonById[id]) : '0-0')

/** A team's odds: the season's simulations before the bracket is set, its place in the bracket after. */
const oddsOf = (s: Session, id: number): { playoffs: Figure; title: Figure; status: string | null } => {
  const po = playoffsOf(s)
  const sim = s.models.forecast?.sim[id]
  if (!po.set) {
    // Who is in or out comes with the odds, so it is held with them until the reveal.
    const clinch = holdOf(s) ? null : sim?.clinch
    return { playoffs: simChance(sim, 'playoffs'), title: simChance(sim, 'title'), status: clinch === 'in' ? 'Clinched' : clinch === 'out' ? 'Eliminated' : null }
  }
  const at = po.status(id)
  const title = po.title(id)
  const made = at?.kind === 'bowl' ? 'out' : 'in'
  return { playoffs: at ? chance(made === 'in' ? 1 : 0, made) : NONE, title: chance(title, at?.kind === 'champion' ? 'in' : (title ?? 0) === 0 ? 'out' : null), status: at?.label ?? null }
}

// ---------- Power ----------

const recapOf = (s: Session, week: number) => once(s, `recap:${week}`, () => recapSource(s.data, s.analysis, s.models, week))

export const power = (s: Session): PowerSlice => {
  const { analysis, models, data } = s
  const held = hold(s)
  const week = data.regularWeeks.length ? Math.max(...data.regularWeeks) : null
  // Neither the ranking nor what is ranked by it leaves here before it drops.
  if (held) return { hold: held, week, byForecast: [], byElo: [], rows: [] }
  const f = models.forecast
  const revealed = revealRead(data, Date.now()).revealed
  const moves = revealed != null && revealed === week ? recapOf(s, revealed).recap.byId : null
  const weights = DEFAULT_POWER_WEIGHTS
  return {
    hold: null,
    week,
    byForecast: f ? forecastRank(f).map(String) : [],
    byElo: eloRank(analysis, models).map(String),
    rows: analysis.power.map((r) => {
      const rating = f?.byId[r.rosterId]
      return {
        rank: r.rank,
        team: teamRef(s, r.rosterId),
        record: record(s, r.rosterId),
        score: count(r.score),
        margin: signed(r.margin),
        move: moves?.[r.rosterId]?.move ?? null,
        parts: COMPONENTS.map((c) => ({ key: c.key, label: c.label, value: r.components[c.key] ?? 0, share: weights[c.key] })),
        rating: fig(rating?.rating),
        lineup: fig(rating?.projected),
        gap: signed(rating?.lineupGap),
        elo: count(models.eloRated[r.rosterId] ?? 1500),
        wins: fig(f?.sim[r.rosterId]?.wins),
        ...oddsOf(s, r.rosterId),
      }
    }),
  }
}

// ---------- Standings ----------

export const standings = (s: Session): StandingsSlice => {
  const { analysis, models, data } = s
  const held = hold(s)
  return {
    hold: held,
    cut: data.league.settings?.playoff_teams ?? playoffsOf(s).nPlayoff,
    divisions: !!models.forecastInput.divisions,
    rows: standingsOrder(analysis, models).map((t, i) => {
      const x = analysis.seasonById[t.rosterId]
      const p = analysis.powerById[t.rosterId]
      const { playoffs, status } = oddsOf(s, t.rosterId)
      return {
        seed: i + 1,
        team: teamRef(s, t.rosterId),
        record: record(s, t.rosterId),
        pf: fig(x?.pf),
        pa: fig(x?.pa),
        allPlay: `${x?.allPlayWins ?? 0}-${x?.allPlayLosses ?? 0}`,
        earned: x?.games ? fig(x.expectedWins) : NONE,
        luck: x?.games ? signed(x.luck) : NONE,
        streak: x?.streak ?? '',
        last5: (x?.weeks ?? []).flatMap((w) => (w.result ? [w.result] : [])).slice(-5),
        playoffs: held ? NONE : playoffs,
        status,
        power: held ? null : (p?.rank ?? null),
        schedule: held ? NONE : count(p?.sos),
      }
    }),
  }
}

// ---------- The race ----------

/** A team's odds and where it could finish; none of it while the reveal is `held`, as in the standings beside it. */
const raceLine = (s: Session, id: number, sim: Record<number, SimTeam>, held = false): RaceLine => {
  if (held) return { team: teamRef(s, id), record: record(s, id), clinch: null, wins: NONE, playoffs: NONE, bye: NONE, final: NONE, title: NONE, seeds: [], topSeed: null, status: null }
  const x = sim[id]
  const po = playoffsOf(s)
  const set = po.set ? oddsOf(s, id) : null
  return {
    team: teamRef(s, id),
    record: record(s, id),
    clinch: x?.clinch ?? null,
    wins: fig(x?.wins),
    playoffs: set?.playoffs ?? simChance(x, 'playoffs'),
    bye: po.set ? NONE : simChance(x, 'bye'),
    final: po.set ? NONE : simChance(x, 'final'),
    title: set?.title ?? simChance(x, 'title'),
    seeds: po.set ? [] : (x?.seeds ?? []).slice(1),
    topSeed: po.set ? (po.status(id)?.seed ?? null) : x ? topSeed(x) : null,
    status: set?.status ?? null,
  }
}
const teamIds = (s: Session) => s.analysis.teams.map((t) => t.rosterId)

export const race = (s: Session): RaceSlice => {
  const po = playoffsOf(s)
  const f = s.models.forecast
  const sim = f?.sim ?? {}
  // Once the bracket is set the odds are of its games, which the ranking says nothing of.
  const held = !po.set && !!holdOf(s)
  const order = po.set ? po.order : held ? standingsOrder(s.analysis, s.models).map((t) => t.rosterId) : raceOrder(teamIds(s), sim)
  const leads = !po.set && f && !held ? raceLeads(order, sim) : null
  const rows = po.winners && !held ? oddsRows(po) : []
  return {
    phase: po.phase,
    set: po.set,
    weeksLeft: po.weeksLeft,
    spots: po.nPlayoff,
    favorite: maybeTeam(s, po.set ? po.winners?.champion == null ? titleRows(po)[0]?.t : null : leads?.fav),
    bubble: maybeTeam(s, leads?.bubble),
    head: playoffHead(s),
    rows: order.map((id) => raceLine(s, id, sim, held)),
    rounds: held ? [] : oddsCols(po, f).map((c) => ({ key: c.key, label: c.label, odds: rows.map((t) => { const g = c.get(t); return { team: String(t), p: g.text ? said(g.p, g.text) : chance(g.p, g.settled) } }) })),
    bowl: po.set && po.losers ? { name: bowlName(po.losers), rows: bowlRace(po, po.losers).rows.map((r) => ({ team: teamRef(s, r.t), p: chance(r.p, po.losers!.champion != null ? (r.p ? 'in' : 'out') : null) })) } : null,
  }
}

// ---------- What if ----------

export type WhatIfArg = { picks: { key: string; winner: string }[]; luck: Chaos }
/** The picks as the engine keys them: games still open, won by one of the two in it. */
export const locksOf = (s: Session, picks: WhatIfArg['picks']): Record<string, number> => {
  const open = new Map(s.models.forecastInput.schedule.map((g) => [lockKey(g), g]))
  const out: Record<string, number> = {}
  for (const p of picks) {
    const g = open.get(p.key)
    const w = Number(p.winner)
    if (g && (w === g.a || w === g.b)) out[p.key] = w
  }
  return out
}
const picksOf = (locks: Record<string, number>) => Object.keys(locks).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((key) => ({ key, winner: String(locks[key]) }))

export const whatIf = (s: Session, a: WhatIfArg): WhatIfSlice | null => {
  const f = s.models.forecast
  if (!f || playoffsOf(s).set) return null
  const { schedule } = s.models.forecastInput
  const locks = locksOf(s, a.picks)
  const key = setupKey(locks, a.luck)
  const plain = s.worked.levers.get(setupKey({}, 'normal'))?.list ?? null
  const levers = s.worked.levers.get(key)?.list ?? plain
  const lever = new Map((levers ?? []).map((l) => [l.key, l]))
  const rows = (sim: Record<number, SimTeam>) => raceOrder(teamIds(s), sim).map((id) => raceLine(s, id, sim))
  const untouched = !Object.keys(locks).length && a.luck === 'normal'
  const run = s.worked.runs.get(key)
  return {
    luck: a.luck,
    picks: picksOf(locks),
    games: schedule.map((g) => {
      const k = lockKey(g)
      const p = liveChance(s, g.week, g.a, g.b) ?? gameWinProb(f, g)
      const l = lever.get(k)
      const [ifA, ifB] = l ? (l.a === g.a ? [l.ifA, l.ifB] : [l.ifB, l.ifA]) : [null, null]
      return { key: k, week: g.week, a: teamRef(s, g.a), b: teamRef(s, g.b), pA: chance(p), pB: chance(1 - p), pick: locks[k] == null ? null : String(locks[k]), mine: g.a === s.me || g.b === s.me, swing: l ? share(l.swing) : null, ifA: ifA == null ? null : chance(ifA), ifB: ifB == null ? null : chance(ifB) }
    }),
    top: topGames(plain, schedule).map(lockKey),
    before: rows(f.sim),
    after: untouched ? rows(f.sim) : run ? rows(bankOdds(run)) : null,
  }
}

/** Your ways in, or another team's; null until its job has run, and once the bracket is set. */
export const paths = (s: Session, a: { team: string | null }): PathsSlice | null => {
  const id = a.team == null ? s.me : rosterId(s, a.team)
  const p = id == null ? null : s.worked.paths.get(id)
  if (!p) return null
  const teams = (ids: number[]) => ids.map((x) => teamRef(s, x))
  return {
    team: teamRef(s, p.me),
    odds: simChance(p.odds, 'playoffs'),
    seed: p.seed ? said(p.seed.seed, `#${p.seed.seed}`) : NONE,
    clinchWins: p.clinch.wins,
    clinchExact: p.clinch.exact,
    rows: p.rows.map((r) => ({
      wins: r.wins,
      losses: r.losses,
      beat: teams(r.beat),
      lostTo: teams(r.lostTo),
      playoffs: simChance(r.odds, 'playoffs'),
      chance: chance(r.chance),
      seed: r.seed?.seed ?? null,
      picks: picksOf(r.locks),
      need: r.need && { week: r.need.week, winner: teamRef(s, r.need.winner), loser: teamRef(s, r.need.loser), odds: chance(r.need.odds) },
    })),
    rounds: p.rounds.map((r) => ({ name: r.name, reach: chance(r.reach), win: chance(r.win), bye: r.bye, opponent: maybeTeam(s, r.opp?.id), share: share(r.opp?.share) })),
  }
}

// ---------- The bracket ----------

const bracketGame = (s: Session, b: Bracket, g: BGame, o: BracketOdds | null): BracketGame => {
  const po = playoffsOf(s)
  const facts = gameFacts(g, b, po, s.analysis)
  const side = (k: 'a' | 'b'): BracketSide => {
    const x = g[k]
    const r = sideRead(g, k, o, po.live)
    return {
      team: maybeTeam(s, x.team),
      seed: x.seed,
      source: x.team == null ? sourceText(b, x) : null,
      points: fig(r.pts),
      win: facts.pA == null ? NONE : chance(k === 'a' ? facts.pA : 1 - facts.pA),
      likely: maybeTeam(s, r.likely),
    }
  }
  return { id: `${b.kind}:${g.id}`, label: facts.label, state: g.state, week: facts.week ?? null, a: side('a'), b: side('b'), winner: g.winner == null ? null : String(g.winner), upset: b.kind === 'winners' && onPath(g) && isUpset(g), path: onPath(g) }
}
const draw = (s: Session, b: Bracket | null, o: BracketOdds | null, name: string): BracketDraw | null => {
  if (!b) return null
  const { main, extra } = boardOrder(b)
  return {
    name,
    who: whoIsIn(b, !playoffsOf(s).set),
    rounds: b.rounds.map((r) => ({
      name: r.name,
      weeks: r.weeks,
      games: [...main(r.index), ...extra.filter((g) => g.round === r.index)].map((g) => bracketGame(s, b, g, o)),
      byes: r.index === 0 ? b.byes.map((t) => teamRef(s, t)) : [],
    })),
    champion: maybeTeam(s, b.champion),
  }
}

export const bracket = (s: Session): BracketSlice => {
  const po = playoffsOf(s)
  return {
    projected: !po.set,
    round: po.round,
    winners: draw(s, po.winners, po.odds, 'Championship'),
    losers: draw(s, po.losers, po.bowl, titled(bowlName(po.losers))),
    places: po.set ? placesOf(s) : [],
  }
}

/** A round once it is played: its results, and the title race it leaves. No `round` is the latest one done. */
export const roundRecap = (s: Session, a: { round: number | null }): RoundRecapSlice | null => {
  const po = playoffsOf(s)
  const b = po.winners
  if (!po.set || !b) return null
  const at = a.round ?? (b.champion != null ? b.rounds.length - 1 : currentRound(b) - 1)
  const rd = b.rounds[at]
  if (!rd) return null
  const { games, left } = recapRound(po, b, rd)
  const rows = new Map(titleRows(po).map((r) => [r.t, r]))
  return {
    name: rd.name,
    weeks: rd.weeks,
    done: rd.games.filter(onPath).every((g) => g.state === 'final'),
    games: games.map((g) => bracketGame(s, b, g, po.odds)),
    title: left.map((t) => {
      const r = rows.get(t)
      return { team: teamRef(s, t), now: chance(r?.now, b.champion === t ? 'in' : null), was: r?.was == null ? null : chance(r.was) }
    }),
    champion: maybeTeam(s, b.champion),
  }
}

// ---------- The reveal ----------

const SHOWN_BESIDE = /^(Week-high |Week-low |\d+\w\w-most points, |Left [\d.]+ on the bench|Bench call cost the game)/

/** The week a reveal asked for gets, or why it can't be shown. */
export const revealFor = (s: Session, week: number | null) => revealAsked(s.data, revealRead(s.data, Date.now()), week ?? 'latest')
export const revealSource = recapOf

/** A week's ranking as it dropped. Never the pending week's: that is not worked out before its gate. */
export const reveal = (s: Session, a: { week: number | null }): RevealSlice => {
  const { data, models } = s
  const { pending } = revealRead(data, Date.now())
  const asked = revealFor(s, a.week)
  const held = pending && holdFor(pending)
  if (asked.week == null) return { week: null, note: asked.note, hold: held, seen: false, league: data.league.name, link: null, teams: [], from: [], oddsState: 'none', games: [], awards: [], stars: [], leagueAvg: NONE }
  const { week } = asked
  const { recap } = recapOf(s, week)
  const odds = s.worked.revealOdds.get(week) ?? null
  const byRank = [...recap.teams].sort((x, y) => x.rankAfter - y.rankAfter)
  const w = recap.awards
  const award = (key: string, label: string, value: Figure, unit: string | null, team: number | null, player: string | null = null, note: string | null = null) => ({ key, label, value, unit, team: maybeTeam(s, team), player: player ? playerRef(s, player) : null, note })
  const name = (id: number) => teamRef(s, id).name
  const other = (g: RecapGame) => (g.winner === g.a ? g.b : g.a)
  const team = (t: (typeof recap.teams)[number]): RevealTeam => {
    const o = odds?.[t.rosterId]
    // A bench call worth a mention: three points or more, as on the web.
    const miss = t.miss && Math.abs(t.miss.diff) >= 3 ? t.miss : null
    return {
      team: teamRef(s, t.rosterId),
      rank: t.rankAfter,
      before: t.rankBefore,
      move: t.move,
      record: recordText(t),
      result: t.result,
      score: count(t.scoreAfter),
      scoreBefore: count(t.scoreBefore),
      points: fig(t.points),
      oppPoints: fig(t.oppPoints),
      opponent: maybeTeam(s, t.opponent),
      weekRank: t.weekRank,
      expected: fig(t.expected),
      win: chance(t.winProb),
      accuracy: share(t.accuracy),
      bench: fig(t.bench),
      // The figures beside them have the score, the place and the bench, and `miss` the call that cost it.
      reasons: t.reasons.map((r) => reasonParts(s, r)).filter((r) => !SHOWN_BESIDE.test(r.parts.map((x) => x.text).join(''))),
      miss: miss && { sat: playerRef(s, miss.sat), started: playerRef(s, miss.started), satPts: fig(miss.satPts), startedPts: fig(miss.startedPts), decisive: !!miss.decisive },
      oddsBefore: o ? simChance(o.before, 'playoffs') : null,
      oddsAfter: o ? simChance(o.after, 'playoffs') : null,
      parts: COMPONENTS.filter((c) => recap.weights[c.key] > 0).map((c) => ({ key: c.key, label: c.label, value: t.components[c.key], share: recap.weights[c.key] })),
    }
  }
  return {
    week,
    note: null,
    hold: held,
    seen: readStored(revealSeenKey(data.league.league_id, data.league.season, week)) != null,
    league: data.league.name,
    link: appUrl({ leagueId: data.league.league_id, season: String(data.league.season), week }),
    teams: byRank.map(team),
    from: [...recap.teams].sort((x, y) => x.rankBefore - y.rankBefore).map((t) => String(t.rosterId)),
    oddsState: odds ? 'done' : models.forecast ? 'wanted' : 'none',
    games: recap.games.map((g) => ({ a: teamRef(s, g.a), b: teamRef(s, g.b), pa: fig(g.pa), pb: fig(g.pb), winner: g.winner == null ? null : String(g.winner), margin: fig(g.margin), pWinner: chance(g.pWinner) })),
    awards: [
      ...(w.riser ? [award('riser', 'Biggest climb', said(w.riser.move, `▲${w.riser.move}`), null, w.riser.rosterId, null, `${ordinal(w.riser.rankBefore)} to ${ordinal(w.riser.rankAfter)}`)] : []),
      ...(w.faller ? [award('faller', 'Biggest drop', said(w.faller.move, `▼${-w.faller.move}`), null, w.faller.rosterId, null, `${ordinal(w.faller.rankBefore)} to ${ordinal(w.faller.rankAfter)}`)] : []),
      ...(w.upset ? [award('upset', 'Upset of the week', chance(w.upset.pWinner), 'to win', w.upset.winner, null, `beat ${name(other(w.upset))} by ${fmt(w.upset.margin)}`)] : []),
      ...(w.closest && w.closest !== w.upset ? [award('closest', 'Closest game', fig(w.closest.margin), 'pts', w.closest.winner ?? w.closest.a, null, `over ${name(other(w.closest))}`)] : []),
      ...(w.blowout && w.blowout !== w.closest ? [award('blowout', 'Biggest blowout', fig(w.blowout.margin), 'pts', w.blowout.winner ?? w.blowout.a, null, `over ${name(other(w.blowout))}`)] : []),
      ...(w.high ? [award('high', 'Top score', fig(w.high.pts), 'pts', w.high.rosterId)] : []),
      ...(w.sharpest ? [award('sharpest', 'Most efficient lineup', share(w.sharpest.accuracy), null, w.sharpest.rosterId)] : []),
      ...(w.ceiling ? [award('ceiling', 'Best possible lineup', fig(w.ceiling.pts), 'pts', w.ceiling.rosterId)] : []),
      ...(w.bench ? [award('bench', 'Most left on the bench', fig(w.bench.pts), 'pts', w.bench.rosterId)] : []),
      ...(w.boom ? [award('boom', 'Most over projection', signed(w.boom.pts - w.boom.proj), 'pts', null, w.boom.id, `${fmt(w.boom.pts)} on ${fmt(w.boom.proj)} projected`)] : []),
      ...(w.low ? [award('low', 'Low score', fig(w.low.pts), 'pts', w.low.rosterId)] : []),
      ...(w.loosest ? [award('loosest', 'Least efficient lineup', share(w.loosest.accuracy), null, w.loosest.rosterId)] : []),
    ],
    stars: recap.stars.map((x) => ({ pos: x.pos, player: playerRef(s, x.id), pts: fig(x.pts), team: teamRef(s, x.owner), started: x.started })),
    leagueAvg: fig(recap.leagueAvg),
  }
}

// ---------- A team ----------

export const team = (s: Session, a: { id: string }): TeamSlice => {
  const { data, analysis, models } = s
  const id = rosterId(s, a.id)
  const t = analysis.teamById[id]
  const x = analysis.seasonById[id]
  const held = holdOf(s)
  const f = models.forecast
  const p = analysis.powerById[id]
  const scout = scoutOf(s, id)
  const named = new Set([...scout.strengths, ...scout.weaknesses].flatMap((y) => y.players ?? []))
  const week = aheadWeek(s)
  const next = nextGameOf(models, id)
  const behavior = models.behavior.teams[id]
  const order = standingsOrder(analysis, models).findIndex((y) => y.rosterId === id)
  const games = models.forecastInput.schedule
  const bench = new Set(benchIds(t))
  return {
    team: teamRef(s, id),
    record: record(s, id),
    seed: order < 0 ? null : order + 1,
    hold: held && holdFor(held),
    powerRank: held ? null : (p?.rank ?? null),
    power: held ? NONE : count(p?.score),
    teams: analysis.teams.length,
    ppg: x?.games ? fig(x.ppg) : NONE,
    allPlay: `${x?.allPlayWins ?? 0}-${x?.allPlayLosses ?? 0}`,
    luck: x?.games ? signed(x.luck) : NONE,
    streak: x?.streak ?? '',
    efficiency: x?.games ? share(x.efficiency) : NONE,
    lineup: fig(analysis.needs[id]?.lineup),
    ...oddsOf(s, id),
    // Once the bracket is set nobody's are open, and the status says which way they went.
    ...(playoffsOf(s).set && { playoffs: NONE }),
    ...(held && { playoffs: NONE, title: NONE }),
    faab: dollars(models.faab?.remaining[id]),
    moves: behavior?.moves ?? 0,
    trades: behavior?.trades ?? 0,
    dormant: behavior?.dormant ?? false,
    next: next && { week: next.week, opponent: teamRef(s, next.opp), win: chance(liveChance(s, next.week, id, next.opp) ?? next.p) },
    summary: perWeek(scout.summary),
    strengths: scout.strengths.map(fact),
    weaknesses: scout.weaknesses.map(fact),
    roster: rosterRows(t, data.league.roster_positions).flatMap((r) =>
      r.empty ? [] : [{ player: playerRef(s, r.id), slot: slotName(bench.has(r.id) ? 'BN' : r.slot), starting: r.starter, score: week === weekOf(s).week ? scoreNow(s, r.id) : score('proj', data.projectionsByWeek[week]?.[r.id]), perWeek: fig(analysis.horizon.perWeek[r.id]), value: signed(analysis.market[r.id]), posRank: posRankOf(s, r.id), named: named.has(r.id) }],
    ),
    weeks: (x?.weeks ?? []).map((w) => ({ week: w.week, result: w.result, pts: fig(w.points), expected: fig(models.expectedPast[id]?.[w.week]), opponent: maybeTeam(s, w.opponentId), oppPts: fig(w.opponentPoints) })),
    ahead: f
      ? data.futureWeeks.map((w) => {
          const g = games.find((y) => y.week === w && (y.a === id || y.b === id))
          return { week: w, opponent: maybeTeam(s, g && (g.a === id ? g.b : g.a)), expected: fig(f.mean(id, w)), win: g ? chance(gameWinProb(f, { week: w, a: id, b: g.a === id ? g.b : g.a })) : NONE }
        })
      : [],
  }
}

/** How your season ended: your story without the record and the seed, which the app has beside it. */
const endOf = (parts: Part[]): Part[] => {
  const [first, ...rest] = parts
  if (typeof first !== 'string') return parts
  if (rest.length) return ['You lost to ', ...rest]
  if (first.endsWith('won it all.')) return ['You won it all.']
  const missed = first.split(', and missed ')[1]
  return missed ? [`You missed ${missed}`] : []
}
/** Season `seed`, under the picks; null with no forecast, or once the bracket is set and it is no longer a season to play. */
export const playSeason = (s: Session, a: WhatIfArg & { seed: number }): PlayedSeasonSlice | null => {
  const f = s.models.forecast
  if (!f || playoffsOf(s).set) return null
  const t = simulateOnce(simInputFor(f, { locks: locksOf(s, a.picks), chaos: CHAOS[a.luck] }), a.seed)
  const mine = t.standings.find((r) => r.rosterId === s.me)
  return {
    champion: maybeTeam(s, t.champion),
    mine: mine ? { record: recordText(mine), seed: mine.seed, in: mine.seed <= t.nPlayoff } : null,
    stories: seasonStories(t, s.me, 7).map((x) => (x.kind === 'you' ? { ...x, parts: endOf(x.parts) } : x)).map((x) => ({ kind: x.kind, when: x.when.replace(/^to wk /, 'through week ').replace(/^wk /, 'week '), a: teamRef(s, x.a), b: maybeTeam(s, x.b), parts: reasonParts(s, { tone: 'neutral', parts: x.parts }).parts })),
    standings: t.standings.map((r) => ({ team: teamRef(s, r.rosterId), seed: r.seed, record: recordText(r), in: r.seed <= t.nPlayoff })),
  }
}

export const method = (s: Session): MethodSlice => {
  const { data, analysis, models } = s
  const f = models.forecast
  const games = data.regularWeeks.length * analysis.teams.length
  const built = [games && `${games} team games this season`, data.history && `${data.history.weeks.length} weeks of last season`].filter(Boolean)
  return {
    steps: [
      { title: 'Projections', text: 'Points for every player in every week ahead, from Sleeper’s projections, expert ranks, prop lines and injuries.', figure: data.horizon.length ? `${data.horizon.length} ${data.horizon.length === 1 ? 'week' : 'weeks'} ahead` : null },
      { title: 'Player Values', text: 'A player is worth his points over the best free agent, given your league’s size and lineup slots.', figure: `${Object.keys(analysis.market).length.toLocaleString('en-US')} players` },
      { title: 'Season Simulation', text: 'Plays the rest of the season out, with every team’s good and bad weeks. The odds are how often each thing happens.', figure: f ? `${f.sims.toLocaleString('en-US')} seasons` : null },
      { title: 'Trade Ideas', text: 'Searches for trades that help both lineups, and reads how likely each manager is to say yes, from their past trades and how active they are.', figure: `${models.behavior.trades.length} ${models.behavior.trades.length === 1 ? 'trade' : 'trades'} read` },
    ],
    trust: [
      ...(f ? [`Teams finish about ${fmt(f.sigma, 0)} points off their projection in a typical week, so upsets are common.`] : []),
      ...(built.length ? [`Built on ${built.join(', and ')}.`] : []),
      'Your own projections and trade guesses count only for you, on this iPhone.',
    ],
  }
}
