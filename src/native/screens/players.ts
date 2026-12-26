// Players and search, a player's tray, and what Settings shows.

import { POS_FILTERS, type OwnFilter, type PosFilter } from '@/engine/availability'
import { findItems, findPlayers, finderPool, norm, SECTION_WORDS, SETTINGS_WORDS, TAB_WORDS, tabsOf, type Findable } from '@/engine/finder'
import { memo } from '@/engine/leagueRead'
import { playerCall, playerWeeks } from '@/engine/sheets'
import { playerIds, startableAt, valueToYou } from '@/engine/playerList'
import { boxParts } from '@/engine/weekNow'
import { PROP_LABEL } from '@/data/lines'
import { fmt, pct, recordText, signedPct } from '@/shared/lib/format'
import { availabilityText, injuryLabel, isOut } from '@/shared/lib/labels'
import { tradeForLabel } from '@/shared/lib/pronoun'
import { readFactor } from '@/yours/reads'
import { count, dayText, fig, gameText, maybeTeam, NONE, playerRef, projection, said, share, signed, teamRef } from '../refs'
import { once, playoffsOf, statusOf, trendingOf, weekOf, type Session } from '../session'
import type { Figure, PlayerRow, PlayerSlice, PlayersSlice, SearchSlice, SettingsSlice } from '../types'
import { newsLine, posRankOf, reasonsOn } from './team'

const standingOf = (s: Session, id: string) => availabilityText(statusOf(s)(id), (r) => s.analysis.teamById[r]?.name)
/** What he would add to your lineup a week; worked out for each player asked for, once a build. */
const toYouOf = (s: Session) => memo(s.lg, 'toYou', () => (s.me == null || !s.data.horizon.length ? () => undefined : valueToYou(s.data, s.analysis)))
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
  const toYou = toYouOf(s)
  return {
    basis: a.basis,
    pos: a.pos,
    own: a.own,
    positions: POS_FILTERS.filter((p) => p === 'ALL' || (p === 'FLEX' ? flex.length > 1 : positions.includes(p))),
    total: sorted.length,
    rows: sorted.slice(0, a.limit).map((id, i): PlayerRow => {
      const v = analysis.values[id]
      return {
        rank: i + 1,
        player: playerRef(s, id),
        standing: standingOf(s, id),
        own: statusOf(s)(id).kind,
        posRank: a.basis === 'ahead' ? posRankOf(s, id) : analysis.posRanks[id] ? `${data.players[id].pos}${analysis.posRanks[id]}` : null,
        value: signed(analysis.market[id]),
        perWeek: fig(analysis.horizon.perWeek[id]),
        week: fig(week[id]),
        war: v ? signed(v.war, 2) : NONE,
        ppg: v?.games ? fig(v.ppg) : NONE,
        games: v?.games ?? 0,
        toYou: a.basis === 'ahead' ? signed(toYou(id)) : NONE,
        adds: count(trending[id] ?? 0),
      }
    }),
  }
}

// ---------- Search ----------

/** The web's pages the app has too, in the order they are listed. */
const PAGES = [['slate', 'Gameday'], ['trades', 'Trades'], ['me', 'My team'], ['waivers', 'Waivers'], ['teams', 'Teams'], ['playoffs', 'Playoffs'], ['players', 'Players'], ['startsit', 'Start or sit'], ['gm', 'Assistant GM']] as const
const SETTINGS = Object.keys(SETTINGS_WORDS) as (keyof typeof SETTINGS_WORDS)[]
type Item = Findable & ({ page: string; section: string } | { team: number })

export const search = (s: Session, a: { query: string }): SearchSlice => {
  const q = norm(a.query)
  const { data, analysis } = s
  if (!q) return { query: a.query, players: [], teams: [], pages: [] }
  const pool = once(s, 'pool', () => finderPool(data.players, analysis))
  const items: Item[] = [
    ...PAGES.flatMap(([key, label]): Item[] => [
      { group: 'Go to', label, page: key, section: label, keywords: SECTION_WORDS[key], weight: 2 },
      ...tabsOf(key, playoffsOf(s).set).map(([sub, name]): Item => ({ group: 'Go to', label: name, page: `${key}/${sub}`, section: label, keywords: `${label} ${TAB_WORDS[`${key}/${sub}`] ?? ''}`, weight: 1 })),
    ]),
    ...SETTINGS.map((key): Item => ({ group: 'Go to', label: key[0].toUpperCase() + key.slice(1), page: `settings/${key}`, section: 'Settings', keywords: `settings ${SETTINGS_WORDS[key]}` })),
    ...analysis.teams.map((t): Item => ({ group: 'Teams', label: t.name, team: t.rosterId, keywords: t.owner, weight: t.rosterId === s.me ? 1 : 0 })),
  ]
  const hits = findItems(q, items, [])
  return {
    query: a.query,
    players: findPlayers(q, pool).map(({ p }) => ({ player: playerRef(s, p.id), standing: standingOf(s, p.id), value: signed(analysis.market[p.id]) })),
    teams: hits.flatMap((x) => ('team' in x ? [{ team: teamRef(s, x.team), record: analysis.seasonById[x.team] ? recordText(analysis.seasonById[x.team]) : '' }] : [])),
    pages: hits.flatMap((x) => ('page' in x ? [{ page: x.page, label: x.label, section: x.section }] : [])),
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
  const usage = data.usage[id]
  const ecr = data.consensus?.byId[id]
  const status = statusOf(s)(id)
  const value = analysis.market[id]
  const v = analysis.values[id]
  const chart = playerWeeks(data, id, { week: w.week, final: now?.kind === 'final' ? now.value : null })
  const notes = reasonsOn(s, id)
  const start = now?.kind === 'proj' || !now
  const date = w.on && p.team ? w.slate.games.find((g) => g.home === p.team || g.away === p.team)?.date : null
  const lines = data.market?.byId[id]
  const call = playerCall(status, value, isOut(p.injury))
  const other = status.kind === 'team'
  const readWeek = data.horizon[0]?.week ?? null
  const read = s.reads[id]
  const base = readWeek == null ? null : (data.projectionsByWeek[readWeek]?.[id] ?? data.horizon.find((h) => h.week === readWeek)?.pts[id] ?? 0)
  const starting = status.kind === 'mine' && (analysis.teamById[status.rosterId].roster.starters ?? []).includes(id)
  const action = call === 'claim' ? 'claim' : other && s.me != null ? 'trade' : status.kind === 'mine' && w.on && start && !starting ? 'start' : call
  return {
    player: playerRef(s, id),
    meta: [p.pos, p.team ?? 'FA', p.injury && injuryLabel(p.injury), ctx?.byes.length ? `bye wk ${ctx.byes.join(', ')}` : null].filter(Boolean).join(' · '),
    age: p.age,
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
    line: boxParts(now?.line, p.pos),
    status: p.injury ? injuryLabel(p.injury) : null,
    play: share(ctx?.play),
    read: notes[0] ?? null,
    notes,
    weeks: chart.weeks.map((week, i) => ({ week, actual: chart.actual[i] ?? null, projected: chart.projected[i] ?? null, label: chart.labels[i] ?? null })),
    value: signed(value),
    posRank: posRankOf(s, id),
    expertRank: ecr?.posRank != null ? `${p.pos}${Math.round(ecr.posRank)}` : null,
    perWeek: fig(analysis.horizon.perWeek[id]),
    toYou: signed(toYouOf(s)(id)),
    ppg: played(s) && v?.games ? fig(v.ppg) : NONE,
    usage: usage?.games ? { snaps: share(usage.snaps), recentSnaps: share(usage.lastSnaps), touches: fig(usage.opps), lastTouches: count(usage.lastOpps) } : null,
    schedule: (ctx?.schedule ?? []).map((g) => ({ week: g.week, opp: g.opp, playoff: g.playoff })),
    market: lines
      ? {
          week: data.market!.week,
          pts: fig(lines.pts),
          props: lines.props.map((x) => {
            // A touchdown is a yes or no, so it has no line to go over.
            const td = x.stat === 'anytime_touchdowns'
            return { label: PROP_LABEL[x.stat] ?? x.stat, line: td ? '' : String(x.line), over: `${td ? '' : 'o'}${pct(x.pOver)}`, mean: td ? `${x.mean.toFixed(2)} td` : `≈${x.mean.toFixed(x.mean < 10 ? 1 : 0)}` }
          }),
        }
      : null,
    yours: readWeek == null ? null : { stops: STOPS.map((x) => ({ pct: x, label: x ? signedPct(x) : '0' })), pct: read?.pct ?? 0, scope: read?.scope ?? 'week', week: readWeek, proj: fig((base ?? 0) * readFactor(s.reads, id, readWeek)) },
    action,
    actionLabel: action === 'trade' ? tradeForLabel(p.pos) : action === 'claim' ? (status.kind === 'waivers' ? 'Claim' : 'Add') : action === 'start' ? 'Start or sit' : null,
    news: (s.news[id] ?? []).slice(0, 3).map(newsLine),
    newsAt: p.newsAt ?? null,
  }
}

// ---------- Settings ----------

const HORIZONS: SettingsSlice['horizons'] = [{ key: 'next6', label: '6 weeks' }, { key: 'regular', label: 'Season' }, { key: 'playoffs', label: 'Season + playoffs' }]
const scoringText = (rules: Record<string, number> | undefined) => {
  const rec = rules?.rec ?? 0
  return [rec === 1 ? 'PPR' : rec === 0.5 ? 'Half PPR' : rec === 0 ? 'Standard' : `${rec} a catch`, rules?.bonus_rec_te ? `TE +${fmt(rules.bonus_rec_te)}` : null].filter(Boolean).join(' · ')
}
const readText = (x: number): Figure => said(x, signedPct(x))

export const settings = (s: Session): SettingsSlice => {
  const { data } = s
  const same = data.leagues.some((l) => l.league_id === data.league.league_id) ? data.leagues : [data.league, ...data.leagues]
  return {
    provider: data.provider,
    user: data.me?.display_name ?? '',
    league: data.league.name,
    leagueId: data.league.league_id,
    season: data.league.season,
    team: maybeTeam(s, s.me),
    leagues: same.map((l) => ({ id: l.league_id, name: l.name, season: l.season, current: l.league_id === data.league.league_id })),
    seasons: [...new Set(same.map((l) => l.season))].sort().reverse(),
    horizon: data.horizonMode,
    horizons: HORIZONS,
    playoffWeight: data.playoffWeight,
    weeksAhead: data.horizon.map((h) => h.week),
    scoring: scoringText(data.league.scoring_settings),
    warnings: data.warnings,
    reads: Object.entries(s.reads).sort(([x], [y]) => x.localeCompare(y)).map(([id, r]) => ({ player: playerRef(s, id), read: readText(r.pct), scope: r.scope, week: r.week })),
    grades: Object.keys(s.grades).length,
  }
}
