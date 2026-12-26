// Reading the model's words back into the league: players and teams by name, and the shared week-level numbers every
// tool reads (projections, ranges, matchups, byes). Everything here is a pure read of the league already loaded.
import { phi } from '@/shared/lib/num'
import { normName, lastName } from '@/shared/lib/names'
import { gameSd } from '@/engine/oneGame'
import type { TrimmedPlayer } from '@/data/types'
import { mostWords } from '@/engine/waivers'
import { type NflMatchup, gameOf, nflMatchup, currentWeek, expOf, projOf } from '@/engine/leagueRead'
import type { AsgmLeague } from './league'
import { pct } from '@/shared/lib/format'

export const r1 = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? 0 : Math.round(x * 10) / 10)
/** +1.2 / −0.4; anything that rounds to zero reads +0.0, never −0.0. */
export const signed = (x: number, d = 1) => {
  const v = Number((x ?? 0).toFixed(d))
  return `${v >= 0 || Object.is(v, -0) ? '+' : '−'}${Math.abs(v).toFixed(d)}`
}

const POS_WORD: Record<string, string> = { qb: 'QB', rb: 'RB', wr: 'WR', te: 'TE', k: 'K', pk: 'K', kicker: 'K', def: 'DEF', dst: 'DEF', 'd/st': 'DEF', defense: 'DEF' }

type Resolved<T> = { ok: true; value: T } | { ok: false; error: string }

/** The spread of a week around a projection, at his position. */
export const spreadOf = (lg: AsgmLeague, id: string, proj: number) => gameSd(lg.data.players[id]?.pos, proj)

/** P(a outscores b) for two projections with their spreads. */
export const beats = (pa: number, sda: number, pb: number, sdb: number) => phi((pa - pb) / Math.max(1, Math.sqrt(sda * sda + sdb * sdb)))

/** +28% / −12%: points allowed against the average defense. */
export const pctText = (pct: number) => `${signed(pct, 0)}%`

/** "TEN allows the most WR pts (+28% vs avg)". */
export const allowsText = (m: Pick<NflMatchup, 'opp' | 'pos' | 'rank' | 'n' | 'pct'>) => `${m.opp} allows ${mostWords(m.rank, m.n)} ${m.pos} pts (${pctText(m.pct)} vs avg)`

/** "vs SF", "@ TEN", "BYE" or nothing: the game alone. */
export const gameText = (lg: AsgmLeague, id: string, week: number) => {
  const p = lg.data.players[id]
  if (!p) return ''
  const g = gameOf(lg, p.team, week)
  if (g.bye) return 'BYE'
  return g.opp ? `${g.home === false ? '@' : 'vs'} ${g.opp}` : ''
}

/**
 * The game and what it means for him, the effect first so it cannot be read backwards:
 * "@ TEN, favorable matchup (TEN allows the most WR pts, +28% vs avg)", or "BYE".
 */
export const matchupText = (lg: AsgmLeague, id: string, week: number) => {
  const game = gameText(lg, id, week)
  const m = nflMatchup(lg, id, week)
  if (!m) return game
  return `${game}, ${m.dir} matchup (${m.opp} allows ${mostWords(m.rank, m.n)} ${m.pos} pts, ${pctText(m.pct)} vs avg)`
}

/** Injury designation and the model's chance he plays this week, when either says anything. */
export const statusText = (lg: AsgmLeague, id: string, week?: number) => {
  const p = lg.data.players[id]
  if (!p) return ''
  const note = lg.data.context[id]?.notes.find((n) => n.kind === 'status' && (week == null || n.week === week))
  const play = note && note.kind === 'status' ? note.play : null
  const inj = p.injury ? `${p.injury}${p.injuryBody ? ` (${p.injuryBody})` : ''}` : ''
  if (!inj && play == null) return ''
  return [inj, play != null ? `plays ${pct(play)}` : ''].filter(Boolean).join(', ')
}

const teamOf = (lg: AsgmLeague, id: string) => lg.analysis.rosteredBy[id]

/** A player's short tag: "RB, KC" plus owner. */
export const tagOf = (lg: AsgmLeague, id: string) => {
  const p = lg.data.players[id]
  if (!p) return id
  const rid = teamOf(lg, id)
  const own = rid == null ? 'FA' : rid === lg.myRosterId ? 'yours' : lg.analysis.teamById[rid]?.name ?? `team ${rid}`
  return `${p.pos} ${p.team ?? 'FA'}, ${own}`
}

/** A team's players at each position, ordered by this week's projection: what "my RB2" means. */
export const depthLabels = (lg: AsgmLeague, rosterId: number, week = currentWeek(lg)) => {
  const team = lg.analysis.teamById[rosterId]
  const out: Record<string, string> = {}
  if (!team) return out
  const byPos: Record<string, string[]> = {}
  for (const id of team.players) {
    const p = lg.data.players[id]
    if (p) (byPos[p.pos] ??= []).push(id)
  }
  const value = (id: string) => (expOf(lg, id, week) ?? projOf(lg, id, week)) + 0.25 * (lg.analysis.horizon.perWeek[id] ?? 0)
  for (const [pos, ids] of Object.entries(byPos)) ids.sort((a, b) => value(b) - value(a)).forEach((id, i) => (out[id] = `${pos}${i + 1}`))
  return out
}

/** A player from what the model wrote: an id, a full or last name, "my RB2". Rostered and valuable players win ties. */
export const resolvePlayer = (lg: AsgmLeague, raw: unknown, opts: { rosterId?: number | null } = {}): Resolved<string> => {
  const { players } = lg.data
  const q = String(raw ?? '').trim()
  if (!q) return { ok: false, error: 'no player named' }
  if (players[q]) return { ok: true, value: q }
  // "my RB2", "RB2", "Pos2 on <team>" is left to the team argument.
  const slot = /^(?:my\s+)?(qb|rb|wr|te|k|def|dst)\s*(\d)$/i.exec(q)
  if (slot) {
    const rid = opts.rosterId ?? lg.myRosterId
    if (rid == null) return { ok: false, error: `no team to read "${q}" on` }
    const labels = depthLabels(lg, rid)
    const want = `${POS_WORD[slot[1].toLowerCase()] ?? slot[1].toUpperCase()}${slot[2]}`
    const id = Object.keys(labels).find((k) => labels[k] === want)
    return id ? { ok: true, value: id } : { ok: false, error: `no ${want} on that roster` }
  }
  const n = normName(q.replace(/\s*\((?:[A-Z]{2,3}|FA)[^)]*\)\s*$/, ''))
  if (!n) return { ok: false, error: `no player matches "${q}"` }
  const score = (id: string) => (teamOf(lg, id) != null ? 100 : 0) + (lg.analysis.market[id] ?? 0) + (lg.analysis.horizon.perWeek[id] ?? 0) / 10
  const pick = (ids: string[]) => ids.sort((a, b) => score(b) - score(a))[0]
  const all = Object.values(players) as TrimmedPlayer[]
  const name = (p: TrimmedPlayer) => normName(p.name)
  const exact = all.filter((p) => name(p) === n).map((p) => p.id)
  if (exact.length) return { ok: true, value: pick(exact) }
  // A defense by team: "Bears", "CHI", "Chicago".
  const def = all.filter((p) => p.pos === 'DEF' && (p.id.toLowerCase() === n || name(p).split(' ').includes(n)))
  if (def.length) return { ok: true, value: pick(def.map((p) => p.id)) }
  const last = all.filter((p) => normName(lastName(p.name)) === n).map((p) => p.id)
  if (last.length) return { ok: true, value: pick(last) }
  const words = n.split(' ')
  const partial = all.filter((p) => {
    const w = name(p)
    return words.every((x) => w.includes(x))
  })
  if (partial.length) return { ok: true, value: pick(partial.map((p) => p.id)) }
  return { ok: false, error: `no player matches "${q}" in this league's player list` }
}

/** A team from what the model wrote: "me", a roster id, a team or manager name. */
export const resolveTeam = (lg: AsgmLeague, raw: unknown): Resolved<number> => {
  const { analysis } = lg
  if (raw == null || raw === '' || (typeof raw === 'string' && /^(me|my|mine|my team|you|yours|self)$/i.test(raw.trim()))) {
    return lg.myRosterId != null ? { ok: true, value: lg.myRosterId } : { ok: false, error: 'no team of yours in this league; name one' }
  }
  const n = typeof raw === 'number' ? raw : Number(String(raw).replace(/^#|^team\s*/i, ''))
  if (Number.isInteger(n) && analysis.teamById[n]) return { ok: true, value: n }
  const q = normName(String(raw))
  const hit =
    analysis.teams.find((t) => normName(t.name) === q || normName(t.owner) === q) ??
    analysis.teams.find((t) => normName(t.name).includes(q) || q.includes(normName(t.name)) || normName(t.owner).includes(q))
  return hit ? { ok: true, value: hit.rosterId } : { ok: false, error: `no team matches "${raw}"; teams: ${analysis.teams.map((t) => t.name).join(', ')}` }
}
