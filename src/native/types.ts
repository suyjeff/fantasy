// What each screen gets, as plain JSON a Swift struct can mirror field for field. The rules that keep it so:
//   - every field is always there; one with nothing to say is null
//   - ids are strings, rosters' too, and lists are arrays in the order they are shown
//   - a string with a few values is a union of literals (a Swift enum); no field holds two shapes
//   - a figure carries the number (for charts, sorting and VoiceOver) and the words the web shows for it, so the two
//     apps can't write one number two ways. Numbers are rounded to six decimals as they leave (index.ts)
//   - times are milliseconds since 1970

/** A number and how it reads: { n: 0.874, text: '87%' }. `n` is null where there is none ('–'). */
export type Figure = { n: number | null; text: string }
export type Tone = 'pos' | 'neg' | 'warn' | 'accent' | 'neutral'
/** A run of a sentence; one that names a player or a team opens his or its tray. */
export type Part = { text: string; player: string | null; team: string | null }
/** One line of a case for something. */
export type ReasonLine = { tone: Tone; label: string | null; text: string }

export type PlayerRef = {
  id: string
  name: string
  /** Surname, for a tight row. */
  short: string
  pos: string
  /** NFL team, or null off every roster. */
  nfl: string | null
  /** ESPN's id for him, for their headshot; null for a player they have none for. */
  espnId: string | null
  /** "Q", "OUT", "IR". */
  injury: string | null
  /** The designation rules him out. */
  out: boolean
  /** A team defense: "it", not "he". */
  unit: boolean
}
export type TeamRef = { id: string; name: string; owner: string; avatar: string | null; mine: boolean }

/** A score or a projection: which of the two it is, and how it is drawn. Banked: over, with more still to come. */
export type ScoreKind = 'proj' | 'live' | 'final' | 'banked'
export type Score = { kind: ScoreKind; value: Figure }

/** What the reveal still holds back: which week, and when it drops. Rankings, and the playoff odds beside them, are absent while this is there. */
export type Hold = { week: number; at: number; drops: string; in: string | null }

/** A projection as ours, and Sleeper's beside it. */
export type Projection = { ours: Figure; sleeper: Figure }

// ---------- Week ----------

export type WeekPhase = 'reveal' | 'before' | 'live' | 'settled' | 'offseason'

export type SideScore = {
  team: TeamRef
  record: string
  score: Score
  /** Where it is heading: the projected final. */
  expect: Figure
  win: Figure
  /** Starters by where their games stand. */
  final: number
  playing: number
  left: number
}
export type MatchupRow = {
  a: SideScore
  b: SideScore
  started: boolean
  over: boolean
  close: boolean
  /** "Semifinals" in the playoffs. */
  round: string | null
}
export type NextGame = { week: number; opponent: TeamRef; win: Figure }
export type MoveLine = {
  key: string
  kind: 'start' | 'fill' | 'cover' | 'bye' | 'add' | 'role' | 'news'
  week: number | null
  /** "Add Devin Singletary", and "Cam Skattebo is out". */
  title: string
  why: string | null
  /** Both as one line: "Cam Skattebo is out. Add Devin Singletary". */
  brief: string
  /** What it is worth, and what that counts: "pts", "pts/wk", "touches". Null for news. */
  worth: Figure | null
  worthOf: string | null
  tone: Tone
  /** Who goes in and who comes out, for the swap or claim it opens. */
  in: PlayerRef | null
  out: PlayerRef | null
  /** Before kickoff this week (2), before next week (1), or upkeep (0). */
  urgency: number
}
export type InjuryLine = { player: PlayerRef; status: string; play: Figure; starting: boolean }
export type GameRow = {
  key: string
  away: string
  home: string
  /** Eastern date, YYYY-MM-DD, and "Sun, Nov 29". */
  date: string | null
  day: string
  state: 'pre' | 'live' | 'final'
  clock: string | null
  awayScore: number | null
  homeScore: number | null
  /** Your starters in it, and your opponent's. */
  mine: PlayerRef[]
  theirs: PlayerRef[]
  /** Win odds it moves in your matchup. */
  swing: Figure
}
export type PlayingNow = { player: PlayerRef; slot: string; side: 'mine' | 'theirs'; score: Score; expect: Figure; game: string; clock: string | null; line: string | null }
export type RevealCard = {
  /** The latest week that has dropped, its card's headline facts, and whether you have seen it. */
  week: number | null
  seen: boolean
  opensItself: boolean
  stale: boolean
  hold: Hold | null
}
export type LastResult = { week: number; result: 'W' | 'L' | 'T' | null; mine: Figure; theirs: Figure; opponent: TeamRef | null }
/** One of the weeks already played, as it went for you. Null with no matchup of yours in it. */
export type PastResult = { week: number; result: 'W' | 'L' | 'T' | null; mine: Figure; theirs: Figure; opponent: TeamRef | null }
export type Stake = { win: Figure; loss: Figure; now: Figure; label: string }
export type PlayoffHead = {
  heading: string
  sub: string
  round: string | null
  opponent: TeamRef | null
  /** Yours to beat them this week. */
  win: Figure
  title: Figure
  /** One line where there is no game of yours to show. */
  where: string | null
}
export type ChampionHead = { champion: TeamRef | null; runnerUp: TeamRef | null; places: { place: string; team: TeamRef }[] }
export type WeekSlice = {
  league: string
  season: string
  week: number
  phase: WeekPhase
  matchup: MatchupRow | null
  /** "Nabers and Mahomes decide it". */
  decidedBy: string | null
  /** What a win or a loss does to your playoff odds; null until the season has been played out, and out of season. */
  stakes: Stake | null
  /** Your next games past this week's, three at most. */
  next: NextGame[]
  last: LastResult | null
  /** The weeks already played, first to last. */
  past: PastResult[]
  reveal: RevealCard
  moves: MoveLine[]
  injuries: InjuryLine[]
  playing: PlayingNow[]
  others: MatchupRow[]
  games: GameRow[]
  playoffs: PlayoffHead | null
  champion: ChampionHead | null
  /** Keep asking for scores, or wake at this time to. */
  poll: boolean
  wake: number | null
  warnings: string[]
}

export type SlotSide = {
  player: PlayerRef | null
  score: Score
  /** His projection, where `score` is not it. */
  proj: Projection
  game: string | null
  day: string | null
  clock: string | null
  /** "18/27, 245 yd, 2 TD". */
  line: string | null
}
/** A week already played. `starters` are yours, in their slots' order. */
export type PastWeekSlice = PastResult & { matchup: MatchupRow | null; starters: SlotSide[]; others: MatchupRow[] }
export type SlotPair = { slot: string; a: SlotSide | null; b: SlotSide | null; edge: Figure }
export type Decider = { player: PlayerRef; team: TeamRef; swing: Figure; game: string | null }
export type WeakSpot = { slot: string; player: PlayerRef | null; text: string }
export type MatchupSlice = {
  week: number
  matchup: MatchupRow
  decidedBy: string | null
  stakesA: Stake | null
  stakesB: Stake | null
  pairs: SlotPair[]
  benchA: SlotSide[]
  benchB: SlotSide[]
  deciders: Decider[]
  /** Where each side is thin; empty for yours. */
  thinA: WeakSpot[]
  thinB: WeakSpot[]
  /** When each side's starters play. */
  days: { day: string; a: number; b: number }[]
}

export type GameSlice = {
  game: GameRow
  networks: string[]
  /** Points each team is expected to score, and by whom: the betting lines or the projections. */
  awayTotal: Figure
  homeTotal: Figure
  totalFrom: 'market' | 'projection' | null
  /** Every league starter in it, biggest swing first. */
  players: { player: PlayerRef; team: TeamRef | null; score: Score; low: Figure; high: Figure; swing: Figure; line: string | null }[]
}

/** A place on the field, as the team that scored sees it. */
export type FieldSpot = {
  /** Yards from the scoring team's own goal line, 0 to 100; past 100 is the end zone it scored in. */
  x: number
  /** Across the field from that team's left, 0 to 1. */
  y: number
}
export type ScoringPlay = {
  /** ESPN's id for the play, and a count after it where one play is here more than once: your passer, their catcher. */
  key: string
  side: 'mine' | 'theirs'
  /** A touchdown, a field goal, a gain of 20 yards or more, a ball a defense took away, or a safety. */
  kind: 'td' | 'fg' | 'big' | 'takeaway' | 'safety'
  /** That side's starters in it, most points first. */
  who: { player: PlayerRef; points: Figure }[]
  /** What it was worth to that side. */
  points: Figure
  /** "40-yd TD catch". */
  what: string
  /** The scorer's team, and the score after the play with his team first. */
  game: { key: string; team: string; score: string }
  /** "Q2 11:27". */
  clock: string
  at: number | null
  /** Where the ball was snapped, or kicked from, and where the play ended: a touchdown ends past 100. */
  from: FieldSpot
  to: FieldSpot
}
/** `points` is what its plays here add up to; `scores` are touchdowns, field goals and safeties, and `big` the rest. */
export type PlaysSide = { team: TeamRef; points: Figure; scores: number; big: number }
export type PlaysSlice = {
  week: number
  /** Null when you have no matchup this week. */
  mine: PlaysSide | null
  theirs: PlaysSide | null
  /** Newest first. */
  plays: ScoringPlay[]
  /** Games with starters that have begun, and whose plays aren't read yet or couldn't be. */
  waiting: number
}

// ---------- Team ----------

export type LineupRow = {
  index: number
  slot: string
  player: PlayerRef | null
  score: Score
  proj: Projection
  game: string | null
  /** Better off the lineup: who takes his slot, and what it gains. */
  swap: { player: PlayerRef; gain: Figure } | null
  /** Has to sit for the best lineup, with no one player taking his slot. */
  sit: boolean
  /** "Thin for a flex": his slot against the league's over the weeks ahead. */
  slotRank: number | null
  slotPts: Figure
  slotAvg: Figure
  /** Who else could start here, best first, to weigh against him. Empty once his game has started. */
  against: PlayerRef[]
}
export type BenchRow = { player: PlayerRef; score: Score; proj: Projection; game: string | null }
export type LineupSlice = {
  week: number
  current: Figure
  best: Figure
  gain: Figure
  changes: number
  rows: LineupRow[]
  bench: BenchRow[]
  /** A start the projections barely separate. */
  closest: { start: PlayerRef; bench: PlayerRef; gap: Figure } | null
  /** Your best lineup a week against the league's. */
  rank: number | null
  teams: number
  lineup: Figure
  leagueAvg: Figure
  drag: Figure
  hole: string | null
}

export type StartSitPlayer = {
  player: PlayerRef
  /** Ours for the week, chances of missing it counted, with your read. */
  exp: Figure
  model: Figure
  sleeper: Figure
  /** Your read, "+10%"; null with none. */
  read: Figure | null
  floor: Figure
  median: Figure
  ceiling: Figure
  boom: Figure
  bust: Figure
  play: Figure
  game: string
  day: string | null
  matchup: ReasonLine | null
  teamTotal: Figure
  own: string
  recent: { week: number; pts: Figure; proj: Figure }[]
}
export type StartSitOption = { key: string; players: PlayerRef[]; exp: Figure; top: Figure; win: Figure; slot: string | null; pushes: PlayerRef[]; lineup: Figure }
export type StartSitSlice = {
  week: number
  mode: 'players' | 'combos'
  /** Why these can't be compared. */
  problem: string | null
  strength: 'toss-up' | 'lean' | 'start' | 'easy' | null
  pick: string | null
  headline: string
  beats: Figure
  points: Figure
  odds: Figure
  why: string | null
  tip: string | null
  options: StartSitOption[]
  players: StartSitPlayer[]
  reasons: ReasonLine[]
  /** What would push it to each option. */
  scenarios: { toward: string; text: string }[]
}

export type Bid = { bid: Figure; low: number; high: number; tier: 'priority' | 'solid' | 'depth' | 'stream'; note: string | null; reasons: ReasonLine[] }
export type WaiverMove = {
  key: string
  kind: 'add' | 'stream' | 'stash' | 'handcuff'
  player: PlayerRef
  /** Points a week, or this week's for a stream. */
  gain: Figure
  gainOf: string
  drop: PlayerRef | null
  bid: Bid | null
  text: string
  tone: Tone
  alts: PlayerRef[]
}
export type WaiversSlice = {
  /** What you have to spend; null in a league with no FAAB. */
  faab: { left: Figure; richer: number; richest: Figure } | null
  /** Your best add is worth too little to spend on. */
  hold: boolean
  note: { title: string; body: string } | null
  moves: WaiverMove[]
}
export type FreeAgentRow = { player: PlayerRef; standing: string; week: Figure; value: Figure; trend: Figure; gain: Figure; bid: Figure }
export type FreeAgentsSlice = { sort: 'week' | 'value' | 'trend' | 'gain'; pos: string; positions: string[]; total: number; rows: FreeAgentRow[] }
export type StreamLine = { player: PlayerRef; proj: Figure; boom: Figure; vsMine: Figure; game: string; matchup: 'easy' | 'avg' | 'tough' | null; ahead: { week: number; opp: string; proj: Figure }[]; reasons: ReasonLine[]; pick: 'week' | 'upside' | 'hold' | null }
export type StreamersSlice = { pos: string; positions: string[]; week: number; weeks: number[]; /** Why there is nothing to list. */ problem: string | null; mine: { player: PlayerRef; proj: Figure } | null; rows: StreamLine[] }
export type WaiverSlice = {
  player: PlayerRef
  standing: string
  gain: Figure
  /** The starting slot he would take. */
  slot: string | null
  drop: PlayerRef | null
  /** Others you could drop instead, first to go first. */
  drops: PlayerRef[]
  bid: Bid | null
  left: Figure
  adds: Figure
  rivals: number
  reasons: ReasonLine[]
  /** What to do about him, when he is one of the moves in WaiversSlice. */
  move: WaiverMove | null
}

export type NewsLine = { headline: string; text: string; source: string; at: number }
export type RosterLine = {
  player: PlayerRef
  slot: string
  starting: boolean
  week: Projection
  /** Points a week over the weeks ahead, and over a free agent. */
  perWeek: Figure
  value: Figure
  posRank: string | null
  /** Points in each week so far, for the line beside his name. */
  trend: (number | null)[]
  bye: number | null
  play: Figure
  risk: 'low' | 'some' | null
  note: ReasonLine | null
  /** Your read on him; null with none. */
  read: Figure | null
  news: NewsLine | null
  /** Flagged with news in the last day. */
  fresh: boolean
}
export type RosterSlice = { rows: RosterLine[]; strengths: Fact[]; weaknesses: Fact[]; summary: string | null }

// ---------- Trades ----------

export type OddsRead = { index: number; label: string; tone: Tone; meter: number }
export type Grade = 'yes' | 'maybe' | 'no'
export type GradeWhy = 'untouchable' | 'lopsided' | 'dormant' | 'fit'
export type DealPlayer = { player: PlayerRef; from: string; to: string; perWeek: Figure; note: ReasonLine | null }
export type TradeCard = {
  /** The deal, however it is found again: `trade` and `grade` take it. */
  key: string
  partner: TeamRef
  give: DealPlayer[]
  get: DealPlayer[]
  /** FAAB that would even it. */
  faab: Figure | null
  gain: Figure
  theirGain: Figure
  better: string
  odds: OddsRead
  graded: Grade | null
  ruledOut: boolean
  reasons: ReasonLine[]
}
export type TradeIdeasSlice = {
  /** The trade search: not going (never asked for, or stopped short: the cards are what it had), going, or done. */
  search: 'none' | 'running' | 'done'
  sort: 'mine' | 'likely' | 'balanced'
  total: number
  /** No more trades this season, and the last week for one. */
  closed: boolean
  deadline: number | null
  shapes: { key: string; label: string; count: number }[]
  partners: { team: TeamRef; count: number }[]
  /** One card per set of players from a team; other ways to pay for it are its versions. */
  cards: { key: string; tag: string | null; versions: TradeCard[] }[]
  /** What your grades changed, in a sentence. */
  lessons: string | null
}
export type TargetRow = { player: PlayerRef; team: TeamRef | null; add: Figure; ownerCost: Figure; surplus: Figure; value: Figure; slot: string | null; form: ReasonLine | null }
export type NeedRow = { team: TeamRef; lineup: Figure; holes: { pos: string; pts: Figure; big: boolean }[]; strong: string | null; supply: PlayerRef | null }
export type TargetsSlice = { positions: string[]; topNeed: number; rows: TargetRow[]; needs: NeedRow[]; news: { player: PlayerRef; team: TeamRef | null; notes: ReasonLine[] }[] }

/** One suggested trade, or one put together by hand with one team. */
export type TradeArg = { partner: string; give: string[]; get: string[] }
export type DealArg = { teams: string[]; moves: { player: string; from: string; to: string }[]; faab: { from: string; to: string; dollars: number }[] }
export type DealSideRow = {
  team: TeamRef
  sends: DealPlayer[]
  gets: DealPlayer[]
  /** FAAB in, in dollars; negative out. */
  faab: number
  net: Figure
  lineup: Figure
  better: string
  value: Figure
  cuts: PlayerRef[]
  problems: string[]
  weeks: { week: number; delta: Figure }[]
  odds: OddsRead | null
  reasons: ReasonLine[]
}
export type LeverageRow = { mine: Figure; mineTitle: Figure; theirs: Figure; theirsTitle: Figure }
export type DealSlice = {
  deal: DealArg
  key: string
  /** "2 for 1 with Team X, +3.1 pts/wk", for the accessory, and the same in the pieces a screen sets apart. */
  summary: string
  summaryParts: string[]
  active: boolean
  valid: boolean
  /** Nothing to price against: no weeks left. */
  unpriced: boolean
  /** "Better for you", and a caution where the call is close. */
  word: string
  caution: string | null
  net: Figure
  /** Your gain with your own reads counted; null while they leave it alone. */
  yours: Figure | null
  odds: OddsRead | null
  sides: DealSideRow[]
  /** The deal's effect on playoff odds; null until its job has run, or with none to work out. */
  leverage: LeverageRow | null
  leverageState: 'none' | 'wanted' | 'done'
  graded: Grade | null
  why: GradeWhy | null
  /** Whom they won't move, where that is why. */
  whyPlayer: string | null
  /** Reasons that go with "no way", as the web words them. */
  whys: { key: GradeWhy; label: string; player: string | null }[]
}
export type DealRosterSlice = { team: TeamRef; faab: Figure; rows: { player: PlayerRef; inDeal: boolean; slot: string; week: Figure; perWeek: Figure; value: Figure; toYou: Figure }[] }
export type CompareSlice = {
  verdict: string
  /** Points a week the best of them adds, which the verdict leaves out; null where it says nothing adds any. */
  gain: Figure | null
  columns: {
    letter: string
    deal: DealArg
    partners: TeamRef[]
    /** Who you send and who you get. */
    sends: PlayerRef[]
    gets: PlayerRef[]
    /** Out of date: a player has moved, or the money is gone. */
    out: boolean
    lineup: Figure
    yours: Figure | null
    weeks: string
    playoffs: Figure
    ask: Figure
    experts: Figure
    odds: OddsRead | null
    starters: { kind: 'in' | 'out' | 'bench' | 'filled' | 'hole'; slot: string; player: PlayerRef | null }[]
    flags: ReasonLine[]
    /** Which rows this one leads. */
    best: ('lineup' | 'yours' | 'weeks' | 'playoffs' | 'ask' | 'consensus' | 'odds')[]
  }[]
}

/** The deal in a shared link; null with why when it can't be opened, and a note with who was left out of it. */
export type OpenTradeSlice = { deal: DealArg | null; note: string | null }

/** A trade as whoever it is sent to sees it (src/engine/tradeShare): only what the deal does for them, or for everyone. */
export type ShareTradeSlice = {
  /** Whom it is pitched to; null for the whole league. */
  to: TeamRef | null
  /** Whom it could be. */
  partners: TeamRef[]
  /** "Trade idea for Team X from Team Y", and the trade in a line. */
  title: string
  text: string
  league: string
  week: number
  /** The sender's team, when they sign it. */
  from: string | null
  note: string | null
  sides: { head: string; avatar: string | null; focus: boolean; faab: number; players: { player: PlayerRef; perWeek: Figure; tag: string | null; from: string | null }[] }[]
  stats: { label: string; value: string; unit: string | null; sub: string | null; tone: Tone }[]
  /** Their lineup's change, week by week. */
  weeks: { week: number; delta: Figure }[]
  /** Opens the whole trade on the web; null when it won't go in a link. */
  link: string | null
}

// ---------- League ----------

export type PowerLine = {
  rank: number
  team: TeamRef
  record: string
  /** Chance to beat an average team in a week, 0 to 100. */
  score: Figure
  margin: Figure
  move: number | null
  parts: { key: 'allPlay' | 'points' | 'recent' | 'roster' | 'efficiency'; label: string; value: number; share: number }[]
  rating: Figure
  lineup: Figure
  gap: Figure
  elo: Figure
  wins: Figure
  playoffs: Figure
  title: Figure
  status: string | null
}
/** `hold` with no rows until the week in it has dropped. */
export type PowerSlice = { hold: Hold | null; week: number | null; byForecast: string[]; byElo: string[]; rows: PowerLine[] }
export type StandingLine = {
  seed: number
  team: TeamRef
  record: string
  pf: Figure
  pa: Figure
  allPlay: string
  earned: Figure
  luck: Figure
  streak: string
  last5: ('W' | 'L' | 'T')[]
  playoffs: Figure
  status: string | null
  /** Power rank; null while it is held. */
  power: number | null
  schedule: Figure
}
export type StandingsSlice = { hold: Hold | null; cut: number; divisions: boolean; rows: StandingLine[] }

export type RaceLine = {
  team: TeamRef
  record: string
  clinch: 'in' | 'out' | null
  wins: Figure
  playoffs: Figure
  bye: Figure
  final: Figure
  title: Figure
  /** Odds of each seed, first seed first. */
  seeds: number[]
  topSeed: number | null
  status: string | null
}
export type RaceSlice = {
  phase: 'regular' | 'preview' | 'playoffs' | 'done'
  set: boolean
  weeksLeft: number
  spots: number
  favorite: TeamRef | null
  bubble: TeamRef | null
  head: PlayoffHead | null
  rows: RaceLine[]
  /** Everyone's odds through the rounds, once the bracket is set or the season has been played out. */
  rounds: { key: string; label: string; odds: { team: string; p: Figure }[] }[]
  /** The other bracket, by name, and its odds of finishing last or winning it. */
  bowl: { name: string; rows: { team: TeamRef; p: Figure }[] } | null
}
export type WhatIfGame = { key: string; week: number; a: TeamRef; b: TeamRef; pA: Figure; pB: Figure; pick: string | null; mine: boolean; /** How far it moves your odds, and your odds if each side wins; null until worked out. */ swing: Figure | null; ifA: Figure | null; ifB: Figure | null }
export type WhatIfSlice = {
  luck: 'calm' | 'normal' | 'chaos'
  picks: { key: string; winner: string }[]
  games: WhatIfGame[]
  /** The games that matter most to you, by key. */
  top: string[]
  before: RaceLine[]
  /** The race under these picks; null until its job has run. */
  after: RaceLine[] | null
}
export type PathsSlice = {
  team: TeamRef
  odds: Figure
  seed: Figure
  /** Wins that put you in whatever else happens; null when none does or it isn't known. */
  clinchWins: number | null
  clinchExact: boolean
  rows: { wins: number; losses: number; beat: TeamRef[]; lostTo: TeamRef[]; playoffs: Figure; chance: Figure; seed: number | null; picks: { key: string; winner: string }[]; need: { week: number; winner: TeamRef; loser: TeamRef; odds: Figure } | null }[]
  rounds: { name: string; reach: Figure; win: Figure; bye: boolean; opponent: TeamRef | null; share: Figure }[]
}
export type BracketSide = { team: TeamRef | null; seed: number | null; source: string | null; points: Figure; win: Figure; /** Who it most likely is while undecided. */ likely: TeamRef | null }
export type BracketGame = { /** "winners:3". */ id: string; label: string; state: 'pending' | 'upcoming' | 'live' | 'final'; week: number | null; a: BracketSide; b: BracketSide; winner: string | null; upset: boolean; path: boolean }
export type BracketDraw = { name: string; who: string | null; rounds: { name: string; weeks: number[]; games: BracketGame[]; byes: TeamRef[] }[]; champion: TeamRef | null }
export type BracketSlice = { projected: boolean; round: number; winners: BracketDraw | null; losers: BracketDraw | null; places: { place: string; team: TeamRef }[] }
export type RoundRecapSlice = { name: string; weeks: number[]; done: boolean; games: BracketGame[]; title: { team: TeamRef; now: Figure; was: Figure | null }[]; champion: TeamRef | null }

export type RevealTeam = {
  team: TeamRef
  rank: number
  before: number
  move: number
  record: string
  result: 'W' | 'L' | 'T' | null
  score: Figure
  scoreBefore: Figure
  points: Figure
  oppPoints: Figure
  opponent: TeamRef | null
  weekRank: number
  expected: Figure
  win: Figure
  accuracy: Figure
  bench: Figure
  reasons: { tone: Tone; parts: Part[] }[]
  miss: { sat: PlayerRef; started: PlayerRef; satPts: Figure; startedPts: Figure; decisive: boolean } | null
  /** Playoff odds before and after the week; null until their job has run. */
  oddsBefore: Figure | null
  oddsAfter: Figure | null
  /** What the ranking weighed: each part in use, in standard deviations from the league's average. */
  parts: PowerLine['parts']
}
export type RevealSlice = {
  /** Null, with a note of why, when the week asked for can't be shown. */
  week: number | null
  note: string | null
  hold: Hold | null
  seen: boolean
  league: string
  /** Where the week opens on the web. */
  link: string | null
  /** The new ranking, first place first. */
  teams: RevealTeam[]
  /** The ranking before it, as team ids. */
  from: string[]
  oddsState: 'none' | 'wanted' | 'done'
  games: { a: TeamRef; b: TeamRef; pa: Figure; pb: Figure; winner: string | null; margin: Figure; pWinner: Figure }[]
  awards: { key: string; label: string; value: Figure; unit: string | null; team: TeamRef | null; player: PlayerRef | null; note: string | null }[]
  stars: { pos: string; player: PlayerRef; pts: Figure; team: TeamRef; started: boolean }[]
  leagueAvg: Figure
}

export type Fact = { key: string; label: string; value: Figure; unit: 'pts/wk' | 'wins' | 'rank'; detail: string; good: boolean; players: string[] }
export type TeamSlice = {
  team: TeamRef
  record: string
  seed: number | null
  hold: Hold | null
  /** Null while the reveal holds it. */
  powerRank: number | null
  power: Figure
  teams: number
  ppg: Figure
  allPlay: string
  luck: Figure
  streak: string
  efficiency: Figure
  lineup: Figure
  playoffs: Figure
  title: Figure
  status: string | null
  faab: Figure
  moves: number
  trades: number
  dormant: boolean
  next: NextGame | null
  summary: string | null
  strengths: Fact[]
  weaknesses: Fact[]
  roster: { player: PlayerRef; slot: string; starting: boolean; /** This week: a projection until his game is on. */ score: Score; perWeek: Figure; value: Figure; posRank: string | null; named: boolean }[]
  weeks: { week: number; result: 'W' | 'L' | 'T' | null; pts: Figure; expected: Figure; opponent: TeamRef | null; oppPts: Figure }[]
  ahead: { week: number; opponent: TeamRef | null; expected: Figure; win: Figure }[]
}

// ---------- Players ----------

export type PlayerRow = { rank: number; player: PlayerRef; standing: string; own: 'mine' | 'team' | 'waivers' | 'fa'; posRank: string | null; value: Figure; perWeek: Figure; week: Figure; war: Figure; ppg: Figure; games: number; toYou: Figure; adds: Figure }
export type PlayersSlice = { basis: 'ahead' | 'todate'; pos: string; own: 'all' | 'available' | 'rostered' | 'mine'; positions: string[]; total: number; rows: PlayerRow[] }
export type SearchSlice = {
  query: string
  players: { player: PlayerRef; standing: string; value: Figure }[]
  teams: { team: TeamRef; record: string }[]
  /** Screens by the web's address for them ("teams/standings"), for the app to map. */
  pages: { page: string; label: string; section: string }[]
}
export type PlayerSlice = {
  player: PlayerRef
  meta: string
  age: number | null
  standing: string
  own: 'mine' | 'team' | 'waivers' | 'fa'
  owner: TeamRef | null
  week: number
  score: Score | null
  /** Where a game under way is heading. */
  heading: Figure | null
  proj: Projection
  game: string | null
  day: string | null
  clock: string | null
  /** His box score by part, and what each was worth. The last can be `Other`, without words. */
  line: { label: string; text: string; pts: Figure }[]
  status: string | null
  play: Figure
  /** One line on him: his first note, or what his numbers say. */
  read: ReasonLine | null
  notes: ReasonLine[]
  weeks: { week: number; actual: number | null; projected: number | null; label: string | null }[]
  value: Figure
  posRank: string | null
  expertRank: string | null
  perWeek: Figure
  toYou: Figure
  ppg: Figure
  usage: { snaps: Figure; recentSnaps: Figure; touches: Figure; lastTouches: Figure } | null
  schedule: { week: number; opp: string | null; playoff: boolean }[]
  market: { week: number; pts: Figure; props: { label: string; line: string; over: string; mean: string }[] } | null
  /** Your read: the seven stops, where it stands, and the projection with it. */
  yours: { stops: { pct: number; label: string }[]; pct: number; scope: 'week' | 'season'; week: number; proj: Figure } | null
  /** What to do about him. */
  action: 'start' | 'claim' | 'keep' | 'trade' | null
  actionLabel: string | null
  news: NewsLine[]
  newsAt: number | null
}

// ---------- Settings and outside the app ----------

export type SettingsSlice = {
  provider: 'sleeper' | 'espn'
  user: string
  league: string
  leagueId: string
  season: string
  team: TeamRef | null
  leagues: { id: string; name: string; season: string; current: boolean }[]
  seasons: string[]
  horizon: 'next6' | 'regular' | 'playoffs'
  horizons: { key: 'next6' | 'regular' | 'playoffs'; label: string }[]
  playoffWeight: number
  weeksAhead: number[]
  scoring: string
  warnings: string[]
  reads: { player: PlayerRef; read: Figure; scope: 'week' | 'season'; week: number }[]
  grades: number
}
export type WidgetSlice = {
  league: string
  week: number
  /** When these numbers were worked out. */
  at: number
  matchup: MatchupRow | null
  /** Starters who can't score: out, on a bye, or an empty slot. */
  emptyStarters: string[]
  /** The week's first kickoff, and the next reveal: when to warn and when to say it is in. */
  kickoff: number | null
  reveal: Hold | null
}

// ---------- Loading, jobs ----------

export type LoadArg = {
  provider: 'sleeper' | 'espn'
  /** Sleeper's username; ESPN leaves it null. */
  username: string | null
  leagueId: string | null
  /** ESPN: your team's number. */
  teamId: string | null
  season: string | null
  horizon: 'next6' | 'regular' | 'playoffs' | null
  playoffWeight: number | null
}
export type LoadedSlice = { leagueId: string; league: string; season: string; week: number; teams: TeamName[]; /** Which roster is yours; null when it can't be told. */ me: string | null; warnings: string[]; /** When it was read: now, or when the oldest of its own copies was. */ at: number; /** Its build came with it from the last visit, so `build` has nothing to work out. */ saved: boolean }
/** An ESPN league found by its number. `renews`: these are last season's teams, until it renews for this one. */
/** One season of the thousands, played out from here (src/engine/playoffSim). */
export type PlayedSeasonSlice = {
  champion: TeamRef | null
  mine: { record: string; seed: number; in: boolean } | null
  stories: { kind: 'title' | 'upset' | 'escape' | 'bubble' | 'thriller' | 'rout' | 'streak' | 'slump' | 'you'; when: string; a: TeamRef; b: TeamRef | null; parts: Part[] }[]
  standings: { team: TeamRef; seed: number; record: string; in: boolean }[]
}
/** What the model does, in order, with its own figures for this league. */
export type MethodSlice = { steps: { title: string; text: string; figure: string | null }[]; trust: string[] }

/** One side of a title game: `team` is the same manager's this season, null when they have left. */
export type Finalist = { name: string; avatar: string | null; seed: number | null; points: Figure; team: TeamRef | null }
/** Every champion there is a record of, newest first. `won` is how many of them are this manager's. */
export type ChampionsSlice = { titles: { season: string; champion: Finalist; runnerUp: Finalist | null; won: number }[]; seeds: { seed: number; won: number; lost: number }[]; /** "2025 didn’t load"; null when every season did. */ missed: string | null }
export type EspnFound = { id: string; league: string; season: string; renews: string | null; teams: (TeamName & { logo: string | null })[] }
export type TeamName = { id: string; name: string; owner: string }
/** After a refresh: nothing moved, some figures did (ask again), or the model has to be built again (`build`). */
export type RefreshSlice = { change: 'none' | 'figures' | 'model'; /** When the oldest of the league's own that couldn't be read this time was last read; null when all of it was. */ unread: number | null; /** How old the league now is: when the oldest of its rosters, and this week's games and moves, was read. Null when nothing was. */ at: number | null }
export type LiveArg = { /** The league and week they were asked for (LoadedSlice's). */ league: string; week: number; /** ESPN's scoreboard, Sleeper's schedule, its week of stats, and the league's matchups; null for one that failed. */ board: unknown; schedule: unknown; stats: unknown; matchups: unknown; at: number }
/** Whether to keep asking for scores; else when to ask `poll` again: a kickoff window opening, or the week settling. */
export type PollSlice = { poll: boolean; wake: number | null; settled: boolean; /** Where a round of replies is read from; null out of season. */ from: LiveFrom | null }
/**
 * The league and week to say they are for, and each reply's address. Until the week's first game day only the scoreboard has
 * anything to say, so the others are null, and an ESPN league's matchups always are. `every` is how long between rounds, and
 * `gap` the least there may be, in milliseconds.
 */
export type LiveFrom = { league: string; week: number; board: string; schedule: string | null; stats: string | null; matchups: string | null; every: number; gap: number }
export type JobKind = 'season' | 'trades' | 'whatIf' | 'levers' | 'paths' | 'leverage' | 'revealOdds'
/** Where a job stands. `changed`: there is more to show than at the last step, so ask its screens again. */
export type JobSlice = { id: string; state: 'running' | 'done' | 'cancelled' | 'failed'; changed: boolean; screens: string[]; error: string | null }
