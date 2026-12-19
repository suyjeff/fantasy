// How the app refers to a player in a sentence. Players are he/his; a team unit (a defense) is not a person, so it is
// "it" and "this defense". Every player-specific line that would say "him" or "his" goes through here.

/** Positions that are a whole team's unit, not one man. */
const TEAM_UNITS = new Set(['DEF', 'DST', 'D/ST'])

export const isTeamUnit = (pos: string | null | undefined) => !!pos && TEAM_UNITS.has(pos.toUpperCase())

export type Pronouns = { he: string; him: string; his: string; He: string; His: string }
const PERSON: Pronouns = { he: 'he', him: 'him', his: 'his', He: 'He', His: 'His' }
const UNIT: Pronouns = { he: 'it', him: 'it', his: 'its', He: 'It', His: 'Its' }

/** The pronouns for a player at `pos`: he/him/his, or it/its for a defense. */
export const pronouns = (pos: string | null | undefined): Pronouns => (isTeamUnit(pos) ? UNIT : PERSON)

/** The object of an action on him, where "it" would read badly ("Trade for it"): "him", or "this defense". */
export const objectOf = (pos: string | null | undefined) => (isTeamUnit(pos) ? 'this defense' : 'him')

/** The player sheet's trade action: "Trade for him", "Trade for this defense". */
export const tradeForLabel = (pos: string | null | undefined) => `Trade for ${objectOf(pos)}`
