// What a raw weekly projection leaves out. Sleeper's already price the opponent, byes and, for injuries their analysts
// have modelled, a return date and the backup's bigger role until then; re-pricing any of that would count it twice.
// Three things are missing:
//
//   1. Injury risk in weeks a player is projected healthy: a projection is "if he plays". A healthy starter plays 96% of
//      the time next week and 79% of the time twelve games on.
//   2. A designation that disagrees with the projection. Ja'Marr Chase was listed Out going into week 5 of 2026 and still
//      projected for 17.4.
//   3. Where an absent player's production goes: to the next man up, which is what makes a handcuff worth a spot.
//
// The adjusted horizon is still points per player per week, so everything downstream runs unchanged on it.

import type { Horizon } from './trades'
import type { PlayerMap, StatLine } from '@/data/types'
import { mean, median, round2 } from '@/shared/lib/num'
import { gameIsFinal, gameIsLive, zonedInstant } from './gameTime'

export const SKILL_POSITIONS = ['QB', 'RB', 'WR', 'TE'] as const

// ---------- Schedule ----------

export type ScheduleGame = { week: number; home: string; away: string; status?: string | null; date?: string | null }

export type Schedule = {
  /** team -> week -> opponent. A missing week is a bye. */
  opp: Record<string, Record<number, string>>
  /** team -> bye weeks within the season. */
  byes: Record<string, number[]>
  /** team -> week -> true when at home. */
  home?: Record<string, Record<number, boolean>>
  weeks: number[]
  /** The games themselves, with Sleeper's date and status ("pre_game", "complete"). */
  games?: ScheduleGame[]
}

export const buildSchedule = (games: ScheduleGame[]): Schedule => {
  const opp: Record<string, Record<number, string>> = {}
  const home: Record<string, Record<number, boolean>> = {}
  const weekSet = new Set<number>()
  for (const g of games) {
    if (!g?.home || !g?.away || typeof g.week !== 'number') continue
    ;(opp[g.home] ??= {})[g.week] = g.away
    ;(opp[g.away] ??= {})[g.week] = g.home
    ;(home[g.home] ??= {})[g.week] = true
    ;(home[g.away] ??= {})[g.week] = false
    weekSet.add(g.week)
  }
  const weeks = [...weekSet].sort((a, b) => a - b)
  const byes: Record<string, number[]> = {}
  for (const team of Object.keys(opp)) byes[team] = weeks.filter((w) => !opp[team][w])
  return { opp, byes, home, weeks, games: games.filter((g) => g?.home && g?.away && typeof g.week === 'number') }
}

/**
 * What the time of day says about the coming week, by NFL team: whose game has started, and whose final injury report is
 * in with the game still to come. Kept in the league (LeagueData `clock`), so everything built from it is a function of
 * the league alone and a cached or saved copy can be told from a current one.
 */
export type WeekClock = { started: string[]; reported: string[] }

/** Eastern hour by which the final injury reports are out, the day before a game. Sunday's come out on Friday. */
const REPORT_HOUR = 16

const reportIn = (date: string | null | undefined, now: number) => {
  if (!date) return false
  const [y, m, d] = date.split('-').map(Number)
  return now >= zonedInstant(y, m, d - 1, REPORT_HOUR).getTime()
}

export const weekClock = (schedule: Schedule | null, week: number | undefined, now = Date.now()): WeekClock => {
  const games = (schedule?.games ?? []).filter((g) => g.week === week)
  const on = (g: ScheduleGame) => gameIsLive(g, null, now) || gameIsFinal(g, null, now)
  const teams = (gs: ScheduleGame[]) => gs.flatMap((g) => [g.home, g.away]).sort()
  return { started: teams(games.filter(on)), reported: teams(games.filter((g) => !on(g) && reportIn(g.date, now))) }
}

// ---------- Availability from injury history ----------

// The next four are one fit: how often a starter who was not ruled out played each of the next twelve games, 2019–23
// (96,930 player-games). On 2025–26 it scored 0.401 log loss, against 0.415 for the constants before it
// (research/RESULTS.md).
/** Long-run chance that a starter who is healthy today plays a given game. */
export const BASE_AVAILABILITY = 0.785
/** Games of his own record that weigh as much as that. */
export const AVAILABILITY_PRIOR_GAMES = 110
/** His chance to play the next game with nothing on the report. */
const HEALTHY_NEXT = 0.955
/** How much of the gap between that and the long run is left after each further game. */
const HEALTHY_DECAY = 0.71

export type SeasonGames = {
  season: number
  /** Games played per player. */
  gp: Record<string, number>
  /** Games each team played that season, for the denominator. */
  teamGames: number
}

/** The window a games-played count covers, for saying it in words. */
type RecentSpan = 'season' | 'since-last' | 'last-season'

export type Availability = {
  /** Long-run probability of suiting up for a given team game. */
  rate: number
  /** Games he was on a roster for, in the seasons counted. */
  games: number
  played: number
  /**
   * The same count over the window a person reads as recent: this season alone once his team has played
   * RECENT_MIN_GAMES, this season and last before that, last season in the preseason. The rate keeps the long
   * history (it predicts better); what is shown and what raises a note is this.
   */
  recent?: { played: number; games: number; span: RecentSpan }
}

/** Team games this season before it stands alone as the recent window; before then last season is added. */
export const RECENT_MIN_GAMES = 4

/** A recent window as words: "this season", "since last season", "last season". */
export const spanText = (span: RecentSpan) => (span === 'season' ? 'this season' : span === 'since-last' ? 'since last season' : 'last season')

/**
 * Whether a recent games-played count earns an injury-history note: at least two games missed and under 80%
 * of his team's games, over enough games to mean something (a full season, or this season once it stands alone).
 */
export const missesGames = (r: { played: number; games: number } | undefined): r is { played: number; games: number } =>
  !!r && r.games >= RECENT_MIN_GAMES && r.games - r.played >= 2 && r.played / r.games < 0.8

/**
 * Shrunk games-played rate. A whole season at zero counts when the player was
 * in the league that season — that is exactly the torn-ACL year that should
 * follow him — which is why years of experience decide whether a season is in
 * the denominator.
 */
export const availabilityRates = (
  players: PlayerMap,
  seasons: SeasonGames[],
  currentSeason: number,
  current?: { gp: Record<string, number>; teamGames: Record<string, number> },
): Record<string, Availability> => {
  const out: Record<string, Availability> = {}
  for (const id of Object.keys(players)) {
    const p = players[id]
    if (!SKILL_POSITIONS.includes(p.pos as (typeof SKILL_POSITIONS)[number])) continue
    let games = 0
    let played = 0
    let lastSeason: { played: number; games: number } | null = null
    for (const s of seasons) {
      const yearsAgo = currentSeason - s.season
      const gp = s.gp[id] ?? 0
      const inLeague = gp > 0 || (p.exp != null && p.exp >= yearsAgo)
      if (!inLeague) continue
      games += s.teamGames
      played += Math.min(gp, s.teamGames)
      if (yearsAgo === 1) lastSeason = { played: Math.min(gp, s.teamGames), games: s.teamGames }
    }
    let now: { played: number; games: number } | null = null
    if (current && p.team) {
      const teamGames = current.teamGames[p.team] ?? 0
      if (teamGames > 0) {
        now = { played: Math.min(current.gp[id] ?? 0, teamGames), games: teamGames }
        games += now.games
        played += now.played
      }
    }
    const recent: Availability['recent'] =
      now && now.games >= RECENT_MIN_GAMES
        ? { ...now, span: 'season' }
        : now && lastSeason
          ? { played: now.played + lastSeason.played, games: now.games + lastSeason.games, span: 'since-last' }
          : now
            ? { ...now, span: 'season' }
            : lastSeason
              ? { ...lastSeason, span: 'last-season' }
              : undefined
    const k = AVAILABILITY_PRIOR_GAMES
    out[id] = { rate: round2((played + k * BASE_AVAILABILITY) / (games + k)), games, played, ...(recent ? { recent } : {}) }
  }
  return out
}

/**
 * How likely a player who is healthy today is to play `weeksAhead` games from
 * now. Most missed games follow an injury already on the report, so the next
 * game is close to certain and the risk climbs toward the long-run rate.
 */
export const playProbability = (rate: number, weeksAhead: number) => rate + Math.max(0, HEALTHY_NEXT - rate) * Math.pow(HEALTHY_DECAY, weeksAhead - 1)

/**
 * Chance of playing the next game when Sleeper's designation and the projection disagree: the projection has him
 * playing, the report does not. Questionable (by position) and Doubtful are how often players so listed on the final
 * injury report played, 2019–26 (1,503 and 172 cases). An Out or IR tag that the projection ignores is ambiguous on a
 * weekday, when it usually describes the last game; once the week's final report is in, Out is out (1 of 1,031 played).
 */
const QUESTIONABLE: Record<string, number> = { QB: 0.52, RB: 0.68, WR: 0.76, TE: 0.79 }
const STATUS_PLAY: Record<string, number> = { Doubtful: 0.02, Out: 0.5, IR: 0.3, PUP: 0.3, Sus: 0.3 }
export const statusPlay = (status: string, pos: string, finalReport = false): number | undefined =>
  status === 'Questionable' ? QUESTIONABLE[pos] : status === 'Out' && finalReport ? 0 : STATUS_PLAY[status]

/** Designations that rule a player out of inheriting anyone else's work this week. */
const UNAVAILABLE = new Set(['Out', 'IR', 'PUP', 'Sus', 'Doubtful', 'NA', 'DNR'])

/**
 * Share of an absent starter's projected points that his teammates at the position take over. Measured on 2023–25
 * weekly data: QB 0.89 (154 absences), RB 0.82 (116), WR 0.55 (178), TE 0.53 (50, 95% range 0.45–0.62).
 */
export const TRANSFER: Record<string, number> = { QB: 0.85, RB: 0.85, WR: 0.6, TE: 0.53 }
/**
 * How it splits among the running backs, receivers or tight ends who are left: by projection to this power. Close to
 * even: over 604 absences the next man up took 40% of a back's work and 7% of a receiver's, where 1 (by role) gives
 * him 74% and 51%.
 */
const ROLE_POWER = 0.25

// ---------- Usage ----------

export type Usage = {
  /** Offensive snap share, season to date. */
  snaps: number
  /** Offensive snap share over the last two games played. */
  recentSnaps: number
  /** Carries plus targets per game, season to date and recently. */
  opps: number
  recentOpps: number
  /** Carries plus targets in his last game, and per game in the games before it. */
  lastOpps: number
  priorOpps: number
  /** Snap share in his last game. */
  lastSnaps: number
  /** The week of his last game. */
  lastWeek: number
  games: number
}

/**
 * How much of a one-game swing in carries plus targets shows up again the
 * next game, measured on 2024–25 (RBs 0.34, WRs and TEs 0.29). Sleeper's
 * projection moves by about the same (0.35 and 0.24), so this explains a role
 * change rather than adjusting for it.
 */
const ROLE_CARRYOVER = { RB: 0.34, WR: 0.29, TE: 0.29 } as Record<string, number>
/** A swing worth a note: at least this many carries plus targets, and a third of his usual. */
export const ROLE_SWING = 6

/** Snap share and opportunities from weekly stat lines, oldest week first. */
export const usageFromStats = (weeks: { week: number; stats: Record<string, StatLine> }[], players: PlayerMap): Record<string, Usage> => {
  const perPlayer: Record<string, { snap: number; opps: number; week: number }[]> = {}
  for (const { week, stats } of [...weeks].sort((a, b) => a.week - b.week)) {
    for (const id of Object.keys(stats)) {
      const p = players[id]
      if (!p || !SKILL_POSITIONS.includes(p.pos as (typeof SKILL_POSITIONS)[number])) continue
      const s = stats[id]
      if (!s?.gp) continue
      const team = s.tm_off_snp ?? 0
      ;(perPlayer[id] ??= []).push({
        snap: team > 0 ? (s.off_snp ?? 0) / team : 0,
        opps: (s.rush_att ?? 0) + (s.rec_tgt ?? 0),
        week,
      })
    }
  }
  const out: Record<string, Usage> = {}
  for (const id of Object.keys(perPlayer)) {
    const g = perPlayer[id]
    const recent = g.slice(-2)
    out[id] = {
      snaps: round2(mean(g.map((x) => x.snap))),
      recentSnaps: round2(mean(recent.map((x) => x.snap))),
      opps: round2(mean(g.map((x) => x.opps))),
      recentOpps: round2(mean(recent.map((x) => x.opps))),
      lastOpps: g[g.length - 1].opps,
      priorOpps: round2(mean(g.slice(0, -1).map((x) => x.opps))),
      lastSnaps: round2(g[g.length - 1].snap),
      lastWeek: g[g.length - 1].week,
      games: g.length,
    }
  }
  return out
}

// ---------- Putting it together ----------

export type ContextNote =
  | { kind: 'status'; status: string; week: number; play: number }
  | { kind: 'history'; played: number; games: number; span: RecentSpan; rate: number }
  | { kind: 'bump'; from: string[]; pts: number }
  | { kind: 'temporary'; weeks: number[]; behind: string[]; during: number; after: number }
  | { kind: 'returns'; week: number | null }
  | { kind: 'usage'; prior: number; last: number; lastSnaps: number; carryover: number; injury: string | null }
  | { kind: 'playoffs'; weeks: number[]; vsNormal: number }

export type PlayerContext = {
  /** Mean probability of playing across the horizon's game weeks. */
  play: number
  /** The same for an average healthy player over his weeks: what "low" is judged against (playRisk). */
  usual: number
  availability: Availability | null
  /** Weighted mean points per week before and after adjustment. */
  raw: number
  adjusted: number
  /** Points per week removed for availability, and gained from teammates' absences. */
  lost: number
  gained: number
  /** Weeks the team does not play inside the horizon. */
  byes: number[]
  /** Opponent per horizon week; null is a bye. */
  schedule: { week: number; opp: string | null; playoff: boolean }[]
  notes: ContextNote[]
}

/**
 * Whether he is less likely to play than an average healthy player over the same weeks: 'low' by 4 points or more (about
 * four in ten of his games missed over two seasons, or a designation this week), 'some' by 2. A fixed cutoff would not
 * do: everyone's chance falls the further ahead the weeks run.
 */
export const playRisk = (c: Pick<PlayerContext, 'play' | 'usual'> | undefined): 'low' | 'some' | null =>
  !c || !(c.usual - c.play >= 0.015) ? null : c.usual - c.play < 0.035 ? 'some' : 'low'

type AdjustInput = {
  horizon: Horizon
  /**
   * The same weeks as Sleeper has them, for anything that compares one of his weeks with another: whether a tag is already
   * in the number, a spot covered for a few weeks, how the playoff opponents look. Our correction differs by week, so it
   * would read as news. Left out, `horizon` itself.
   */
  sleeper?: Horizon
  players: PlayerMap
  availability: Record<string, Availability>
  schedule: Schedule | null
  usage?: Record<string, Usage>
  /** First week of the fantasy playoffs, for the playoff schedule note. */
  playoffStart?: number
  /** Whose game has started and whose final injury report is in, in the first week. */
  clock?: WeekClock
}

type Group = { team: string; pos: string; ids: string[] }

/**
 * Re-price a horizon of raw projections as expected points.
 *
 * Per week: each player keeps his projection times his chance of playing; the
 * rest leaves him, and his teammates at the position pick up their measured
 * share of it: a quarterback's to his backup, anyone else's spread among them.
 * Weeks the projection already zeroes him are left alone, because Sleeper has
 * already moved that work to whoever inherits it.
 */
export const adjustHorizon = (input: AdjustInput): { horizon: Horizon; context: Record<string, PlayerContext> } => {
  const { horizon, players, availability, schedule, usage, sleeper = horizon } = input
  const started = new Set(input.clock?.started)
  const reported = new Set(input.clock?.reported)
  if (!horizon.length) return { horizon: [], context: {} }
  const latestUsageWeek = Math.max(0, ...Object.values(usage ?? {}).map((u) => u.lastWeek))

  // Normal level: a player's typical projection in weeks he is projected to play.
  const normal: Record<string, number> = {}
  const nonzero: Record<string, number[]> = {}
  for (const w of sleeper) for (const id of Object.keys(w.pts)) if (w.pts[id] > 0) (nonzero[id] ??= []).push(w.pts[id])
  for (const id of Object.keys(nonzero)) normal[id] = median(nonzero[id])!

  // Skill-position groups per NFL team, including backups with no projection —
  // they are exactly the players an injury promotes.
  const groups = new Map<string, Group>()
  for (const id of Object.keys(players)) {
    const p = players[id]
    if (!p.team || !SKILL_POSITIONS.includes(p.pos as (typeof SKILL_POSITIONS)[number])) continue
    const key = `${p.team}:${p.pos}`
    const g = groups.get(key)
    if (g) g.ids.push(id)
    else groups.set(key, { team: p.team, pos: p.pos, ids: [id] })
  }
  // Depth order within each group. Quarterbacks follow the depth chart because
  // a backup projects zero while the starter plays; everyone else follows the
  // size of their projected role, since receivers' depth charts are split by
  // alignment and say little about who inherits targets.
  for (const g of groups.values()) {
    g.ids.sort((a, b) => {
      if (g.pos === 'QB') {
        const da = players[a].depth ?? 99
        const db = players[b].depth ?? 99
        if (da !== db) return da - db
      }
      return (normal[b] ?? 0) - (normal[a] ?? 0) || (players[a].depth ?? 99) - (players[b].depth ?? 99)
    })
  }

  const firstWeek = horizon[0].week
  const adjusted: Horizon = horizon.map((w) => ({ week: w.week, weight: w.weight, pts: {} as Record<string, number> }))
  const lostBy: Record<string, number> = {}
  const gainedBy: Record<string, number> = {}
  const bumpSources: Record<string, Record<string, number>> = {}
  const playSum: Record<string, number> = {}
  const usualSum: Record<string, number> = {}
  const playWeight: Record<string, number> = {}
  const statusNote: Record<string, ContextNote> = {}

  horizon.forEach((w, wi) => {
    const out = adjusted[wi].pts
    const weight = w.weight ?? 1
    const weeksAhead = w.week - firstWeek + 1
    const playThisWeek: Record<string, number> = {}

    // 1. Each player's own chance of playing.
    for (const id of Object.keys(w.pts)) {
      const p = players[id]
      const raw = w.pts[id]
      if (raw <= 0 || !p || !SKILL_POSITIONS.includes(p.pos as (typeof SKILL_POSITIONS)[number])) {
        if (raw) out[id] = raw
        continue
      }
      let play: number
      const status = p.injury ?? ''
      const on = wi === 0 && started.has(p.team ?? '')
      const listed = wi === 0 ? statusPlay(status, p.pos, reported.has(p.team ?? '')) : undefined
      // Once his game has started a tag says he was hurt in it, not that he sat out.
      if (on) play = 1
      else if (listed !== undefined && (listed === 0 || (sleeper[0].pts[id] ?? 0) >= 0.8 * (normal[id] ?? 0))) {
        play = listed
        statusNote[id] = { kind: 'status', status, week: w.week, play }
      } else {
        play = playProbability(availability[id]?.rate ?? BASE_AVAILABILITY, weeksAhead)
      }
      playThisWeek[id] = play
      out[id] = raw * play
      playSum[id] = (playSum[id] ?? 0) + play * weight
      usualSum[id] = (usualSum[id] ?? 0) + (on ? 1 : playProbability(BASE_AVAILABILITY, weeksAhead)) * weight
      playWeight[id] = (playWeight[id] ?? 0) + weight
      lostBy[id] = (lostBy[id] ?? 0) + raw * (1 - play) * weight
    }

    // 2. Their missing work goes to teammates at the position.
    for (const g of groups.values()) {
      if (schedule && !schedule.opp[g.team]?.[w.week]) continue
      const rate = TRANSFER[g.pos] ?? 0
      if (!rate) continue
      for (const absent of g.ids) {
        const raw = w.pts[absent] ?? 0
        if (raw <= 0) continue
        const missing = raw * (1 - (playThisWeek[absent] ?? 1)) * rate
        if (missing <= 0.005) continue
        // Anyone not ruled out can inherit, a questionable teammate included —
        // his own odds of playing scale what he takes. An injured teammate
        // counts again from the week he is projected back.
        const candidates = g.ids.filter(
          (id) => id !== absent && (playThisWeek[id] ?? 1) >= 0.1 && !(UNAVAILABLE.has(players[id].injury ?? '') && (w.pts[id] ?? 0) <= 0),
        )
        if (!candidates.length) continue
        const shares: Record<string, number> = {}
        const roles = g.pos === 'QB' ? [] : candidates.filter((id) => (w.pts[id] ?? 0) > 0)
        if (roles.length) {
          const total = roles.reduce((a, id) => a + w.pts[id] ** ROLE_POWER, 0)
          for (const id of roles) shares[id] = w.pts[id] ** ROLE_POWER / total
        } else {
          const rank = g.ids.indexOf(absent)
          shares[candidates.find((id) => g.ids.indexOf(id) > rank) ?? candidates[0]] = 1
        }
        for (const id of Object.keys(shares)) {
          const own = playThisWeek[id] ?? playProbability(availability[id]?.rate ?? BASE_AVAILABILITY, weeksAhead)
          const add = missing * shares[id] * own
          if (add <= 0) continue
          out[id] = (out[id] ?? 0) + add
          gainedBy[id] = (gainedBy[id] ?? 0) + add * weight
          const src = (bumpSources[id] ??= {})
          src[absent] = (src[absent] ?? 0) + add * weight
        }
      }
    }
    for (const id of Object.keys(out)) out[id] = round2(out[id])
  })

  // ---------- Notes for display ----------
  const totalWeight = horizon.reduce((a, w) => a + (w.weight ?? 1), 0) || 1
  const context: Record<string, PlayerContext> = {}
  const ids = new Set<string>([...Object.keys(normal), ...Object.keys(gainedBy)])
  for (const id of ids) {
    const p = players[id]
    if (!p || !SKILL_POSITIONS.includes(p.pos as (typeof SKILL_POSITIONS)[number])) continue
    const raw = horizon.reduce((a, w) => a + (w.pts[id] ?? 0) * (w.weight ?? 1), 0) / totalWeight
    const adj = adjusted.reduce((a, w) => a + (w.pts[id] ?? 0) * (w.weight ?? 1), 0) / totalWeight
    const sched = horizon.map((w) => ({
      week: w.week,
      opp: schedule ? (schedule.opp[p.team ?? '']?.[w.week] ?? null) : null,
      playoff: input.playoffStart != null && w.week >= input.playoffStart,
    }))
    const notes: ContextNote[] = []
    if (statusNote[id]) notes.push(statusNote[id])
    const av = availability[id] ?? null
    // The note reads off the recent window, not the long history behind the rate: three seasons back is a
    // preseason question, and a player healthy all this season should not carry a note for 2024.
    if (missesGames(av?.recent)) notes.push({ kind: 'history', played: av!.recent!.played, games: av!.recent!.games, span: av!.recent!.span, rate: av!.rate })
    if (gainedBy[id] && gainedBy[id] / totalWeight >= 0.5) {
      // Name only the absences doing the work, not every deep reserve whose
      // sliver of expected missed time rounds into the total.
      const src = bumpSources[id] ?? {}
      const from = Object.keys(src)
        .sort((a, b) => src[b] - src[a])
        .filter((o, i) => i === 0 || src[o] >= 0.25 * gainedBy[id])
        .slice(0, 3)
      notes.push({ kind: 'bump', from, pts: round2(gainedBy[id] / totalWeight) })
    }

    // Absences Sleeper already modelled: when he is due back, and who is
    // covering for him until then.
    const playWeeks = sleeper.filter((w) => !schedule || schedule.opp[p.team ?? '']?.[w.week])
    const firstOn = playWeeks.find((w) => (w.pts[id] ?? 0) > 0)
    if (normal[id] && playWeeks.length && (playWeeks[0].pts[id] ?? 0) <= 0) {
      notes.push({ kind: 'returns', week: firstOn ? firstOn.week : null })
    }
    const g = groups.get(`${p.team}:${p.pos}`)
    if (g && normal[id]) {
      const ahead = g.ids.filter((o) => o !== id && (normal[o] ?? 0) > (normal[id] ?? 0))
      const outWeeks = playWeeks.filter((w) => ahead.some((o) => (w.pts[o] ?? 0) <= 0 && (normal[o] ?? 0) > 0))
      const inWeeks = playWeeks.filter((w) => !outWeeks.includes(w))
      if (outWeeks.length && inWeeks.length >= 2) {
        const during = outWeeks.reduce((a, w) => a + (w.pts[id] ?? 0), 0) / outWeeks.length
        const after = inWeeks.reduce((a, w) => a + (w.pts[id] ?? 0), 0) / inWeeks.length
        if (during >= 1.3 * after && during - after >= 2) {
          const behind = ahead.filter((o) => outWeeks.some((w) => (w.pts[o] ?? 0) <= 0))
          notes.push({ kind: 'temporary', weeks: outWeeks.map((w) => w.week), behind, during: round2(during), after: round2(after) })
        }
      }
    }
    const u = usage?.[id]
    // A one-game swing in work, not a two-game average: a benching shows up in a single box score.
    // Only from the latest week: a game weeks ago (he has missed time since) is not this week's news.
    if (u && u.games >= 3 && u.lastWeek === latestUsageWeek && Math.abs(u.lastOpps - u.priorOpps) >= Math.max(ROLE_SWING, u.priorOpps / 3)) {
      notes.push({ kind: 'usage', prior: u.priorOpps, last: u.lastOpps, lastSnaps: u.lastSnaps, carryover: ROLE_CARRYOVER[p.pos] ?? 0.3, injury: p.injury })
    }
    if (input.playoffStart != null && normal[id]) {
      const po = sleeper.filter((w) => w.week >= input.playoffStart! && (w.pts[id] ?? 0) > 0)
      if (po.length) {
        const vs = po.reduce((a, w) => a + w.pts[id] / normal[id], 0) / po.length - 1
        if (Math.abs(vs) >= 0.06) notes.push({ kind: 'playoffs', weeks: po.map((w) => w.week), vsNormal: round2(vs) })
      }
    }
    context[id] = {
      play: round2(playWeight[id] ? playSum[id] / playWeight[id] : 1),
      usual: round2(playWeight[id] ? usualSum[id] / playWeight[id] : 1),
      availability: av,
      raw: round2(raw),
      adjusted: round2(adj),
      lost: round2((lostBy[id] ?? 0) / totalWeight),
      gained: round2((gainedBy[id] ?? 0) / totalWeight),
      byes: schedule ? horizon.filter((w) => !schedule.opp[p.team ?? '']?.[w.week]).map((w) => w.week) : [],
      schedule: sched,
      notes,
    }
  }
  return { horizon: adjusted, context }
}
