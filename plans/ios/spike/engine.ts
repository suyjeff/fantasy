// @ts-nocheck
// The app's own loader and engine as one script for a bare JavaScript context (plans/ios/PLAN.md, "Measured").
// run.mjs builds it and calls these through globalThis; nothing in the app imports it.
import { createBuilder } from '@/engine/engine'
import { withWeights } from '@/engine/analysis'
import { compile, simulateCounts, simulateSeason, SIM } from '@/engine/forecast'
import { DEFAULT_POWER_WEIGHTS } from '@/engine/power'
import { searchTrades } from '@/engine/search'
import * as bank from '@/engine/seasonBank'
import { DEFAULT_MODEL } from '@/engine/war'
import { loadLeagueData } from '@/data/useLeagueData'

const now = () => performance.now()
let data, builder, built

globalThis.load = async (username, leagueId) => {
  data = await loadLeagueData({ provider: 'sleeper', username, leagueId })
  return { week: data.currentWeek, players: Object.keys(data.players).length, warnings: data.warnings }
}

/** A build from nothing, or (fresh = false) the rebuild that follows a changed setting. */
globalThis.build = (fresh) => {
  if (fresh) builder = createBuilder()
  const t = now()
  built = builder(data, {}, DEFAULT_MODEL, () => {})
  return now() - t
}

/** The build as text with numbers cut to `digits`, for comparing engines. Repeated objects are written once. */
globalThis.text = (digits) => {
  const seen = new Map()
  const f = (v) => {
    if (typeof v === 'function') return '$fn'
    if (typeof v === 'number') return Number.isInteger(v) ? v : Number(v.toPrecision(digits))
    if (v === null || typeof v !== 'object') return v
    if (seen.has(v)) return `$${seen.get(v)}`
    seen.set(v, seen.size)
    if (v instanceof Set) return { set: [...v].map(f) }
    if (v instanceof Map) return { map: [...v].map(f) }
    if (Array.isArray(v) || ArrayBuffer.isView(v)) return [...v].map(f)
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, f(v[k])]),
    )
  }
  return JSON.stringify(f({ core: built.core, history: built.history, models: built.models }))
}

/** The league's simulation as it stands, or (early) the same teams before week 1 with a 14-week round robin ahead. */
const simInput = (early) => {
  const late = built.models.forecast.simInput
  if (!early) return late
  const [first, ...rest] = late.teams
  const schedule = []
  for (let w = 0; w < 14; w++) {
    const r = w % rest.length
    const ring = [first, ...rest.slice(r), ...rest.slice(0, r)]
    for (let i = 0; i < ring.length / 2; i++) schedule.push({ week: w + 1, a: ring[i], b: ring[ring.length - 1 - i] })
  }
  return { ...late, schedule, weeksLeft: 14, record: Object.fromEntries(late.teams.map((t) => [t, { wins: 0, losses: 0, ties: 0, pf: 0 }])) }
}

const drain = (steps) => {
  let r = steps.next()
  while (!r.done) r = steps.next()
  return r.value
}

/** The slow paths, in ms. */
globalThis.heavy = () => {
  const out = {}
  const time = (k, f) => {
    const t = now()
    f()
    out[k] = Math.round(now() - t)
  }
  time('trade search', () => searchTrades(data, withWeights(built.core, DEFAULT_POWER_WEIGHTS)))
  for (const [name, input] of [
    ['late', simInput(false)],
    ['early', simInput(true)],
  ]) {
    const b = bank.newBank(input)
    const me = input.teams[0]
    time(`season odds, ${name}`, () => simulateSeason(input))
    time(`bank draw, ${name}`, () => drain(bank.drawSteps(b)))
    time(`scenario, ${name}`, () => drain(bank.bankSteps(b, input, me, 500)))
    time(`levers, ${name}`, () => drain(bank.leverSteps(b, input, me, 4000)))
  }
  return out
}

/** One simulation's fixed parts as a flat list for kernel.c, and the tallies the JavaScript gets from it. */
globalThis.kernel = (early) => {
  const input = simInput(early)
  const c = compile(input)
  const t = now()
  const { teams } = simulateCounts(input)
  const ms = now() - t
  const rec = input.teams.map((id) => input.record[id])
  const flat = [input.seed ?? SIM.seed, input.sims, input.sigma, input.tau, input.teams.length, c.nPlayoff, c.size, c.byes, c.games.length, c.rounds.length]
  flat.push(...input.teams, ...rec.map((r) => r.wins + r.ties * 0.5), ...rec.map((r) => r.pf), ...input.teams.map((id) => input.divisions?.[id] ?? -1), ...c.order)
  c.rounds.forEach((weeks, r) => flat.push(weeks.length, ...weeks, ...c.roundMean[r]))
  for (const g of c.games) flat.push(g.week, g.ia, g.ib, g.ma, g.mb)
  const want = input.teams.map((id) => [id, teams[id].wins, teams[id].playoffs, teams[id].bye, teams[id].final, teams[id].title, ...teams[id].seeds].join(' '))
  return { ms, flat: flat.join(' '), want: want.join('\n') + '\n', covered: !input.median && c.games.every((g) => g.lock === undefined) }
}
