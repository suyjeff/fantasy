// Every screen's answer for one open league, asked as the phone asks: through the bundle's own functions, with the jobs run
// and a read and a grade given. Trays get a few players, teams and matchups each, chosen from what the screens under them
// list. It takes whichever engine it is given: src/native here (openLeague.ts), or the built engine.js on its own (bare.ts).

import { encodeDeal } from '@/engine/tradeShare'
import type { Host, KeyStore } from '@/data/host'
import type { Engine, ScreenName } from '..'
import type { DealArg, JobKind, JobSlice, LineupSlice, LoadedSlice, MatchupRow, MoveLine, PastWeekSlice, PathsSlice, PlayersSlice, RosterSlice, StandingsSlice, TradeCard, TradeIdeasSlice, WaiversSlice, WeekSlice, WhatIfSlice } from '../types'

export type Case = { arg: object; out: unknown }
/** What the walk needs to know of the league that no screen says. */
export type League = Pick<LoadedSlice, 'week'> & { me: string; teams: string[] }

const keyStore = (): KeyStore => {
  const m = new Map<string, string>()
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k), keys: () => [...m.keys()] }
}
/** The iPhone's part, as far as a loaded league needs one. */
export const memoryHost = (): Host => ({ site: null, digest: async () => '', kept: keyStore(), session: keyStore() })

export const asker = (engine: Engine) => ({
  ask: <T>(name: ScreenName, arg: object = {}) => JSON.parse(engine.ask(name, JSON.stringify(arg))) as T,
  /** Runs a job to its end. */
  run: (kind: JobKind, arg: object = {}): JobSlice => {
    let j = JSON.parse(engine.start(kind, JSON.stringify(arg))) as JobSlice
    while (j.state === 'running') j = JSON.parse(engine.step(j.id, 1000)) as JobSlice
    if (j.state !== 'done') throw new Error(`${kind}: ${j.state} ${j.error ?? ''}`)
    return j
  },
})

export const dealOf = (me: string, t: TradeCard): DealArg => ({
  teams: [me, t.partner.id],
  moves: [...t.give, ...t.get].map((p) => ({ player: p.player.id, from: p.from, to: p.to })),
  faab: [],
})
const firsts = <T>(...xs: (T | null | undefined)[]) => [...new Set(xs.filter((x): x is T => x != null))]

/** Every screen of the league on show, each with what it was asked. */
export const everyScreen = (engine: Engine, { me, teams, week: now }: League): Record<ScreenName, Case[]> => {
  const { ask, run } = asker(engine)
  const out = {} as Record<ScreenName, Case[]>
  const get = <T>(name: ScreenName, args: object[] = [{}]) => {
    out[name] = args.map((arg) => ({ arg, out: ask<unknown>(name, arg) }))
    return out[name][0]?.out as T
  }

  run('season')
  run('trades')
  const team = ask<RosterSlice | null>('roster')
  // A read on your second-best player, so what it touches is in the fixtures.
  const mine = team ? [...team.rows].sort((a, b) => (b.perWeek.n ?? 0) - (a.perWeek.n ?? 0) || a.player.id.localeCompare(b.player.id)) : []
  if (mine[1]) engine.setRead(JSON.stringify({ player: mine[1].player.id, pct: -0.25, scope: 'week' }))

  const week = get<WeekSlice>('week')
  const pair = (m: MatchupRow | null | undefined) => m && { a: m.a.team.id, b: m.b.team.id }
  const last = week.past.at(-1)
  const before = get<PastWeekSlice | null>('pastWeek', firsts(last?.week, week.past[0]?.week).map((x) => ({ week: x })))
  get('matchup', [...firsts(pair(week.matchup), pair(week.others[0])).slice(0, 2), ...firsts(pair(before?.matchup ?? before?.others[0])).map((x) => ({ ...x, week: last!.week }))])
  get('game', firsts(week.games.find((g) => g.mine.length || g.theirs.length)?.key, week.games.find((g) => g.state !== 'pre')?.key, week.games.at(-1)?.key).slice(0, 2).map((key) => ({ key })))
  get('plays')

  const lineup = get<LineupSlice | null>('lineup')
  const start = lineup?.rows.find((r) => r.swap) ?? null
  const flex = lineup ? firsts(start?.player?.id, start?.swap?.player.id, lineup.closest?.start.id, lineup.closest?.bench.id, ...lineup.bench.map((b) => b.player.id)).slice(0, 3) : []
  get('startSit', [{ mode: 'players', players: flex.slice(0, 2) }, { mode: 'players', players: flex }, { mode: 'combos', sets: lineup ? [[lineup.rows[1]?.player?.id, lineup.rows[2]?.player?.id], flex.slice(0, 2)].map((x) => firsts(...x)) : [] }])
  const waivers = get<WaiversSlice | null>('waivers')
  get('freeAgents', [{ limit: 12 }, { pos: 'QB', sort: 'week', limit: 6 }])
  get('streamers', [{ pos: 'DEF', limit: 6 }, { pos: 'QB', limit: 4 }])
  const add = week.moves.find((m: MoveLine) => m.kind === 'add')?.in?.id ?? waivers?.moves[0]?.player.id
  const top = get<PlayersSlice>('players', [{ limit: 20 }, { basis: 'todate', sort: 'war', limit: 10 }, { own: 'available', query: 'a', sort: 'adds', limit: 6 }])
  get('roster')

  const ideas = get<TradeIdeasSlice>('tradeIdeas', [{ limit: 5 }])
  const best = ideas.cards[0]?.versions[0]
  const second = ideas.cards[1]?.versions[0]
  // Graded "maybe", for a reason: what grading does to the odds and the list is in the fixtures from here on.
  if (second) {
    engine.grade(JSON.stringify({ partner: second.partner.id, give: second.give.map((p) => p.player.id), get: second.get.map((p) => p.player.id), grade: 'maybe', why: 'fit' }))
    get('tradeIdeas', [{ limit: 5 }, { sort: 'likely', shape: 'one-for-one', partner: second.partner.id, limit: 3 }])
  }
  const deals = firsts(best, second).map((t) => dealOf(me, t))
  run('leverage', { deals })
  get('deal', [...deals.map((d) => ({ deal: d })), { deal: { teams: me ? [me] : [], moves: [], faab: [] } }])
  const third = teams.find((id) => id !== me && id !== best?.partner.id)
  const change = deals[0] && best && [
    { deal: deals[0], kind: 'addTeam', team: third },
    { deal: deals[0], kind: 'toggle', player: best.give[0].player.id },
    { deal: deals[0], kind: 'faab', team: me, dollars: 12 },
  ]
  get('editDeal', change ?? [{ deal: { teams: me ? [me] : [], moves: [], faab: [] }, kind: 'clear' }])
  get('dealRoster', [{ deal: deals[0] ?? { teams: [], moves: [], faab: [] }, team: best?.partner.id ?? third }])
  get('compare', [{ deals }])
  get('shareTrade', deals[0] ? [{ deal: deals[0], to: best!.partner.id }, { deal: deals[0], sign: false }] : [{}])
  get('openTrade', [{ text: deals[0] ? encodeDeal({ moves: deals[0].moves.map((m) => [m.player, Number(m.from), Number(m.to)]), faab: [] }) : '' }, { text: 'nonsense' }])
  get('targets', [{ limit: 8 }])

  get('power')
  const table = get<StandingsSlice>('standings')
  get('race')
  const open = ask<WhatIfSlice | null>('whatIf')
  if (open) {
    run('levers')
    const pick = (g: WhatIfSlice['games'][number], w: 'a' | 'b') => ({ key: g.key, winner: g[w].id })
    const picks = firsts(open.games.find((g) => g.mine), open.games.at(-1)).map((g, i) => pick(g, i ? 'b' : 'a'))
    run('whatIf', { picks: picks.slice(0, 1) })
    run('whatIf', { picks, luck: 'chaos' })
    run('paths')
    get('whatIf', [{}, { picks, luck: 'chaos' }, { picks: picks.slice(0, 1) }])
  } else get('whatIf')
  get<PathsSlice | null>('paths')
  get('playSeason', [{ seed: 7 }, { seed: 8, luck: 'chaos' }])
  get('bracket')
  get('roundRecap')
  run('revealOdds')
  get('reveal', [{}, { week: now }])
  get('team', firsts(me || undefined, table.rows.find((r) => r.team.id !== me)?.team.id).map((id) => ({ id })))
  get('search', [{ query: top.rows[0]?.player.short.slice(0, 3) ?? 'a' }, { query: 'odds' }, { query: '' }])
  const unit = top.rows.find((r) => r.player.unit) ?? ask<PlayersSlice>('players', { pos: 'DEF', limit: 1 }).rows[0]
  const hurt = ask<PlayersSlice>('players', { limit: 200 }).rows.find((r) => r.player.injury)
  const ids = firsts(mine[0]?.player.id, mine[1]?.player.id, top.rows.find((r) => table.rows.some((t) => t.team.id !== me && t.team.name === r.standing))?.player.id, add, hurt?.player.id, unit?.player.id)
  get('player', ids.map((id) => ({ id })))
  get('waiver', firsts(add, unit?.player.id).map((id) => ({ id })))
  get('settings')
  get('method')
  return out
}
