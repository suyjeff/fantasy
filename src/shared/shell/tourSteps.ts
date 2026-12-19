import { MONKE } from './brand'
import type { DiagramKey } from './TourDiagrams'

// The tour's steps, apart from the tour itself (src/shared/shell/Tour, with its diagrams), which loads when it runs: the
// shell only needs their order.

export type TourStep = {
  key: DiagramKey
  title: string
  what: string
  can: string[]
  /** Replaces the `can` line at that index while grade sharing is on. */
  shared?: { at: number; text: string }
  /** The words once the league is in its playoffs. */
  playoffs?: { what: string; can: string[] }
}

/** What each page is for, in the order the sidebar lists them. */
export const TOUR: TourStep[] = [
  {
    key: 'welcome',
    title: 'Getting around',
    what: 'Each page covers one part of your league: your lineup, trades, waivers, matchups and odds.',
    can: ['Pick a page from the sidebar', 'Press {K} to jump to any page, player or team', 'Select a player for his full sheet'],
  },
  {
    key: 'dash',
    title: 'Dashboard',
    what: 'A board of widgets for the whole league.',
    can: ['Add, resize and rearrange widgets', 'Link widgets so a pick in one updates the rest'],
  },
  {
    key: 'slate',
    title: 'Gameday',
    what: 'Your matchup, every other matchup and the week’s NFL games, read for your league.',
    can: ['Follow your matchup slot by slot, live', 'See every matchup’s score and odds, the close ones first', 'Find the games that swing your win odds most'],
  },
  {
    key: 'trades',
    title: 'Trades',
    what: 'Deals that make both lineups better.',
    can: ['Browse suggested trades with the odds they say yes', 'Grade deals to teach it what is realistic', 'Build and price any trade'],
    shared: { at: 1, text: 'Grade deals; it learns from every manager’s grades in this league, anonymously' },
  },
  {
    key: 'me',
    title: 'My team',
    what: 'Your roster and lineup against the league.',
    can: ['Check this week’s best lineup', 'See what helps and hurts your team', 'Read the latest news on your players'],
  },
  {
    key: 'waivers',
    title: 'Waivers',
    what: 'Free agents worth a roster spot.',
    can: ['Get adds, drops and FAAB bids', 'Stream a position for this week', 'Compare every add in points per week'],
  },
  {
    key: 'startsit',
    title: 'Start or sit',
    what: 'Two to four players, or two pairs, for this week.',
    can: ['See each one’s floor, ceiling and odds', 'Get a straight call, or why it’s close', 'Ask Assistant GM for a short read'],
  },
  {
    key: 'teams',
    title: 'Teams',
    what: 'The Power Rank, the standings and every team’s page.',
    can: ['Rank teams three ways', 'Check the standings and who has the easier schedule', 'Open any team for its roster, results and holes'],
  },
  {
    key: 'playoffs',
    title: 'Playoffs',
    what: 'The playoff race, simulated.',
    can: ['See everyone’s playoff and title odds', 'Pick results and watch the odds move', 'Play out a season, bracket and all'],
    playoffs: { what: 'The bracket, live.', can: ['See this round’s games and who decides them', 'Follow everyone’s title odds round by round', 'Check the toilet bowl’s race for last'] },
  },
  {
    key: 'players',
    title: 'Players',
    what: 'Every player, valued for your league’s scoring.',
    can: ['Sort by value, projection or trend', 'Open a player to set your own read on him'],
  },
  {
    key: 'monke',
    title: MONKE.name,
    what: 'The model behind every number: how the numbers are made, and how well they have held up.',
    can: ['See how the pieces connect', 'Check its forecasts against real results'],
  },
  {
    key: 'model',
    title: 'Tuning',
    what: 'The model’s settings.',
    can: ['Change how players are valued', 'Weight the power rankings'],
  },
  {
    key: 'finish',
    title: 'You’re set',
    what: 'Press {K} anywhere to jump to a page, player or team.',
    can: ['Replay this tour from Settings or the command palette'],
  },
]
