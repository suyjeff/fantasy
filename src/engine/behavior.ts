// How this league actually trades, and what that says about a new offer.
//
// Kept deliberately light. Nothing here knows anyone's personality; it reads
// three things the transaction log does show:
//
//   engagement  waiver claims and free-agent pickups. A manager who never
//               touches their roster rarely answers a trade offer either.
//   history     trades made, this season and last (matched by owner), with
//               whom, in what shapes, and how lopsided accepted deals were at
//               today's values.
//   perception  owners judge offers by the public rankings, not by this
//               model. A deal the model likes that the consensus calls fair
//               is the one that gets accepted.

import { dealTier, LOPSIDED, tradeValue, type Currency, type DealTier } from './currency'
import { faabSweetener, faabTradeValue, type Faab } from './faab'
import { formText, type Momentum } from './momentum'
import type { LeagueHistory } from '@/data/useLeagueData'
import type { TradeIdea } from './trades'
import type { PlayerMap, SleeperTransaction } from '@/data/types'

export type TeamBehavior = {
  rosterId: number
  /** Completed waiver and free-agent adds this season. */
  moves: number
  trades: number
  tradesLast: number
  /** Trades with each other roster, both seasons. */
  partners: Record<number, number>
  /** Positions received and sent in trades. */
  bought: Record<string, number>
  sold: Record<string, number>
  /** Rank of `moves` in the league, 0 (least active) to 1 (most). */
  engagement: number
  /** The last week they did anything this season (an add, a drop, a trade, a change to their starters), or null for nothing. */
  lastWeek: number | null
  /**
   * Checked out, by the log alone (DORMANT): next to no roster moves all season and no trade; or a quiet season (well
   * under the league's median moves) that has also gone still, with no move, drop, trade or lineup change for a
   * stretch scaled to how often this league moves. Rank alone cannot say it: someone is always least active, and a
   * settled contender that stopped adding players weeks ago is not checked out.
   */
  dormant: boolean
}

/**
 * When a manager reads as checked out. `few`: at most `share` of the league's median adds, and no more than `moves`.
 * Idle: under `idleShare` of the median adds, and nothing at all for `weeks`, or `spacing` times the league's usual gap
 * between one manager's adds when that is longer.
 */
export const DORMANT = { share: 0.15, moves: 2, weeks: 5, idleShare: 0.5, spacing: 3 }

export type TradeRecord = {
  season: string
  week: number
  sides: { rosterId: number; got: string[] }[]
  picks: number
  shape: string
  /** |value one side got − value the other got| at today's market, this season's trades only. */
  gap: number | null
}

export type LeagueBehavior = {
  teams: Record<number, TeamBehavior>
  trades: TradeRecord[]
  /** Trades by shape, e.g. "2-for-1": 3. */
  shapes: Record<string, number>
  /** Median value gap of accepted trades this season, pts/wk at today's prices. */
  medianGap: number | null
  movesTotal: number
}

const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const tradesFrom = (txs: SleeperTransaction[], season: string, map?: Record<number, number>): TradeRecord[] =>
  txs
    .filter((t) => t.type === 'trade' && t.status === 'complete')
    .map((t) => {
      const ids = t.roster_ids.map((r) => (map ? map[r] : r)).filter((r): r is number => r != null)
      const got: Record<number, string[]> = {}
      for (const [pid, rid] of Object.entries(t.adds ?? {})) {
        const r = map ? map[rid] : rid
        if (r != null) (got[r] ??= []).push(pid)
      }
      const sides = ids.map((rosterId) => ({ rosterId, got: got[rosterId] ?? [] }))
      const counts = sides.map((s) => s.got.length).sort((a, b) => b - a)
      const shape =
        counts.length !== 2 ? `${counts.length}-team` : counts[0] === 0 ? 'picks only' : counts[1] === 0 ? `${counts[0]}-for-picks` : `${counts[0]}-for-${counts[1]}`
      return { season, week: t.leg, sides, picks: t.picks, shape, gap: null }
    })

export const leagueBehavior = (input: {
  rosterIds: number[]
  season: string
  transactions: SleeperTransaction[]
  history: LeagueHistory | null
  players: PlayerMap
  market: Record<string, number>
  /** Each week's lineups, where the league has them: a change to a team's starters is activity too. */
  matchupsByWeek?: Record<number, { roster_id: number; starters?: string[] | null }[]>
}): LeagueBehavior => {
  const { rosterIds, players, market } = input
  const teams: Record<number, TeamBehavior> = {}
  for (const r of rosterIds) teams[r] = { rosterId: r, moves: 0, trades: 0, tradesLast: 0, partners: {}, bought: {}, sold: {}, engagement: 0.5, lastWeek: null, dormant: false }

  let movesTotal = 0
  let leagueLast = 0
  const touch = (rid: number, week: number) => {
    const t = teams[rid]
    if (!t || !(week > 0)) return
    t.lastWeek = Math.max(t.lastWeek ?? 0, week)
    leagueLast = Math.max(leagueLast, week)
  }
  for (const t of input.transactions) {
    if (t.status !== 'complete') continue
    if (t.type === 'trade') for (const rid of t.roster_ids) touch(rid, t.leg)
    if (t.type !== 'waiver' && t.type !== 'free_agent') continue
    // A drop is a manager at work too, even with nothing added.
    for (const rid of Object.values(t.drops ?? {})) touch(rid, t.leg)
    for (const rid of Object.values(t.adds ?? {})) {
      if (teams[rid]) {
        teams[rid].moves++
        movesTotal++
        touch(rid, t.leg)
      }
    }
  }
  // Engagement as a rank, ties sharing, so one hyperactive manager does not flatten everyone else.
  const sorted = [...rosterIds].sort((a, b) => teams[a].moves - teams[b].moves)
  for (const r of rosterIds) {
    const below = sorted.filter((x) => teams[x].moves < teams[r].moves).length
    const equal = sorted.filter((x) => teams[x].moves === teams[r].moves).length
    teams[r].engagement = rosterIds.length > 1 ? (below + (equal - 1) / 2) / (rosterIds.length - 1) : 0.5
  }

  const value = (ids: string[]) => ids.reduce((a, id) => a + Math.max(0, market[id] ?? 0), 0)
  const current = tradesFrom(input.transactions, input.season).map((t) => {
    // Only player-for-player deals have a gap we can price; picks have no value in this model.
    if (t.sides.length === 2 && t.sides.every((x) => x.got.length) && !t.picks) t.gap = Math.round(Math.abs(value(t.sides[0].got) - value(t.sides[1].got)) * 100) / 100
    return t
  })
  const last = input.history ? tradesFrom(input.history.transactions, input.history.season, input.history.rosterMap) : []
  for (const t of [...current, ...last]) {
    const isLast = t.season !== input.season
    for (const side of t.sides) {
      const team = teams[side.rosterId]
      if (!team) continue
      if (isLast) team.tradesLast++
      else team.trades++
      for (const other of t.sides) if (other.rosterId !== side.rosterId) team.partners[other.rosterId] = (team.partners[other.rosterId] ?? 0) + 1
      for (const pid of side.got) {
        const pos = players[pid]?.pos
        if (pos) team.bought[pos] = (team.bought[pos] ?? 0) + 1
      }
      for (const other of t.sides) {
        if (other.rosterId === side.rosterId) continue
        for (const pid of other.got) {
          const pos = players[pid]?.pos
          if (pos) team.sold[pos] = (team.sold[pos] ?? 0) + 1
        }
      }
    }
  }
  // A week whose starters differ from the week before is a manager setting a lineup.
  const weeks = Object.keys(input.matchupsByWeek ?? {})
    .map(Number)
    .sort((a, b) => a - b)
  const prior: Record<number, string> = {}
  for (const w of weeks)
    for (const m of input.matchupsByWeek![w] ?? []) {
      const set = [...(m.starters ?? [])].filter((id) => id && id !== '0').sort().join(',')
      if (!set) continue
      if (prior[m.roster_id] != null && prior[m.roster_id] !== set) touch(m.roster_id, w)
      prior[m.roster_id] = set
    }
  // Checked out: next to nothing all season while the league's median manager kept moving; or a quiet season gone
  // still for longer than this league usually goes between one manager's moves.
  const typical = median(rosterIds.map((r) => teams[r].moves)) ?? 0
  const window = Math.max(DORMANT.weeks, typical > 0 ? Math.round((DORMANT.spacing * leagueLast) / typical) : DORMANT.weeks)
  for (const r of rosterIds) {
    const t = teams[r]
    const few = typical >= 5 && t.moves <= Math.min(DORMANT.moves, DORMANT.share * typical) && t.trades === 0
    const idle = leagueLast >= window + 1 && leagueLast - (t.lastWeek ?? 0) >= window && t.moves < DORMANT.idleShare * typical && t.trades === 0
    t.dormant = few || idle
  }
  const shapes: Record<string, number> = {}
  for (const t of [...current, ...last]) shapes[t.shape] = (shapes[t.shape] ?? 0) + 1
  return {
    teams,
    trades: [...current, ...last].sort((a, b) => (a.season === b.season ? b.week - a.week : b.season.localeCompare(a.season))),
    shapes,
    medianGap: median(current.map((t) => t.gap).filter((g): g is number => g != null)),
    movesTotal,
  }
}

// ---- How a chance is said ----
//
// Nobody reads "23%" off a trade card as a probability, and the read is not one to the point: it is judgment with a
// few hand-set weights. So every surface says it in words, from one scale, in the colour of its band; the index
// stays underneath for sorting, for the meters and for anyone who hovers. The words are spread over where offers
// actually land (src/engine/__tests__/acceptCalibration.test.ts): a fair suggestion mostly reads possible to very likely, a
// steep ask a long shot or unrealistic, and a deal its tier rules out (lopsided, nonsense) no chance.

export type Band = 'no chance' | 'unrealistic' | 'long shot' | 'possible' | 'likely' | 'very likely'
/** A band's colour: the app's tone tokens, and `mid` (--ff-mid, src/shared/lib/themes midInk) for the coin flips between amber and green. */
export type OddsTone = 'pos' | 'mid' | 'warn' | 'neg'
export type OddsLabel = { band: Band; label: string; tone: OddsTone; strong: boolean }

/** The bands, lowest first: each from `min` (index, 0–100) up to the next one's. `strong` sets the ends in a heavier weight. */
export const ODDS_SCALE: readonly (OddsLabel & { min: number })[] = [
  { band: 'no chance', label: 'No chance', min: 0, tone: 'neg', strong: true },
  { band: 'unrealistic', label: 'Unrealistic', min: 3, tone: 'neg', strong: false },
  { band: 'long shot', label: 'Long shot', min: 10, tone: 'warn', strong: false },
  { band: 'possible', label: 'Possible', min: 25, tone: 'mid', strong: false },
  { band: 'likely', label: 'Likely', min: 50, tone: 'pos', strong: false },
  { band: 'very likely', label: 'Very likely', min: 70, tone: 'pos', strong: true },
]
/** The least index each band starts at. */
export const ODDS_MIN = Object.fromEntries(ODDS_SCALE.map((b) => [b.band, b.min])) as Record<Band, number>

const scaleOf = (index: number) => {
  let at = ODDS_SCALE[0]
  for (const b of ODDS_SCALE) if (index >= b.min) at = b
  return at
}
/** The word for an index, the same everywhere a read is shown (and after your grades move it). */
export const bandOf = (index: number): Band => scaleOf(index).band
/** An index as people read it: the word, its colour, and whether it is set heavier. The one helper every surface uses. */
export const oddsLabel = (index: number): OddsLabel => {
  const { band, label, tone, strong } = scaleOf(index)
  return { band, label, tone, strong }
}
/** A chance from 0 to 1 (a joint "all say yes" included), labelled by the band its index falls in. */
export const oddsLabelOf = (p: number) => oddsLabel(Math.round(p * 100))
/** In a sentence: "a long shot they accept", "likely they accept". */
export const oddsPhrase = (index: number) => {
  const b = bandOf(index)
  return b === 'no chance' ? 'no chance they accept' : b === 'unrealistic' ? 'unrealistic to expect a yes' : b === 'long shot' ? 'a long shot they accept' : `${b} they accept`
}
/**
 * The second opinion a close call on the odds earns, by the word the card shows: a coin flip ("possible") could go
 * either way; "likely" is no sure thing. Null for any other band: a long shot is not close, and "very likely" is
 * never second-guessed. `many`: every other team has to say yes.
 */
export const oddsCaveat = (index: number, many = false): string | null => {
  const b = bandOf(index)
  const who = many ? ', all of them' : ''
  return b === 'possible' ? `Possible they accept${who}, but it could go either way.` : b === 'likely' ? `Likely they accept${who}, but it is not a sure thing.` : null
}
/** For a tooltip: the word and the index behind it, "Likely · 64 in 100". */
export const oddsTitle = (index: number) => `${oddsLabel(index).label} · ${index} in 100`

/**
 * The most each tier of lopsidedness may read, as a chance (currency.ts dealTier). A clear overpay reads a long shot
 * at best; a lopsided deal, or one that would never happen, no chance, whatever else is true.
 */
export const TIER_CAP: Record<Exclude<DealTier, 'fair'>, number> = { overpay: 0.2, lopsided: 0.02, nonsense: 0.01 }

/**
 * The read's weights, on the log-odds scale. Judgment, not fit (one league has too few trades), each small enough
 * that no single one decides, and set so the words mean what they say on the offers the app makes
 * (src/engine/__tests__/acceptCalibration.test.ts): an even deal with an ordinary manager reads about a coin flip, one that
 * fills a need for an active manager likely, a steep ask a long shot.
 *
 * Version 2 (ACCEPT_VERSION). Version 1 counted their lineup change in full both ways (+0.9 per pt/wk) on top of the
 * consensus overpay (−0.45 per pt/wk), so asking for a starter was charged twice, once as the points he scores and
 * again as what he is worth, and nearly every "Trade for him" package read under 5%.
 */
export const ACCEPT = {
  /** Where an even deal that does nothing for them starts, before who they are. */
  base: -0.05,
  /** Their lineup gain, per pt/wk, up to `max`. */
  gain: { per: 0.45, max: 2.5 },
  /** Their lineup loss, per pt/wk, up to `max`: lighter, since the consensus term already prices most of what they give up. */
  loss: { per: 0.25, max: 4 },
  /** What they appear to give away, by consensus, per pt/wk. */
  give: 0.25,
  /**
   * What they appear to win, per pt/wk, up to `max`: overpaying a little does help, but lightly, since a player worth
   * more to them usually also lifts their lineup, which the gain term has counted (the mirror of `loss` on the other side).
   */
  win: { per: 0.15, max: 3 },
  /** A clear overpay (the tier) costs this much more, and `per` pt/wk past the line. */
  overpay: { step: 0.3, per: 0.15 },
  /** From the least to the most active manager in the league, ±half of this. */
  engagement: 0.6,
  /** Per trade on record (last season's at half), up to `max`; `none` with no trade at all. */
  history: { per: 0.15, max: 3, none: -0.15 },
  /** Has traded with you before. */
  partner: 0.3,
  /** Each player past a 1-for-1. */
  body: 0.15,
  /** A team on a losing run near the bubble wants a move (momentum.ts urgency, −0.6 to 1). */
  urgency: 0.4,
  /** Checked out by the log (TeamBehavior.dormant). */
  dormant: 1.5,
  /** The most a deal can read before your grades: nobody takes an unsolicited offer every time. */
  ceiling: 0.9,
}
/** The read's version, stored with each grade so a residual is measured on the scale it was graded on (src/engine/grades). */
export const ACCEPT_VERSION = 2

/** Version 1's terms for who the manager is (engagement ±0.4, +0.25 per trade to 3), to take them back out of a v1 grade. */
export const ACCEPT_V1_MANAGER = { engagement: 0.8, per: 0.25, max: 3 }

/**
 * What the read adds for who a manager is (activity, trade history, checked out), as of now, on this version and on
 * version 1. A version-1 grade is moved onto this read by taking v1's out and putting these back (src/engine/grades
 * gradedX), so a manager the log now marks checked out is not charged for it twice. "Has traded with you" is left
 * out: it is the same in both versions and depends on who graded.
 */
export const managerTerms = (team: TeamBehavior | null | undefined): { v1: number; v2: number } => {
  if (!team) return { v1: 0, v2: 0 }
  const W = ACCEPT
  const history = team.trades + 0.5 * team.tradesLast
  const v2 = W.engagement * (team.engagement - 0.5) + (history > 0 ? W.history.per * Math.min(W.history.max, history) : W.history.none) - (team.dormant ? W.dormant : 0)
  const V1 = ACCEPT_V1_MANAGER
  const v1 = V1.engagement * (team.engagement - 0.5) + V1.per * Math.min(V1.max, history)
  return { v1, v2 }
}

export type AcceptRead = {
  /** 0–100: how likely they are to say yes, shown as its band's word (oddsLabel) and used to sort. Judgment, set to read sensibly, not fitted. */
  index: number
  band: Band
  /** How lopsided the deal reads to them, from fair to nonsense (currency.ts dealTier). */
  tier: DealTier
  /** The highest logit the tier allows, kept when your grades move the read; null for a fair deal. */
  cap: number | null
  /** The log says this manager has checked out (TeamBehavior.dormant), and the read already counts it. */
  dormant?: boolean
  /** Whether the cap held the read down: the tier, not the manager, set these odds (src/engine/grades learns nothing from it). */
  capped: boolean
  /** Value they give minus value they get, as the consensus rankings price it, moved by recent form (momentum.ts). */
  perceivedAsk: number | null
  /** FAAB to add so the deal reads as fair to them, in dollars, when money can close the gap. */
  faab: number | null
  reasons: string[]
  /** The same reasons, each marked as helping (pos) or hurting (neg) the chance they say yes. */
  signals: { text: string; tone: 'pos' | 'neg' | 'neutral' }[]
  /** The log-odds behind `index`, so your grades can move it (src/engine/grades). */
  logit: number
  /** Your own grade of this deal, once applied. */
  graded?: 'yes' | 'maybe' | 'no' | null
  /** Graded "no way", or it asks for a player you said they won't move. */
  ruledOut?: boolean
}

const logistic = (x: number) => 1 / (1 + Math.exp(-x))
const logit = (p: number) => Math.log(p / (1 - p))

/**
 * How an offer is likely to land: ACCEPT's terms added on the log-odds scale, then the deal's tier as a ceiling.
 *
 *   their lineup       +0.45 per pt/wk they gain (to +1.125); −0.25 per pt/wk they lose (to −1)
 *   perceived value    −0.25 per pt/wk they appear to give away, by consensus; +0.15 per pt/wk they appear to win (to +0.45)
 *   engagement         ±0.3 from the least to the most active manager; −1.5 more for one the log says has checked out
 *   trade history      +0.15 per trade, to +0.45; −0.15 with none; +0.3 if they have traded with you
 *   extra bodies       −0.15 per player past a 1-for-1
 *   urgency            +0.4 at most for a long losing run on the playoff bubble, down to −0.24 for a long winning run
 *                      with a safe spot (momentum.ts); an urgent team also discounts an overpay by up to 30% when the
 *                      deal makes it better right away
 *
 * Each term only ever moves one way as its input does, so a bigger ask never reads likelier and a bigger gain for them
 * never reads less likely. Recent form moves the price itself rather than adding a term: a player off a dud reads
 * cheaper to the room, one off a spike dearer, by at most 15% of his value (momentum.ts FORM).
 *
 * Over all of that sits the deal's tier (currency.ts dealTier). A clear overpay costs 0.3 more, and 0.15 per pt/wk past
 * the line, and reads 20% at most (a long shot); a lopsided deal 2% at most; something for nothing, a star for spare
 * parts or a starter for a bench scrap 1% at most, and its reason leads the signals. No deal reads past 90% before your
 * grades. FAAB in the deal (`idea.faab`) counts toward what they get at its capped trade value (faab.ts), so it can even
 * a small gap but never buys a star.
 */
export const acceptRead = (
  idea: TradeIdea,
  me: number,
  behavior: LeagueBehavior | null,
  perceived: Record<string, number> | null,
  currency?: Currency,
  faab?: Faab | null,
  momentum?: Momentum | null,
): AcceptRead => {
  const signals: AcceptRead['signals'] = []
  const say = (text: string, tone: 'pos' | 'neg' | 'neutral') => signals.push({ text, tone })
  // Recent form, as the room prices it this week: a player off a dud cheaper, one off a spike dearer. Applied to
  // whichever price the read uses (consensus, or the trade market the deal was valued on), as a shift in the ask.
  const form = momentum?.form ?? {}
  const base = perceived ?? momentum?.market ?? null
  const moved = (ids: string[]) => ids.filter((id) => form[id])
  const shiftOf = (ids: string[], owned: boolean) => {
    if (!base || !ids.length) return 0
    const now: Record<string, number> = {}
    for (const id of ids) now[id] = Math.max(0, base[id] ?? 0) * form[id].factor
    return tradeValue(ids, now, currency, owned) - tradeValue(ids, base, currency, owned)
  }
  const shift = shiftOf(moved(idea.get), true) - shiftOf(moved(idea.give), false)
  // Consensus value, priced the way people price it: streamers cheap, their own drafted players dear.
  // FAAB already in the deal (the builder's), at its capped trade value: what they get for it, or pay.
  const dollars = idea.faab ?? 0
  const faabIn = faab && dollars ? Math.sign(dollars) * faabTradeValue(faab, Math.abs(dollars)) : 0
  const perceivedAsk = perceived ? tradeValue(idea.get, perceived, currency, true) - tradeValue(idea.give, perceived, currency, false) + shift - faabIn : null
  const ask = perceivedAsk ?? idea.valueAsk + shift - faabIn
  // How lopsided it reads, on the same prices (form included), with each player's standing as a floor.
  const ids = [...idea.get, ...idea.give]
  const prices = base ? Object.fromEntries(ids.map((id) => [id, Math.max(0, base[id] ?? 0) * (form[id]?.factor ?? 1)])) : null
  const tierOf = (extra: number) =>
    dealTier({ gives: idea.get, gets: idea.give, prices, currency, faab: faab && dollars + extra ? { dollars: dollars + extra, value: faabIn + (extra ? faabTradeValue(faab, extra) : 0) } : null })
  const tier = tierOf(0)
  const bad = tier.tier === 'lopsided' || tier.tier === 'nonsense'
  // A small overpay can be evened with FAAB; it counts for them at its (capped) trade value, and the read assumes it
  // is added. A deal that is lopsided as it stands is read as it stands: the FAAB is offered only as the fix, when it
  // would make it a real offer.
  let sweetener = faab ? faabSweetener(faab, me, ask) : null
  const evened = sweetener ? tierOf(sweetener) : tier
  if (evened.tier === 'lopsided' || evened.tier === 'nonsense') sweetener = null
  // The deal the read is on: with the sweetener when it is assumed added, so its figures (the overpay below
  // included) are the sweetened ones and the advice to add it shows in the odds.
  const judged = sweetener && !bad ? evened : tier
  const level = judged.tier
  const askNet = sweetener && !bad ? ask - faabTradeValue(faab!, sweetener) : ask
  // A team on a losing run wants a move, and pays a little more for one that helps it now.
  const mood = momentum?.teams[idea.partnerId]
  const urgency = mood?.urgency ?? 0
  const helpsNow = (idea.perWeek?.[0]?.theirs ?? idea.theirGain) > 0.25
  const W = ACCEPT
  const discount = 1 - 0.3 * Math.max(0, urgency) * (helpsNow ? 1 : 0)
  const gain = idea.theirGain
  let x =
    W.base +
    (gain >= 0 ? W.gain.per * Math.min(gain, W.gain.max) : -W.loss.per * Math.min(-gain, W.loss.max)) -
    W.give * discount * Math.max(0, askNet) +
    W.win.per * Math.min(W.win.max, Math.max(0, -askNet)) +
    W.urgency * urgency
  if (mood?.text) say(mood.text, urgency > 0 ? 'pos' : 'neg')
  // The players whose form moves the price, strongest first, two at most: what you ask for off a dud (they let him
  // go cheap) or off a spike (they hold him dear), and what you send off a spike (it reads well) or a dud.
  const formSignals = [...moved(idea.get).map((id) => ({ id, mine: false })), ...moved(idea.give).map((id) => ({ id, mine: true }))]
    .sort((a, b) => form[b.id].z - form[a.id].z)
    .slice(0, 2)
  for (const { id, mine } of formSignals) {
    const f = form[id]
    const good = mine === (f.kind === 'sell-high')
    const note = good ? (mine ? 'sell high' : 'buy low') : mine ? 'reads low to them' : 'they price him high'
    say(`${f.name} ${formText(f)}, ${note}`, good ? 'pos' : 'neg')
  }
  if (level === 'overpay') {
    // Steeper than the linear term, the further past the line it is.
    x -= W.overpay.step + W.overpay.per * Math.max(0, judged.gives - judged.gets - LOPSIDED.overpay.gap)
    say(judged.text!, 'neg')
  }
  if (perceivedAsk != null) {
    if (sweetener) say(`add $${sweetener} FAAB to make it look fair`, 'pos')
    // A deal past fair has said so in its tier's own words.
    else if (tier.tier === 'fair') {
      if (perceivedAsk > 1.5) say('experts would call it an overpay for them', 'neg')
      else if (perceivedAsk < -0.5) say('experts say they win it', 'pos')
      else say('experts call it fair', 'neutral')
    }
  } else if (sweetener) say(`add $${sweetener} FAAB to even it`, 'pos')
  const team = behavior?.teams[idea.partnerId]
  if (team) {
    x += managerTerms(team).v2
    if (team.dormant) {
      say(
        team.moves <= DORMANT.moves || team.lastWeek == null
          ? `checked out: ${team.moves || 'no'} roster move${team.moves === 1 ? '' : 's'} all season`
          : `checked out: nothing since week ${team.lastWeek}`,
        'neg',
      )
    } else if (team.engagement >= 0.75) say('one of the most active managers', 'pos')
    else if (team.engagement <= 0.25) say('rarely changes their roster', 'neg')
    if (team.trades + team.tradesLast > 0) say(`${team.trades + team.tradesLast} trade${team.trades + team.tradesLast === 1 ? '' : 's'} on record`, 'pos')
    else say('no trades on record', 'neg')
    if (team.partners[me]) {
      x += W.partner
      say('has traded with you before', 'pos')
    }
  }
  x -= W.body * Math.max(0, idea.give.length + idea.get.length - 2)
  x = Math.min(x, logit(W.ceiling))
  // The tier's ceiling. A deal that would never happen, or that no manager takes, says why before anything else.
  const cap = level === 'fair' ? null : logit(TIER_CAP[level])
  const capped = cap != null && x > cap
  if (capped) x = cap
  if (bad) signals.unshift({ text: tier.text!, tone: 'neg' })
  const index = Math.round(logistic(x) * 100)
  return {
    index,
    band: bandOf(index),
    tier: level,
    dormant: !!team?.dormant,
    cap,
    capped,
    perceivedAsk: perceivedAsk == null ? null : Math.round(perceivedAsk * 100) / 100,
    faab: sweetener,
    reasons: signals.map((s) => s.text),
    signals,
    logit: x,
  }
}
