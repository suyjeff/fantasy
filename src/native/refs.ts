// The small pieces every slice is made of: figures with their words, players, teams, sentences.

import { oddsLabel, type AcceptRead } from '@/engine/behavior'
import type { SimTeam } from '@/engine/forecast'
import { dropsIn, dropsLabel, type Reason } from '@/engine/recap'
import { fmt, fmtSigned, odds, pct, simOdds } from '@/shared/lib/format'
import { injuryShort, isOut } from '@/shared/lib/labels'
import { lastName } from '@/shared/lib/names'
import { isTeamUnit } from '@/shared/lib/pronoun'
import { holdOf, type Session } from './session'
import type { Figure, Hold, OddsRead, Part, PlayerRef, Projection, ReasonLine, TeamRef, Tone } from './types'

type N = number | null | undefined
const known = (n: N): n is number => n != null && Number.isFinite(n)

export const NONE: Figure = { n: null, text: '–' }
/** A figure to `digits` places. */
export const fig = (n: N, digits = 1): Figure => (known(n) ? { n, text: fmt(n, digits) } : NONE)
/** A change, signed. */
export const signed = (n: N, digits = 1): Figure => (known(n) ? { n, text: fmtSigned(n, digits) } : NONE)
/** A plain share: only a real 1 or 0 reads 100% or 0%. */
export const share = (n: N): Figure => (known(n) ? { n, text: pct(n) } : NONE)
/** Odds are never "100%" in the app, not even once they are settled: a status beside them says that. */
const below = (text: string) => (text === '100%' ? '>99%' : text)
/** A chance: 0% only when it is settled. */
export const chance = (n: N, settled?: 'in' | 'out' | null): Figure => (known(n) ? { n, text: below(odds(n, settled)) } : NONE)
export const simChance = (t: SimTeam | null | undefined, key: 'playoffs' | 'bye' | 'final' | 'title'): Figure => (t ? { n: t[key], text: below(simOdds(t, key)) } : NONE)
/** Words as a card's title has them: "Toilet Bowl". */
export const titled = (text: string) => text.replace(/(^| )[a-z]/g, (c) => c.toUpperCase())
export const dollars = (n: N): Figure => (known(n) ? { n, text: `$${n}` } : NONE)
export const count = (n: N): Figure => fig(n, 0)
/** A number in words of the caller's own. */
export const said = (n: N, text: string): Figure => ({ n: known(n) ? n : null, text })

export const playerRef = (s: Session, id: string): PlayerRef => {
  const p = s.data.players[id]
  const name = p?.name ?? id
  const unit = isTeamUnit(p?.pos)
  return { id, name, short: unit ? name : lastName(name), pos: p?.pos ?? '', nfl: p?.team ?? null, espnId: p?.espnId ?? null, injury: p?.injury ? injuryShort(p.injury) : null, out: isOut(p?.injury), unit }
}
export const maybePlayer = (s: Session, id: string | null | undefined) => (id && id !== '0' ? playerRef(s, id) : null)
export const teamRef = (s: Session, id: number): TeamRef => {
  const t = s.analysis.teamById[id]
  return { id: String(id), name: t?.name ?? `#${id}`, owner: t?.owner ?? '', avatar: t?.avatar ?? null, mine: id === s.me }
}
export const maybeTeam = (s: Session, id: number | null | undefined) => (id == null ? null : teamRef(s, id))
export const nameOf = (s: Session) => (id: number | null) => (id == null ? 'To be decided' : (s.analysis.teamById[id]?.name ?? `#${id}`))
export const surnameOf = (s: Session) => (id: string) => playerRef(s, id).short
/** A roster's id as the engine has it. */
export const rosterId = (s: Session, id: string): number => {
  const n = Number(id)
  if (!s.analysis.teamById[n]) throw new Error(`No team ${id} in this league.`)
  return n
}

export const say = (text: string): Part => ({ text, player: null, team: null })
export const sayPlayer = (s: Session, id: string): Part => ({ text: playerRef(s, id).name, player: id, team: null })
export const reasonParts = (s: Session, r: Reason) => ({
  tone: r.tone,
  parts: r.parts.map((p): Part => (typeof p === 'string' ? say(p) : { text: teamRef(s, p.team).name, player: null, team: String(p.team) })),
})
/** A reason the engine words for a list: plain text wherever the engine writes it. A label that says it all is the text. */
export const line = (r: { text: unknown; label?: unknown; tone?: Tone }): ReasonLine => {
  const label = typeof r.label === 'string' ? r.label : null
  return label && !r.text ? { tone: r.tone ?? 'neutral', label: null, text: label } : { tone: r.tone ?? 'neutral', label, text: String(r.text) }
}

/** Our projection for a week, and Sleeper's. */
export const projection = (s: Session, id: string, week: number): Projection => ({ ours: fig(s.data.projectionsByWeek[week]?.[id]), sleeper: fig(s.data.sleeperByWeek[week]?.[id]) })

/** "vs DAL", "@ NYG", "BYE"; null with no schedule. */
export const gameText = (s: Session, nfl: string | null | undefined, week: number): string | null => {
  const sched = s.data.schedule
  if (!sched || !nfl || !sched.opp[nfl]) return null
  const opp = sched.opp[nfl][week]
  return opp ? `${sched.home?.[nfl]?.[week] === false ? '@' : 'vs'} ${opp}` : 'BYE'
}
const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
/** "Sun, Nov 29". */
export const dayText = (date: string | null | undefined) => (date ? DAY.format(new Date(`${date}T12:00:00Z`)) : 'TBD')

export const toneOf = (t: string | null | undefined): Tone => (t === 'pos' || t === 'neg' || t === 'warn' || t === 'accent' ? t : t === 'good' ? 'pos' : t === 'bad' ? 'neg' : 'neutral')
export const oddsRead = (index: number): OddsRead => {
  const l = oddsLabel(index)
  return { index, label: l.label, tone: toneOf(l.tone), meter: index / 100 }
}
/** A reason or a tag as a line of its own starts with a capital. */
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
export const signals = (r: AcceptRead | undefined): ReasonLine[] => (r?.signals ?? []).map((x) => ({ tone: x.tone, label: null, text: capital(x.text) }))

export const holdFor = (p: { week: number; gate: Date }): Hold => ({ week: p.week, at: p.gate.getTime(), drops: dropsLabel(p.gate), in: dropsIn(p.gate, Date.now()) })
export const hold = (s: Session): Hold | null => {
  const p = holdOf(s)
  return p && holdFor(p)
}
