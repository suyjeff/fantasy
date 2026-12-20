// Which cards an answer shows. Tools hand back cards with their results, but a tool run to research an answer, or
// pre-run because of what is on screen, is not something the manager asked to see. So the cards a turn gathers are
// candidates, and this picks from them by the question: a card shows only when its kind is what the question is
// about, and only when it is about the team or players the question is about. One card by default, compact; a
// question that asks for the whole table ("everyone's odds", "show me the full table") gets it whole, and up to three.
import type { AsgmLeague } from './league'
import type { Intent, Reading } from './pack'
import { resolveTeam } from './resolve'
import type { AsgmCard, AsgmContext } from './types'

/** A card a tool produced this turn, and how the tool came to run. */
export type CardCandidate = {
  card: AsgmCard
  /** The tool that made it; 'lookup' for an instant answer. */
  tool: string
  args?: Record<string, unknown>
  /** question: planned from the question; screen: from what is on screen; model: the model asked for it; lookup: an instant answer. */
  from: 'question' | 'screen' | 'model' | 'lookup'
}

/** How many cards an answer shows, unless the question asks for more. */
export const CARD_CAP = 1
export const CARD_CAP_FULL = 3

/** The whole table, not the slice: "all 12", "everyone's odds", "the full standings", "every team", "in detail". */
const FULL =
  /\b((?:full|whole|entire|complete) (?:\w+ )?(?:table|standings|odds|list|race|board|rankings|breakdown|picture|league)|every(?:one|body)(?:'s)?|every team|each team|all (?:\d+ |the |of the )?teams|league[- ]wide|in detail|in full(?=\s*[.?!]*$))\b/i
/** A card asked for by name: "show me", "a table", "list them". */
const SHOW = /\b(show(?: me)?|table|chart|card|list(?: them| all)?|lay (?:it|them) out|break (?:it|them) down)\b/i

export const wantsFull = (text: string) => FULL.test(text)
export const wantsCard = (text: string) => SHOW.test(text) || FULL.test(text)

/** The asker speaking for their own team. */
export const FIRST_PERSON = /\b(my|me|i|i'm|im|mine|we|us|our|ours)\b/i

/** The question's own subject: the teams it names, the asking team when it speaks for itself, else the team on screen. */
export const subjectOf = (lg: AsgmLeague, text: string, reading: Reading, context?: AsgmContext): { teams: number[]; players: string[]; named: boolean } => {
  const me = lg.myRosterId
  const first = FIRST_PERSON.test(text)
  const teams = [...reading.teams]
  if (me != null && (reading.mineNamed || first)) teams.unshift(me)
  const named = teams.length > 0 || reading.players.length > 0
  if (!teams.length) {
    // Nothing named and nobody speaking for themselves: the team on screen, if there is one ("their playoff path").
    const f = context?.focus
    if (f?.kind === 'team') teams.push(f.rosterId)
    else if (f?.kind === 'lineup' || f?.kind === 'waivers') teams.push(f.rosterId)
    else if (me != null) teams.push(me)
  }
  return { teams: [...new Set(teams)], players: reading.players, named }
}

/** What each kind of card answers. A players card answers what its tool answers. */
const KIND_INTENTS: Record<Exclude<AsgmCard['kind'], 'players'>, Intent[]> = {
  odds: ['playoffs'],
  lineup: ['lineup'],
  trade: ['trade', 'values'],
  waivers: ['waivers', 'faab'],
  compare: ['compare', 'schedule'],
}
const PLAYERS_INTENTS: Record<string, Intent[]> = {
  start_sit: ['lineup', 'compare'],
  team: ['roster', 'team'],
  player: ['player', 'news', 'owner'],
  trade_values: ['values'],
  rankings: ['rankings', 'leaders'],
}

/** The teams and players a card is about, where it is about particular ones. */
const aboutOf = (lg: AsgmLeague, c: CardCandidate): { teams: number[]; players: string[] } => {
  const card = c.card
  switch (card.kind) {
    case 'lineup':
      return { teams: [card.rosterId], players: card.changes.flatMap((x) => [x.in, x.out]) }
    case 'trade':
      return { teams: card.deal.teams, players: card.deal.moves.map((m) => m.player) }
    case 'players': {
      const team = card.team ?? (c.tool === 'team' ? teamArg(lg, c.args) : undefined)
      return { teams: team != null ? [team] : [], players: card.rows.map((r) => r.id) }
    }
    case 'waivers':
      return { teams: [], players: card.rows.flatMap((r) => [r.add, ...(r.drop ? [r.drop] : [])]) }
    case 'compare':
      return { teams: [], players: card.ids }
    case 'odds':
      // A table of the league: about whichever teams it is asked about.
      return { teams: [], players: [] }
  }
}

const teamArg = (lg: AsgmLeague, args?: Record<string, unknown>) => {
  const r = resolveTeam(lg, args?.team)
  return r.ok ? r.value : undefined
}

/** Whether a card answers what the question asks: its kind matches the question's intent. */
export const answers = (c: CardCandidate, reading: Reading, text: string) => {
  // An instant lookup's card is the lookup itself.
  if (c.from === 'lookup') return true
  const want = c.card.kind === 'players' ? (PLAYERS_INTENTS[c.tool] ?? []) : KIND_INTENTS[c.card.kind]
  if (want.some((i) => reading.intents.includes(i))) return true
  // A card asked for by name, of the one thing the question is about: "show me the standings table" has no card, "show
  // me their roster" does (the team card), "list my starters" too.
  if (wantsCard(text) && c.from !== 'screen' && reading.intents.every((i) => i === 'general' || i === 'player')) return true
  return false
}

/** Whether a card is about the question's subject, when the question has one. */
export const onSubject = (lg: AsgmLeague, c: CardCandidate, subject: ReturnType<typeof subjectOf>) => {
  const about = aboutOf(lg, c)
  const card = c.card
  // A team's card (its lineup, its core) shows only for a team the question is about.
  if ((card.kind === 'lineup' || card.kind === 'players') && about.teams.length) return about.teams.some((t) => subject.teams.includes(t))
  // A deal shows when it involves a team the question names, or a player it names.
  if (card.kind === 'trade' && subject.named) return about.teams.some((t) => subject.teams.includes(t)) || about.players.some((p) => subject.players.includes(p))
  // Players named: a card of players must have one of them.
  if (subject.players.length && (card.kind === 'players' || card.kind === 'compare' || card.kind === 'waivers')) {
    // A waiver plan for a position ("best TE on the wire") names nobody: it stands.
    return about.players.some((p) => subject.players.includes(p))
  }
  return true
}

/** The card as the answer shows it: the odds table pointed at the question's teams, drawn whole when asked. */
const shape = (card: AsgmCard, subject: ReturnType<typeof subjectOf>, full: boolean): AsgmCard => {
  let out: AsgmCard = card
  if (card.kind === 'odds') {
    const inTable = subject.teams.filter((t) => card.rows.some((r) => r.rosterId === t))
    if (inTable.length) out = { ...card, focus: inTable }
  }
  return full ? { ...out, full: true } : out
}

/**
 * The cards an answer shows, from what its tools produced: only cards that answer the question and are about its
 * subject, never one only because a tool ran, at most CARD_CAP (CARD_CAP_FULL when the whole table is asked for).
 * Order: cards from tools planned from the question first, then what the model looked up; what is on screen last.
 */
export const pickCards = (lg: AsgmLeague, text: string, reading: Reading, context: AsgmContext | undefined, candidates: CardCandidate[]): AsgmCard[] => {
  const full = wantsFull(text)
  const subject = subjectOf(lg, text, reading, context)
  const rank = { lookup: 0, question: 1, model: 2, screen: 3 } as const
  const seen = new Set<string>()
  const picked: AsgmCard[] = []
  const order = candidates.map((c, i) => ({ c, i })).sort((a, b) => rank[a.c.from] - rank[b.c.from] || a.i - b.i)
  for (const { c } of order) {
    if (picked.length >= (full ? CARD_CAP_FULL : CARD_CAP)) break
    if (!answers(c, reading, text) || !onSubject(lg, c, subject)) continue
    const key = JSON.stringify(c.card)
    if (seen.has(key)) continue
    seen.add(key)
    // One card of a kind: a second odds table or lineup says the same again.
    if (picked.some((p) => p.kind === c.card.kind)) continue
    picked.push(shape(c.card, subject, full))
  }
  return picked
}

/** Rows a compact card shows before its "All …" control; a card with one more than this shows them all. */
export const COMPACT_ROWS = 3

/** The rows (indexes) an odds table shows compact: the teams asked about, each with the team above and below it. */
export const oddsWindow = (count: number, focus: number[], open: boolean): number[] => {
  const all = Array.from({ length: count }, (_, i) => i)
  if (open || count <= COMPACT_ROWS + 1) return all
  if (!focus.length) return all.slice(0, COMPACT_ROWS)
  const keep = new Set<number>()
  for (const f of focus) for (const i of [f - 1, f, f + 1]) if (i >= 0 && i < count) keep.add(i)
  // At an end of the table, one more on the open side, so it still reads as a stretch of the race.
  if (focus.length === 1 && keep.size < COMPACT_ROWS) keep.add(focus[0] === 0 ? 2 : count - 3)
  return all.filter((i) => keep.has(i))
}
