// The check on an answer, before it is final: a cheap read of what the model wrote against what the app decided.
// It looks for three things and nothing subtle, so it does not cry wolf:
//   (a) a first line that contradicts the app's call (starts the player the app sits, takes the trade it declines);
//   (b) a matchup or defense word about a player that points the wrong way ("tough" for a defense that allows the most
//       points to his position, "soft" for one that allows the fewest), against the app's matchup for that player;
//   (c) numbers that appear nowhere in what the model was sent.
// Each finding carries a terse note for one repair round and a correction line the app can append itself.
import { lastName, normName } from '@/shared/lib/names'
import type { CallFact, Facts, SpanFact } from './judge'
import { nameOf, type AsgmLeague } from './league'
import { allowsText, nflMatchup, pctText, rankWords, type MatchDir, type NflMatchup } from './resolve'
import { unlabel } from './scaffold'

export type Issue =
  | { kind: 'call'; call: CallFact; said: string; note: string; fix: string }
  | { kind: 'matchup'; id: string; said: Claim; note: string; fix: string }
  | { kind: 'number'; value: string; note: string; fix: string }

/** What a sentence says about a matchup: tough or soft, or not tough / not soft. */
export type Claim = 'tough' | 'soft' | 'not tough' | 'not soft'

// ---------------------------------------------------------------------------------------------------------------
// Words

/** `poss`: written as a possessive ("Diggs'", "Diggs's"), which ties a following noun to him. */
type Tok = { raw: string; low: string; norm: string; poss: boolean }

/** Words with their lower-case and name-normalised forms; possessives dropped ("Diggs'" and "Diggs's" are "diggs"). */
const tokens = (s: string): Tok[] =>
  (s.match(/[A-Za-zÀ-ÿ0-9#][A-Za-zÀ-ÿ0-9.'’-]*/g) ?? []).map((w) => {
    const bare = w.replace(/[.]+$/, '')
    const raw = bare.replace(/(?:'s|’s|'|’)$/i, '')
    return { raw, low: raw.toLowerCase(), norm: normName(raw), poss: raw !== bare }
  })

/** Sentences and the clauses inside them, so a claim stays with its own subject. */
const clauses = (s: string) =>
  s
    .split(/\n+|(?<=[.!?])\s+|;\s*|\s+[—–]\s+|,?\s+(?:but|while|whereas|although|though|yet)\s+|,\s+and\s+/i)
    .map((x) => x.trim())
    .filter(Boolean)

const TOUGH = new Set(['tough', 'hard', 'difficult', 'unfavorable', 'unfavourable', 'rough', 'brutal', 'stingy', 'lockdown', 'stout', 'nasty', 'daunting', 'challenging'])
const SOFT = new Set(['soft', 'easy', 'favorable', 'favourable', 'juicy', 'smash', 'porous', 'leaky', 'generous', 'exploitable', 'vulnerable', 'friendly', 'cupcake', 'plum'])
/** Words whose sense flips with the noun: a good matchup is soft, a good defense is tough. */
const GOODISH = new Set(['good', 'great', 'nice', 'plus', 'strong', 'elite', 'top', 'solid', 'best', 'premier'])
const BADISH = new Set(['bad', 'poor', 'weak', 'terrible', 'awful', 'worst', 'bottom', 'lousy'])
const COMPARATIVE = new Set(['tougher', 'harder', 'softer', 'easier', 'better', 'worse'])
/**
 * Nouns a matchup word hangs on. Not "game" or "situation" (a great game is his own), nor "opponent" or "spot" (a tough
 * opponent may be a fantasy team; a good spot may be his role).
 */
const MATCH_NOUN = new Set(['matchup', 'matchups', 'match-up', 'draw', 'slate', 'schedule'])
const DEF_NOUN = new Set(['defense', 'defence', 'defenses', 'd', 'secondary', 'coverage', 'unit', 'front', 'dst'])
const COPULA = new Set(['is', 'looks', 'remains', 'seems', 'are', 'was', 'becomes', 'stays', 'appears', 'isn’t', "isn't", 'aren’t', "aren't"])
const NEG = new Set(['not', 'no', 'never', 'hardly', "isn't", 'isn’t', "aren't", 'aren’t', "wasn't", 'wasn’t', "doesn't", 'doesn’t'])
/** Words that may stand between a copula and its adjective. */
const INTENSE = new Set(['very', 'really', 'pretty', 'quite', 'so', 'too', 'even', 'super', 'extremely', 'genuinely', 'truly'])
/** A softer qualifier after a negation ("not as tough", "not that soft") says too little to check. */
const HEDGE = new Set(['as', 'that', 'quite', 'too', 'so', 'overly', 'exactly', 'only'])
/** A clause about another span or week than the call's: not this week's matchup. */
const OTHER_TIME = /\b(last week|last game|next week|playoffs?|rest of (the )?season|ros|schedule|remaining|weeks? \d+\s*[–-]\s*\d+|this season|so far|career)\b/i

// ---------------------------------------------------------------------------------------------------------------
// Players in the text

type Who = { id: string; seq: string[] }

/** The players the answer may be about (the ones the tools showed), by full name and, where unique, surname. */
const roster = (lg: AsgmLeague, ids: string[]): Who[] => {
  const out: Who[] = []
  const lasts: Record<string, string[]> = {}
  for (const id of ids) {
    const p = lg.data.players[id]
    if (!p) continue
    const full = normName(p.name).split(' ').filter(Boolean)
    if (full.length) out.push({ id, seq: full })
    const last = normName(lastName(p.name))
    if (last.length >= 3) (lasts[last] ??= []).push(id)
    // "AJ Brown" for "A.J. Brown" is the same once normalised; "Amon-Ra" is one word either way.
  }
  for (const [last, xs] of Object.entries(lasts)) if (new Set(xs).size === 1) out.push({ id: xs[0], seq: [last] })
  return out.sort((a, b) => b.seq.length - a.seq.length)
}

/** Where each known player is named in a run of words: [token index, id]. Longest names first, no overlaps. */
const named = (toks: Tok[], who: Who[]) => {
  const taken = new Set<number>()
  const hits: { at: number; end: number; id: string }[] = []
  for (const w of who) {
    for (let i = 0; i + w.seq.length <= toks.length; i++) {
      if (w.seq.every((s, k) => toks[i + k].norm === s) && !w.seq.some((_, k) => taken.has(i + k))) {
        // A surname alone must be written as a name (capitalised), not a word that happens to match ("brown").
        if (w.seq.length === 1 && !/^[A-ZÀ-Þ]/.test(toks[i].raw)) continue
        hits.push({ at: i, end: i + w.seq.length, id: w.id })
        w.seq.forEach((_, k) => taken.add(i + k))
      }
    }
  }
  return hits.sort((a, b) => a.at - b.at)
}

/** NFL teams in a run of words, by abbreviation ("TEN"), city or nickname ("Tennessee", "Titans"). */
const teamWords = (lg: AsgmLeague, abbr: string) => {
  const def = lg.data.players[abbr]
  // City and nickname only: the abbreviation is matched as written ("TEN"), never as the word "ten".
  const words = new Set<string>()
  if (def?.name) for (const w of normName(def.name).split(' ')) if (w.length >= 4) words.add(w)
  return words
}

// ---------------------------------------------------------------------------------------------------------------
// (b) Matchup words

/** The matchup claims in one clause, as [claim, token index of the adjective]. */
export type ClaimAt = { claim: Claim; at: number; noun: number; comparative: boolean }
export const claimsIn = (text: string, one = false): ClaimAt[] => {
  const toks = tokens(text)
  const low = toks.map((t) => t.low.replace(/[’']/g, "'"))
  const out: ClaimAt[] = []
  const nounNear = (i: number): ['match' | 'def', number] | null => {
    // Attributive: "a soft TEN pass defense" (noun up to three words on). Predicative: "his matchup this week is tough".
    for (let k = i + 1; k <= Math.min(low.length - 1, i + 3); k++) {
      if (MATCH_NOUN.has(low[k]) || (one && low[k] === 'one' && k === i + 1)) return ['match', k]
      if (DEF_NOUN.has(low[k])) return ['def', k]
    }
    for (let k = i - 1; k >= Math.max(0, i - 5); k--) {
      if (MATCH_NOUN.has(low[k]) || DEF_NOUN.has(low[k])) {
        const between = low.slice(k + 1, i)
        if (between.some((w) => COPULA.has(w) || w.endsWith("'s") || w === "it's")) return [MATCH_NOUN.has(low[k]) ? 'match' : 'def', k]
      }
    }
    return null
  }
  for (let i = 0; i < low.length; i++) {
    const w = low[i]
    const comparative = COMPARATIVE.has(w) || ((low[i - 1] === 'more' || low[i - 1] === 'less') && (TOUGH.has(w) || SOFT.has(w)))
    const base = w === 'tougher' || w === 'harder' ? 'tough' : w === 'softer' || w === 'easier' ? 'soft' : w
    let claim: 'tough' | 'soft' | null = null
    const near = nounNear(i)
    if (!near) continue
    const [noun, nounAt] = near
    if (TOUGH.has(base)) claim = 'tough'
    else if (SOFT.has(base)) claim = 'soft'
    else if (GOODISH.has(w) || w === 'better') claim = noun === 'def' ? 'tough' : 'soft'
    else if (BADISH.has(w) || w === 'worse') claim = noun === 'def' ? 'soft' : 'tough'
    if (!claim) continue
    // A flip-sense word after its noun counts only as the plain predicate ("the defense is good", "is very good"), not
    // as a noun of its own ("the defense is leaky, a plus for Downs").
    if ((GOODISH.has(w) || BADISH.has(w) || w === 'better' || w === 'worse') && nounAt < i && !COPULA.has(low[i - 1]) && !INTENSE.has(low[i - 1])) continue
    // "hard to trust", "tough to sit": about the decision, not the matchup.
    if (low[i + 1] === 'to') continue
    if (low[i - 1] === 'less') claim = claim === 'tough' ? 'soft' : 'tough'
    // Negation just before: "not a tough matchup", "isn't soft", "far from a soft draw" (but not "by far the best", nor
    // "no. 1"). A hedge after it says too little to check.
    const from = Math.max(0, i - 3)
    const before = low.slice(from, i)
    const neg = before.findIndex((x, k) => {
      const nx = low[from + k + 1] ?? ''
      if (x === 'far') return nx === 'from'
      if (x === 'no') return !/^[#\d]/.test(nx)
      return NEG.has(x) || x.endsWith("n't")
    })
    if (neg >= 0) {
      if (before.slice(neg + 1).some((x) => HEDGE.has(x))) continue
      out.push({ claim: claim === 'tough' ? 'not tough' : 'not soft', at: i, noun: nounAt, comparative })
      continue
    }
    out.push({ claim, at: i, noun: nounAt, comparative })
  }
  return out
}

/** Does the claim contradict the direction? Only the opposite end counts: "tough" for a neutral matchup is left be. */
const contradicts = (claim: Claim, dir: MatchDir) =>
  (claim === 'tough' && dir === 'favorable') || (claim === 'soft' && dir === 'unfavorable') || (claim === 'not tough' && dir === 'unfavorable') || (claim === 'not soft' && dir === 'favorable')

const goodFor = (dir: MatchDir) => (dir === 'favorable' ? 'good for him' : dir === 'unfavorable' ? 'bad for him' : 'about average')

const matchupIssue = (lg: AsgmLeague, id: string, claim: Claim, m: NflMatchup): Issue => {
  const name = nameOf(lg, id)
  return {
    kind: 'matchup',
    id,
    said: claim,
    note: `You called ${name}'s matchup ${claim}. Wrong: ${allowsText(m)}, a ${m.dir} matchup for ${name} (${goodFor(m.dir)}).`,
    fix: `Correction: ${m.opp} allows ${rankWords(m.rank, m.n)} ${m.pos} points (${pctText(m.pct)} vs average); that's ${m.dir === 'unfavorable' ? 'an' : 'a'} ${m.dir} matchup for ${name}.`,
  }
}

const spanIssue = (lg: AsgmLeague, s: SpanFact, claim: Claim): Issue => {
  const name = nameOf(lg, s.id)
  const pos = lg.data.players[s.id]?.pos ?? ''
  const what = s.span === 'playoffs' ? 'playoff schedule' : s.span === 'ros' ? 'rest-of-season schedule' : s.span === 'next4' ? 'next four weeks' : 'schedule'
  return {
    kind: 'matchup',
    id: s.id,
    said: claim,
    note: `You called ${name}'s ${what} ${claim}. Wrong: his opponents allow ${pctText(s.pct)} ${pos} pts vs average, ${s.dir === 'unfavorable' ? 'an' : 'a'} ${s.dir} schedule (${goodFor(s.dir)}).`,
    fix: `Correction: ${name}'s ${what} is ${s.dir}; his opponents allow ${pctText(s.pct)} ${pos} points vs average.`,
  }
}

const matchupIssues = (lg: AsgmLeague, answer: string, facts: Facts): Issue[] => {
  const ids = [...new Set([...facts.seen.map((s) => s.id), ...facts.spans.map((s) => s.id)])].filter((id) => !['K', 'DEF'].includes(lg.data.players[id]?.pos ?? ''))
  if (!ids.length) return []
  const who = roster(lg, ids)
  const weeksOf = (id: string) => facts.seen.filter((s) => s.id === id).map((s) => s.week)
  const out: Issue[] = []
  const flagged = new Set<string>()
  // "a soft one" stands for a matchup only in an answer that talks about matchups at all.
  const one = /\b(matchups?|match-ups?|draws?|defen[cs]es?|schedules?)\b/i.test(answer)
  /** The one player the last clause that named anyone named: who "his matchup" means in the next. */
  let solo: string | null = null
  for (const c of clauses(answer)) {
    const toks = tokens(c)
    const hits = named(toks, who)
    const prev = solo
    const here = [...new Set(hits.map((h) => h.id))]
    if (here.length) solo = here.length === 1 ? here[0] : null
    const claims = claimsIn(c, one)
    if (!claims.length) continue
    const span = OTHER_TIME.test(c)
    for (const cl of claims) {
      if (cl.comparative) {
        // "Diggs has a softer matchup than Smith", or "Downs has the softer playoff schedule" when the tools weighed
        // exactly two players: the subject against the other one.
        const softer = cl.claim === 'soft' || cl.claim === 'not tough'
        const than = toks.findIndex((t, k) => k > cl.at && t.low === 'than')
        const subj = [...new Set(hits.filter((h) => h.at < (than >= 0 ? than : toks.length)).map((h) => h.id))]
        let obj: string | null = null
        if (than >= 0) {
          const o = [...new Set(hits.filter((h) => h.at > than).map((h) => h.id))]
          if (o.length === 1) obj = o[0]
        } else if (subj.length === 1) {
          const pool = span ? [...new Set(facts.spans.map((x) => x.id))] : [...new Set(facts.seen.map((x) => x.id))]
          if (pool.length === 2 && pool.includes(subj[0])) obj = pool.find((x) => x !== subj[0]) ?? null
        }
        if (subj.length !== 1 || !obj || subj[0] === obj || flagged.has(`cmp:${subj[0]}`)) continue
        const me = subj[0]
        let mine: number | null = null
        let theirs: number | null = null
        let say: [string, string] = ['', '']
        if (span) {
          const sa = facts.spans.find((x) => x.id === me)
          const sb = facts.spans.find((x) => x.id === obj && (!sa || x.span === sa.span))
          if (!sa || !sb) continue
          mine = sa.pct
          theirs = sb.pct
          const pos = lg.data.players[me]?.pos ?? ''
          say = [`opponents allow ${pctText(sa.pct)} ${pos} pts vs average`, `opponents allow ${pctText(sb.pct)} ${pos} pts vs average`]
        } else {
          const wk = weeksOf(me).find((w) => weeksOf(obj!).includes(w))
          if (wk == null) continue
          const ma = nflMatchup(lg, me, wk)
          const mb = nflMatchup(lg, obj, wk)
          if (!ma || !mb) continue
          mine = ma.pct
          theirs = mb.pct
          say = [allowsText(ma), allowsText(mb)]
        }
        const wrong = softer ? mine < theirs - 5 : mine > theirs + 5
        if (!wrong) continue
        flagged.add(`cmp:${me}`)
        const what = span ? 'schedule' : 'matchup'
        const soft = mine > theirs ? me : obj
        const hard = soft === me ? obj : me
        const [sSay, hSay] = soft === me ? say : [say[1], say[0]]
        out.push({
          kind: 'matchup',
          id: me,
          said: cl.claim,
          note: `You said ${nameOf(lg, me)} has the ${softer ? 'softer' : 'tougher'} ${what} than ${nameOf(lg, obj)}. Wrong: ${nameOf(lg, soft)} has the softer ${what} (${sSay}) and ${nameOf(lg, hard)} the tougher (${hSay}).`,
          fix: `Correction: ${nameOf(lg, soft)} has the softer ${what} (${sSay}); ${nameOf(lg, hard)}'s is tougher (${hSay}).`,
        })
        continue
      }
      // Whose matchup: the player whose name the noun hangs on ("Diggs' matchup"), else the nearest one named before
      // the word (or just after: "a tough draw for Diggs"), else the one player whose opponent the clause names.
      // Two or more players named before the word, with no possessive tying it to one: whose it is is unclear, so skip.
      let id: string | null = null
      const start = Math.min(cl.at, cl.noun)
      const own = hits.find((h) => toks[h.end - 1]?.poss && (h.end === start || h.end === cl.noun))
      const before = hits.filter((h) => h.end <= start)
      const near = before.filter((h) => start - h.end <= 8)
      const after = hits.find((h) => h.at > Math.max(cl.at, cl.noun) && h.at - Math.max(cl.at, cl.noun) <= 3)
      if (own) id = own.id
      else if (new Set(before.map((h) => h.id)).size >= 2) continue
      else if (near.length) id = near[near.length - 1].id
      else if (after && !before.length) id = after.id
      if (!id) {
        const by = ids.filter((pid) => weeksOf(pid).some((w) => {
          const m = nflMatchup(lg, pid, w)
          return !!m && toks.some((t) => teamWords(lg, m.opp).has(t.low) || (t.raw === m.opp))
        }))
        if (by.length === 1 && (!hits.length || hits.some((h) => h.id === by[0]))) id = by[0]
      }
      // "His matchup is tough" right after a clause about one player.
      if (!id && !hits.length && prev && toks.some((t) => ['his', 'he', 'him', "he's"].includes(t.low))) id = prev
      if (!id) continue
      if (span) {
        const s = facts.spans.find((x) => x.id === id)
        if (s && contradicts(cl.claim, s.dir) && !flagged.has(`span:${id}`)) {
          flagged.add(`span:${id}`)
          out.push(spanIssue(lg, s, cl.claim))
        }
        continue
      }
      const ms = weeksOf(id).map((w) => nflMatchup(lg, id!, w)).filter((m): m is NflMatchup => !!m)
      // A player only seen in a fantasy matchup's lineups is checked only when the clause names his NFL opponent.
      if (facts.seen.filter((x) => x.id === id).every((x) => x.loose) && !ms.some((m) => toks.some((t) => t.raw === m.opp || teamWords(lg, m.opp).has(t.low)))) continue
      // Every week the tools showed for him must disagree: a claim about any of them is not called wrong.
      if (!ms.length || !ms.every((m) => contradicts(cl.claim, m.dir)) || flagged.has(id)) continue
      // A clause that names a different defense than his opponent is about something else.
      const otherTeam = toks.some((t) => /^[A-Z]{2,3}$/.test(t.raw) && lg.data.players[t.raw]?.pos === 'DEF' && !ms.some((m) => m.opp === t.raw) && t.raw !== lg.data.players[id!]?.team)
      if (otherTeam) continue
      flagged.add(id)
      out.push(matchupIssue(lg, id, cl.claim, ms[0]))
    }
  }
  return out
}

// ---------------------------------------------------------------------------------------------------------------
// (a) The call line

const START_V = new Set(['start', 'starts', 'play', 'plays', 'flex', 'roll', 'go', 'trust', 'use', 'insert', 'lock', 'keep'])
const SIT_V = new Set(['bench', 'sit', 'sits', 'fade', 'pine', 'benched'])
const NEG_V = new Set(["don't", 'don’t', 'not', 'never', 'dont'])
/** Words between two names that turn the second against the first: "A over B", "A, not B", "A rather than B". */
const SWITCH = new Set(['over', 'not', 'instead', 'rather', 'ahead'])

export type Stance = { said: Map<string, 'start' | 'sit'>; /** A named player whose part the line leaves unclear. */ unclear: boolean }

/**
 * Who the first line starts and sits: "Start A over B", "Start A, not B", "Start A rather than B", "Bench B for A",
 * "A over B", "B sits", "Keep B on the bench". The line is read in pieces (sentences, then commas, dashes and
 * brackets); a piece that opens with "not", "over", "rather than" or "instead of" turns against the piece before it.
 * A name with no clear part ("Start Smith — Diggs is questionable") makes the whole reading unclear.
 */
export const stance = (line: string, who: Who[]): Stance => {
  const said = new Map<string, 'start' | 'sit'>()
  let unclear = false
  const set = (id: string, s: 'start' | 'sit') => {
    if (said.has(id) && said.get(id) !== s) unclear = true
    said.set(id, s)
  }
  for (const sentence of line.split(/(?<=[.!?])\s+|;\s*/)) {
    let carry: 'start' | 'sit' | null = null
    for (const piece of sentence.split(/\s*[,()—–]\s*|\s+-\s+/)) {
      // "If he is ruled out, start Diggs" is the fallback, not the call: the rest of the sentence is read no further.
      if (/\b(if|unless|in case|should he|were he|otherwise)\b/i.test(piece)) break
      const toks = tokens(piece)
      if (!toks.length) continue
      const hits = named(toks, who)
      // "keep / leave X on the bench" sits him.
      const benchKeep = /\b(keep|leave|stash)\b/i.test(piece) && /\b(on (the|your) (bench|pine)|benched)\b/i.test(piece)
      let state: 'start' | 'sit' | null = null
      let neg = false
      const flip = (x: 'start' | 'sit' | null) => (x === 'start' ? 'sit' : x === 'sit' ? 'start' : null)
      // A piece that opens on a switch word turns against the piece before it.
      const opens = SWITCH.has(toks[0].low) && !!carry
      if (opens) state = flip(carry)
      const negAt = (i: number) => NEG_V.has(toks[i - 1]?.low ?? '') || NEG_V.has(toks[i - 2]?.low ?? '')
      let h = 0
      for (let i = opens ? 1 : 0; i < toks.length; i++) {
        const w = toks[i].low
        if (h < hits.length && hits[h].at === i) {
          const id = hits[h].id
          const end = hits[h].end
          const next = toks[end]?.low
          // "B sits", "A starts", "B stays on the bench" after the name.
          const after = next && (SIT_V.has(next) || (next === 'stays' && /^(benched|on)$/.test(toks[end + 1]?.low ?? '') && piece.match(/\bbench|benched|pine\b/i))) ? 'sit' : next === 'starts' || next === 'plays' ? 'start' : null
          let s: 'start' | 'sit' | null = after ?? (state ? (neg ? flip(state) : state) : null)
          // "A over B" with no verb: A starts.
          if (!s && SWITCH.has(next ?? '') && next !== 'not') {
            s = 'start'
            state = 'start'
            neg = false
          }
          if (s) set(id, s)
          else unclear = true
          i = end - 1
          h++
          continue
        }
        if (START_V.has(w)) {
          state = w === 'keep' && benchKeep ? 'sit' : 'start'
          neg = negAt(i)
        } else if (w === 'leave' && benchKeep) {
          state = 'sit'
          neg = negAt(i)
        } else if (SIT_V.has(w)) {
          state = 'sit'
          neg = negAt(i)
        } else if (SWITCH.has(w) && state && !START_V.has(toks[i + 1]?.low ?? '') && !SIT_V.has(toks[i + 1]?.low ?? '')) {
          // "over", "rather than", "instead of", "not" between names: the next name gets the other part.
          state = neg ? state : flip(state)
          neg = false
        } else if (w === 'for' && state === 'sit' && !neg) state = 'start'
      }
      if (state) carry = neg ? flip(state) : state
      // A piece that named someone without a part leaves the carry as it was; one that set a part passes it on.
    }
  }
  return { said, unclear }
}

const callLine = (answer: string) => {
  const lines = answer.split('\n').map((l) => l.replace(/^[-*•\s]+/, '').trim()).filter(Boolean)
  return lines[0] ?? ''
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const callIssues = (lg: AsgmLeague, answer: string, facts: Facts): Issue[] => {
  const line = callLine(answer)
  if (!line) return []
  const out: Issue[] = []
  // A start/sit call is the authority over a lineup's when both ran; the first one of each kind is checked.
  const starts = facts.calls.filter((c): c is Extract<CallFact, { kind: 'start' }> => c.kind === 'start')
  const call = starts.find((c) => c.start.length + c.sit.length <= 6) ?? starts[0]
  if (call) {
    const who = roster(lg, [...call.start, ...call.sit])
    const read = stance(line, who)
    // Unsure about anyone named: no flag at all.
    const said = read.unclear ? new Map<string, 'start' | 'sit'>() : read.said
    const wrong = [...said].filter(([id, s]) => (s === 'start' && call.sit.includes(id) && !call.start.includes(id)) || (s === 'sit' && call.start.includes(id)))
    if (wrong.length) {
      const text = call.text.replace(/\.$/, '')
      out.push({
        kind: 'call',
        call,
        said: line,
        note: `Your first line contradicts the app's call. The call is: ${text}. ${wrong.map(([id, s]) => `${nameOf(lg, id)} ${s === 'start' ? 'sits' : 'starts'}`).join('; ')}.`,
        fix: `Correction: ${cap(text)}.`,
      })
    }
  }
  const trade = facts.calls.find((c): c is Extract<CallFact, { kind: 'trade' }> => c.kind === 'trade')
  if (trade && trade.verdict !== 'wash') {
    // The app's label left on the line ("Call for …:", "Verdict:", "Bottom line:") is not the verdict's first word.
    const l = unlabel(line).toLowerCase()
    // Only a plain verdict counts ("Accept." / "Decline."): "Yes, they'd take it" answers another question.
    const yes = /^(accept|make (the|this) (offer|trade|deal)|do (it|the deal|this deal|this trade)|offer it|send (it|the offer)|take (the|this) (deal|trade)|smash accept|go for it)\b/.test(l)
    const no = /^(decline|don't|don’t|do not|pass\b|reject|hard pass|skip (it|this)|walk away)/.test(l)
    if ((trade.verdict === 'decline' && yes) || (trade.verdict === 'offer' && no)) {
      const text = trade.text.replace(/\.$/, '')
      out.push({ kind: 'call', call: trade, said: line, note: `Your first line contradicts the app's call on this trade. The call is: ${text}.`, fix: `Correction: ${cap(text)}.` })
    }
  }
  return out
}

// ---------------------------------------------------------------------------------------------------------------
// (c) Numbers

const normNum = (s: string) => s.replace(/[−–]/g, '-').replace(/,(?=\d{3})/g, '')

/** Numbers in the answer that appear nowhere in what the model was sent: the hallucination check of the eval. */
export const ungrounded = (answer: string, sent: string) => {
  const hay = normNum(sent)
  const nums = normNum(answer).match(/\d+(?:\.\d+)?/g) ?? []
  // The same value written another way ("8.0" for "8") is the same number.
  const values = new Set((hay.match(/\d+(?:\.\d+)?/g) ?? []).map(Number))
  return [...new Set(nums)].filter((n) => {
    if (/^(19|20)\d\d$/.test(n)) return false
    const v = Number(n)
    if (values.has(v)) return false
    // Small counts ("2 of", "week 3") are everywhere; check the rest.
    if (Number.isInteger(v) && v <= 4) return false
    return !new RegExp(`(^|[^\\d.])${n.replace('.', '\\.')}(?![\\d])`).test(hay) && !hay.includes(n)
  })
}

/**
 * The numbers worth a repair: ungrounded, and not a plain rounding, difference or sum of two numbers that were sent
 * (a model may say "about 13" for 12.8, or "3.2 more" from 10.3 and 7.1). Small whole numbers never count.
 */
export const badNumbers = (answer: string, sent: string) => {
  const loose = ungrounded(answer, sent)
  if (!loose.length) return []
  const pool = [...new Set((normNum(sent).match(/\d+(?:\.\d+)?/g) ?? []).map(Number))].filter((x) => Number.isFinite(x))
  // Arithmetic only on numbers the answer itself states ("10.3 vs 7.1, a 3.2 edge"): over every number sent, some pair
  // would match almost anything.
  const said = [...new Set((normNum(answer).match(/\d+(?:\.\d+)?/g) ?? []).map(Number))].filter((x) => pool.includes(x))
  const near = (v: number, x: number, tol: number) => Math.abs(v - x) <= tol
  return loose.filter((n) => {
    const v = Number(n)
    const dec = n.includes('.')
    if (!dec && v < 10) return false
    // A whole number that rounds one that was sent.
    if (!dec && pool.some((x) => Math.round(x) === v)) return false
    const tol = dec ? 0.051 : 0.5
    for (let i = 0; i < said.length; i++)
      for (let j = i + 1; j < said.length; j++) {
        const a = said[i]
        const b = said[j]
        if (near(v, Math.abs(a - b), tol) || near(v, a + b, tol)) return false
      }
    return true
  })
}

// ---------------------------------------------------------------------------------------------------------------
// The check

/** Everything wrong with an answer that the app can say for sure, in order: the call, matchups, numbers. */
export const checkAnswer = (lg: AsgmLeague, answer: string, facts: Facts, sent: string): Issue[] => {
  if (!answer.trim()) return []
  const issues = [...callIssues(lg, answer, facts), ...matchupIssues(lg, answer, facts)]
  for (const n of badNumbers(answer, sent).slice(0, 3)) issues.push({ kind: 'number', value: n, note: `${n} is not in the app's data; use only numbers from CONTEXT and the tool results.`, fix: `Correction: ${n} isn't in the data; go by the cards below.` })
  return issues
}

/** The note for the one repair round: the exact errors and the right facts, nothing else. */
export const repairNote = (issues: Issue[]) =>
  `Your answer contradicts the app's data:\n${issues.map((i) => `- ${i.note}`).join('\n')}\nRewrite the whole answer with these fixed: same format, the call first, no tools, no apology, and do not mention that it was corrected.`

/** The lines the app appends itself when no repair is possible or the repair is still wrong. */
export const corrections = (issues: Issue[]) => [...new Set(issues.map((i) => i.fix))].join('\n')
