// The app's calls, made here and never by the model: who starts, whether to trade, what to add. Each call comes with
// the reasons behind it, tagged by direction (+ helps, − hurts, · neither), so the model explains a decision it did
// not make and cannot turn a reason around. The facts behind each call travel with the tool's text, for the check on
// the answer (validate.ts).
import { nameOf, teamName, type AsgmLeague } from './league'
import { allowsText, availability, gameOf, nflMatchup, r1, type MatchDir } from './resolve'
import { pct } from '@/shared/lib/format'

export type Sign = '+' | '−' | '·'
export type Reason = { sign: Sign; text: string }

/**
 * A call a tool made. `start`/`sit` are player ids (start/sit and lineup calls); a trade's verdict is whether to make
 * it. `text` is the call in words, as the tool printed it.
 */
export type CallFact =
  | { kind: 'start'; start: string[]; sit: string[]; text: string }
  | { kind: 'trade'; verdict: 'decline' | 'offer' | 'wash'; text: string }
  | { kind: 'other'; text: string }

/** A schedule over several weeks, read the same way as a week's matchup. */
export type SpanFact = { id: string; span: string; dir: MatchDir; pct: number }

/** What a tool's text stands on, for the answer check: its calls, the week matchups it showed, the schedules. */
/** `seen.loose`: shown only in a fantasy matchup's lineups, where an answer's "tough matchup" may be the fantasy one. */
export type Facts = { calls: CallFact[]; seen: { id: string; week: number; loose?: boolean }[]; spans: SpanFact[] }

export const emptyFacts = (): Facts => ({ calls: [], seen: [], spans: [] })

/** b's facts added to a, in place. */
export const addFacts = (a: Facts, b?: Partial<Facts> | null) => {
  if (!b) return a
  a.calls.push(...(b.calls ?? []))
  for (const s of b.seen ?? []) {
    const had = a.seen.find((x) => x.id === s.id && x.week === s.week)
    if (!had) a.seen.push({ ...s })
    // Seen plainly anywhere counts as plain.
    else if (!s.loose) delete had.loose
  }
  for (const s of b.spans ?? []) if (!a.spans.some((x) => x.id === s.id && x.span === s.span)) a.spans.push(s)
  return a
}

/** "+ 1.6 more projected; − questionable, 75% to play". */
export const tagged = (rs: Reason[]) => rs.map((r) => `${r.sign} ${r.text}`).join('; ')

/** The header every list of tagged reasons carries, once per tool result. */
export const REASONS_KEY = '+ helps him, − hurts him, · neither'
export const NO_DOUBLE = 'projections already count the matchup: never add it on top'

export const signOf = (d: MatchDir): Sign => (d === 'favorable' ? '+' : d === 'unfavorable' ? '−' : '·')

/** The week's matchup as a reason: "+ favorable matchup: TEN allows the most WR pts (+28% vs avg)". */
export const matchupReason = (lg: AsgmLeague, id: string, week: number): Reason | null => {
  const m = nflMatchup(lg, id, week)
  return m ? { sign: signOf(m.dir), text: `${m.dir} matchup: ${allowsText(m)}` } : null
}

const OUT = /^(IR|Out|PUP|Sus|NA|DNR)/i

/** His chance to play the week: 0 on a bye or out, the model's odds when he has a designation, else 1. */
export const playChance = (lg: AsgmLeague, id: string, week: number) => {
  const p = lg.data.players[id]
  if (!p) return 0
  if (gameOf(lg, p.team, week).bye) return 0
  const a = availability(lg, id, week)
  if (OUT.test(a.injury ?? '')) return a.play != null ? Math.min(a.play, 0.1) : 0
  if (a.play != null) return a.play
  if (/^doubtful/i.test(a.injury ?? '')) return 0.25
  return 1
}

/** A bye, an injury or a designation as a reason, with what it does to his points. */
export const statusReason = (lg: AsgmLeague, id: string, week: number, proj: number): Reason | null => {
  const p = lg.data.players[id]
  if (!p) return null
  if (gameOf(lg, p.team, week).bye) return { sign: '−', text: `on bye in week ${week}: scores 0` }
  const a = availability(lg, id, week)
  if (OUT.test(a.injury ?? '')) return { sign: '−', text: `${a.injury}${p.injuryBody ? ` (${p.injuryBody})` : ''}: not expected to play` }
  const chance = playChance(lg, id, week)
  if (chance < 1) {
    const what = a.injury ? a.injury.toLowerCase() : 'injury risk'
    return { sign: '−', text: `${what}, ${pct(chance)} to play (${r1(proj)} × ${pct(chance)} = ${r1(proj * chance)} risk-adjusted)` }
  }
  return null
}

/** Who a call is for, in the words the pack looks for: "Call for Waiver Wolves (you)". */
export const callFor = (lg: AsgmLeague, rid: number | null | undefined) => (rid == null ? 'Call' : `Call for ${teamName(lg, rid)}${rid === lg.myRosterId ? ' (you)' : ''}`)

/** Names joined for a call: "A", "A and B", "A, B and C". */
export const names = (lg: AsgmLeague, ids: string[]) => {
  const ns = ids.map((id) => nameOf(lg, id))
  return ns.length <= 1 ? (ns[0] ?? '') : `${ns.slice(0, -1).join(', ')} and ${ns[ns.length - 1]}`
}
