// Players and search, a player's tray, and what Settings shows.

import { POS_FILTERS, type OwnFilter, type PosFilter } from '@/engine/availability'
import { findItems, findPlayers, finderPool, norm, pageItems, playoffItem, teamItems, type Findable, type PageItem } from '@/engine/finder'
import { myPlayoffs } from '@/engine/playoffMode'
import { playoffStartOf } from '@/engine/reveal'
import { playerWeeks } from '@/engine/sheets'
import { playerIds, startableAt } from '@/engine/playerList'
import { boxPoints } from '@/engine/weekNow'
import { recordText, signedPct } from '@/shared/lib/format'
import { availabilityText, injuryLabel } from '@/shared/lib/labels'
import { readFactor } from '@/yours/reads'
import { dayText, fig, gameText, maybeTeam, NONE, playerRef, projection, said, signed, teamRef } from '../refs'
import { once, playoffsOf, statusOf, trendingOf, weekOf, type Session } from '../session'
import type { Figure, PlayerRow, PlayerSlice, PlayersSlice, SearchSlice, SettingsSlice } from '../types'
import { newsLine, posRankOf, reasonsOn } from './team'

const standingOf = (s: Session, id: string) => availabilityText(statusOf(s)(id), (r) => s.analysis.teamById[r]?.name)
/** Season-to-date figures are this season's only once it has some: before that they are last season's, and are not shown. */
const played = (s: Session) => !s.data.pointsSource.startsWith('proxy')

// ---------- The list ----------

export type PlayersArg = { basis: 'ahead' | 'todate'; pos: PosFilter; own: OwnFilter; query: string; sort: 'value' | 'week' | 'perWeek' | 'war' | 'ppg' | 'adds'; limit: number }
export const players = (s: Session, a: PlayersArg): PlayersSlice => {
  const { data, analysis } = s
  const { positions, flex } = startableAt(analysis.slots)
  const trending = trendingOf(s)
  const ids = playerIds(data, analysis, { basis: a.basis, pos: a.pos, own: a.own, query: a.query, trending, status: statusOf(s) })
  const week = data.projections ?? {}
  const by: Record<PlayersArg['sort'], (id: string) => number | undefined> = {
    value: (id) => analysis.market[id],
    week: (id) => week[id],
    perWeek: (id) => analysis.horizon.perWeek[id],
    war: (id) => analysis.values[id]?.war,
    ppg: (id) => analysis.values[id]?.ppg,
    adds: (id) => trending[id],
  }
  const at = by[a.sort]
  const sorted = [...ids].sort((x, y) => (at(y) ?? -Infinity) - (at(x) ?? -Infinity) || (analysis.market[y] ?? -99) - (analysis.market[x] ?? -99) || data.players[x].name.localeCompare(data.players[y].name) || x.localeCompare(y))
  return {
    basis: a.basis,
    positions: POS_FILTERS.filter((p) => p === 'ALL' || (p === 'FLEX' ? flex.length > 1 : positions.includes(p))),
    total: sorted.length,
    rows: sorted.slice(0, a.limit).map((id, i): PlayerRow => {
      const v = analysis.values[id]
      return {
        rank: i + 1,
        player: playerRef(s, id),
        standing: standingOf(s, id),
        posRank: a.basis === 'ahead' ? posRankOf(s, id) : analysis.posRanks[id] ? `${data.players[id].pos}${analysis.posRanks[id]}` : null,
        value: signed(analysis.market[id]),
        perWeek: fig(analysis.horizon.perWeek[id]),
        war: v ? signed(v.war, 2) : NONE,
        ppg: v?.games ? fig(v.ppg) : NONE,
      }
    }),
  }
}

// ---------- Search ----------

/** The web's pages the app has nothing for: how the model works (task 7.4) and the assistant (8.1) are to come, and the phone sets its own looks and takes feedback through TestFlight. */
const NOT_HERE = ['monke', 'model', 'gm', 'settings/appearance', 'settings/feedback']
/** Where the web's page goes by another name than the screen it opens here. */
const PAGE_NAMES: Record<string, string> = { 'The race': 'Playoff odds', 'What if': 'Playoff Scenarios', 'Recommended moves': 'Suggested adds', 'Every manager': 'All managers' }
type Item = Findable & (Pick<PageItem, 'page' | 'name' | 'section'> | { team: number })

/** What the web's command palette finds, by the same words and in the same order. */
export const search = (s: Session, a: { query: string }): SearchSlice => {
  const q = norm(a.query.trim())
  const { data, analysis } = s
  if (!q) return { query: a.query, players: [], teams: [], pages: [] }
  const pool = once(s, 'pool', () => finderPool(data.players, analysis))
  const bracketSet = playoffsOf(s).set
  const game = bracketSet ? myPlayoffs(data, s.me) : null
  const items: Item[] = [
    ...pageItems(bracketSet).filter((x) => !NOT_HERE.includes(x.page) && !NOT_HERE.includes(x.page.split('/')[0])),
    ...(game?.opponent != null ? [{ ...playoffItem(analysis.teamById[game.opponent]?.name), page: `matchup/${s.me}/${game.opponent}`, name: 'Your matchup', section: 'Playoffs' }] : []),
    ...teamItems(analysis),
  ]
  const hits = findItems(q, items, [])
  return {
    query: a.query,
    players: findPlayers(q, pool).map(({ p }) => ({ player: playerRef(s, p.id), standing: standingOf(s, p.id) })),
    teams: hits.flatMap((x) => ('team' in x ? [{ team: teamRef(s, x.team), record: analysis.seasonById[x.team] ? recordText(analysis.seasonById[x.team]) : '' }] : [])),
    pages: hits.flatMap((x) => ('page' in x ? [{ page: x.page, label: PAGE_NAMES[x.name] ?? x.name }] : [])),
  }
}

// ---------- One player ----------

/** The stops a read is given at (shared/ui/AdjustControl): a share on or off his projection. */
export const STOPS = [-0.5, -0.25, -0.1, 0, 0.1, 0.25, 0.5]

export const player = (s: Session, a: { id: string }): PlayerSlice | null => {
  const { data, analysis } = s
  const { id } = a
  const p = data.players[id]
  if (!p) return null
  const w = weekOf(s)
  const now = w.now.of(id)
  const ctx = data.context[id]
  const status = statusOf(s)(id)
  const value = analysis.market[id]
  const v = analysis.values[id]
  const chart = playerWeeks(data, id, { week: w.week, final: now?.kind === 'final' ? now.value : null })
  const notes = reasonsOn(s, id)
  const date = w.on && p.team ? w.slate.games.find((g) => g.home === p.team || g.away === p.team)?.date : null
  const readWeek = data.horizon[0]?.week ?? null
  const read = s.reads[id]
  const base = readWeek == null ? null : (data.projectionsByWeek[readWeek]?.[id] ?? data.horizon.find((h) => h.week === readWeek)?.pts[id] ?? null)
  return {
    player: playerRef(s, id),
    standing: standingOf(s, id),
    own: status.kind,
    owner: maybeTeam(s, 'rosterId' in status ? status.rosterId : null),
    week: w.week,
    score: now && w.on ? { kind: now.kind, value: fig(now.value) } : null,
    heading: now?.kind === 'live' && now.heading != null ? fig(now.heading) : null,
    proj: projection(s, id, w.week),
    game: w.on ? gameText(s, p.team, w.week) : null,
    day: date ? dayText(date) : null,
    clock: now?.clock ?? null,
    line: boxPoints(now?.line, p.pos, data.league.scoring_settings ?? {}).map((part) => ({ ...part, pts: fig(part.pts) })),
    status: p.injury ? injuryLabel(p.injury) : null,
    notes,
    weeks: chart.weeks.map((week, i) => ({ week, actual: chart.actual[i] ?? null, projected: chart.projected[i] ?? null, label: chart.labels[i] ?? null })),
    value: signed(value),
    posRank: posRankOf(s, id),
    perWeek: fig(analysis.horizon.perWeek[id]),
    ppg: played(s) && v?.games ? fig(v.ppg) : NONE,
    schedule: (ctx?.schedule ?? []).map((g) => ({ week: g.week, playoff: g.playoff })),
    yours: readWeek == null ? null : { stops: STOPS.map((x) => ({ pct: x, label: x ? signedPct(x) : '0' })), pct: read?.pct ?? 0, scope: read?.scope ?? 'week', week: readWeek, proj: base == null ? NONE : fig(base * readFactor(s.reads, id, readWeek)) },
    news: (s.news[id] ?? []).slice(0, 3).map(newsLine),
  }
}

// ---------- Settings ----------

const HORIZONS: SettingsSlice['horizons'] = [{ key: 'next6', label: '6 Weeks' }, { key: 'regular', label: 'Regular Season' }, { key: 'playoffs', label: 'Through the Playoffs' }]
const readText = (x: number): Figure => said(x, signedPct(x))

export const settings = (s: Session): SettingsSlice => {
  const { data } = s
  // With six weeks or fewer to the playoffs, the next six are the rest of the regular season.
  const short = playoffStartOf(data) - (data.horizon[0]?.week ?? data.state.week) <= 6
  const same = data.leagues.some((l) => l.league_id === data.league.league_id) ? data.leagues : [data.league, ...data.leagues]
  return {
    league: data.league.name,
    leagueId: data.league.league_id,
    season: data.league.season,
    team: maybeTeam(s, s.me),
    leagues: same.map((l) => ({ id: l.league_id, name: l.name })),
    seasons: [0, 1, 2].map((ago) => String(Number(data.state.league_season ?? data.state.season) - ago)),
    horizon: short && data.horizonMode === 'next6' ? 'regular' : data.horizonMode,
    horizons: short ? HORIZONS.slice(1) : HORIZONS,
    playoffWeight: data.playoffWeight,
    weeksAhead: data.horizon.map((h) => h.week),
    reads: Object.entries(s.reads).sort(([x], [y]) => x.localeCompare(y)).map(([id, r]) => ({ player: playerRef(s, id), read: readText(r.pct), scope: r.scope, week: r.week })),
  }
}
