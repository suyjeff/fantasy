// Week and the trays over it: your matchup, what to do about it, the league's games and the NFL's.

import { gameStakes } from '@/engine/bracketBoard'
import { firstKickoff } from '@/engine/kickoff'
import { slotName } from '@/engine/lineup'
import { closestFirst, decidedBy, isOver, winText, type MatchupRead } from '@/engine/matchupRead'
import { kickoffDays, peersAt, playoffRoundOf, thinSides, weakSpots } from '@/engine/matchupPreview'
import { findMoves, type Move } from '@/engine/moves'
import { myPlayoffs } from '@/engine/playoffMode'
import { playoffHome, finalPlaces } from '@/engine/playoffRoad'
import { gameWinProb } from '@/engine/playoffPaths'
import { hasScores, opponentRow } from '@/engine/power'
import { revealSeenKey } from '@/engine/recap'
import { opensItself, revealRead, staleNow } from '@/engine/reveal'
import { benchIds, rosterRows } from '@/engine/roster'
import { nextGameOf } from '@/engine/sheets'
import { not, type SlateGame, type SlatePlayer, type SlateSide } from '@/engine/slate'
import { weeksToPlay } from '@/engine/waiverRead'
import { boxScore, type PtsKind } from '@/engine/weekNow'
import { ago, fmt, pct, recordText } from '@/shared/lib/format'
import { injuryLabel, injuryWords, isOut } from '@/shared/lib/labels'
import { isTeamUnit } from '@/shared/lib/pronoun'
import { readStored } from '@/shared/lib/storage'
import { capital, chance, dayText, fig, gameText, holdFor, maybePlayer, maybeTeam, nameOf, NONE, playerRef, projection, rosterId, said, sayPlayer, signed, share, surnameOf, teamRef, titled } from '../refs'
import { once, playoffsOf, weekOf, type Session } from '../session'
import type { SleeperMatchup } from '@/data/types'
import type { ChampionHead, Figure, GameRow, GameSlice, InjuryLine, LastResult, MatchupRow, MatchupSlice, MoveLine, NextGame, PastResult, PastWeekSlice, PlayoffHead, PlayingNow, RevealCard, Score, ScoreKind, SideScore, SlotSide, Stake, WeakSpot, WeekPhase, WeekSlice, WidgetSlice } from '../types'

export const score = (kind: ScoreKind, value: number | null | undefined): Score => ({ kind, value: fig(value) })

/** A player's week as it stands: his score, or his projection before kickoff. */
export const scoreNow = (s: Session, id: string): Score => {
  const w = weekOf(s)
  const x = w.now.of(id)
  return x ? score(x.kind, x.value) : score('proj', w.proj[id])
}
/** His box score on one line, once he has one. */
export const boxLine = (s: Session, id: string): string | null => {
  const x = weekOf(s).now.of(id)
  return (x && boxScore(x.line, s.data.players[id]?.pos ?? '').join(', ')) || null
}

/** A matchup as asked, `a` first; null when the two don't meet this week. */
const readOf = (s: Session, a: number, b: number) => weekOf(s).read(a, b)

/** What `a` has to beat `b` once their game this week is on. Null before, when the forecast says it, and in other weeks. */
export const liveChance = (s: Session, week: number, a: number, b: number): number | null => {
  const w = weekOf(s)
  const m = w.on && w.week === week ? readOf(s, a, b) : null
  return m?.started ? m.p : null
}

const side = (s: Session, m: MatchupRead, x: SlateSide, kind: PtsKind, p: number | null, c: MatchupRead['countA']): SideScore => ({
  team: teamRef(s, x.rosterId),
  record: s.analysis.seasonById[x.rosterId] ? recordText(s.analysis.seasonById[x.rosterId]) : '',
  score: score(m.started ? kind : 'proj', m.started ? x.banked : x.mu),
  expect: fig(x.mu),
  win: p == null ? NONE : said(p, winText(m, p)),
  final: c.final,
  playing: c.live,
  left: c.left,
})
/** A round over one of its games, where "Final" would say that it is over. */
const roundText = (round: string | null | undefined) => (round === 'Final' ? 'Title Game' : (round ?? null))
const matchupRow = (s: Session, m: MatchupRead): MatchupRow => ({
  a: side(s, m, m.a, m.kindA, m.p, m.countA),
  b: side(s, m, m.b, m.kindB, not(m.p), m.countB),
  started: m.started,
  over: isOver(m),
  close: m.close,
  round: roundText(playoffRoundOf(s.data, m.a.rosterId, m.b.rosterId, m.week)),
})

/** Your matchup this week, you first; null on a bye, out of season, or in a league you only look at. */
export const myMatchup = (s: Session): MatchupRead | null => {
  const opp = s.me == null || !weekOf(s).on ? null : weekOf(s).slate.managers[s.me]?.opponent
  return s.me != null && opp != null ? readOf(s, s.me, opp) : null
}

/** What this week's game does to a team: its playoff odds either way, or in the playoffs what the game is for. */
const stakeOf = (s: Session, t: number): Stake | null => {
  const po = playoffsOf(s)
  if (po.set) {
    const g = gameStakes(po, t, nameOf(s))
    // A game that can end your season has all three figures: where you stand, with a win, and with a loss. In the title
    // game they are only its win odds again.
    if (g?.kind === 'title') return g.gap > 0.9995 ? null : { label: 'Title odds', now: chance(po.status(t)?.title), win: said(g.gap, g.value), loss: chance(0, 'out') }
    return g && { win: said(null, g.value), loss: NONE, now: NONE, label: g.label }
  }
  const st = weekOf(s).slate.managers[t]?.stakes
  const now = s.models.forecast?.sim[t]
  return st ? { win: chance(st.win.playoffs, st.win.clinch), loss: chance(st.loss.playoffs, st.loss.clinch), now: chance(now?.playoffs, now?.clinch), label: 'Playoff odds' } : null
}

// ---------- Moves ----------

/** A headline on him from the last day, the only news worth a line. */
const storyOn = (s: Session, m: Move) => {
  const story = m.kind === 'news' && m.outId ? s.news[m.outId]?.[0] : undefined
  return story && story.at > Date.now() - 24 * 3600_000 ? story : null
}
/** A lineup slot inside a sentence: "superflex", "flex", "WR". */
const slotWord = (slot: string) => (slot === 'SF' || slot === 'SUPER_FLEX' ? 'superflex' : slot.endsWith('FLEX') ? 'flex' : slotName(slot))
type Said = Pick<MoveLine, 'title' | 'why' | 'brief'>
/** A sentence's end, which "Kyle Pitts Sr." has already. */
const stop = (text: string) => (text.endsWith('.') ? text : `${text}.`)
/** What to do, and the fact that makes it worth doing: a row has one over the other, and a banner has both as one sentence,
 *  `brief`. What the move is worth stands beside it, and what it opens has the rest. */
const saying = (s: Session, m: Move): Said => {
  const who = (id: string | null | undefined) => (id ? sayPlayer(s, id).text : 'nobody')
  const at = m.slot ? slotWord(m.slot) : ''
  const start = (title: string, why: string): Said => ({ title, why, brief: `${stop(why)} ${title}` })
  switch (m.kind) {
    case 'start': {
      const title = `Start ${who(m.inId)}`
      const he = m.inId && isTeamUnit(s.data.players[m.inId]?.pos) ? 'It’s' : 'He’s'
      const risk = m.play == null ? '' : `. ${he} ${pct(m.play)} to play`
      if (!m.outId) return { title, why: `Your ${at} slot is empty${risk}`, brief: `${title} at ${at}${risk}` }
      return { title, why: risk ? `${stop(`Over ${who(m.outId)}${at ? ` at ${at}` : ''}`)} ${risk.slice(2)}` : `Over ${who(m.outId)}${at ? ` at ${at}` : ''}`, brief: risk ? `${stop(`${title} over ${who(m.outId)}`)} ${risk.slice(2)}` : `${title} over ${who(m.outId)}` }
    }
    case 'fill':
      return start(`Add ${who(m.inId)}`, m.outId ? `${who(m.outId)} can’t score this week` : `Your ${at} slot is empty`)
    case 'cover': {
      const out = `${who(m.outId)} is ${injuryWords(m.status ?? '')}`
      if (m.inId) return start(`Add ${who(m.inId)}`, out)
      if (m.play === 0) return start(`Start ${who(m.backup)}`, out)
      return { title: `Start ${who(m.backup)}`, why: `If ${who(m.outId)} sits`, brief: `${stop(out)} Start ${who(m.backup)} if he sits` }
    }
    case 'bye': {
      const bye = !!m.outId && gameText(s, s.data.players[m.outId]?.team, m.week ?? 0) === 'BYE'
      return start(`Add ${who(m.inId)}`, m.outId ? `${who(m.outId)} ${bye ? 'has a bye' : 'can’t play'} in week ${m.week}` : `Your ${at} slot is empty in week ${m.week}`)
    }
    case 'add': {
      const title = `Add ${who(m.inId)}`
      return m.outId ? { title, why: `Drop ${who(m.outId)}`, brief: `${title}, drop ${who(m.outId)}` } : { title, why: at ? `He starts at ${at}` : null, brief: title }
    }
    case 'role': {
      const title = who(m.inId ?? m.outId)
      const why = `${m.last} carries and targets last game, ${m.inId ? 'up' : 'down'} from ${fmt(m.prior, 0)}`
      return { title, why, brief: `${title} had ${why}` }
    }
    case 'news': {
      const [title, why] = [who(m.outId), storyOn(s, m)?.headline ?? '']
      return { title, why, brief: `${title}: ${why}` }
    }
  }
}
/** This week's lineup is set player by player, as their games kick off: a move with one who has played is no move. */
const isLocked = (s: Session, m: Move) =>
  m.week === weekOf(s).week && [m.inId, m.outId, m.backup].some((id) => id && scoreNow(s, id).kind !== 'proj')
/** Once the playoffs are on, a move is for a week you still have a game in. News of your players is news all the same. */
const canHelp = (s: Session) => {
  const pm = myPlayoffs(s.data, s.me)
  const weeks = s.me == null ? null : weeksToPlay(pm, playoffsOf(s).status(s.me))
  return (m: Move) => m.kind === 'news' || m.kind === 'role' || !pm.on || (weeks != null && (m.week == null || weeks.includes(m.week)))
}
const movesOf = (s: Session): MoveLine[] => {
  if (s.me == null) return []
  const helps = canHelp(s)
  return findMoves(s.data, s.analysis, s.me, { perceived: s.models.perceived })
    .filter((m) => !isLocked(s, m) && helps(m) && (m.kind !== 'news' || storyOn(s, m)))
    .map((m) => ({
        key: m.key,
        kind: m.kind,
        week: m.week,
        ...saying(s, m),
        // What a backup is worth counts the chance he is needed, which a figure beside him can't say.
        worth: m.kind === 'cover' ? null : m.kind === 'news' ? said(null, ago(storyOn(s, m)!.at)) : m.kind === 'role' ? signed((m.last ?? 0) - (m.prior ?? 0), 0) : signed(m.gain),
        worthOf: m.kind === 'news' || m.kind === 'cover' ? null : m.kind === 'role' ? 'chances' : m.week != null ? 'pts' : 'pts/wk',
        tone: m.kind === 'news' ? 'neutral' : m.kind === 'role' && !m.inId ? 'warn' : 'pos',
        in: maybePlayer(s, m.inId),
        out: maybePlayer(s, m.outId),
        urgency: m.urgency,
      }))
}

// ---------- The NFL's games ----------

const gameState = (g: SlateGame) => (g.final ? 'final' : g.live ? 'live' : 'pre')
/** How much a game or a player matters: half the gap between a good one and a bad one, "±6%" of your win odds. */
const plusMinus = (gap: number): Figure => said(gap, `±${pct(gap / 2)}`)
const gameRow = (s: Session, g: SlateGame): GameRow => {
  const w = weekOf(s)
  const mine = s.me != null ? w.slate.managers[s.me] : undefined
  const it = mine?.games.find((x) => x.key === g.key)
  const at = w.now.scoreFor(g.home)
  return {
    key: g.key,
    away: g.away,
    home: g.home,
    date: g.date,
    day: dayText(g.date),
    state: gameState(g),
    clock: g.live ? w.now.clockOf(g) : null,
    awayScore: at?.them ?? null,
    homeScore: at?.us ?? null,
    mine: (it?.mine ?? []).map((id) => playerRef(s, id)),
    theirs: (it?.theirs ?? []).map((id) => playerRef(s, id)),
    swing: it ? plusMinus(it.swing) : NONE,
  }
}

const slotOf = (s: Session, side: SlateSide, id: string) => {
  const i = side.starters.indexOf(id)
  return i >= 0 && s.analysis.slots[i] ? slotName(s.analysis.slots[i].name) : ''
}
const ORDER = { live: 0, pre: 1, final: 2 }
/** Both sides' starters in game order: what is on now, then what is next, then what is over. */
const playingOf = (s: Session, m: MatchupRead): PlayingNow[] => {
  const w = weekOf(s)
  const rows = ([['mine', m.a], ['theirs', m.b]] as const).flatMap(([side, x]) =>
    x.starters.flatMap((id) => {
      const p = w.slate.byId[id]
      const g = p && m.gameOf(p.team)
      return p && g ? [{ side, x, p, g }] : []
    }),
  )
  rows.sort((a, b) => ORDER[gameState(a.g)] - ORDER[gameState(b.g)] || (a.g.date ?? '').localeCompare(b.g.date ?? '') || a.g.key.localeCompare(b.g.key) || b.p.expect - a.p.expect)
  return rows.map(({ side, x, p, g }) => ({
    player: playerRef(s, p.id),
    slot: slotOf(s, x, p.id),
    side,
    score: scoreNow(s, p.id),
    expect: fig(p.expect),
    game: gameText(s, p.team, w.week) ?? '',
    clock: w.now.of(p.id)?.clock ?? null,
    line: boxLine(s, p.id),
    day: dayText(g.date),
  })).map(({ day, ...r }) => ({ ...r, game: r.score.kind === 'proj' ? `${r.game}, ${day.split(',')[0]}` : r.game }))
}

const injuriesOf = (s: Session): InjuryLine[] => {
  if (s.me == null) return []
  const team = s.analysis.teamById[s.me]
  const starting = new Set(team.roster.starters ?? [])
  return team.players
    // One who has played this week is no longer in doubt.
    .filter((id) => s.data.players[id]?.injury && scoreNow(s, id).kind === 'proj')
    .map((id) => {
      const status = s.data.players[id].injury!
      const note = s.data.context[id]?.notes.find((n) => n.kind === 'status')
      return { player: playerRef(s, id), status: injuryLabel(status), play: share(note?.kind === 'status' ? note.play : isOut(status) ? 0 : null), starting: starting.has(id) }
    })
    .sort((a, b) => Number(b.starting) - Number(a.starting) || (b.play.n ?? 0) - (a.play.n ?? 0) || a.player.name.localeCompare(b.player.name))
}

// ---------- Week ----------

/** The weeks already played, first to last: all of them once the season is over. */
const pastWeeks = (s: Session): number[] => {
  const w = weekOf(s)
  return Object.keys(s.data.matchupsByWeek).map(Number).filter((x) => (!w.on || x < w.week) && hasScores(s.data.matchupsByWeek[x])).sort((a, b) => a - b)
}
const resultOf = (mine: number, theirs: number) => (mine > theirs ? 'W' : mine < theirs ? 'L' : 'T')
const pastResult = (s: Session, week: number): PastResult => {
  const ms = s.data.matchupsByWeek[week]
  const mine = ms.find((m) => m.roster_id === s.me)
  const other = opponentRow(ms, mine)
  return { week, result: mine && other ? resultOf(mine.points, other.points) : null, mine: fig(mine?.points), theirs: fig(other?.points), opponent: maybeTeam(s, other?.roster_id) }
}
/** The last week, playoffs and all; null when you had no game in it. */
const lastResult = (s: Session): LastResult | null => {
  const week = pastWeeks(s).at(-1)
  const last = week == null ? null : pastResult(s, week)
  return last?.opponent ? last : null
}
/** Your next games past this week's, three at most: from the forecast where it is the coming week's, else the league's schedule. */
const nextUp = (s: Session): NextGame[] => {
  if (s.me == null) return []
  const { data, models, me } = s
  const w = weekOf(s)
  const now = w.on ? w.week : w.week - 1
  const soon = nextGameOf(models, me)
  return data.futureWeeks.filter((x) => x > now).flatMap((week): NextGame[] => {
    if (soon?.week === week) return [{ week, opponent: teamRef(s, soon.opp), win: chance(soon.p) }]
    const row = data.matchupsByWeek[week]?.find((m) => m.roster_id === me)
    const opp = opponentRow(data.matchupsByWeek[week] ?? [], row)?.roster_id
    return opp == null ? [] : [{ week, opponent: teamRef(s, opp), win: models.forecast ? chance(gameWinProb(models.forecast, { week, a: me, b: opp })) : NONE }]
  }).slice(0, 3)
}

export const revealCard = (s: Session): RevealCard => {
  const { data } = s
  const now = Date.now()
  const { revealed: week, pending } = revealRead(data, now)
  return {
    week,
    seen: week != null && readStored(revealSeenKey(data.league.league_id, data.league.season, week)) != null,
    opensItself: week != null && opensItself(data, week, now),
    stale: week != null && staleNow(data, week, now),
    hold: pending && holdFor(pending),
  }
}

export const playoffHead = (s: Session): PlayoffHead | null => {
  const po = playoffsOf(s)
  const h = po.set ? playoffHome(po, s.me, nameOf(s)) : null
  const game = s.me != null && h?.opp != null && weekOf(s).on ? readOf(s, s.me, h.opp) : null
  const sub = h?.sub === 'Final' ? `${titled(h.heading)} Final` : h?.sub
  return h && { heading: titled(roundText(h.heading)!), win: game && !isOver(game) ? said(game.p, winText(game, game.p)) : NONE, sub: sub!, round: roundText(h.round?.name), opponent: maybeTeam(s, h.opp), title: chance(h.title, h.title === 0 ? 'out' : null), where: h.where }
}
export const placesOf = (s: Session): ChampionHead['places'] => finalPlaces(playoffsOf(s)).flatMap(({ t, f }) => (f ? [{ place: f, team: teamRef(s, t) }] : []))
const championHead = (s: Session): ChampionHead | null => {
  const po = playoffsOf(s)
  return po.phase === 'done' ? { champion: maybeTeam(s, po.winners?.champion), runnerUp: maybeTeam(s, po.winners?.runnerUp), places: placesOf(s) } : null
}

/** What part of the week it is, from the schedule and the scores alone. */
const phaseOf = (s: Session, m: MatchupRead | null, reveal: RevealCard): WeekPhase => {
  const w = weekOf(s)
  if (!w.on) return 'offseason'
  if (w.slate.games.length > 0 && w.slate.games.every((g) => g.final)) return 'settled'
  if (w.slate.games.some((g) => g.live) || m?.started) return 'live'
  return w.slate.games.some((g) => g.final) ? 'live' : reveal.week != null && !reveal.seen && reveal.opensItself ? 'reveal' : 'before'
}

const otherMatchups = (s: Session): MatchupRow[] =>
  closestFirst(
    weekOf(s).slate.matchups.flatMap((x) => {
      if (x.a.rosterId === s.me || x.b.rosterId === s.me) return []
      const m = (x.pA ?? 1) >= 0.5 ? readOf(s, x.a.rosterId, x.b.rosterId) : readOf(s, x.b.rosterId, x.a.rosterId)
      return m ? [m] : []
    }),
  ).map((m) => matchupRow(s, m))

export const week = (s: Session): WeekSlice => {
  const w = weekOf(s)
  const m = myMatchup(s)
  const reveal = revealCard(s)
  return {
    league: s.data.league.name,
    season: s.data.league.season,
    week: w.week,
    phase: phaseOf(s, m, reveal),
    matchup: m && matchupRow(s, m),
    decidedBy: m && decidedBy(m, surnameOf(s)),
    stakes: m && stakeOf(s, m.a.rosterId),
    next: nextUp(s),
    last: lastResult(s),
    past: pastWeeks(s).map((x) => pastResult(s, x)),
    reveal,
    moves: once(s, 'moves', () => movesOf(s)),
    injuries: w.on ? injuriesOf(s) : [],
    playing: m && w.now.started ? playingOf(s, m) : [],
    others: w.on ? otherMatchups(s) : [],
    games: w.on ? w.slate.games.map((g) => gameRow(s, g)) : [],
    playoffs: playoffHead(s),
    champion: championHead(s),
    poll: w.on && w.poll,
    wake: w.on ? w.wake : null,
    warnings: s.data.warnings,
  }
}

// ---------- Trays ----------

const slotSide = (s: Session, m: MatchupRead, id: string | null, at?: { value: number; kind: PtsKind } | null): SlotSide => {
  const w = m.now.of(id ?? '')
  const p = id ? s.data.players[id] : undefined
  const g = p?.team ? m.gameOf(p.team) : undefined
  return {
    player: maybePlayer(s, id),
    score: at ? score(at.kind, at.value) : id ? scoreNow(s, id) : score('proj', 0),
    proj: id ? projection(s, id, m.week) : { ours: NONE, sleeper: NONE },
    game: gameText(s, p?.team, m.week),
    day: g && !g.final && !g.live ? dayText(g.date) : null,
    clock: w?.clock ?? null,
    line: id ? boxLine(s, id) : null,
  }
}
const benchOf = (s: Session, m: MatchupRead, team: number) =>
  benchIds(s.analysis.teamById[team])
    .map((id) => slotSide(s, m, id))
    .sort((a, b) => (b.score.value.n ?? 0) - (a.score.value.n ?? 0) || (a.player?.name ?? '').localeCompare(b.player?.name ?? ''))

// A week that is over, from the league's own scores: nothing in it is worked out again.
const pastSide = (s: Session, m: SleeperMatchup): SideScore => {
  const played = (m.starters ?? []).filter((id) => id && id !== '0').length
  return { team: teamRef(s, m.roster_id), record: '', score: score('final', m.points), expect: fig(m.points), win: NONE, final: played, playing: 0, left: 0 }
}
const pastRow = (s: Session, a: SleeperMatchup, b: SleeperMatchup): MatchupRow => ({ a: pastSide(s, a), b: pastSide(s, b), started: true, over: true, close: false, round: null })
const pastSlot = (s: Session, m: SleeperMatchup, id: string | null): SlotSide => ({
  player: maybePlayer(s, id),
  score: score('final', id ? (m.players_points?.[id] ?? 0) : 0),
  proj: { ours: NONE, sleeper: NONE },
  // His team may not be the one he was on, so whom it played isn't said.
  game: null,
  day: null,
  clock: null,
  line: null,
})

/** A week already played: your matchup and who started for you in it, and the league's others, closest first. */
export const pastWeek = (s: Session, arg: { week: number }): PastWeekSlice | null => {
  if (!pastWeeks(s).includes(arg.week)) return null
  const ms = s.data.matchupsByWeek[arg.week]
  const mine = ms.find((m) => m.roster_id === s.me)
  const other = opponentRow(ms, mine)
  // Each pair once, whoever won first.
  const pairs = ms.flatMap((a) => {
    const b = opponentRow(ms, a)
    return b && a !== mine && b !== mine && (a.points > b.points || (a.points === b.points && a.roster_id < b.roster_id)) ? [{ a, b }] : []
  })
  return {
    ...pastResult(s, arg.week),
    matchup: mine && other ? pastRow(s, mine, other) : null,
    starters: (mine?.starters ?? []).filter((id) => id && id !== '0').map((id) => pastSlot(s, mine!, id)),
    others: pairs.sort((x, y) => x.a.points - x.b.points - (y.a.points - y.b.points) || x.a.roster_id - y.a.roster_id).map((x) => pastRow(s, x.a, x.b)),
  }
}

const pastMatchup = (s: Session, week: number, x: number, y: number): MatchupSlice | null => {
  const ms = s.data.matchupsByWeek[week]
  const a = ms.find((m) => m.roster_id === x)
  const b = opponentRow(ms, a)
  if (!a || b?.roster_id !== y) return null
  const slot = (m: SleeperMatchup, i: number) => pastSlot(s, m, m.starters?.[i] && m.starters[i] !== '0' ? m.starters[i] : null)
  const bench = (m: SleeperMatchup) =>
    (m.players ?? [])
      .filter((id) => !m.starters?.includes(id))
      .map((id) => pastSlot(s, m, id))
      .sort((p, q) => (q.score.value.n ?? 0) - (p.score.value.n ?? 0) || (p.player?.name ?? '').localeCompare(q.player?.name ?? ''))
  return {
    week,
    matchup: pastRow(s, a, b),
    decidedBy: null,
    stakesA: null,
    stakesB: null,
    pairs: s.analysis.slots.map((at, i) => {
      const [l, r] = [slot(a, i), slot(b, i)]
      return { slot: slotName(at.name), a: l, b: r, edge: signed((l.score.value.n ?? 0) - (r.score.value.n ?? 0)) }
    }),
    benchA: bench(a),
    benchB: bench(b),
    deciders: [],
    thinA: [],
    thinB: [],
    days: [],
  }
}

/** Without a `week` it is this one. */
export const matchup = (s: Session, arg: { a: string; b: string; week: number | null }): MatchupSlice | null => {
  if (arg.week != null && pastWeeks(s).includes(arg.week)) return pastMatchup(s, arg.week, rosterId(s, arg.a), rosterId(s, arg.b))
  const m = readOf(s, rosterId(s, arg.a), rosterId(s, arg.b))
  if (!m) return null
  const peers = peersAt(s.data, s.analysis, m.week)
  const thin = thinSides(m, s.me)
  const weak = (x: 'a' | 'b'): WeakSpot[] => (thin.includes(x) && !isOver(m) ? weakSpots(m, x, s.data, peers).map((k) => ({ slot: k.slot, player: maybePlayer(s, k.id), text: capital(k.text) })) : [])
  return {
    week: m.week,
    matchup: matchupRow(s, m),
    decidedBy: decidedBy(m, surnameOf(s)),
    stakesA: stakeOf(s, m.a.rosterId),
    stakesB: stakeOf(s, m.b.rosterId),
    pairs: m.rows.map((r) => ({ slot: r.slot, a: slotSide(s, m, r.a, r.sa), b: slotSide(s, m, r.b, r.sb), edge: signed(r.edge) })),
    benchA: benchOf(s, m, m.a.rosterId),
    benchB: benchOf(s, m, m.b.rosterId),
    deciders: m.deciders.map((p) => ({ player: playerRef(s, p.id), team: teamRef(s, p.owner), swing: said(p.swing / 2, `±${pct(p.swing / 2)}`), game: gameText(s, p.team, m.week) })),
    thinA: weak('a'),
    thinB: weak('b'),
    days: kickoffDays(m, s.data).map(([, d]) => ({ day: d.date ? dayText(d.date) : 'No game', a: d.a.length, b: d.b.length })),
  }
}

export const game = (s: Session, arg: { key: string }): GameSlice | null => {
  const w = weekOf(s)
  const g = w.slate.games.find((x) => x.key === arg.key)
  if (!g) return null
  const inIt = (p: SlatePlayer) => ({ player: playerRef(s, p.id), team: maybeTeam(s, p.owner), score: scoreNow(s, p.id), low: fig(p.low), high: fig(p.high), swing: plusMinus(p.swing), line: boxLine(s, p.id) })
  return {
    game: gameRow(s, g),
    networks: s.live.casts[g.key]?.networks ?? [],
    awayTotal: fig(g.totals.away?.pts),
    homeTotal: fig(g.totals.home?.pts),
    totalFrom: g.totals.home?.source ?? g.totals.away?.source ?? null,
    players: g.players.map(inIt),
  }
}

// ---------- Widgets and notifications ----------

export const widget = (s: Session): WidgetSlice => {
  const m = myMatchup(s)
  const w = weekOf(s)
  const team = s.me != null ? s.analysis.teamById[s.me] : null
  const empty = !team || !w.on || !w.slate.games.length ? [] : rosterRows(team, s.data.league.roster_positions).filter((r) => r.starter && (r.empty || !(w.proj[r.id] > 0)) && !(w.slate.byId[r.id]?.actual != null))
  const { pending } = revealRead(s.data, Date.now())
  return {
    league: s.data.league.name,
    week: w.week,
    at: Date.now(),
    matchup: m && matchupRow(s, m),
    emptyStarters: empty.map((r) => (r.empty ? `Empty ${slotName(r.slot)}` : playerRef(s, r.id).name)),
    kickoff: w.on ? firstKickoff(w.week, s.live.casts, s.data.schedule?.games) : null,
    reveal: pending && holdFor(pending),
  }
}
