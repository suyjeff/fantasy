// The Team tab: the lineup, start or sit, waivers and what to bid, and the roster with its news.

import { contextReasons } from '@/engine/contextNotes'
import { availabilityReader, type FaSort, type PosFilter } from '@/engine/availability'
import type { BidAdvice } from '@/engine/faab'
import { optimalLineup, slotName, type LineupPlayer } from '@/engine/lineup'
import { dropCandidates } from '@/engine/moves'
import { checkLineup, closestStart, freshNews, lineupRowsOf, newsPulledAt, slotStrengths, teamKpis } from '@/engine/myTeam'
import { findFreeAgents, freeAgents as freePool, startableAt } from '@/engine/playerList'
import { myPlayoffs } from '@/engine/playoffMode'
import { benchIds, rosterRows } from '@/engine/roster'
import { scoutTeam, type ScoutFact } from '@/engine/scout'
import { pairSwaps } from '@/engine/swaps'
import { addFacts, bidNote, bidOn, bidReasons, faabStanding, holdFaab, pickupNote, streamBoard, streamPicks, streamPositions, streamWeeks, tier, weeksToPlay } from '@/engine/waiverRead'
import { waiverTargets } from '@/engine/waiverTargets'
import { streamReasons, waiverPlan, type StreamPos } from '@/engine/waivers'
import type { NewsItem } from '@/data/news'
import { compact, fmt, fmtSigned, listAnd, ordinal, signedPct } from '@/shared/lib/format'
import { availabilityText } from '@/shared/lib/labels'
import { objectOf, pronouns } from '@/shared/lib/pronoun'
import { startSitEnv, startSitRead, startSitSeeds, type Read } from '@/yours/startSitRead'
import { chance, count, dollars, fig, gameText, line, maybePlayer, NONE, playerRef, projection, said, share, signed } from '../refs'
import { aheadWeek, holdOf, once, playoffsOf, statusOf, trendingOf, weekOf, type Session } from '../session'
import type { Bid, Fact, Figure, FreeAgentsSlice, LineupSlice, NewsLine, ReasonLine, RosterLine, RosterSlice, StartSitSlice, StreamersSlice, WaiverMove, WaiversSlice, WaiverSlice } from '../types'
import { scoreNow } from './week'

const mine = (s: Session) => (s.me != null ? s.analysis.teamById[s.me] : null)
export const reasonsOn = (s: Session, id: string): ReasonLine[] => contextReasons(s.data.context[id], s.data.players).map(line)
/** "23k adds on Sleeper today". */
const addsText = (n: number) => `${compact(n)} adds on Sleeper today`
export const readOn = (s: Session, id: string): Figure | null => (s.reads[id] ? said(s.reads[id].pct, signedPct(s.reads[id].pct)) : null)
export const posRankOf = (s: Session, id: string) => (s.analysis.marketRanks[id] ? `${s.data.players[id]?.pos ?? ''}${s.analysis.marketRanks[id]}` : null)
export const newsLine = (n: NewsItem): NewsLine => ({ headline: n.headline, text: n.body ?? '', source: n.source, at: n.at })
/** The scout's sentence with its unit as the app writes it. */
export const perWeek = (summary: string | null) => summary && summary.replaceAll('/wk)', ' pts/wk)')
/** What a team is good and bad at. While the reveal holds the ranking, without its schedule: that is told in power scores. */
export const scoutOf = (s: Session, id: number) => once(s, `scout:${id}`, () => scoutTeam(s.data, holdOf(s) ? { ...s.analysis, powerById: {} } : s.analysis, s.models, id))
export const fact = (f: ScoutFact): Fact => ({
  key: f.key,
  label: f.label,
  value: f.unit === 'rank' ? said(f.value, f.value > 0 ? 'easy' : 'tough') : signed(f.value),
  unit: f.unit === '/wk' ? 'pts/wk' : f.unit,
  detail: f.detail,
  good: f.value > 0,
  players: f.players ?? [],
})

// ---------- Lineup ----------

/** The lineup as set and the best one still open to you: whoever has kicked off stays where he is, in it or out of it. */
const openLineup = (s: Session, open: (id: string) => boolean): ReturnType<typeof checkLineup> => {
  const { data, analysis: { slots } } = s
  const me = mine(s)
  const check = checkLineup(data, s.analysis)
  if (!me || !check || me.players.every(open)) return check
  const proj = data.projections ?? {}
  const set = slots.map((_, i) => me.roster.starters?.[i]).map((id) => (id && id !== '0' ? id : null))
  const stays = (id: string | null): id is string => id != null && !open(id)
  const player = (id: string): LineupPlayer => ({ id, fpos: data.players[id]?.fpos ?? [], pts: proj[id] ?? 0 })
  const free = slots.flatMap((_, i) => (stays(set[i]) ? [] : [i]))
  const best = optimalLineup(free.map((i) => slots[i]), me.players.filter((id) => data.players[id] && open(id)).map(player))
  const seats = set.map((id, i) => (stays(id) ? player(id) : best.assignments[free.indexOf(i)]))
  const plan = pairSwaps(slots, set, seats)
  return { ...check, best: best.total + set.filter(stays).reduce((a, id) => a + (proj[id] ?? 0), 0), plan, changes: plan.count }
}

export const lineup = (s: Session): LineupSlice | null => {
  const { data, analysis } = s
  const me = mine(s)
  if (!me) return null
  const week = aheadWeek(s)
  const proj = data.projections ?? {}
  const on = week === weekOf(s).week
  const scoreOf = (id: string) => (on ? scoreNow(s, id) : ({ kind: 'proj', value: fig(proj[id]) } as const))
  const open = (id: string) => !on || scoreOf(id).kind === 'proj'
  const check = openLineup(s, open)
  const rows = lineupRowsOf(analysis, check, once(s, 'slots', () => slotStrengths(data, analysis, 'ahead')))
  const kpis = teamKpis(data, analysis)
  const close = !data.projections || (on && weekOf(s).now.started) ? null : closestStart(data.players, me.players, rows, proj)
  const sitting = benchIds(me).filter((id) => (proj[id] ?? 0) > 0 && open(id)).sort((a, b) => proj[b] - proj[a])
  /** Up to three who could take a slot, the change it needs first: four is as many as start or sit weighs. */
  const against = (r: (typeof rows)[number]) => {
    if (r.id && !open(r.id)) return []
    const into = r.swap ?? r.shift
    const could = sitting.filter((id) => id !== into && data.players[id].fpos.some((f) => r.eligible.includes(f)))
    const ids = [...(into ? [into] : []), ...could].slice(0, 3)
    return r.id || ids.length > 1 ? ids.map((id) => playerRef(s, id)) : []
  }
  return {
    week,
    current: fig(check?.current),
    best: fig(check?.best),
    changes: check?.changes ?? 0,
    rows: rows.map((r) => {
      const into = r.swap ?? r.shift
      return {
        index: r.i,
        slot: r.slot,
        player: maybePlayer(s, r.id),
        score: r.id ? scoreOf(r.id) : { kind: 'proj', value: fig(0) },
        game: gameText(s, r.id ? data.players[r.id]?.team : null, week),
        swap: into ? { player: playerRef(s, into), gain: signed((proj[into] ?? 0) - (r.id ? (proj[r.id] ?? 0) : 0)) } : null,
        sit: r.sit,
        against: against(r),
      }
    }),
    bench: benchIds(me)
      .map((id) => ({ player: playerRef(s, id), score: scoreOf(id), game: gameText(s, data.players[id]?.team, week) }))
      .sort((a, b) => (b.score.value.n ?? 0) - (a.score.value.n ?? 0) || a.player.name.localeCompare(b.player.name)),
    closest: close && { start: playerRef(s, close.start), bench: playerRef(s, close.bench), gap: fig(close.gap) },
    rank: kpis?.rank ?? null,
    teams: analysis.teams.length,
  }
}

// ---------- Start or sit ----------

const envOf = (s: Session) =>
  once(s, 'startsit', () => {
    const w = weekOf(s)
    return startSitEnv({ lg: { ...s.lg, memo: new Map() }, reads: s.reads, slate: w.slate, slateProj: w.proj, slateTotals: w.totals, status: availabilityReader(s.data, s.analysis, Date.now()) })
  })

/** What the call says beyond its figures, in the web's words (features/startsit). */
const asides = (s: Session, r: Read, mode: 'players' | 'combos', name: (key: string) => string): ReasonLine[] => {
  const v = r.verdict
  if (!v) return []
  const { players } = s.data
  const short = (id: string) => r.short[id] ?? playerRef(s, id).short
  const he = (key: string) => (mode === 'combos' ? 'they' : pronouns(players[key]?.pos).he)
  const out: string[] = []
  if (r.reads.length) out.push(`Counts your ${r.reads.length === 1 ? 'projection' : 'projections'} for ${listAnd(r.reads.map((x) => `${short(x.id)} (${signedPct(x.pct)})`))}.`)
  if (r.outside) out.push(`${r.options.length > 2 ? 'None of them' : 'Neither'} would start for you this week.`)
  if (r.benched.length) {
    const many = r.benched.length > 1
    const names = r.benched.map(short).join(' and ')
    out.push(mode === 'players' ? `${names} ${many ? 'have' : 'has'} no slot in your lineup this week.` : `${names} wouldn’t start: your lineup has better at ${many ? 'their spots' : `${pronouns(players[r.benched[0]]?.pos).his} spot`}.`)
  }
  for (const o of r.outranked) out.push(`${name(o.key)} projects more, but adds less: ${he(o.key)}’d push out ${short(o.pushes)} (${fmt(o.pts)}).`)
  if (v.basis === 'odds')
    out.push(
      `You’re the ${v.lean === 'ceiling' ? 'underdog' : 'favorite'}: ${name(v.pick)}’s ${v.lean === 'ceiling' ? 'bigger weeks' : 'steadier floor'} win${v.lean === 'ceiling' ? '' : 's'} you more often${v.dMean < -0.05 ? `, though ${name(v.next)} projects more` : ''}.`,
    )
  return out.map((text) => ({ tone: 'neutral', label: null, text }))
}

/** Two to four players, or two pairs. With nobody named, your roster's closest call. */
export const startSit = (s: Session, arg: { mode: 'players' | 'combos'; players: string[]; sets: string[][] }): StartSitSlice => {
  const { mode } = arg
  const seeds = once(s, 'seeds', () => startSitSeeds(s.data, s.analysis, s.reads))
  const ids = arg.players.length ? arg.players : (seeds.call ?? [])
  const sets = arg.sets.length ? arg.sets : (seeds.combo ?? [[], []])
  const r = startSitRead(envOf(s), mode, ids, sets)
  const v = r.verdict
  const option = (key: string) => r.options.find((o) => o.key === key)
  const name = (key: string) => listAnd((option(key)?.ids ?? [key]).map((id) => r.short[id] ?? playerRef(s, id).short))
  const pick = v && option(v.pick)
  const cur = v ? option(v.next) : undefined
  return {
    problem: r.problem,
    pick: v?.pick ?? null,
    points: signed(v?.dMean),
    odds: pick?.win != null && cur?.win != null ? said(pick.win - cur.win, `${fmtSigned((pick.win - cur.win) * 100, 1)}%`) : NONE,
    why: r.why,
    tip: r.tip,
    options: r.options.map((o) => ({ key: o.key, players: o.ids.map((id) => playerRef(s, id)), exp: fig(o.sum.mean), top: share(o.top) })),
    players: Object.values(r.players).map((p) => ({
      player: playerRef(s, p.id),
      floor: fig(p.sum.p10, 0),
      ceiling: fig(p.sum.p90, 0),
      boom: chance(p.sum.boom),
      bust: chance(p.sum.bust),
      play: chance(p.outlook.play, p.outlook.play === 0 ? 'out' : null),
      game: p.game,
      day: p.day,
      matchup: p.matchup && { tone: p.matchup.dir === 'favorable' ? 'pos' : p.matchup.dir === 'unfavorable' ? 'neg' : 'neutral', label: null, text: `${p.matchup.opp} allows the ${rankWords(p.matchup.rank, p.matchup.n)} points to ${p.matchup.pos}s` },
    })),
    // How the defenses stack up is already in each player's `matchup`, with its rank.
    reasons: [...asides(s, r, mode, name), ...r.reasons.filter((x) => !/ draws a (soft|tough) matchup /.test(String(x.text))).map(line)],
    // What would turn the call round.
    scenarios: r.scenarios.filter((x) => x.toward !== v?.pick).map((x) => ({ text: x.text })),
  }
}
const rankWords = (rank: number, n: number) => (rank === 1 ? 'most' : rank === n ? 'fewest' : rank <= n / 2 ? `${ordinal(rank)}-most` : `${ordinal(n + 1 - rank)}-fewest`)

// ---------- Waivers ----------

/** The playoff weeks a gain is counted over: "week 17", "weeks 15–17". */
const span = (po: number[]) => (po.length === 1 ? `week ${po[0]}` : `weeks ${po[0]}–${po[po.length - 1]}`)

/** What every waiver screen rests on: the weeks you still play, who would start for you, and who you could cut. */
const wire = (s: Session) =>
  once(s, 'wire', () => {
    const { data, analysis, models } = s
    const pm = myPlayoffs(data, s.me)
    const po = playoffsOf(s)
    const st = s.me != null ? po.status(s.me) : null
    const weeks = weeksToPlay(pm, st)
    const targets = s.me == null ? [] : waiverTargets(data, analysis, { pool: Infinity, limit: Infinity, weeks: weeks ?? undefined })
    const drops = s.me == null ? [] : dropCandidates(analysis, s.me, models.perceived)
    return { weeks, po: weeks?.length ? weeks : null, note: pickupNote(pm, st, po), targets, drops, gains: Object.fromEntries(targets.map((t) => [t.id, t.add])) as Record<string, number> }
  })
const adviceOn = (s: Session, id: string, gain: number) => bidOn(s.models, s.analysis, { id, gain, pos: s.data.players[id]?.pos ?? '', trending: trendingOf(s)[id] ?? 0, playoffWeeks: wire(s).po })
const bidOf = (s: Session, b: BidAdvice | null): Bid | null => {
  if (!b) return null
  const min = s.models.faab?.minBid ?? 0
  // A bid of the minimum shows as one.
  const least = b.tier === 'stream' || (b.low === b.high && b.bid <= min)
  return { bid: dollars(b.bid), note: (!least && bidNote(b, min, s.models.faab?.going.n ?? 0)) || null, reasons: bidReasons(b).map(line) }
}

/** The case for an add: what the experts and the rest of Sleeper think, and who else wants him. */
const caseFor = (s: Session, id: string): ReasonLine[] => {
  const pos = s.data.players[id]?.pos ?? ''
  const { experts: x, hot, rivals } = addFacts(s.data, s.analysis, id, pos, trendingOf(s)[id] ?? 0)
  const out: ReasonLine[] = []
  if (x) {
    const [theirs, ours, him] = [`${pos}${x.theirs}`, `${pos}${x.ours}`, objectOf(pos)]
    const text = x.ahead || x.behind ? `Experts rank ${him} ${theirs}, we rank ${pos === 'DEF' ? 'it' : him} ${ours}` : `Experts rank ${him} ${theirs}${x.ours ? ', and so do we' : ''}`
    out.push({ tone: x.ahead ? 'pos' : 'neutral', label: null, text })
  }
  if (hot) out.push({ tone: hot === 'hot' ? 'warn' : 'neutral', label: null, text: addsText(trendingOf(s)[id] ?? 0) })
  if (rivals) out.push({ tone: 'warn', label: null, text: `${rivals} ${rivals === 1 ? 'other team needs' : 'other teams need'} ${pos === 'RB' ? 'an' : 'a'} ${pos} most and may bid` })
  return [...out, ...reasonsOn(s, id)]
}

/** The case for a stash: a note of his that is one, or else who wants him. */
const stashText = (s: Session, x: { id: string; pos: string; trend: number }) => {
  const [note] = reasonsOn(s, x.id)
  if (note?.tone === 'pos') return oneLine(note)
  return x.trend >= 1000 ? addsText(x.trend) : `One of the best free agent ${x.pos}s`
}
/** A note as one line: "More work with Bowers out: about 2.1 more points a week while he is out". */
const oneLine = (note: ReasonLine) => (note.label ? `${note.label}: ${note.text.charAt(0).toLowerCase()}${note.text.slice(1)}` : note.text)

export const waivers = (s: Session): WaiversSlice => once(s, 'waivers', () => planned(s))
const planned = (s: Session): WaiversSlice => {
  const { data, analysis, models } = s
  const { note, targets, drops, po } = wire(s)
  const faab = models.faab
  if (s.me == null) return { faab: null, hold: false, note, moves: [] }
  const plan = waiverPlan(data, analysis, s.me, { targets, drops, playoffWeeks: po })
  const week = po ? po[0] : (data.horizon[0]?.week ?? null)
  const minimum: Bid | null = faab && { bid: dollars(faab.minBid), note: null, reasons: [] }
  const moves: WaiverMove[] = [
    ...plan.upgrades.map((u): WaiverMove => {
      const bid = adviceOn(s, u.id, u.gain)
      return { kind: 'add', player: playerRef(s, u.id), gain: signed(u.gain), gainOf: po ? span(po) : 'pts/wk', drop: maybePlayer(s, u.drop), bid: bidOf(s, bid), text: u.slot ? `Starts at ${slotName(u.slot)}` : (caseFor(s, u.id)[0]?.text ?? '') }
    }),
    ...plan.streams.map((x): WaiverMove => {
      const at = x.week ?? week
      const game = at != null ? gameText(s, data.players[x.id]?.team, at) : null
      const where = game && game !== 'BYE' ? ` ${game.replace('@', 'at')}` : ''
      const over = x.vs ? `${playerRef(s, x.vs).name}: ${fmt(data.horizon[0]?.pts[x.vs] ?? 0)}.` : `You have no ${x.pos} playing.`
      const later = (x.later ?? []).map((l) => ` Week ${l.week}: ${l.proj > 0 ? fmt(l.proj) : 'bye'}.`).join('')
      return { kind: 'stream', player: playerRef(s, x.id), gain: signed(x.gain), gainOf: at != null ? `week ${at}` : 'this week', drop: maybePlayer(s, x.drop), bid: minimum, text: `Projected ${fmt(x.proj)}${where}. ${over}${later}` }
    }),
    ...plan.stashes.map((x): WaiverMove => ({ kind: 'stash', player: playerRef(s, x.id), gain: signed(x.value), gainOf: 'over a free agent', drop: null, bid: minimum, text: stashText(s, x) })),
    ...plan.handcuffs.map((h): WaiverMove => {
      const starter = playerRef(s, h.starter).name
      return { kind: 'handcuff', player: playerRef(s, h.id), gain: fig(analysis.horizon.perWeek[h.id] ?? 0), gainOf: 'pts/wk', drop: null, bid: minimum, text: h.risk ? `Starts if ${playerRef(s, h.starter).short} sits this week` : `Backs up ${starter}` }
    }),
  ]
  const money = faabStanding(faab, s.me)
  return { faab: faab && { left: dollars(money.mine), richer: money.richer }, hold: !!faab && holdFaab(plan), note, moves }
}

export const freeAgents = (s: Session, arg: { pos: string; sort: FaSort; query: string; limit: number }): FreeAgentsSlice => {
  const { data, analysis } = s
  const { positions, flex } = startableAt(analysis.slots)
  const status = statusOf(s)
  const { gains } = wire(s)
  const metrics = { week: (data.horizonSource === 'projections' ? data.horizon[0]?.pts : null) ?? {}, value: analysis.market, trend: trendingOf(s), gain: gains }
  const pool = once(s, 'free', () => freePool(data.players, positions, status))
  const ids = findFreeAgents({ players: data.players, pool, pos: arg.pos as PosFilter, query: arg.query, flex, perWeek: analysis.horizon.perWeek, metrics, sort: arg.sort, status })
  return {
    sort: arg.sort,
    positions: ['ALL', ...positions, ...(flex.length > 1 ? ['FLEX'] : [])],
    total: ids.length,
    rows: ids.slice(0, arg.limit).map((id) => ({
      player: playerRef(s, id),
      standing: availabilityText(status(id), undefined, true),
      week: metrics.week[id] ? fig(metrics.week[id]) : NONE,
      value: signed(analysis.market[id]),
      trend: metrics.trend[id] ? count(metrics.trend[id]) : NONE,
      gain: gains[id] > 0 ? signed(gains[id]) : NONE,
      bid: gains[id] > 0 ? dollars(adviceOn(s, id, gains[id])?.bid) : NONE,
    })),
  }
}

export const streamers = (s: Session, arg: { pos: string | null; week: number | null; limit: number }): StreamersSlice => {
  const { data, analysis } = s
  const positions = streamPositions(analysis.slots)
  const pos = positions.find((p) => p === arg.pos) ?? positions.at(-1) ?? ('DEF' as StreamPos)
  const weeks = streamWeeks(data, wire(s).weeks)
  const week = arg.week != null && weeks.includes(arg.week) ? arg.week : (weeks[0] ?? 0)
  const { stream } = streamBoard({ data, analysis, pos, week, weeks, lines: week === data.state.week ? s.statLines : null })
  // The horizon holds results where projections are missing: nothing to stream on.
  if (data.horizonSource !== 'projections') return { pos, positions, week: aheadWeek(s), weeks: [], problem: 'No projections yet for the weeks ahead.', mine: null, rows: [] }
  const picks = streamPicks(stream.rows)
  const teams = Object.keys(data.schedule?.opp ?? {}).length || 32
  const rows = [...stream.rows].sort((a, b) => b.proj - a.proj || a.id.localeCompare(b.id))
  return {
    pos,
    positions,
    week,
    weeks,
    problem: null,
    mine: stream.mine && { player: playerRef(s, stream.mine.id), proj: fig(stream.mine.proj) },
    rows: rows.slice(0, arg.limit).map((r) => ({
      player: playerRef(s, r.id),
      proj: fig(r.proj),
      vsMine: signed(r.vsMine),
      game: r.opp ? `${r.home === false ? '@' : 'vs'} ${r.opp}` : 'BYE',
      matchup: tier(r.matchup),
      reasons: [...streamReasons(r, pos, teams).map(line), ...reasonsOn(s, r.id)],
      pick: picks?.week.id === r.id ? 'week' : picks?.upside.id === r.id ? 'upside' : picks?.hold.id === r.id ? 'hold' : null,
    })),
  }
}

/** One player on the wire: what he adds, who goes, and what to bid. */
export const waiver = (s: Session, arg: { id: string }): WaiverSlice | null => {
  const { data, analysis, models } = s
  const { id } = arg
  if (!data.players[id]) return null
  const { targets, drops } = wire(s)
  const t = targets.find((x) => x.id === id)
  const bid = t && t.add > 0 ? adviceOn(s, id, t.add) : null
  const move = waivers(s).moves.find((m) => m.player.id === id) ?? null
  return {
    player: playerRef(s, id),
    standing: availabilityText(statusOf(s)(id), (r) => analysis.teamById[r]?.name),
    gain: t && t.add > 0 ? signed(t.add) : NONE,
    slot: t?.slot ? slotName(t.slot) : null,
    drop: maybePlayer(s, drops[0]),
    drops: drops.slice(0, 5).map((x) => playerRef(s, x)),
    bid: bidOf(s, bid),
    left: s.me != null ? dollars(models.faab?.remaining[s.me]) : NONE,
    // What the move says already isn't said again.
    reasons: caseFor(s, id).filter((r) => oneLine(r) !== move?.text),
    move,
  }
}

// ---------- Roster ----------

export const roster = (s: Session): RosterSlice | null => {
  const { data, analysis } = s
  const me = mine(s)
  if (!me) return null
  const week = aheadWeek(s)
  const { fresh, stories } = freshNews(data.players, me.players, newsPulledAt(data.players), s.news, Date.now())
  const row = (id: string, starting: boolean): RosterLine => {
    const ctx = data.context[id]
    return {
      player: playerRef(s, id),
      starting,
      week: projection(s, id, week),
      perWeek: fig(analysis.horizon.perWeek[id]),
      value: signed(analysis.market[id]),
      posRank: posRankOf(s, id),
      bye: ctx?.byes[0] ?? null,
      note: reasonsOn(s, id)[0] ?? null,
      read: readOn(s, id),
      news: stories[id] ? newsLine(stories[id]) : null,
      fresh: fresh.includes(id),
    }
  }
  const scout = scoutOf(s, me.rosterId)
  return {
    rows: rosterRows(me, data.league.roster_positions).flatMap((r) => (r.empty ? [] : [row(r.id, r.starter)])),
    strengths: scout.strengths.map(fact),
    weaknesses: scout.weaknesses.map(fact),
  }
}
