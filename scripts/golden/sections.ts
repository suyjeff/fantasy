// Everything the app computes from a league, by section, called the way the pages call it.
import { acceptRead } from '@/engine/behavior'
import { projectBracket } from '@/engine/bracket'
import { build, pack, unpack } from '@/engine/engine'
import { suggestBid } from '@/engine/faab'
import { tradeLeverage, weekStakes } from '@/engine/forecast'
import { dropCandidates, findMoves } from '@/engine/moves'
import { oneGame, playerCV } from '@/engine/oneGame'
import { pathsSteps } from '@/engine/playoffPaths'
import { myPlayoffs, playoffView } from '@/engine/playoffMode'
import { drawSteps, newBank, reachSteps } from '@/engine/seasonBank'
import { scoutTeam } from '@/engine/scout'
import { searchTrades, tradeBase, waiverTargets } from '@/engine/search'
import { buildSlate, not, positionCV } from '@/engine/slate'
import { applyTrade, drain, scoreTrades, type TradeIdea } from '@/engine/trades'
import { impliedTotals, planWaivers, pointsAllowed, positionSpread, streamReasons, streamRows, WEEKLY_STREAM } from '@/engine/waivers'
import { DEFAULT_POWER_WEIGHTS } from '@/engine/power'
import { DEFAULT_MODEL } from '@/engine/war'
import type { Adjustments } from '@/engine/adjust'
import type { LeagueData } from '@/data/useLeagueData'
import { recapSource } from '@/shared/hooks/useReveal'
import { canon } from './canon'

export const sections = (loaded: LeagueData, live: Adjustments, now: number): Record<string, unknown> => {
  const out: Record<string, unknown> = {}
  const { data, core: analysis, history, models } = build(loaded, live, DEFAULT_MODEL)
  const me = analysis.myRosterId!
  const f = models.forecast
  const { players } = data
  const ids = analysis.teams.map((t) => t.rosterId)

  out.loader = {
    horizon: data.horizon, rawHorizon: data.rawHorizon, context: data.context, availability: data.availability, usage: data.usage, market: data.market,
    consensus: data.consensus, draft: data.draft, warnings: data.warnings, weeks: [data.regularWeeks, data.futureWeeks, data.valueWeeks, data.playoffRounds],
    source: [data.pointsSource, data.horizonSource, data.projectionWeek, data.currentWeek], weekPoints: data.weekPoints, pastProjections: data.pastProjections,
  }
  const { values, seasons, teamWeeks, teams: _t, teamById: _b, seasonById: _s, powerById: _p, power, ...rest } = analysis
  out.values = values
  out.standings = { seasons, teamWeeks }
  out.power = power
  out.analysis = rest
  const { backtest, behavior, ...hist } = history
  out.elo = { ...hist, eloRated: models.eloRated }
  out.backtest = backtest
  out.behavior = behavior
  out.models = { perceived: models.perceived, expectedPast: models.expectedPast, faab: models.faab, momentum: models.momentum }
  out.forecast = f && { ...f, simInput: { ...f.simInput, means: ids.map((t) => [...data.futureWeeks, ...data.playoffWeeks, 100].map((w) => f.simInput.mean(t, w))) } }
  const stakes = f ? weekStakes(models.forecastInput, f) : null
  out.stakes = stakes

  // The build crosses to a worker and back unchanged.
  const built = { core: analysis, history, models }
  const back = unpack(structuredClone(pack(built, data)), data)
  out.worker = canon(back.models.forecast) === canon(f) && canon(back.core) === canon(analysis)

  // ---- Trades: the search for you and two other managers, each deal's read, and what the best does to the odds ----
  const faab = data.tradeFaab ? models.faab : null
  const read = (idea: TradeIdea, who: number) => acceptRead(idea, who, models.behavior, models.perceived, analysis.currency, faab, models.momentum)
  const searchers = [me, ...ids.filter((r) => r !== me).filter((_, i) => i === 2 || i === 7)]
  out.trades = searchers.map((who) => {
    // The search is kept by market table: a copy of it is a search of its own.
    const as = who === me ? analysis : { ...analysis, myRosterId: who, market: { ...analysis.market } }
    const ideas = searchTrades(data, as).ideas
    return { who, ideas: ideas.map((idea) => ({ idea, read: read(idea, who) })) }
  })
  const best = searchTrades(data, analysis).ideas[0]
  if (f && best) {
    const t = analysis.teamById
    out.leverage = tradeLeverage(models.forecastInput, f, {
      me, partner: best.partnerId,
      myRoster: applyTrade(t[me].players, best.give, best.get, analysis.capacity, analysis.horizon.perWeek),
      theirRoster: applyTrade(t[best.partnerId].players, best.get, best.give, analysis.capacity, analysis.horizon.perWeek),
    })
  }
  // Hand-built deals, fair or not, chosen by roster order alone: one-for-ones, two-for-ones, gifts, and FAAB on top.
  const base = tradeBase(data, analysis)!
  out.reads = ids.filter((r) => r !== me).flatMap((r) => {
    const partner = { rosterId: r, players: analysis.teamById[r].players }
    const mine = [...base.me.players].sort().slice(0, 9)
    const theirs = [...partner.players].sort().slice(0, 7)
    const deals = [
      ...mine.flatMap((g) => theirs.map((t) => ({ give: [g], get: [t] }))),
      ...theirs.map((t, i) => ({ give: [mine[i % 9], mine[(i + 3) % 9]], get: [t] })),
      ...theirs.flatMap((t) => [{ give: [] as string[], get: [t] }]),
      ...mine.map((g) => ({ give: [g], get: [] as string[] })),
    ]
    const ideas = data.horizon.length ? scoreTrades({ ...base, partner, deals }) : []
    return ideas.map((idea, i) => {
      const x = i % 5 === 4 && faab ? { ...idea, faab: 5 + (i % 40) } : idea
      const { index, band, tier, logit, faab: sweet, signals, capped, perceivedAsk } = read(x, me)
      return { deal: `${r}:${x.give}>${x.get}${x.faab ? `$${x.faab}` : ''}`, my: x.myGain, their: x.theirGain, ask: x.valueAsk, index, band, tier, logit, sweet, signals, capped, perceivedAsk }
    })
  })

  // ---- Waivers ----
  const trending = Object.fromEntries(data.trending.map((t) => [t.player_id, t.count]))
  const drops = dropCandidates(analysis, me, models.perceived)
  const targets = waiverTargets(data, analysis)
  const starts: Record<string, number> = {}
  for (const s of analysis.slots) if (s.eligible.length === 1) starts[s.eligible[0]] = (starts[s.eligible[0]] ?? 0) + 1
  const pm = myPlayoffs(data, me)
  const po = pm.on && pm.weeks.length ? pm.weeks : null
  const plan = planWaivers({
    targets, players, rosteredBy: analysis.rosteredBy, myPlayers: analysis.teamById[me].players,
    myStarters: (analysis.needs[me]?.slots.map((s) => s.starter).filter(Boolean) as string[]) ?? [],
    drops, weekPts: data.horizon[0]?.pts ?? {}, perWeek: analysis.horizon.perWeek, value: analysis.market, trending,
    startable: [...new Set(analysis.slots.flatMap((s) => s.eligible))], starts,
    playoff: po ? { weeks: po, weekPtsBy: Object.fromEntries(data.horizon.map((h) => [h.week, h.pts])), play: Object.fromEntries(Object.entries(data.context).flatMap(([id, c]) => c.notes.flatMap((n) => (n.kind === 'status' ? [[id, n.play]] : [])))) } : undefined,
  })
  const bid = (id: string, gain: number) => (models.faab ? suggestBid(models.faab, me, { gain, value: analysis.market[id] ?? 0, trending: trending[id] ?? 0, pos: players[id]?.pos ?? '', playoffWeeks: po?.length }) : null)
  out.waivers = { targets, drops, plan, bids: [...targets.map((t) => [t.id, bid(t.id, t.add)]), ...plan.streams.map((s) => [s.id, bid(s.id, s.gain)])] }
  const week = data.horizonSource === 'projections' ? data.horizon[0].week : (data.currentWeek ?? 0)
  const totals = impliedTotals({ week, schedule: data.schedule, statLines: null, market: data.market, players })
  const own = !data.pointsSource.startsWith('proxy')
  out.streams = WEEKLY_STREAM.map((pos) => {
    const allowed = own ? pointsAllowed(data.weekPoints, data.valueWeeks, players, data.schedule, pos) : {}
    const starter = analysis.horizonStarter[pos] ?? 0
    const r = streamRows({
      pos, week, aheadWeeks: data.horizon.map((h) => h.week).slice(0, 4), players, rosteredBy: analysis.rosteredBy, myPlayers: analysis.teamById[me].players, horizon: data.horizon,
      schedule: data.schedule, totals, allowed, statLines: null, starter, sd: positionSpread(own ? data.weekPoints : {}, data.valueWeeks, players, pos, starter), trending: data.trending, starts: starts[pos] ?? 1,
    })
    return { pos, ...r, why: r.rows.map((x) => streamReasons(x, pos)) }
  })
  out.moves = ids.map((r) => findMoves(data, r === me ? analysis : { ...analysis, myRosterId: r }, r, { perceived: models.perceived }))

  // ---- The week ----
  const proj = data.projections ?? data.horizon.find((h) => h.week === week)?.pts ?? {}
  const cv = positionCV(data.weekPoints, data.valueWeeks, players)
  const sigma = f?.sigma ?? models.forecastInput.sigmaFallback
  const lineups = Object.fromEntries(ids.map((r) => [r, (analysis.needs[r]?.slots.map((s) => s.starter).filter(Boolean) as string[]) ?? []]))
  const slate = buildSlate({ week, games: data.schedule?.games ?? [], players, matchups: data.matchupsByWeek[week] ?? [], lineups, proj, cv, sigma, totals, stakes, now })
  out.slate = slate
  const cvOf = playerCV(analysis.values, players, cv)
  out.oneGame = slate.matchups.flatMap((m) => [[m.a, m.b, m.pA] as const, [m.b, m.a, not(m.pA)] as const]).map(([a, b, p]) => {
    const g = oneGame({ slots: analysis.slots, roster: analysis.teamById[a.rosterId].players, players, proj, cv: cvOf, opp: { mu: b.mu, sd: b.sd }, sigma, p: p ?? undefined })
    return g && { me: a.rosterId, ...g, ranges: analysis.teamById[a.rosterId].players.map((id) => [id, g.range(id)]) }
  })

  // ---- The playoffs ----
  if (f) {
    const bank = newBank(f.simInput)
    drain(drawSteps(bank))
    out.paths = searchers.map((who) => drain(pathsSteps(bank, f, who)))
    out.reach = drain(reachSteps(bank, f.simInput))
  }
  const view = playoffView(data, analysis, models)
  const p = { mean: f ? f.mean : (t: number) => analysis.seasonById[t]?.ppg ?? 100, sigma, tau: f?.tau ?? 0, live: {}, liveWeek: view.clock.week, points: view.points, sims: 1000 }
  out.bracket = { view, mine: pm, odds: view.winners ? projectBracket(view.winners, p) : null, bowl: view.losers ? projectBracket(view.losers, p) : null }

  // ---- The weekly reveal and the scouting reports ----
  out.recap = data.regularWeeks.slice(-2).map((w) => recapSource(data, analysis, models, { weights: DEFAULT_POWER_WEIGHTS, model: DEFAULT_MODEL }, w).recap)
  out.scout = ids.map((r) => scoutTeam(data, analysis, models, r))
  return out
}
