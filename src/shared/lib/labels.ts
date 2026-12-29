// The words the app puts on a player's or a team's status, in one place: sheets spell a state out, tables use the short form.
import { clearsLabel, type Availability } from '@/engine/availability'

/** An injury designation in both forms, and whether it means he does not play. Unknown designations pass through as they came. */
const INJURY: Record<string, { full: string; short: string; out: boolean }> = {
  questionable: { full: 'Questionable', short: 'Q', out: false },
  doubtful: { full: 'Doubtful', short: 'D', out: false },
  out: { full: 'Out', short: 'OUT', out: true },
  ir: { full: 'Injured reserve', short: 'IR', out: true },
  pup: { full: 'PUP list', short: 'PUP', out: true },
  sus: { full: 'Suspended', short: 'SUS', out: true },
  na: { full: 'Not active', short: 'NA', out: true },
  dnr: { full: 'Did not report', short: 'DNR', out: false },
  cov: { full: 'COVID list', short: 'COV', out: false },
}
const OUT_KEYS = Object.keys(INJURY).filter((k) => INJURY[k].out)

const injuryOf = (status: string) => INJURY[status.trim().toLowerCase()]

/** "Questionable", "Injured reserve": for sheets, chips with room, and tooltips. */
export const injuryLabel = (status: string) => injuryOf(status)?.full ?? status

const INJURED: Record<string, string> = { ir: 'on injured reserve', pup: 'on the PUP list', cov: 'on the COVID list', dnr: 'not with his team' }
/** After "he is": "questionable", "on injured reserve", and one that isn't known as it came. */
export const injuryWords = (status: string) => INJURED[status.trim().toLowerCase()] ?? injuryOf(status)?.full.toLowerCase() ?? status

/** "Q", "OUT", "IR": for tables and name cells. */
export const injuryShort = (status: string) => injuryOf(status)?.short ?? status.slice(0, 3).toUpperCase()

/** Whether the designation means he does not play. Matched on its start, so "IR-R" or "Suspension" count too. */
export const isOut = (status?: string | null) => {
  const s = status?.toLowerCase()
  return !!s && OUT_KEYS.some((k) => s.startsWith(k))
}

export const FREE_AGENT = 'Free agent'
/** A free agent named in a tight row, where "FA" would read as no NFL team. */
export const PICKUP = 'pickup'
const ON_WAIVERS = 'On waivers'
export const YOUR_TEAM = 'Your team'
/** A team that is yours, where a row has room for one short word. */
export const YOU = 'You'
/** A matchup within a game's spread: spelled out in its sheet (beside the Close button), one word in a row. */
export const CLOSE_GAME = 'Close game'
export const CLOSE = 'Close'
/** The game on the slate that moves your matchup most. */
export const BIGGEST_GAME = 'Your biggest game'

/** Where a player stands, in words: "Free agent", "On waivers, clears Thu" ("On waivers" when `short`), "Your team", or the team's name. */
export const availabilityText = (a: Availability, teamName?: (rosterId: number) => string | undefined, short?: boolean) =>
  a.kind === 'fa' ? FREE_AGENT : a.kind === 'waivers' ? (short ? ON_WAIVERS : `${ON_WAIVERS}, ${clearsLabel(a.clears)}`) : a.kind === 'mine' ? YOUR_TEAM : (teamName?.(a.rosterId) ?? 'Rostered')

/** When Sleeper flagged news on him, for where no headline came with it: "News 5h ago". `ago` is ui's "5h". */
export const newsAgo = (ago: string) => `News ${ago} ago`

/** Who holds a player, in the words every list uses. */
export const ownerLabel = (a: Availability, teamById: Record<number, { name: string } | undefined>) => availabilityText(a, (r) => teamById[r]?.name)
