// Your grades on suggested trades, and what the trade read learns from them. The yes-odds are judgment, and you know
// things they cannot: that one manager never sells a first-round pick, that another has checked out for the season.
//
//   a grade   pulls that manager's odds toward it: a residual on the log-odds scale, shrunk toward zero until there are
//             several, plus a smaller league-wide shift for how generous or harsh the read is with everyone
//   a reason  narrows it: "won't move him" puts that player off limits from that team, "too big an ask" caps the premium
//             you can ask of them, "checked out" marks the manager dormant
//
// They are yours alone: kept in this browser, per league, and laid over the read as you see it. The model never
// reads them, and nobody else's reach you. When a worker is configured they are also sent, anonymously, so we can check
// the odds against them (sendGrades.ts).

import { ACCEPT_VERSION, type AcceptRead, type Offer, acceptRead } from '@/engine/behavior'
import { gradedX, RECENTER_V1, residualOf, TARGET, type ManagerTerms } from '../../workers/grades/src/aggregate'
import { PRICING_VERSION } from '@/engine/currency'
import { ideaKey, type TradeIdea } from '@/engine/trades'
import type { Analysis } from '@/engine/analysis'
import type { Models } from '@/engine/models'
import { shareGrades } from './sendGrades'
import { writeStored, readJson, removeStored } from '@/shared/lib/storage'
import { logistic, logit } from '@/shared/lib/num'
import type { LeagueData } from '@/data/loadLeague'

export type Grade = 'yes' | 'maybe' | 'no'
export type GradeWhy = 'untouchable' | 'lopsided' | 'dormant' | 'fit'

export type GradeRecord = {
  partnerId: number
  give: string[]
  get: string[]
  grade: Grade
  why?: GradeWhy
  /** For "won't move him": the player they keep. */
  player?: string
  /** The model's log-odds when you graded it, before any lessons. */
  x: number
  /** The trade read's version `x` is on (behavior.ts ACCEPT_VERSION); none means version 1, mapped by `gradedX`. */
  m?: number
  /** The deal's tier capped that read (behavior.ts TIER_CAP): the odds were the deal's, not the manager's. */
  capped?: boolean
  /** Value you asked of them by consensus, pts/wk. */
  ask: number | null
  /** The trade-value scale `ask` is in (currency.ts PRICING_VERSION); a grade from before there was one has none, and its ask is not comparable. */
  v?: number
  at: number
}

export type Grades = Record<string, GradeRecord>

export type Lessons = {
  n: number
  global: number
  /** `n` counts your grades of the team. */
  partner: Record<number, { offset: number; n: number; dormant: boolean }>
  /** Players a manager will not move, by your grade. */
  untouchable: Record<number, string[]>
  /** The smallest consensus premium a manager balked at. */
  askCap: Record<number, number>
  /** Positions a manager has no use for, from "doesn't need it". */
  noUse: Record<number, string[]>
  grades: Grades
}

/**
 * Where a grade puts the odds, inside the band of the same word (likely 50–69, possible 25–49, unrealistic 3–9), and
 * how a grade from an older read is moved onto this one (gradedX): the worker's own, so both take the same residual
 * from the same grade.
 */
export { TARGET, gradedX, residualOf, RECENTER_V1, type ManagerTerms }
export const GRADE_LABEL: Record<Grade, string> = { yes: 'Likely', maybe: 'Maybe', no: 'No way' }
export const WHY_LABEL: Record<GradeWhy, string> = {
  untouchable: "won't move him",
  lopsided: 'too big an ask',
  dormant: 'checked out',
  fit: "doesn't need it",
}

export { ideaKey }

const KEY = (leagueId: string) => `ff:grades:v1:${leagueId}`

export const loadGrades = (leagueId: string): Grades => {
  const raw = readJson<Grades>(KEY(leagueId), {})
  return typeof raw === 'object' ? raw : {}
}

export const saveGrades = (leagueId: string, g: Grades) => {
  if (Object.keys(g).length) writeStored(KEY(leagueId), JSON.stringify(g))
  else removeStored((k) => k === KEY(leagueId))
  // After the local save; a no-op unless a worker is configured.
  shareGrades(leagueId, g)
}

/** Grades of nothing that weigh against yours: a manager's odds move slowly, and everyone else's slower still. */
const PARTNER_SHRINK = 2
const GLOBAL_SHRINK = 6

/**
 * What a set of grades teaches. Positions of players come from `posOf`; `terms` is who each manager is now (behavior.ts
 * managerTerms), which a grade from version 1 of the read is re-taken against, so a manager the log now marks checked
 * out is not charged for it twice.
 */
export const learn = (grades: Grades, posOf: (id: string) => string | undefined, terms?: (partnerId: number) => ManagerTerms | null): Lessons => {
  const recs = Object.values(grades)
  const partner: Lessons['partner'] = {}
  const sums: Record<number, number> = {}
  let all = 0
  let nAll = 0
  const untouchable: Record<number, string[]> = {}
  const askCap: Record<number, number> = {}
  const noUse: Record<number, string[]> = {}
  for (const r of recs) {
    // A reason explains the grade with a rule of its own, so it does not also drag the manager's whole curve.
    // Those grades count toward neither the residual nor its sample, so they never dilute the real ones.
    const rule = r.why === 'untouchable' || r.why === 'fit'
    const p = (partner[r.partnerId] ??= { offset: 0, n: 0, dormant: false })
    // A read its tier held down measured the deal, not the manager: "no way" to a deal already near zero says
    // nothing about how they trade, and the cap would make it read as generous. It teaches only its reason.
    if (!rule && !r.capped) {
      const current = r.m === ACCEPT_VERSION
      const residual = residualOf(r, current ? null : terms?.(r.partnerId))
      sums[r.partnerId] = (sums[r.partnerId] ?? 0) + residual
      p.n++
      // The league-wide shift takes only grades on this read.
      if (current) {
        all += residual
        nAll++
      }
    }
    if (r.why === 'dormant') p.dormant = true
    if (r.why === 'untouchable' && r.player) untouchable[r.partnerId] = [...new Set([...(untouchable[r.partnerId] ?? []), r.player])]
    if (r.why === 'lopsided' && r.ask != null && r.v === PRICING_VERSION) askCap[r.partnerId] = Math.min(askCap[r.partnerId] ?? Infinity, r.ask)
    if (r.why === 'fit') {
      const pos = r.give.map(posOf).filter((x): x is string => !!x)
      noUse[r.partnerId] = [...new Set([...(noUse[r.partnerId] ?? []), ...pos])]
    }
  }
  for (const [id, p] of Object.entries(partner)) p.offset = (sums[Number(id)] ?? 0) / (p.n + PARTNER_SHRINK)
  return {
    n: recs.length,
    global: all / (nAll + GLOBAL_SHRINK),
    partner,
    untouchable,
    askCap,
    noUse,
    grades,
  }
}

/** Whether your grades rule a deal out, without scoring it: your own "no way", or a player you said they keep. */
export const ruledOutBy = (idea: Pick<TradeIdea, 'partnerId' | 'give' | 'get'>, lessons: Lessons) => {
  const own = lessons.grades[ideaKey(idea)]
  return own ? own.grade === 'no' : (lessons.untouchable[idea.partnerId] ?? []).some((id) => idea.get.includes(id))
}

/** A read with your grades applied: the same terms, then the lessons on top, each one said out loud. */
export const applyLessons = (
  read: AcceptRead,
  idea: Offer,
  lessons: Lessons | null | undefined,
  names: (id: string) => string,
  posOf: (id: string) => string | undefined,
): AcceptRead => {
  if (!lessons?.n) return read
  const signals = [...read.signals]
  let x = read.logit
  const p = lessons.partner[idea.partnerId]
  const own = lessons.grades[ideaKey(idea)]
  x += lessons.global
  if (p) {
    x += p.offset
    if (p.dormant) {
      // The read may already have marked them checked out from the log: your mark says so too, but counts once.
      if (!read.dormant) x -= 1.5
      signals.unshift({ text: 'you marked this manager as checked out', tone: 'neg' })
    } else if (Math.abs(p.offset) >= 0.2) {
      const up = p.offset > 0
      signals.unshift({ text: `${up ? 'raised' : 'lowered'} by your ${p.n} guess${p.n === 1 ? '' : 'es'} about this team`, tone: up ? 'pos' : 'neg' })
    }
  }
  const kept = (lessons.untouchable[idea.partnerId] ?? []).filter((id) => idea.get.includes(id))
  if (kept.length) {
    x = Math.min(x, -4)
    signals.unshift({ text: `you said they won't move ${kept.map(names).join(' or ')}`, tone: 'neg' })
  }
  const cap = lessons.askCap[idea.partnerId]
  if (cap != null && read.perceivedAsk != null && read.perceivedAsk >= cap * 0.9) {
    x -= 1.2
    signals.unshift({ text: 'as big an ask as one you said they’d refuse', tone: 'neg' })
  }
  const useless = lessons.noUse[idea.partnerId]
  if (useless?.length && idea.give.every((id) => useless.includes(posOf(id) ?? ''))) {
    x -= 0.8
    signals.unshift({ text: `you said they have no use for another ${[...new Set(idea.give.map(posOf))].join('/')}`, tone: 'neg' })
  }
  // Your own grade of this very deal is the answer. Short of that, nothing lifts a lopsided deal past its tier's cap.
  if (own) x = logit(TARGET[own.grade])
  else if (read.cap != null) x = Math.min(x, read.cap)
  const index = Math.round(logistic(x) * 100)
  return {
    ...read,
    logit: x,
    index,
    reasons: signals.map((s) => s.text),
    signals,
    graded: own ? own.grade : null,
    // Your grade of this deal decides; a player you said they keep rules out the deals you have not graded.
    ruledOut: ruledOutBy(idea, lessons),
  }
}

/** The trade read for an offer, with your grades applied unless `graded` is false (the bare read is what a new grade is measured against). */
export const tradeReader = (data: Pick<LeagueData, 'tradeFaab'>, analysis: Pick<Analysis, 'myRosterId' | 'currency'>, models: Models, apply: (read: AcceptRead, idea: Offer) => AcceptRead) => {
  // Where trades cannot carry FAAB (ESPN), there is no sweetener to suggest.
  const faab = data.tradeFaab ? models.faab : null
  return (idea: Offer, graded = true) => {
    const base = acceptRead(idea, analysis.myRosterId ?? -1, models.behavior, models.perceived, analysis.currency, faab, models.momentum)
    return graded ? apply(base, idea) : base
  }
}
