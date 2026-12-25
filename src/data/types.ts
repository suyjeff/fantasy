// Sleeper API shapes (read-only public API, https://docs.sleeper.com).
// Fields are typed loosely on purpose: Sleeper omits or nulls many of them.

import type { RawPlayer } from './sleeperTrim'

export type { StatLine, WeekStats } from './sleeperTrim'

export type SleeperUser = {
  user_id: string
  username?: string
  display_name?: string
  avatar?: string | null
  metadata?: { team_name?: string; avatar?: string } | null
  is_owner?: boolean | null
}

export type SleeperState = {
  week: number
  display_week?: number
  season: string
  season_type: 'pre' | 'regular' | 'post' | 'off' | string
  league_season?: string
  previous_season?: string
}

export type SleeperLeague = {
  league_id: string
  name: string
  season: string
  status?: 'pre_draft' | 'drafting' | 'in_season' | 'complete' | string
  sport?: string
  total_rosters: number
  roster_positions: string[]
  scoring_settings: Record<string, number>
  settings?: {
    playoff_week_start?: number
    playoff_teams?: number
    num_teams?: number
    last_scored_leg?: number
    start_week?: number
    type?: number // 0 redraft, 1 keeper, 2 dynasty
    /** 2 = FAAB (blind bidding); otherwise rolling or reverse-standings priority. */
    waiver_type?: number
    /** Each team's FAAB for the season, in dollars. */
    waiver_budget?: number
    waiver_bid_min?: number
    trade_deadline?: number
    /** 1 when every team also plays the league median each week: a second win or loss a week. */
    league_average_match?: number
    [k: string]: unknown
  }
  previous_league_id?: string | null
  /** The league's own draft (its latest, as a rule): what the draft board's picks are read from. */
  draft_id?: string | null
  avatar?: string | null
}

export type SleeperRoster = {
  roster_id: number
  owner_id: string | null
  players: string[] | null
  starters: string[] | null
  reserve?: string[] | null
  taxi?: string[] | null
  co_owners?: string[] | null
  settings?: {
    wins?: number
    losses?: number
    ties?: number
    fpts?: number
    fpts_decimal?: number
    waiver_budget_used?: number
    division?: number
  }
}

export type SleeperMatchup = {
  roster_id: number
  matchup_id: number | null
  points: number
  players: string[] | null
  starters: string[] | null
  starters_points?: number[] | null
  players_points?: Record<string, number> | null
  custom_points?: number | null
}

/**
 * One game of a Sleeper playoff bracket (/league/{id}/winners_bracket and /losers_bracket): round `r`, game `m`, the
 * two rosters once known, where each comes from (the winner or loser of an earlier game), the result once decided,
 * and `p` on a placement game (1 the title or the losers' last game, 3 third place, 5 fifth).
 */
export type SleeperBracketGame = {
  r: number
  m: number
  t1: number | null
  t2: number | null
  t1_from?: { w?: number; l?: number } | null
  t2_from?: { w?: number; l?: number } | null
  w: number | null
  l: number | null
  p?: number | null
}

export type SleeperPlayer = RawPlayer & { player_id: string }

export type TrimmedPlayer = {
  id: string
  name: string
  pos: string
  fpos: string[]
  team: string | null
  status: string | null
  injury: string | null
  age: number | null
  exp: number | null
  /** Place on the team's depth chart at his spot (1 = starter), when Sleeper has one. */
  depth?: number | null
  injuryBody?: string | null
  /** When Sleeper last attached news to him, ms since epoch. */
  newsAt?: number | null
  /** His ESPN player id, for reading ESPN leagues. */
  espnId?: string | null
}

export type PlayerMap = Record<string, TrimmedPlayer>

export type TrendingEntry = { player_id: string; count: number }

/** A league transaction, trimmed to what the behaviour model reads. */
export type SleeperTransaction = {
  type: 'trade' | 'waiver' | 'free_agent' | 'commissioner' | string
  status: 'complete' | 'failed' | string
  roster_ids: number[]
  /** player id -> roster id receiving him. */
  adds: Record<string, number> | null
  /** player id -> roster id giving him up. */
  drops: Record<string, number> | null
  /** Draft picks moved in a trade. */
  picks: number
  created: number
  /** When it went through (Sleeper's `status_updated`): for a waiver claim, when claims ran, not when it was put in. */
  processed?: number
  /** Week (Sleeper calls it the leg) the move was processed in. */
  leg: number
  /** FAAB bid on a waiver claim, in dollars. */
  bid?: number | null
  /** FAAB moved in a trade. */
  faab?: { sender: number; receiver: number; amount: number }[] | null
}

/** The league draft as managers lived it: each player's place in the order, 1 the first one off the board. */
export type DraftBoard = {
  type: string
  /** Overall order by player id. Auction drafts rank by price paid, since pick order there is only nomination order. */
  rank: Record<string, number>
  picks: number
}
