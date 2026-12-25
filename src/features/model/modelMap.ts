import type { Sub } from './modelTabs'

// The Wiring tab's map: what each part takes in, and nothing it does not. An arrow means the code of the second reads the
// first, or what is read off it; one is left out only where the same numbers already come through another box.

/** The map's columns, left to right; `col` below counts them. Boxes are ordered within each for the fewest crossings. */
export const COLS = ['sources', 'adjust', 'core', 'models', 'outputs']

/** `tab`: the Model tab a click opens. The numbers under each label are SystemTab's (ModelSystem). */
export const NODES = [
  { id: 'results', col: 0, label: 'League results', note: 'Matchups, lineups and player points for every completed week.' },
  { id: 'proj', col: 0, label: 'Sleeper projections', note: 'Weekly, league-scored. Already price opponents and announced absences.' },
  { id: 'schedule', col: 0, label: 'NFL schedule', note: 'Byes and opponents.' },
  { id: 'history', col: 0, label: 'Injury history', tab: 'availability', note: 'Games played over the last two seasons.' },
  { id: 'lines', col: 0, label: 'Prop lines', note: 'Sleeper’s prop board, de-vigged and read as expected stats; blended into the coming week’s projection for the players it prices.' },
  { id: 'draft', col: 0, label: 'Draft board', note: 'Where each player went. Counts less as the season goes on.' },
  { id: 'live', col: 0, label: 'Live scores', note: 'Sleeper’s points and ESPN’s clocks, read every minute while games are on.' },
  { id: 'ecr', col: 0, label: 'FantasyPros ECR', tab: 'data', note: 'Expert consensus via the DynastyProcess mirror.' },
  { id: 'last', col: 0, label: 'Last season', note: 'The same league a year ago: its results, trades and winning bids.' },
  { id: 'tx', col: 0, label: 'Transactions', tab: 'behavior', note: 'Waivers, pickups, drops and trades this season.' },
  { id: 'projected', col: 1, label: 'Corrected projection', note: 'Sleeper’s number moved toward what his team is expected to score and where experts rank him; in later weeks, by age and rest-of-season rank.' },
  { id: 'avail', col: 1, label: 'Availability + roles', tab: 'availability', note: 'P(play) per week, off his record and the injury report; absent players’ work moves to teammates.' },
  { id: 'war', col: 2, label: 'WAR (to date)', tab: 'value', note: 'Points above replacement converted to wins.' },
  { id: 'horizon', col: 2, label: 'Horizon', tab: 'value', note: 'Expected points per player per week ahead.' },
  { id: 'lineup', col: 2, label: 'Lineup solver', note: 'Optimal lineup solved per week, waiver floor in empty slots.' },
  { id: 'market', col: 2, label: 'Market value', tab: 'value', note: 'Points per week above positional replacement.' },
  { id: 'prices', col: 2, label: 'Trade price', note: 'Market value blended with expert rank and draft slot; stars dear, streamers cheap.' },
  { id: 'perceived', col: 2, label: 'Perceived value', tab: 'behavior', note: 'Consensus rank priced on the model’s own value curve.' },
  { id: 'composite', col: 3, label: 'Composite', tab: 'power', note: 'All-play, scoring, last three weeks, roster WAR, efficiency; results regressed by games played.' },
  { id: 'rating', col: 3, label: 'Forecast rating', tab: 'forecast', note: 'Projected best lineup + the manager’s lineup gap: points a week their starters fall short of it. Starters whose game has kicked off count as set.' },
  { id: 'elo', col: 3, label: 'Elo', tab: 'forecast', note: 'Results judged against both lineups, margin-aware, regressed between seasons; half of today’s lineup edge on top.' },
  { id: 'sim', col: 3, label: 'Season sim', tab: 'forecast', note: 'Week-by-week seasons from the standings, with a persistent team level, then the bracket.' },
  { id: 'momentum', col: 3, label: 'Momentum', tab: 'behavior', note: 'Players off a dud or a spike while their outlook holds, and managers on a run. Small nudges to trades.' },
  { id: 'trades', col: 3, label: 'Trade search', note: 'Beam search over packages, scored week by week. Deals no manager would take are left out.' },
  { id: 'behavior', col: 3, label: 'Behaviour read', tab: 'behavior', note: 'How active each manager is, and the trades they have made.' },
  { id: 'faab', col: 3, label: 'FAAB prices', note: 'What a waiver dollar buys here, from the league’s winning bids.' },
  { id: 'nudges', col: 3, label: 'Your reads', note: 'Your own read on a player. Yours alone: it counts in Start or sit and your side of a trade, and nothing in the model reads it.' },
  { id: 'grades', col: 3, label: 'Your trade grades', tab: 'behavior', note: 'What you said each manager would take. Yours alone: they move your yes-odds and nothing else.' },
  { id: 'power', col: 4, label: 'Power rankings', note: 'Choose Forecast, Composite or Elo.' },
  { id: 'startsit', col: 4, label: 'Start or sit', note: 'Simulated weeks for each option, inside your lineup, against this week’s opponent.' },
  { id: 'gameday', col: 4, label: 'Weekly win odds', note: 'Gameday: each starter’s projection, the spread around one that size, his points as they come in, and what a win is worth.' },
  { id: 'odds', col: 4, label: 'Playoff odds', tab: 'forecast', note: 'Playoffs, byes, finals, titles, seeds.' },
  { id: 'waivers', col: 4, label: 'Waivers + bids', note: 'What each free agent adds to your lineup, a bid for him, and the week’s streamers.' },
  { id: 'cards', col: 4, label: 'Trade cards', note: 'Every suggestion carries its playoff-odds change and yes-odds.' },
  { id: 'yes', col: 4, label: 'Yes-odds', tab: 'behavior', note: 'How likely they accept: their lineup gain, the price gap, who they are, momentum, FAAB and your grades.' },
] as const satisfies readonly { id: string; col: number; label: string; tab?: Sub; note: string }[]

export type NodeId = (typeof NODES)[number]['id']
/** A user's own ratings, dashed on the map: they count over the model's numbers for that user, and never in them. */
export const YOURS: ReadonlySet<NodeId> = new Set(['nudges', 'grades'])
type Edge = readonly [from: NodeId, to: NodeId]

/** What each part reads. */
const READS: Partial<Record<NodeId, readonly NodeId[]>> = {
  projected: ['proj', 'schedule', 'ecr'],
  avail: ['projected', 'lines', 'schedule', 'history', 'results'],
  horizon: ['avail'],
  market: ['horizon'],
  lineup: ['horizon', 'market'],
  prices: ['market', 'lineup', 'ecr', 'draft', 'tx'],
  perceived: ['market', 'ecr'],
  war: ['results'],
  rating: ['lineup', 'results', 'proj', 'schedule'],
  sim: ['rating', 'results'],
  elo: ['results', 'last', 'proj', 'lineup'],
  composite: ['results', 'war'],
  behavior: ['tx', 'last', 'results'],
  momentum: ['results', 'proj', 'horizon', 'sim'],
  faab: ['tx', 'last', 'market'],
  trades: ['lineup', 'prices', 'perceived', 'momentum'],
  yes: ['trades', 'perceived', 'behavior', 'momentum', 'faab', 'grades'],
  cards: ['trades', 'yes', 'sim', 'nudges'],
  gameday: ['projected', 'live', 'schedule', 'sim'],
  startsit: ['horizon', 'gameday', 'nudges'],
  power: ['rating', 'elo', 'composite'],
  waivers: ['lineup', 'market', 'faab', 'schedule', 'lines', 'results'],
}

/** Every arrow. The odds come from the season sim until the bracket is set, then from the bracket played out from here. */
export const mapEdges = (bracketSet: boolean): Edge[] => {
  const reads = { ...READS, odds: bracketSet ? (['rating', 'results', 'gameday'] as const) : (['sim'] as const) }
  return NODES.flatMap(({ id }) => (reads[id] ?? []).map((from) => [from, id] as const))
}
