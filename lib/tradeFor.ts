// "Trade for him": a few offers for one player on another roster, built from yours.
//
// Two sources, the same two Assistant GM's find_trades reads for a named target: the league-wide trade search's deals
// that already land him, and every one or two of your ten most valuable tradeable players offered for him alone, each
// priced week by week like any other deal. The trade read (behavior.ts acceptRead) then says how each would land, and
// three are picked to differ in what they are for: the one they are likeliest to take, the one best for your lineup,
// and a consolidation or the most even of the rest. Kept pure, so the sheet and its tests pick the same three.

import { ODDS_MIN, oddsPhrase, type AcceptRead } from './behavior'
import { UNTRADED_POSITIONS } from './currency'
import { dealFromIdea, type Deal } from './deal'
import { scoreTrades, type TradeIdea, type TradeTeam } from './trades'
import type { PlayerMap } from './types'

/** How many of your players, most valuable first, packages are built from. */
export const PACKAGE_POOL = 10

/**
 * What you could send for one player: each of your `pool` most valuable tradeable players alone, then every pair of
 * them. Kickers and defenses are left out (nobody trades for them), and so is the target himself.
 */
export const packageGives = (mine: string[], target: string, price: (id: string) => number, players: PlayerMap, pool = PACKAGE_POOL): string[][] => {
  const top = mine
    .filter((id) => id !== target && !UNTRADED_POSITIONS.has(players[id]?.pos ?? ''))
    .sort((a, b) => price(b) - price(a))
    .slice(0, pool)
  return [...top.map((x) => [x]), ...top.flatMap((x, i) => top.slice(i + 1).map((y) => [x, y]))]
}

const ideaKey = (i: Pick<TradeIdea, 'partnerId' | 'give' | 'get'>) => `${i.partnerId}|${[...i.give].sort().join(',')}>${[...i.get].sort().join(',')}`

/**
 * Every deal on the table for `target`: the search's deals with his team that get him (`searched`, as found), then the
 * packages built around him that the search did not already have, priced on one scorer.
 */
export const targetPackages = (
  input: Omit<Parameters<typeof scoreTrades>[0], 'deals' | 'partner'> & { partner: TradeTeam; target: string; searched?: TradeIdea[] },
): TradeIdea[] => {
  const { target, partner, searched = [] } = input
  if (!input.horizon.length || !partner.players.includes(target)) return []
  const known = searched.filter((i) => i.partnerId === partner.rosterId && i.get.includes(target))
  const seen = new Set(known.map(ideaKey))
  const price = (id: string) => input.tradeMarket[id] ?? 0
  const deals = packageGives(input.me.players, target, price, input.players)
    .map((give) => ({ give, get: [target] }))
    .filter((d) => !seen.has(ideaKey({ partnerId: partner.rosterId, ...d })))
  return [...known, ...scoreTrades({ ...input, deals })]
}

// ---------- Picking three ----------

/** The parts of a trade read the picks look at (behavior.ts AcceptRead, your grades applied). */
export type TradeForRead = Pick<AcceptRead, 'index' | 'band' | 'tier' | 'signals'> & Partial<Pick<AcceptRead, 'ruledOut' | 'faab'>>
export type TradeForOption = { idea: TradeIdea; read: TradeForRead }

/** What a pick is for. A deal can be more than one (the likeliest offer can also be the best for you). */
export type PickRole = 'likeliest' | 'value' | 'consolidate' | 'even' | 'alt'
export const ROLE_LABEL: Record<PickRole, string> = {
  likeliest: 'Likeliest',
  value: 'Best for you',
  consolidate: 'Consolidation',
  even: 'Most even',
  alt: 'Also worth a look',
}

/** A reason in Assistant GM's tagging: + helps, − hurts, · neither. */
export type TaggedReason = { sign: '+' | '−' | '·'; text: string }
export type TradeForPick = TradeForOption & { roles: PickRole[]; why: TaggedReason }

/**
 * Why there is nothing to offer: nothing could be priced; every deal is one you graded out; nothing you can spare
 * matches his value; every deal that reads fair costs your lineup more than he adds; the only ones with a chance cost
 * your lineup; or none is even a long shot.
 */
export type TradeForEmpty = 'none' | 'ruled-out' | 'short' | 'costs-you' | 'chance-costs-you' | 'long-shots'

export type TradeForPlan = { picks: TradeForPick[]; priced: number; viable: number; empty: TradeForEmpty | null }

/** Worth showing: not graded out, reads fair (or a small overpay on their side) to them, at least a long shot, and not a hole in your lineup. */
export const isViable = (o: TradeForOption) => !o.read.ruledOut && (o.read.tier === 'fair' || o.read.tier === 'overpay') && o.read.index >= ODDS_MIN['long shot'] && o.idea.myGain > -0.5

/** The least chance a "Best for you" pick should have, when any deal has it: a real chance, "possible" or better; below it, an offer is mostly a wish. */
export const VALUE_FLOOR = ODDS_MIN.possible

/** The Trades page's sorts, so a pick means what the same word means there. */
const likelyKey = (o: TradeForOption) => o.read.index + 4 * Math.min(1, o.idea.myGain) + 0.001 * o.idea.myGain
const valueKey = (o: TradeForOption) => o.idea.myGain + 0.0001 * o.read.index
const evenKey = (o: TradeForOption) => o.idea.mutual + 0.05 * (o.idea.myGain + o.idea.theirGain)
const altKey = (o: TradeForOption) => (o.read.index / 100) * Math.max(0.1, o.idea.myGain + 0.5)

const best = (xs: TradeForOption[], key: (o: TradeForOption) => number) => xs.reduce<TradeForOption | null>((b, x) => (!b || key(x) > key(b) ? x : b), null)

const one = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`

/** The one line a pick shows, for the job it was picked for, from the engine's own reasons. */
export const whyOf = (o: TradeForOption, role: PickRole): TaggedReason => {
  const { idea, read } = o
  // Best for you: what you give up for it (the card already shows the net gain).
  // FAAB the read assumes is added (acceptRead's sweetener) is part of what you send, so the line says so.
  const plus = read.faab ? `, plus $${read.faab} FAAB` : ''
  if (role === 'value') {
    if (idea.myGain <= 0.05) return { sign: idea.myGain < -0.05 ? '−' : '·', text: `what you send${plus} costs your lineup as much as he adds` }
    if (idea.myCost < 0.05) return { sign: '+', text: `what you send is bench depth${plus}: your lineup doesn’t miss it` }
    if (idea.myCost <= 1) return { sign: '+', text: `what you send costs your lineup only ${idea.myCost.toFixed(1)}/wk${plus}` }
    return { sign: '·', text: `what you send costs your lineup ${idea.myCost.toFixed(1)}/wk${plus}; he more than makes it up` }
  }
  if (role === 'consolidate') return { sign: '+', text: `${idea.give.length} for ${idea.get.length}${read.faab ? ` and $${read.faab} FAAB` : ''}: opens a roster spot for you` }
  if (role === 'even')
    return idea.myGain > 0.05 && idea.theirGain > 0.05
      ? { sign: '+', text: `both lineups gain: you ${one(idea.myGain)}, them ${one(idea.theirGain)}/wk` }
      : { sign: '·', text: `closest to even: you ${one(idea.myGain)}, them ${one(idea.theirGain)}/wk` }
  // Likeliest (and the rest): what makes them say yes, strongest first.
  if (idea.fills) return { sign: '+', text: `fills their ${idea.fills.slot} hole, ${idea.fills.before.toFixed(1)} to ${idea.fills.after.toFixed(1)}` }
  if (idea.theirGain >= 0.25) return { sign: '+', text: `they gain ${idea.theirGain.toFixed(1)}/wk` }
  if (read.faab) return { sign: '+', text: `with $${read.faab} FAAB added, it reads as fair to them` }
  const pos = read.signals.find((s) => s.tone === 'pos')
  if (pos) return { sign: '+', text: pos.text }
  return { sign: '·', text: oddsPhrase(read.index) }
}

/**
 * Three offers that differ in what they are for, from every deal priced for the target:
 *
 *   1. Likeliest: the one they are likeliest to take (the Trades page's "likely" sort), among the deals that help your
 *      lineup when any do.
 *   2. Best for you: the most your lineup gains, among deals with a real chance (VALUE_FLOOR) when any have one. When
 *      the likeliest is also the best for you, it carries both labels.
 *   3. Consolidation, when neither of the first two sends more than it gets and one does; else the most even deal.
 *      Both come from the deals that help you with a real chance, where there are any.
 *
 * Short of three, the best of the rest by gain times odds ("Also worth a look") fills in. Only viable deals are
 * picked; with none, `empty` says why.
 */
export const pickTradeFor = (options: TradeForOption[]): TradeForPlan => {
  const ok = options.filter(isViable)
  const plan = (picks: TradeForPick[], empty: TradeForEmpty | null): TradeForPlan => ({ picks, priced: options.length, viable: ok.length, empty })
  if (!ok.length) return plan([], emptyReason(options))
  const picks: TradeForPick[] = []
  const used = new Set<TradeForOption>()
  const add = (o: TradeForOption | null, role: PickRole) => {
    if (!o) return
    const had = picks.find((p) => p.idea === o.idea)
    if (had) return void had.roles.push(role)
    used.add(o)
    picks.push({ ...o, roles: [role], why: whyOf(o, role) })
  }
  // Likeliest among the deals that help you, where any do: a yes to an offer that costs your lineup is no win.
  const helps = ok.filter((o) => o.idea.myGain > 0.05)
  add(best(helps.length ? helps : ok, likelyKey), 'likeliest')
  // Best for you among the deals with a real chance (possible or better), where any have one.
  const real = ok.filter((o) => o.read.index >= VALUE_FLOOR)
  add(best(real.length ? real : ok, valueKey), 'value')
  // The rest come from deals that help you and have a real chance, where there are any.
  const sound = (o: TradeForOption) => o.idea.myGain > 0.05 && o.read.index >= VALUE_FLOOR
  const rest = () => {
    const xs = ok.filter((o) => !used.has(o))
    const good = xs.filter(sound)
    return good.length ? good : xs
  }
  const consolidating = picks.some((p) => p.idea.give.length > p.idea.get.length)
  const merger = consolidating ? null : best(rest().filter((o) => o.idea.give.length > o.idea.get.length), evenKey)
  if (merger) add(merger, 'consolidate')
  else add(best(rest(), evenKey), 'even')
  while (picks.length < 3 && rest().length) add(best(rest(), altKey), 'alt')
  return plan(picks, null)
}

const emptyReason = (options: TradeForOption[]): TradeForEmpty => {
  if (!options.length) return 'none'
  const open = options.filter((o) => !o.read.ruledOut)
  if (!open.length) return 'ruled-out'
  const fair = open.filter((o) => o.read.tier === 'fair' || o.read.tier === 'overpay')
  if (!fair.length) return 'short'
  if (fair.every((o) => o.idea.myGain <= -0.5)) return 'costs-you'
  // Here none that spares your lineup is a long shot (it would be viable). Some that cost it may be: say so.
  return fair.some((o) => o.read.index >= ODDS_MIN['long shot']) ? 'chance-costs-you' : 'long-shots'
}

// ---------- Offers as they leave the sheet ----------

/**
 * The deal an offer opens in the builder: the players, and the FAAB the trade read assumed you add (acceptRead's
 * sweetener), so the builder reads it at the same odds the card showed.
 */
export const offerDeal = (me: number, idea: Pick<TradeIdea, 'partnerId' | 'give' | 'get'>, faab?: number | null): Deal => {
  const deal = dealFromIdea(me, idea.partnerId, idea.give, idea.get)
  return faab && faab > 0 ? { ...deal, faab: [{ from: me, to: idea.partnerId, dollars: faab }] } : deal
}

/** What an offer sends, in words: "A + B", with any FAAB the read assumed ("A + B + $5 FAAB"). */
export const sendText = (give: string[], name: (id: string) => string, faab?: number | null) => [...give.map(name), ...(faab ? [`$${faab} FAAB`] : [])].join(' + ')

/** Why there is no offer, for the sheet (to you) and for a question to Assistant GM (from you). */
export const EMPTY_TEXT: Record<TradeForEmpty, { you: (team: string) => string; me: (team: string) => string }> = {
  none: {
    you: () => 'There is nothing on your roster to price a deal for him with.',
    me: () => 'There is nothing on my roster to price a deal for him with.',
  },
  'ruled-out': {
    you: (team) => `You told the trade read ${team} won’t move him, so no offer is suggested.`,
    me: (team) => `I told the trade read ${team} won’t move him.`,
  },
  short: {
    you: (team) => `Nothing you could send matches what ${team} thinks he’s worth: every package reads as lopsided to them.`,
    me: (team) => `Nothing I could send matches what ${team} thinks he’s worth: every package reads as lopsided to them.`,
  },
  'costs-you': {
    you: () => 'Every package that reads as fair to them costs your lineup more than he adds.',
    me: () => 'Every package that reads as fair to them costs my lineup more than he adds.',
  },
  'chance-costs-you': {
    you: (team) => `The only packages ${team} might take cost your lineup more than 0.5/wk; the rest aren’t even long shots.`,
    me: (team) => `The only packages ${team} might take cost my lineup more than 0.5/wk; the rest aren’t even long shots.`,
  },
  'long-shots': {
    you: (team) => `No package is even a long shot: ${team} would turn each one down, by the trade read.`,
    me: (team) => `No package is even a long shot: ${team} would turn each one down, by the app’s trade read.`,
  },
}

/** The question one card's Ask GM sends. */
export const offerPrompt = (o: TradeForOption, team: string, name: (id: string) => string) =>
  `Should I offer ${sendText(o.idea.give, name, o.read.faab)} to ${team} for ${o.idea.get.map(name).join(' + ')}?`

/** The question "Ask GM to pick" sends: the offers side by side, or, with none, how to get him at all and why not. */
export const pickPrompt = (target: string, team: string, plan: Pick<TradeForPlan, 'picks' | 'empty'>, name: (id: string) => string) =>
  plan.picks.length
    ? `Which offer for ${target} should I send ${team}? ${plan.picks
        .map(
          (k, i) =>
            `${i + 1}) ${sendText(k.idea.give, name, k.read.faab)}${k.idea.get.length > 1 ? ` for ${k.idea.get.map(name).join(' + ')}` : ''} (${k.roles.map((r) => ROLE_LABEL[r].toLowerCase()).join(' and ')}: ${oddsPhrase(k.read.index)}, ${k.idea.myGain >= 0 ? '+' : '−'}${Math.abs(k.idea.myGain).toFixed(1)}/wk for me)`,
        )
        .join('; ')}.`
    : `How could I get ${target} from ${team}? ${plan.empty ? EMPTY_TEXT[plan.empty].me(team) : 'The app found no offer to suggest.'}`

/**
 * The note under fewer than three offers, in the words of `isViable`: of everything priced, only these read fair to
 * them, have a real chance, and don't cost your lineup much.
 */
export const fewerNote = (shown: number, priced: number, team: string) =>
  shown === 1
    ? `Only one of the ${priced} offers priced reads as fair to ${team}, is at least a long shot and doesn’t cost your lineup more than 0.5/wk.`
    : `Only ${shown === 2 ? 'two' : shown} of the ${priced} offers priced read as fair to ${team}, are at least long shots and don’t cost your lineup more than 0.5/wk.`
