// Finding a page, player, team or setting by name: the command palette's words and ranking, and the phone search's, so the
// same words find the same things.

import type { PlayerMap, TrimmedPlayer } from '@/data/types'
import { SECTIONS, type SectionKey } from '@/shared/shell/sections'
import { SETTINGS_TABS, type SettingsTab } from '@/shared/shell/settingsTabs'
import type { Analysis } from './analysis'

/** What a search ranks. The label is what shows; the rest helps find it. */
export type Findable = {
  group: 'Go to' | 'Players' | 'Teams' | 'Actions'
  label: string
  /** Extra words that should find it ("odds" finds Power Rank › Playoff odds). */
  keywords?: string
  /** Tie-break for equally good matches, higher first. */
  weight?: number
}

const TABS: Partial<Record<SectionKey, [string, string][]>> = {
  slate: [
    ['week', 'Your week'],
    ['matchups', 'Matchups'],
    ['games', 'Games'],
    ['managers', 'Every manager'],
  ],
  trades: [
    ['suggested', 'Suggested trades'],
    ['compare', 'Compare trades'],
    ['targets', 'Trade targets'],
    ['needs', 'League needs'],
    ['injuries', 'Injuries & roles'],
  ],
  me: [
    ['overview', 'Overview'],
    ['lineup', 'Lineup'],
    ['roster', 'Roster'],
  ],
  waivers: [
    ['moves', 'Recommended moves'],
    ['available', 'Free agents'],
    ['stream', 'Streamers'],
  ],
  teams: [
    ['rankings', 'Power Rank'],
    ['standings', 'Standings'],
    ['schedule', 'Schedule'],
  ],
  playoffs: [
    ['race', 'The race'],
    ['whatif', 'What if'],
    ['bracket', 'Bracket'],
    ['season', 'Simulate'],
    ['seeds', 'Every seed'],
    ['history', 'Champions'],
  ],
  startsit: [
    ['players', 'Head to head'],
    ['combos', 'Combos'],
  ],
  players: [
    ['ahead', 'Rest of season'],
    ['todate', 'Season to date'],
  ],
  monke: [
    ['overview', 'Overview'],
    ['system', 'Wiring'],
    ['forecast', 'Forecast'],
    ['behavior', 'Behaviour'],
    ['data', 'Data'],
  ],
  model: [
    ['value', 'Player value'],
    ['power', 'Composite weights'],
    ['availability', 'Availability'],
  ],
}

/** The Playoffs page once the bracket is set has only these tabs (src/features/playoffs/PlayoffsView). */
const PLAYOFFS_SET: [string, string][] = [
  ['bracket', 'Bracket'],
  ['history', 'Champions'],
]

/** Words that find a page by what used to be its own page, or by what it holds. */
const SECTION_WORDS: Partial<Record<SectionKey, string>> = {
  // Matchups, Power Rank, standings and schedule are tabs with entries of their own, which these would outrank.
  slate: 'nfl this week',
  teams: 'league table',
  playoffs: 'playoff odds race seeds bracket title toilet bowl champion',
  monke: 'monke model engine forecast',
  model: 'tuning settings weights formula',
  startsit: 'start sit bench who to start lineup decision compare players flex',
}
/** The same for a tab, where its label alone misses a common word for it. */
const TAB_WORDS: Record<string, string> = { 'playoffs/race': 'playoff odds', 'teams/rankings': 'rankings', 'slate/matchups': 'scoreboard' }
const SETTINGS_WORDS: Record<SettingsTab, string> = { account: 'user league season switch tour', appearance: 'theme colour color mode dark light density', forecast: 'horizon playoff weight pricing', data: 'sync reload synced start over reset clear', feedback: 'bug idea report contact message' }

/** A page's tabs, by address and name. */
const tabsOf = (key: SectionKey, bracketSet: boolean) => (key === 'playoffs' && bracketSet ? PLAYOFFS_SET : TABS[key]) ?? []

/** A page to find: its address ("playoffs/race"), its own name, and the page it is a tab of. */
export type PageItem = Findable & { page: string; name: string; section: string }
export const pageItems = (bracketSet: boolean): PageItem[] => [
  ...SECTIONS.flatMap(({ key, label }): PageItem[] => [
    { group: 'Go to', label, page: key, name: label, section: label, keywords: SECTION_WORDS[key], weight: 3 },
    ...tabsOf(key, bracketSet).map(([sub, name]): PageItem => ({ group: 'Go to', label: `${label} › ${name}`, page: `${key}/${sub}`, name, section: label, keywords: [name, TAB_WORDS[`${key}/${sub}`]].filter(Boolean).join(' '), weight: 2 })),
  ]),
  { group: 'Go to', label: 'Settings', page: 'settings', name: 'Settings', section: 'Settings', keywords: 'preferences options theme appearance mode dark light density season horizon account sync data', weight: 3 },
  ...SETTINGS_TABS.map(({ key, label }): PageItem => ({ group: 'Go to', label: `Settings › ${label}`, page: `settings/${key}`, name: label, section: 'Settings', keywords: SETTINGS_WORDS[key], weight: 2 })),
]
/** Your playoff game this week. */
export const playoffItem = (opponent: string | undefined): Findable => ({ group: 'Go to', label: 'Playoffs › Your matchup', keywords: `playoff game opponent ${opponent ?? ''}`, weight: 3 })
export const teamItems = (analysis: Pick<Analysis, 'teams' | 'myRosterId'>): (Findable & { team: number })[] =>
  analysis.teams.map((t) => ({ group: 'Teams', label: t.name, team: t.rosterId, keywords: t.owner, weight: t.rosterId === analysis.myRosterId ? 2 : 1 }))

export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** How well `q` matches `text`: 0 for no match, higher is better. */
export const matchScore = (q: string, text: string) => {
  if (!q) return 1
  const t = norm(text)
  const words = t.split(/[^a-z0-9]+/).filter(Boolean)
  if (t === q) return 100
  if (t.startsWith(q)) return 80
  if (words.some((w) => w.startsWith(q))) return 60
  if (t.includes(q)) return 40
  // Letters in order, and every term of a multi-word query somewhere.
  const terms = q.split(/\s+/).filter(Boolean)
  if (terms.length > 1 && terms.every((x) => t.includes(x))) return 35
  let i = 0
  for (const ch of t) if (ch === q[i]) i++
  return i === q.length ? 10 : 0
}

/** Players worth finding: anyone rostered here or with a value or a projection ahead. */
export const finderPool = (players: PlayerMap, analysis: Analysis) =>
  Object.values(players)
    .filter((p) => analysis.rosteredBy[p.id] != null || analysis.market[p.id] != null || (analysis.horizon.perWeek[p.id] ?? 0) > 0)
    .map((p) => ({ p, key: norm(`${p.name} ${p.team ?? ''} ${p.pos}`), weight: Math.max(analysis.market[p.id] ?? 0, 0) + (analysis.rosteredBy[p.id] != null ? 3 : 0) }))

/** The eight players who fit best, `query` already through `norm`; ties go to who matters most here. */
export const findPlayers = (query: string, pool: ReturnType<typeof finderPool>): { p: TrimmedPlayer; s: number }[] =>
  pool
    .map((x) => ({ x, s: matchScore(query, x.key) }))
    .filter((y) => y.s >= 35)
    .sort((a, b) => b.s - a.s || b.x.weight - a.x.weight)
    .slice(0, 8)
    .map((y) => ({ p: y.x.p, s: y.s }))

/** Everything that fits, by group then by how well, with the players found apart. */
export const findItems = <T extends Findable>(query: string, items: T[], players: { i: T; s: number }[]): T[] => {
  const scored = items.map((i) => ({ i, s: Math.max(matchScore(query, i.label), i.keywords ? matchScore(query, i.keywords) * 0.9 : 0) })).filter((x) => x.s > 0)
  const order: Findable['group'][] = ['Go to', 'Players', 'Teams', 'Actions']
  return [...scored, ...players]
    .sort((a, b) => order.indexOf(a.i.group) - order.indexOf(b.i.group) || b.s - a.s || (b.i.weight ?? 0) - (a.i.weight ?? 0))
    .reduce<T[]>((out, { i }) => {
      // At most 8 a group, so one kind of result never buries the rest.
      if (out.filter((o) => o.group === i.group).length < 8) out.push(i)
      return out
    }, [])
}

/** Reads like a question, so it can go straight to Assistant GM: first when it ends in "?", else last. */
export const readsAsQuestion = (asked: string) => asked.length >= 6 && (asked.includes(' ') || asked.endsWith('?'))
