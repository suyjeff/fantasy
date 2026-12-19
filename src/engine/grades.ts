// Your grades on suggested trades, and what the trade read learns from them.
//
// The yes-odds on a trade are judgment: a handful of weighted terms (their
// lineup gain, how the deal looks by consensus, how active they are). You know
// things they cannot: that one manager never sells his first-round pick, that
// another has checked out for the season, that a third laughs at anything
// short of a steal. Grading a suggestion says so, and every read after it moves:
//
//   a grade      pulls that manager's odds toward it: likely ≈ 65%, maybe ≈ 40%,
//                no way ≈ 7% (the read's own bands: likely, possible, unrealistic).
//                Each grade is a residual on the log-odds scale,
//                shrunk toward zero until there are several (n / (n + 2)), plus a
//                smaller league-wide shift (n / (n + 6)) for how generous or harsh
//                the model is with everyone.
//   a reason     narrows it: "won't move him" makes that player off limits from
//                that team; "asks too much" caps the premium you can ask of
//                them; "checked out" marks the manager dormant.
//
// Grades live in this browser, per league. When a shared-grades worker is configured (sharedGrades.ts)
// they are also sent, anonymously, and the league's other grades arrive as a prior: your own grades
// dominate, and the shared ones count for less as they thin out.

import { ACCEPT_VERSION, bandOf, type AcceptRead } from './behavior'
import { GRADES, gradedX, RECENTER_V1, residualOf, TARGET, type ManagerTerms } from '../../workers/grades/src/aggregate'
import { PRICING_VERSION } from './currency'
import { blendGlobal, blendOffset, shareGrades, SHARED_DORMANT_MIN, type SharedPrior } from '@/data/sharedGrades'
import type { TradeIdea } from './trades'
import { writeStored } from '@/shared/lib/storage'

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
  /** `n` counts your grades of the team; `shared` counts other people's, from the shared prior. */
  partner: Record<number, { offset: number; n: number; dormant: boolean; shared: number }>
  /** Players a manager will not move, by your grade. */
  untouchable: Record<number, string[]>
  /** The smallest consensus premium a manager balked at. */
  askCap: Record<number, number>
  /** Positions a manager has no use for, from "doesn't need it". */
  noUse: Record<number, string[]>
  /** What other people's grades say where yours say nothing; empty without a shared prior. */
  sharedDormant: Record<number, boolean>
  sharedUntouchable: Record<number, string[]>
  sharedAskCap: Record<number, number>
  /** Whether a shared prior fed these lessons, so a read changes even before you have graded. */
  shared: boolean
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

const logit = (p: number) => Math.log(p / (1 - p))
const logistic = (x: number) => 1 / (1 + Math.exp(-x))

/** One key per deal: who, and the players each way. */
export const ideaKey = (i: Pick<TradeIdea, 'partnerId' | 'give' | 'get'>) => `${i.partnerId}|${[...i.give].sort().join(',')}>${[...i.get].sort().join(',')}`

const KEY = (leagueId: string) => `ff:grades:v1:${leagueId}`

export const loadGrades = (leagueId: string): Grades => {
  try {
    if (typeof window === 'undefined') return {}
    const raw = JSON.parse(window.localStorage.getItem(KEY(leagueId)) ?? '{}') as Grades
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

export const saveGrades = (leagueId: string, g: Grades) => {
  try {
    if (Object.keys(g).length) writeStored(KEY(leagueId), JSON.stringify(g))
    else window.localStorage.removeItem(KEY(leagueId))
  } catch {
    // Private mode or full storage: the grades last for this visit.
  }
  // After the local save; a no-op unless a shared-grades worker is configured.
  shareGrades(leagueId, g)
}

/**
 * What a set of grades teaches. Positions of players come from `posOf`; `prior` is what others' grades taught, if known;
 * `terms` is who each manager is now (behavior.ts managerTerms), which a grade from version 1 of the read is re-taken
 * against, so a manager the log now marks checked out is not charged for it twice.
 */
export const learn = (grades: Grades, posOf: (id: string) => string | undefined, prior?: SharedPrior | null, terms?: (partnerId: number) => ManagerTerms | null): Lessons => {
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
    const p = (partner[r.partnerId] ??= { offset: 0, n: 0, dormant: false, shared: 0 })
    // A read its tier held down measured the deal, not the manager: "no way" to a deal already near zero says
    // nothing about how they trade, and the cap would make it read as generous. It teaches only its reason.
    if (!rule && !r.capped) {
      const current = r.m === ACCEPT_VERSION
      const residual = residualOf(r, current ? null : terms?.(r.partnerId))
      sums[r.partnerId] = (sums[r.partnerId] ?? 0) + residual
      p.n++
      // The all-leagues shift takes only grades on this read, as the worker's does (it cannot know the manager).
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
  // Others' lessons fill in where yours are silent. Where you have a lesson of the same kind, yours stands.
  const sharedDormant: Lessons['sharedDormant'] = {}
  const sharedUntouchable: Lessons['sharedUntouchable'] = {}
  const sharedAskCap: Lessons['sharedAskCap'] = {}
  for (const [key, sp] of Object.entries(prior?.partners ?? {})) {
    const id = Number(key)
    if (!Number.isInteger(id)) continue
    const p = (partner[id] ??= { offset: 0, n: 0, dormant: false, shared: 0 })
    p.shared = sp.n + (sp.old?.length ?? 0)
    if (!p.dormant && sp.dormant >= SHARED_DORMANT_MIN) sharedDormant[id] = true
    const keeps = (sp.untouchable ?? []).filter((x) => !(untouchable[id] ?? []).includes(x))
    if (keeps.length) sharedUntouchable[id] = keeps
    if (askCap[id] === undefined && sp.askCap != null) sharedAskCap[id] = sp.askCap
  }
  for (const [id, p] of Object.entries(partner)) {
    const sp = prior?.partners[id]
    // Others' version-1 grades come as they were given, and are re-taken here against who the manager is now.
    const old = sp?.old ?? []
    const shared = sp ? { sum: sp.sum + old.reduce((a, [g, x]) => a + residualOf({ grade: GRADES[g] as Grade, x }, terms?.(Number(id))), 0), n: sp.n + old.length } : null
    p.offset = blendOffset(sums[Number(id)] ?? 0, p.n, shared)
  }
  return {
    n: recs.length,
    global: blendGlobal(all, nAll, prior?.global),
    partner,
    untouchable,
    askCap,
    noUse,
    sharedDormant,
    sharedUntouchable,
    sharedAskCap,
    shared: !!prior,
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
  idea: TradeIdea,
  lessons: Lessons | null | undefined,
  names: (id: string) => string,
  posOf: (id: string) => string | undefined,
): AcceptRead => {
  if (!lessons || (!lessons.n && !lessons.shared)) return read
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
      signals.unshift(
        p.n
          ? { text: `${up ? 'raised' : 'lowered'} by your ${p.n} grade${p.n === 1 ? '' : 's'} of this team`, tone: up ? 'pos' : 'neg' }
          : { text: `${up ? 'raised' : 'lowered'} by ${p.shared} grade${p.shared === 1 ? '' : 's'} of this team from your league`, tone: up ? 'pos' : 'neg' },
      )
    }
  }
  if (lessons.sharedDormant[idea.partnerId]) {
    if (!read.dormant) x -= 1
    signals.unshift({ text: 'others in your league say this manager has checked out', tone: 'neg' })
  }
  const sharedKept = (lessons.sharedUntouchable[idea.partnerId] ?? []).filter((id) => idea.get.includes(id))
  if (sharedKept.length) {
    x -= 2.5
    signals.unshift({ text: `others in your league say they won't move ${sharedKept.map(names).join(' or ')}`, tone: 'neg' })
  }
  const sharedCap = lessons.sharedAskCap[idea.partnerId]
  if (sharedCap != null && read.perceivedAsk != null && read.perceivedAsk >= sharedCap * 0.9) {
    x -= 0.8
    signals.unshift({ text: 'as big an ask as one others in your league saw refused', tone: 'neg' })
  }
  const kept = (lessons.untouchable[idea.partnerId] ?? []).filter((id) => idea.get.includes(id))
  if (kept.length) {
    x = Math.min(x, -4)
    signals.unshift({ text: `you said they won't move ${kept.map(names).join(' or ')}`, tone: 'neg' })
  }
  const cap = lessons.askCap[idea.partnerId]
  if (cap != null && read.perceivedAsk != null && read.perceivedAsk >= cap * 0.9) {
    x -= 1.2
    signals.unshift({ text: 'as big an ask as one you said they refused', tone: 'neg' })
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
    band: bandOf(index),
    reasons: signals.map((s) => s.text),
    signals,
    graded: own ? own.grade : null,
    // Your grade of this deal decides; a player you said they keep rules out the deals you have not graded.
    ruledOut: ruledOutBy(idea, lessons),
  }
}
