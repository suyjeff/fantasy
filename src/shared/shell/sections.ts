// The app's sections: their names, order and shortcuts, and where old addresses of a page that moved now lead.

export const SECTION_KEYS = ['dash', 'slate', 'trades', 'me', 'waivers', 'teams', 'playoffs', 'players', 'monke', 'model', 'startsit', 'gm'] as const
export type SectionKey = (typeof SECTION_KEYS)[number]

type Group = 'Overview' | 'Your team' | 'League' | 'Engine'
type Section = { key: SectionKey; label: string; short: string; group: Group }

/** Order is the register: an entry's place is also its keyboard shortcut (1–9, then 0 for the tenth). */
export const SECTIONS: Section[] = [
  { key: 'dash', label: 'Dashboard', short: 'Dash', group: 'Overview' },
  { key: 'slate', label: 'Gameday', short: 'Gameday', group: 'Overview' },
  { key: 'trades', label: 'Trades', short: 'Trades', group: 'Your team' },
  { key: 'me', label: 'My team', short: 'Team', group: 'Your team' },
  { key: 'waivers', label: 'Waivers', short: 'Waivers', group: 'Your team' },
  { key: 'teams', label: 'Teams', short: 'Teams', group: 'League' },
  { key: 'playoffs', label: 'Playoffs', short: 'Playoffs', group: 'League' },
  { key: 'players', label: 'Players', short: 'Players', group: 'League' },
  { key: 'monke', label: 'M.O.N.K.E.', short: 'MONKE', group: 'Engine' },
  { key: 'model', label: 'Method', short: 'Method', group: 'Engine' },
  // Past the tenth, so it takes no number and every page before it keeps its own. It is listed with your team.
  { key: 'startsit', label: 'Start or sit', short: 'Start/sit', group: 'Your team' },
  // Last in the register, so it takes no number; its key is G. It is listed with your team.
  { key: 'gm', label: 'Assistant GM', short: 'GM', group: 'Your team' },
]
export const GROUPS: Group[] = ['Overview', 'Your team', 'League', 'Engine']

/**
 * Old addresses of pages that moved, to where they went: Matchups became a Gameday tab, and Power Rank and the
 * teams list became the Teams page (its first tab is the Power Rank). `?reveal=N#power` share links land through
 * this too. Returns the new path, or null for one that has not moved.
 */
export const routeAlias = ([head, sub, ...rest]: string[]): string | null => {
  if (head === 'matchup') return 'slate/week'
  if (head === 'matchups') return 'slate/matchups'
  if (head === 'power') return sub === 'odds' ? 'playoffs' : sub ? ['teams', sub, ...rest].join('/') : 'teams'
  // Waivers moved out of My team into their own section.
  if (head === 'me' && sub === 'waivers') return 'waivers/available'
  // Waivers' All adds became Free agents, and My team's slot strength became part of its lineup.
  if (head === 'waivers' && sub === 'adds') return 'waivers/available'
  if (head === 'me' && sub === 'slots') return 'me/lineup'
  // The Model page split into M.O.N.K.E. (what it reads) and Method (the settings it runs on).
  if (head === 'model' && ['overview', 'system', 'forecast', 'behavior', 'data'].includes(sub)) return `monke/${sub}`
  return null
}

/**
 * Where a link given as a path ("teams/standings", from an Assistant GM answer) opens: its section and tab, through
 * routeAlias for a page that has moved since the link was made. Null for a path to no page.
 */
export const gotoTarget = (view: string): { section: SectionKey; sub: string | null } | null => {
  const [section, sub] = (routeAlias(view.split('/')) ?? view).split('/')
  return (SECTION_KEYS as readonly string[]).includes(section) ? { section: section as SectionKey, sub: sub || null } : null
}

/** A section's name. */
export const sectionLabel = (key: SectionKey) => SECTIONS.find((s) => s.key === key)?.label

/** A section's keyboard shortcut: 1–9 for the first nine, 0 for the tenth, G for Assistant GM; null past the tenth. */
export const sectionCode = (key: SectionKey): string | null => {
  if (key === 'gm') return 'G'
  const i = SECTIONS.findIndex((s) => s.key === key) + 1
  return i <= 9 ? String(i) : i === 10 ? '0' : null
}
