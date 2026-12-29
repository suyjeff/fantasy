// Waivers, read for a screen: which weeks a pickup still counts in, the streamers at a position, the case for each add and
// what to bid on him.

import type { LeagueData } from '@/data/loadLeague'
import type { StatLine } from '@/data/types'
import { compact, fmt } from '@/shared/lib/format'
import { objectOf } from '@/shared/lib/pronoun'
import type { Analysis } from './analysis'
import { contextReasons, sortedNotes } from './contextNotes'
import { suggestBid, type BidAdvice } from './faab'
import type { Models } from './models'
import type { WaiverPlan } from './waivers'
import { type StreamPos, type Allowed, WEEKLY_STREAM, pointsAllowed, positionSpread, impliedTotals, streamRows, type StreamRow } from './waivers'
import { myPlayoffs } from './playoffMode'
import type { Playoffs } from './playoffsNow'
import { bowlName } from './bracket'
import { placeName } from './bracketBoard'

const AHEAD = 3
export const POS_LABEL: Record<StreamPos, string> = { QB: 'quarterback', RB: 'running back', WR: 'receiver', TE: 'tight end', K: 'kicker', DEF: 'defense' }


/** A matchup as a short tier word with its tone: easy, neutral, tough. */
export const tier = (m: Allowed | null | undefined) => (!m ? null : m.index >= 1.12 ? 'easy' : m.index <= 0.88 ? 'tough' : 'avg')

/** The positions this league starts that are worth streaming: the ones a matchup moves most. */
export const streamPositions = (slots: Analysis['slots']) => {
  const startable = new Set(slots.flatMap((s) => s.eligible))
  return WEEKLY_STREAM.filter((p) => startable.has(p))
}

/**
 * The playoff weeks a pickup still counts in: only the ones you still play (a bye week buys you nothing), or this week's
 * placement or bowl game once you're out. Null when every week ahead counts.
 */
export const weeksToPlay = (pm: ReturnType<typeof myPlayoffs>, st: ReturnType<Playoffs['status']>) => {
  const lastGame = (st?.kind === 'out' || st?.kind === 'bowl') && st.game && st.game.state !== 'final' ? st.game.weeks : null
  return pm.on && pm.alive === true && pm.weeks.length ? pm.weeks : lastGame
}

/** What the playoffs change about a pickup, when they do. */
export const pickupNote = (pm: ReturnType<typeof myPlayoffs>, st: ReturnType<Playoffs['status']>, po: Pick<Playoffs, 'set' | 'winners' | 'losers'>) =>
  !st || po.winners?.champion != null
    ? po.winners?.champion != null && po.set
      ? { title: 'The season is over', body: 'No games left to play.' }
      : null
    : st.kind === 'bye'
      ? { title: 'Bye this week', body: `Pickups count from week ${pm.weeks[0] ?? ''}.` }
      : (st.kind === 'out' || st.kind === 'bowl') && st.game && st.game.state !== 'final'
        ? { title: st.kind === 'bowl' ? `${bowlName(po.losers)} week` : `Playing for ${st.game.place != null && po.winners ? placeName(po.winners, st.game.place).toLowerCase() : 'a place'}`, body: 'Only this week counts.' }
        : st.kind === 'out' || st.kind === 'bowl'
          ? { title: 'Your season is over', body: 'No games left to play.' }
          : null

/** The coming weeks to look at streamers over. */
export const streamWeeks = (data: LeagueData, bracketWeeks: number[] | null) =>
  data.horizon
    .map((h) => h.week)
    .filter((w) => !data.playoffWeeks.length || w <= Math.max(...data.playoffWeeks))
    .filter((w) => !bracketWeeks || bracketWeeks.includes(w))
    .slice(0, AHEAD)

/** Everyone you could stream at a position in a week, against the one you have. `lines` are that week's projected stat lines. */
export const streamBoard = ({ data, analysis, pos, week, weeks, lines }: { data: LeagueData; analysis: Analysis; pos: StreamPos; week: number; weeks: number[]; lines: Record<string, StatLine> | null }) => {
  const { players } = data
  // Season-to-date matchup tables need this season's results against this season's schedule.
  const ownSeason = !data.pointsSource.startsWith('proxy')
  const allowed = ownSeason ? pointsAllowed(data.weekPoints, data.valueWeeks, players, data.schedule, pos) : {}
  const starter = analysis.horizonStarter[pos] ?? 0
  const sd = positionSpread(ownSeason ? data.weekPoints : {}, data.valueWeeks, players, pos, starter)
  const totals = impliedTotals({ week, schedule: data.schedule, statLines: lines, market: data.market, players })
  const posSlots = (data.league.roster_positions ?? []).filter((s) => s === pos).length || 1
  const stream = streamRows({
    pos,
    week,
    aheadWeeks: weeks,
    players,
    rosteredBy: analysis.rosteredBy,
    myPlayers: analysis.myRosterId != null ? (analysis.teamById[analysis.myRosterId]?.players ?? []) : [],
    horizon: data.horizon,
    schedule: data.schedule,
    totals,
    allowed,
    statLines: lines,
    starter,
    sd,
    trending: data.trending,
    starts: posSlots,
  })
  return { stream, starter, posSlots }
}

/** The streamers worth naming: this week's best, the likeliest to boom, and the best to hold. */
export const streamPicks = (r: StreamRow[]) => {
  if (!r.length) return null
  const by = (f: (x: StreamRow) => number) => [...r].sort((a, b) => f(b) - f(a))[0]
  return {
    week: r[0],
    upside: by((x) => x.boom),
    hold: by((x) => x.ahead.reduce((a, w) => a + w.proj, 0)),
  }
}

/** The playoff weeks a gain is counted over: "wk 17", "wks 15–17". */
export const weekSpan = (po: number[]) => (po.length === 1 ? `wk ${po[0]}` : `wks ${po[0]}–${po[po.length - 1]}`)

/** The bid's basis in words, so a range of "$1-1" never has to explain itself. Empty when it is a price and the league
 *  has no bids on record (`bids`, Faab.going.n) to know one by. */
export const bidNote = (b: BidAdvice, min: number, bids: number) =>
  b.tier === 'stream' ? 'the minimum: streamers turn over weekly' : b.low === b.high && b.bid <= min ? 'the league minimum' : !bids ? '' : b.low === b.high ? `Players like him go for about $${b.low} here` : `Players like him go for $${b.low}–${b.high} here`

/** " · wk 17 9.4": a playoff stream's projection in your later playoff weeks, to hold him through them. */
export const laterText = (later?: { week: number; proj: number }[]) => (later?.length ? later.map((l) => ` · wk ${l.week} ${l.proj > 0 ? fmt(l.proj) : 'bye'}`).join('') : '')

// Bid reasons a move's bid already says in its own words; the rest stay with the case for the move.
const SHOWN_IN_BID = /^(League pays|Kickers and defenses|A hot add)/
export const bidReasons = (bid: BidAdvice) => bid.reasons.filter((r) => !SHOWN_IN_BID.test(r.text)).map((r) => ({ text: r.text, tone: r.tone }))

/** What to bid on him; null in a league with no FAAB. */
export const bidOn = (models: Models, analysis: Analysis, x: { id: string; gain: number; pos: string; trending: number; playoffWeeks?: number[] | null }): BidAdvice | null =>
  models.faab && analysis.myRosterId != null
    ? suggestBid(models.faab, analysis.myRosterId, { gain: x.gain, value: analysis.market[x.id] ?? 0, trending: x.trending, pos: x.pos, playoffWeeks: x.playoffWeeks?.length || undefined })
    : null

/** How many rivals are thinnest at his position, and so may bid. */
const rivalsAt = (analysis: Analysis, pos: string) => analysis.teams.filter((t) => t.rosterId !== analysis.myRosterId && analysis.needs[t.rosterId]?.worstPos === pos).length

/** The case for an add: where the experts have him against us, how fast he is being added, and who else wants him. */
export const addFacts = (data: LeagueData, analysis: Analysis, id: string, pos: string, trending: number) => {
  const ecr = data.consensus?.byId[id]
  const m = analysis.marketRanks[id]
  return {
    /** Position ranks, with who is higher on him when they are more than three apart. */
    experts: ecr?.posRank != null ? { theirs: Math.round(ecr.posRank), ours: m, ahead: m != null && ecr.posRank < m - 3, behind: m != null && ecr.posRank > m + 3 } : null,
    hot: trending >= 5000 ? ('hot' as const) : trending >= 200 ? ('rising' as const) : null,
    rivals: rivalsAt(analysis, pos),
  }
}

/** Real money and a judgement call: the league's going rate is a range, or a rival wants him too. */
export const closeBid = (analysis: Analysis, bid: BidAdvice, minBid: number, pos: string) => bid.bid > minBid && (bid.high > bid.low || rivalsAt(analysis, pos) > 0)

/** Your FAAB against the league's: how many have more, and the richest rival with what he holds. */
export const faabStanding = (faab: Models['faab'], me: number) => {
  const mine = faab ? (faab.remaining[me] ?? 0) : 0
  const rivals = Object.entries(faab?.remaining ?? {}).filter(([r]) => Number(r) !== me)
  return { mine, richer: rivals.filter(([, v]) => v > mine).length, rich: rivals.sort((a, b) => b[1] - a[1])[0] ?? null }
}

/** Your best add is worth too little to spend on. */
export const holdFaab = (plan: Pick<WaiverPlan, 'upgrades'>) => plan.upgrades.length > 0 && plan.upgrades[0].gain < 0.75

/** Why to stash him, in a line. */
export const stashWhy = (data: LeagueData, s: WaiverPlan['stashes'][number]) => {
  const context = data.context[s.id]
  const ctx = contextReasons(context, data.players)[0]
  // "Missed 6 of 12 games this season" is one phrase; the others are a claim and what is behind it.
  const join = ctx && sortedNotes(context)[0].kind === 'history' ? ' ' : ': '
  return ctx
    ? `${ctx.label}${typeof ctx.text === 'string' && ctx.text ? `${join}${ctx.text.charAt(0).toLowerCase()}${ctx.text.slice(1)}` : ''}`
    : s.trend >= 1000
      ? `A hot add (${compact(s.trend)} today): grab ${objectOf(s.pos)} first`
      : `One of the best ${s.pos}s left; not a starter for you yet`
}
