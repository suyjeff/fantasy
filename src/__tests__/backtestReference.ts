// The backtest as it was before each week's lineup totals were worked out once (src/engine/forecast backtest): every week
// re-solved every earlier week. Kept only to check the faster one gives the same predictions, bit for bit.
import { eloWinProb, FORM_PRIOR_GAMES, gamesFrom, LINEUP_PRIOR_GAMES, lineupEdge, managedPoints, runElo, winProb, type BacktestModel, type BacktestPrediction, type BacktestSeason } from '@/engine/forecast'
import type { Slot } from '@/engine/lineup'
import type { TeamWeek } from '@/engine/power'
import { makeLineupEval, type WaiverFloor } from '@/engine/trades'
import type { PlayerMap } from '@/data/types'

export const backtestPredsReference = (
  seasons: BacktestSeason[],
  ctx: { slots: Slot[]; players: PlayerMap; floor: WaiverFloor; sigma: number; powerMargin: (teamWeeks: Record<number, TeamWeek[]>, weeks: number[]) => Record<number, number> },
) => {
  const preds: BacktestPrediction[] = []
  for (const s of seasons) {
    const teamIds = [...new Set(s.weeks.flatMap((w) => (s.teamWeeks[w] ?? []).map((t) => t.rosterId)))]
    const games = gamesFrom(s.teamWeeks, s.weeks)
    const marginSd = ctx.sigma * Math.SQRT2
    // Each team's projected lineup in every week with projections, for the lineup-aware Elo.
    const lineupByWeek: Record<number, Record<number, number>> = {}
    for (const w of s.weeks) {
      const pw = s.pastProjections?.[w]
      if (!pw) continue
      const ev = makeLineupEval(ctx.slots, ctx.players, pw, ctx.floor)
      lineupByWeek[w] = Object.fromEntries((s.teamWeeks[w] ?? []).map((t) => [t.rosterId, ev.total(t.players)]))
    }
    const elo = runElo(games, teamIds, s.eloStart ?? {}, marginSd, lineupByWeek)
    for (let wi = 1; wi < s.weeks.length; wi++) {
      const week = s.weeks[wi]
      const prior = s.weeks.slice(0, wi)
      const pts: Record<number, number[]> = {}
      const ap: Record<number, { w: number; g: number }> = {}
      for (const w of prior) {
        const tws = s.teamWeeks[w] ?? []
        for (const t of tws) {
          ;(pts[t.rosterId] ??= []).push(t.points)
          const a = (ap[t.rosterId] ??= { w: 0, g: 0 })
          for (const o of tws) if (o.rosterId !== t.rosterId) {
            a.w += t.points > o.points ? 1 : t.points === o.points ? 0.5 : 0
            a.g++
          }
        }
      }
      const mean = (xs: number[] | undefined) => (xs?.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
      const power = ctx.powerMargin(s.teamWeeks, prior)
      const proj = s.pastProjections?.[week]
      // Lineup habit and form going into the week, both against each roster's own projection in earlier weeks.
      const formSum: Record<number, { sum: number; n: number; actual: number; proj: number; gap: number; raw: number }> = {}
      for (const w of prior) {
        const pw = s.pastProjections?.[w]
        if (!pw) continue
        const lineup = makeLineupEval(ctx.slots, ctx.players, pw, ctx.floor)
        for (const t of s.teamWeeks[w] ?? []) {
          const proj = lineup.total(t.players)
          if (!(proj > 0)) continue
          const f = (formSum[t.rosterId] ??= { sum: 0, n: 0, actual: 0, proj: 0, gap: 0, raw: 0 })
          const pts = managedPoints(t, ctx.slots, pw, ctx.floor)
          f.sum += pts - proj
          f.n++
          f.actual += pts
          f.proj += proj
          f.gap += t.starters.reduce((a, id) => a + (pw[id] ?? 0), 0) - proj
          f.raw += t.points - proj
        }
      }
      const formAll = Object.values(formSum)
      const nAll = Math.max(1, formAll.reduce((a, f) => a + f.n, 0))
      const leagueGap = formAll.reduce((a, f) => a + f.gap, 0) / nAll
      const gapOf = (rid: number) => ((formSum[rid]?.gap ?? 0) + LINEUP_PRIOR_GAMES * leagueGap) / ((formSum[rid]?.n ?? 0) + LINEUP_PRIOR_GAMES)
      const formBias = Object.entries(formSum).reduce((a, [rid, f]) => a + f.raw - f.n * gapOf(Number(rid)), 0) / nAll
      const form = (rid: number) => {
        const f = formSum[rid]
        return f ? (f.raw - f.n * gapOf(rid) - f.n * formBias) / (f.n + FORM_PRIOR_GAMES) : 0
      }
      for (const g of games.filter((x) => x.week === week)) {
        const p: Partial<Record<BacktestModel, number>> = { coin: 0.5 }
        const ma = mean(pts[g.a])
        const mb = mean(pts[g.b])
        if (ma != null && mb != null) p.ppg = winProb(ma, mb, ctx.sigma)
        const aa = ap[g.a]
        const ab = ap[g.b]
        if (aa && ab) {
          // log5 on all-play rates shrunk with two virtual .500 games.
          const x = (aa.w + 1) / (aa.g + 2)
          const y = (ab.w + 1) / (ab.g + 2)
          p.allplay = (x * (1 - y)) / (x * (1 - y) + y * (1 - x))
        }
        const ea = elo.before[week]?.[g.a]
        const eb = elo.before[week]?.[g.b]
        if (ea != null && eb != null) p.elo = eloWinProb(ea - eb + lineupEdge(lineupByWeek[week]?.[g.a], lineupByWeek[week]?.[g.b], ctx.sigma))
        if (power[g.a] != null && power[g.b] != null) p.power = winProb(power[g.a], power[g.b], ctx.sigma)
        if (proj) {
          const twA = (s.teamWeeks[week] ?? []).find((t) => t.rosterId === g.a)
          const twB = (s.teamWeeks[week] ?? []).find((t) => t.rosterId === g.b)
          if (twA && twB) {
            const lineup = makeLineupEval(ctx.slots, ctx.players, proj, ctx.floor)
            const pa = lineup.total(twA.players)
            const pb = lineup.total(twB.players)
            if (pa > 0 && pb > 0) {
              p.projection = winProb(pa, pb, ctx.sigma)
              p.forecast = winProb(pa + gapOf(g.a), pb + gapOf(g.b), ctx.sigma)
              p.form = winProb(pa + gapOf(g.a) + form(g.a), pb + gapOf(g.b) + form(g.b), ctx.sigma)
            }
          }
        }
        preds.push({ season: s.season, week, a: g.a, b: g.b, actual: g.pa > g.pb ? 1 : g.pa < g.pb ? 0 : 0.5, p })
      }
    }
  }
  return preds
}
