// The Compare screen's figures: a column per trade (priced afresh, what it can no longer do, who starts, the flags on its
// players), and each row's best with the sentence that sums them up. The set of deals itself is src/engine/tradeCompare.

import type { PlayerMap } from '@/data/types'
import { injuryLabel, injuryShort, injuryWords, isOut } from '@/shared/lib/labels'
import { lastName } from '@/shared/lib/names'
import type { Analysis } from './analysis'
import type { AcceptRead, Offer } from './behavior'
import type { Deal, DealFaab, DealMove, DealRead, DealSide } from './deal'
import { acceptOf, headline, tradeSides } from './dealRead'
import type { Leverage, TradeSides } from './forecast'
import { formText } from './momentum'
import { bestOdds, bestOf, mostAdded, slotLetter, staleFaab, staleMoves, verdictText, type CompareItem } from './tradeCompare'
import { isWaiverFill, makeLineupEval } from './trades'

export type StarterChange = {
  kind: 'in' | 'out' | 'bench' | 'filled' | 'hole'
  id?: string
  slot: string
  /** Leaves his slot to a waiver pickup. */ wire?: boolean
}

export type CompareCol = {
  item: CompareItem
  letter: string
  /** The other teams in the deal. */
  partners: number[]
  /** Moves it can no longer make. */
  stale: DealMove[]
  /** FAAB payments it can no longer make (more than the payer has left). */
  broke: DealFaab[]
  /** Either of those: out of date, and left out of every figure. */
  out: boolean
  read: DealRead | null
  mine: DealSide | null
  /** Your gain with your own reads counted, where they move it. */
  yours: number | null
  starters: StarterChange[]
  accept: Record<number, AcceptRead>
  odds: number | null
  /** Playoff odds before and after: undefined while simulating, null when there is none (not two teams, no forecast). */
  lev: Leverage | null | undefined
  two: boolean
}

const slotName = (s: string) => s.replace('SUPER_FLEX', 'SF').replace('REC_FLEX', 'R-FLEX').replace('WRRB_FLEX', 'W/R')

/** Which of a side's starters change, on the average week: who comes into the lineup and who leaves it. */
export const starterChanges = (players: PlayerMap, { slots, horizon, horizonReplacement, teamById }: Pick<Analysis, 'slots' | 'horizon' | 'horizonReplacement' | 'teamById'>) => {
  const ev = makeLineupEval(slots, players, horizon.perWeek, horizonReplacement)
  return (side: DealSide): StarterChange[] => {
    const roster = teamById[side.rosterId]?.players ?? []
    const after = roster.filter((id) => !side.sends.includes(id) && !side.cuts.includes(id)).concat(side.receives.filter((id) => !roster.includes(id)))
    const lineup = (ids: string[]) =>
      ev.assign(ids).assignments.map((p, i) => ({
        id: p?.id ?? null,
        slot: slotName(slots[i]?.name ?? ''),
      }))
    const before = lineup(roster)
    const next = lineup(after)
    const has = (xs: typeof before, id: string) => xs.some((x) => x.id === id)
    const out: StarterChange[] = []
    for (const x of next) if (x.id && !isWaiverFill(x.id) && !has(before, x.id)) out.push({ kind: 'in', id: x.id, slot: x.slot })
    for (const x of before) if (x.id && !isWaiverFill(x.id) && !has(next, x.id)) out.push({ kind: 'out', id: x.id, slot: x.slot })
    // A slot the wire was filling, now filled from the roster (or the other way round).
    const holes = (xs: typeof before) => xs.filter((x) => x.id && isWaiverFill(x.id)).map((x) => x.slot)
    const h0 = holes(before)
    const h1 = holes(next)
    // A hole a new starter fills is said by his line ("+ Purdy QB"); one a departing starter leaves, by his.
    for (const s of h0) if (h1.indexOf(s) < 0 && !out.some((x) => x.kind === 'in' && x.slot === s)) out.push({ kind: 'filled', slot: s })
    for (const s of h1)
      if (h0.indexOf(s) < 0) {
        const left = out.find((x) => x.kind === 'out' && x.slot === s && !x.wire)
        if (left) left.wire = true
        else out.push({ kind: 'hole', slot: s })
      }
    for (const id of side.receives) if (!has(next, id)) out.push({ kind: 'bench', id, slot: players[id]?.pos ?? '' })
    return out
  }
}

/** A compared deal before it is priced: what it can no longer do, who else is in it, and the two rosters when it is between two teams. */
export const compareBase = (item: CompareItem, analysis: Analysis, rosters: Record<number, string[]>, remaining: Record<number, number> | null | undefined) => {
  const me = analysis.myRosterId!
  const stale = staleMoves(item.deal, rosters)
  const broke = staleFaab(item.deal, rosters, remaining)
  const out = stale.length + broke.length > 0
  const partners = item.deal.teams.filter((t) => t !== me)
  const two = item.deal.teams.length === 2 && item.deal.teams.includes(me)
  const give = item.deal.moves.filter((m) => m.from === me).map((m) => m.player)
  const get = item.deal.moves.filter((m) => m.to === me).map((m) => m.player)
  const sides: TradeSides | null = two && !out ? tradeSides(analysis, partners[0], give, get) : null
  return { item, stale, broke, out, partners, two, sides }
}

/** Its column: priced for every side, with your reads counted, the starters it changes and the others' likely answer. */
export const compareCol = (
  b: ReturnType<typeof compareBase>,
  lev: Leverage | null | undefined,
  me: number,
  by: { read: (d: Deal) => DealRead | null; yourGain: (d: Deal) => number | null; tradeRead: (idea: Offer, graded?: boolean) => AcceptRead; startersOf: (side: DealSide) => StarterChange[] },
): CompareCol => {
  const priced = b.out ? null : by.read(b.item.deal)
  const mine = priced?.sides.find((s) => s.rosterId === me) ?? null
  const { accept, odds } = priced ? acceptOf(priced, me, by.tradeRead) : { accept: {}, odds: null }
  return {
    item: b.item,
    letter: slotLetter(b.item.slot),
    partners: b.partners,
    stale: b.stale,
    broke: b.broke,
    out: b.out,
    read: priced,
    mine,
    yours: mine ? by.yourGain(b.item.deal) : null,
    starters: mine ? by.startersOf(mine) : [],
    accept,
    odds,
    lev,
    two: b.two,
  }
}

// A trade out of date (or not yet priced) takes no part in a row's marks.
export const usable = (col: CompareCol) => !col.out && !!col.mine
export const lineupOf = (col: CompareCol) => (usable(col) ? headline(col.mine!) : null)
/** What the market says the other managers give up in all; null unless it prices every side. */
export const consensusOf = (col: CompareCol) => {
  const xs = Object.values(col.accept).map((a) => a.perceivedAsk)
  return usable(col) && xs.length && xs.every((x) => x != null) ? xs.reduce((a, x) => a + (x as number), 0) : null
}
/** Your gain with your own reads, the model's where they leave it alone. */
export const yoursOf = (col: CompareCol) => (usable(col) ? (col.yours ?? lineupOf(col)) : null)

/** Which columns are best at each row, and the verdict in a sentence, `bare` of the points it adds (`gain`). `seasonOver`: no weeks left to price a deal on. */
export const compareMarks = (cols: CompareCol[], seasonOver: boolean, bare = false) => {
  // The same with your own reads: a row of its own, and a word in the verdict where they change which is best.
  const anyYours = cols.some((col) => usable(col) && col.yours != null)
  const best = {
    lineup: bestOf(cols.map(lineupOf), 0.1),
    yours: bestOf(cols.map(yoursOf), 0.1),
    weeks: bestOf(cols.map((col) => (usable(col) ? col.mine!.weeksBetter : null)), 0),
    playoffs: bestOf(cols.map((col) => (usable(col) && col.lev ? col.lev.me.playoffs : null)), 0.0025),
    ask: bestOf(cols.map((col) => (usable(col) ? col.mine!.value : null)), 0.1),
    consensus: bestOf(cols.map(consensusOf), 0.1),
    odds: bestOdds(cols.map((col) => (usable(col) ? col.odds : null))),
  }
  const said = cols.map((col) => ({
    label: `Trade ${col.letter}`,
    lineup: lineupOf(col),
    odds: usable(col) ? col.odds : null,
    playoffs: usable(col) && col.lev ? col.lev.me.playoffs : null,
    out: col.out,
    // Priced at once when it can be: a trade with no figure has none to come.
    yours: anyYours ? yoursOf(col) : null,
    unpriced: col.out || col.mine ? undefined : seasonOver ? 'season' as const : 'yours' as const,
  }))
  return { anyYours, best, verdict: verdictText(said, bare), gain: mostAdded(said) }
}

/** What to know of a trade's players at a glance: injuries coming in, form, who you would drop, and what the league won't allow. */
export const compareFlags = (col: CompareCol, players: PlayerMap, analysis: Pick<Analysis, 'form'>) => {
  const mine = col.mine
  if (!mine) return []
  const surname = (id: string) => (players[id] ? lastName(players[id].name) : id)
  const out: { text: string; tone: 'pos' | 'neg' | 'warn' | 'neutral'; title?: string; /** Where there is room for a sentence. */ said?: string }[] = []
  for (const id of mine.receives) {
    const inj = players[id]?.injury
    if (inj)
      out.push({
        text: `${surname(id)} ${injuryShort(inj)}`,
        tone: isOut(inj) ? 'neg' : 'warn',
        title: `${players[id]?.name}: ${injuryLabel(inj)}`,
        said: `${players[id]?.name} is ${injuryWords(inj)}`,
      })
  }
  for (const id of [...mine.receives, ...mine.sends]) {
    const f = analysis.form[id]
    if (!f) continue
    const getting = mine.receives.includes(id)
    const good = getting ? f.kind === 'buy-low' : f.kind === 'sell-high'
    const word = getting ? (f.kind === 'buy-low' ? 'buy low' : 'buying high') : f.kind === 'sell-high' ? 'sell high' : 'selling low'
    out.push({
      text: `${word}: ${f.name}`,
      tone: good ? 'pos' : 'warn',
      title: formText(f),
    })
  }
  if (mine.cuts.length)
    out.push({
      text: `you drop ${mine.cuts.map(surname).join(', ')}`,
      tone: 'neutral',
      title: 'Players you’d drop to stay under the roster limit',
    })
  for (const s of col.read?.sides ?? []) for (const p of s.problems) out.push({ text: p, tone: 'neg' })
  return out
}
