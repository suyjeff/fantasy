// The trade comparison's set, kept pure: up to four deals side by side. Only the deals are kept, never their figures,
// so one opened next week is priced on next week's data; a deal whose players have since moved is out of date, and says
// so.

import { oddsLabelOf } from './behavior'
import { dealActive, dealKey, type Deal, type DealFaab, type DealMove } from './deal'
import { fmt, fmtSigned } from '@/shared/lib/format'

export const MAX_COMPARE = 4

export type CompareItem = {
  /** Stable for the item's life: keys and the builder's link to it find it by this. */
  id: string
  deal: Deal
  /** Its colour and letter (0 is A): the lowest free when added, kept however the others move. */
  slot: number
}

export type CompareSet = CompareItem[]

const SLOT_LETTERS = ['A', 'B', 'C', 'D'] as const
export const slotLetter = (slot: number) => SLOT_LETTERS[slot] ?? '?'

/** The storage key, per league: another league's comparison means nothing here. */
export const compareKey = (league: string) => `ff:compare:${league}`

export const findDeal = (set: CompareSet, deal: Deal): CompareItem | null => {
  const k = dealKey(deal)
  return set.find((i) => dealKey(i.deal) === k) ?? null
}

const freeSlot = (set: CompareSet) => {
  for (let s = 0; s < MAX_COMPARE; s++) if (!set.some((i) => i.slot === s)) return s
  return -1
}

/** Add a deal. The same deal already in is left where it is; a full comparison takes nothing more. */
export const addCompare = (set: CompareSet, deal: Deal, now = Date.now()): CompareSet => {
  if (!dealActive(deal) || deal.teams.length < 2 || findDeal(set, deal)) return set
  const slot = freeSlot(set)
  return slot < 0 ? set : [...set, { id: `c${now.toString(36)}${slot}`, deal, slot }]
}

export const removeCompare = (set: CompareSet, id: string): CompareSet => set.filter((i) => i.id !== id)

/** Move an item one place left (-1) or right (1). Its slot, so its colour and letter, goes with it. */
export const moveCompare = (set: CompareSet, id: string, by: -1 | 1): CompareSet => {
  const i = set.findIndex((x) => x.id === id)
  const j = i + by
  if (i < 0 || j < 0 || j >= set.length) return set
  const out = [...set]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

/**
 * Put a changed deal in an item's place, keeping its column and colour. Where another item already holds that deal,
 * this one goes and the other stays.
 */
export const replaceCompare = (set: CompareSet, id: string, deal: Deal): CompareSet => {
  const it = set.find((i) => i.id === id)
  if (!it || !dealActive(deal)) return set
  const k = dealKey(deal)
  if (dealKey(it.deal) === k) return set
  if (set.some((i) => i.id !== id && dealKey(i.deal) === k)) return removeCompare(set, id)
  return set.map((i) => (i.id === id ? { ...i, deal } : i))
}

/**
 * The moves a deal can no longer make: a player no longer on the team sending him, or a team that has left the league.
 */
export const staleMoves = (deal: Deal, rosters: Record<number, string[]>): DealMove[] =>
  deal.moves.filter((m) => !(m.to in rosters) || !(rosters[m.from] ?? []).includes(m.player))

/**
 * The payments a deal can no longer make: from a team paying more in all than it has left, or a team that has left the
 * league. With budgets unknown only the teams are checked.
 */
export const staleFaab = (deal: Deal, rosters: Record<number, string[]>, remaining?: Record<number, number> | null): DealFaab[] => {
  const pays = deal.faab.filter((x) => x.dollars > 0)
  const owed = new Map<number, number>()
  for (const x of pays) owed.set(x.from, (owed.get(x.from) ?? 0) + x.dollars)
  const short = (team: number) => remaining?.[team] != null && owed.get(team)! > remaining[team]
  return pays.filter((x) => !(x.from in rosters) || !(x.to in rosters) || short(x.from))
}

// ---- Storage ----

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)

const asDeal = (x: unknown): Deal | null => {
  if (!x || typeof x !== 'object') return null
  const d = x as Record<string, unknown>
  if (!Array.isArray(d.teams) || !d.teams.every(isNum)) return null
  if (!Array.isArray(d.moves) || !Array.isArray(d.faab)) return null
  const moves = d.moves.filter((m): m is DealMove => !!m && typeof m === 'object' && typeof m.player === 'string' && isNum(m.from) && isNum(m.to))
  const faab = d.faab.filter((f): f is Deal['faab'][number] => !!f && typeof f === 'object' && isNum(f.from) && isNum(f.to) && isNum(f.dollars))
  return { teams: d.teams as number[], moves, faab }
}

/** What was stored, read defensively: anything malformed is dropped, duplicates merge, slots never collide. */
export const parseCompare = (raw: string | null | undefined): CompareSet => {
  if (!raw) return []
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  const items = data && typeof data === 'object' && Array.isArray((data as { items?: unknown }).items) ? (data as { items: unknown[] }).items : []
  let out: CompareSet = []
  for (const x of items) {
    if (!x || typeof x !== 'object') continue
    const r = x as Record<string, unknown>
    const deal = asDeal(r.deal)
    if (!deal || !dealActive(deal) || out.length >= MAX_COMPARE || findDeal(out, deal)) continue
    const want = isNum(r.slot) && r.slot >= 0 && r.slot < MAX_COMPARE && !out.some((i) => i.slot === r.slot) ? r.slot : freeSlot(out)
    const id = typeof r.id === 'string' && r.id && !out.some((i) => i.id === r.id) ? r.id : `c${out.length}${want}`
    out = [...out, { id, deal, slot: want }]
  }
  return out
}

export const serializeCompare = (set: CompareSet) => JSON.stringify({ v: 1, items: set })

// ---- Reading the comparison ----

type Values = (number | null | undefined)[]

/** The highest known value (null when none is), and where it and those `same` as it stand. */
const nearTop = (values: Values, same: (v: number, top: number) => boolean) => {
  const known = values.filter(isNum)
  const top = known.length ? Math.max(...known) : null
  return { top, idx: values.flatMap((v, i) => (top != null && isNum(v) && same(v, top) ? [i] : [])) }
}

/** None of them when they are all the known ones (or the only one), so a mark always tells the columns apart. */
const unlessAll = (idx: number[], values: Values) => (idx.length === values.filter(isNum).length ? [] : idx)

/** Which of a row's values are best: the highest, and every one within `tie` of it. */
export const bestOf = (values: Values, tie = 0.05): number[] => unlessAll(nearTop(values, (v, top) => top - v <= tie).idx, values)

/**
 * Which trades are likeliest to be accepted, by the word the cards show: every one in the top one's band, since two
 * "likely" trades are not told apart by a point or two of index. None when the best is still "unrealistic" or "no
 * chance".
 */
export const bestOdds = (values: Values): number[] => {
  const band = (v: number) => oddsLabelOf(v).band
  const { top, idx } = nearTop(values, (v, top) => band(v) === band(top))
  return top == null || band(top) === 'no chance' || band(top) === 'unrealistic' ? [] : unlessAll(idx, values)
}

type VerdictCol = {
  /** "Trade A". */
  label: string
  /** Points per week for your lineup (with the FAAB, when FAAB moves); null while unpriced. */
  lineup: number | null
  /** The same with your own reads counted, on every column once they move one; null or undefined when they move none. */
  yours?: number | null
  /** Every other team saying yes; null while unknown. */
  odds: number | null
  /** Change in your playoff odds, 0 to 1 scale; null or undefined when not simulated. */
  playoffs?: number | null
  /** Out of date or otherwise not a trade that can be made: left out of the verdict. */
  out?: boolean
  /** Why `lineup` will never come: 'season', no weeks left to project; 'yours', the deal leaves your team out. */
  unpriced?: 'season' | 'yours'
}

const names = (cols: VerdictCol[], idx: number[]) => {
  const ls = idx.map((i) => cols[i].label)
  if (ls.length === 1) return ls[0]
  // "Trades A and B": the word once, then the letters.
  const letters = ls.map((l) => l.replace(/^Trade /, ''))
  return `Trades ${letters.slice(0, -1).join(', ')} and ${letters[letters.length - 1]}`
}
const verb = (idx: number[], one: string, many: string) => (idx.length === 1 ? one : many)
/** A chance to accept as the cards say it, in a sentence: "likely", "a long shot". */
const oddsOf = (p: number) => {
  const w = oddsLabelOf(p).label.toLowerCase()
  return w === 'long shot' ? 'a long shot' : w
}

/**
 * Why a Compare column has no figure of yours, in its cells' words, or null when it has one. In this order, as a trade
 * you are not in stays so whatever the calendar says.
 */
export const unmeasured = (deal: Deal, me: number, weeksLeft: number): string | null =>
  !deal.teams.includes(me) ? 'you’re not in it' : weeksLeft === 0 ? 'no weeks left' : !dealActive(deal) ? 'nothing moves yet' : null

/**
 * The comparison in a sentence: "Trade B adds the most, 3.1 points a week. Trade A is the most likely to be
 * accepted."
 */
export const verdictText = (cols: VerdictCol[], /** Leave out what the best adds, for a caller that shows it apart (`mostAdded`). */ bare = false): string => {
  const live = cols.map((c, i) => [c, i] as const).filter(([c]) => !c.out)
  if (!cols.length) return ''
  if (!live.length) return cols.length === 1 ? `${cols[0].label} is out of date: open it to fix it, or remove it.` : 'Every trade here is out of date: open one to fix it, or remove them.'
  const priced = live.filter(([c]) => c.lineup != null)
  if (!priced.length) {
    // Still coming for one at least: say so. Otherwise none of them can be worked out, and "Calculating…" would never end.
    if (live.some(([c]) => !c.unpriced)) return 'Calculating…'
    const one = live.length === 1
    if (live.some(([c]) => c.unpriced === 'season')) return 'No games left this season.'
    return one ? `${live[0][0].label} leaves your team out, so there is no lineup of yours to measure it against.` : 'None of these trades includes your team, so there is no lineup of yours to measure them against.'
  }
  if (cols.length === 1) {
    const c = cols[0]
    const odds = c.odds != null ? ` Their odds of accepting: ${oddsOf(c.odds)}.` : ''
    const gain = c.lineup! < -0.05 ? `${c.label} costs your lineup ${fmt(-c.lineup!)} points a week.` : `${c.label} adds ${fmt(Math.max(0, c.lineup!))} points a week to your lineup.`
    return `${gain}${odds} Add another trade to compare it with.`
  }
  // Best by each measure, among the trades that can be made. Ties within 0.1/wk share it.
  const vals = (get: (c: VerdictCol) => number | null | undefined) => cols.map((c) => (c.out || c.unpriced ? null : get(c)))
  const gain = nearTop(vals((c) => c.lineup), (v, top) => top - v <= 0.1)
  // Likeliest by the word, not the index: trades in the same band tie, and a best that is still unrealistic names none.
  const oddsVals = vals((c) => c.odds)
  const yesIdx = bestOdds(oddsVals)
  const yes = { idx: yesIdx, top: yesIdx.length ? oddsVals[yesIdx[0]]! : null }
  const po = nearTop(vals((c) => c.playoffs), (v, top) => top - v <= 0.0025)
  const parts: string[] = []
  const adds = bare || gain.top == null ? '' : `, ${fmt(gain.top)} points a week`
  // The trades the measures compare: those that can be made and priced.
  const all = live.filter(([c]) => !c.unpriced).length
  if (gain.top != null && gain.top <= 0.05) parts.push(`None of these makes your lineup better. ${names(cols, gain.idx)} ${verb(gain.idx, 'costs', 'cost')} it least, ${fmt(Math.abs(gain.top))} points a week`)
  else if (gain.top != null)
    parts.push(
      gain.idx.length === all && all > 1
        ? `${names(cols, gain.idx)} add about the same${adds}`
        : `${names(cols, gain.idx)} ${verb(gain.idx, 'adds', 'add')} the most${adds}`,
    )
  const sameAs = (a: number[], b: number[]) => a.length === b.length && a.every((i) => b.includes(i))
  if (yes.top != null) {
    if (sameAs(yes.idx, gain.idx) && parts.length) parts[0] += `, and ${verb(yes.idx, 'is', 'are')} the most likely to be accepted`
    else parts.push(`${names(cols, yes.idx)} ${verb(yes.idx, 'is', 'are')} the most likely to be accepted`)
  }
  // The playoff odds only when they point to a trade the other two do not name, and the change is worth a mention.
  if (po.top != null && po.top >= 0.005 && po.idx.length < all && !po.idx.some((i) => gain.idx.includes(i) || yes.idx.includes(i)))
    parts.push(`${names(cols, po.idx)} ${verb(po.idx, 'does', 'do')} the most for your playoff odds, ${fmtSigned(po.top * 100)}%`)
  // Your own projections, only where they put another trade first.
  const mine = nearTop(vals((c) => c.yours), (v, top) => top - v <= 0.1)
  const swap = mine.top != null && !mine.idx.some((i) => gain.idx.includes(i)) ? ` With your projections, ${names(cols, mine.idx)} ${verb(mine.idx, 'does', 'do')} more for your lineup, ${fmtSigned(mine.top)} points a week.` : ''
  return `${parts.join('. ')}.${swap}`
}

/** Points a week the best of several trades adds to your lineup, where the verdict opens with that; else null. */
export const mostAdded = (cols: VerdictCol[]): number | null => {
  const top = cols.length > 1 ? Math.max(...cols.map((c) => (c.out || c.unpriced ? null : c.lineup) ?? -Infinity)) : 0
  return top > 0.05 ? top : null
}
