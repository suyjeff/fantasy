// What happened in an NFL game, play by play, from ESPN's summary of it. The plays name nobody by id: who threw, ran and
// caught is read from the league's own sentence for the play ("J.Love pass deep left to C.Watson for 40 yards, TOUCHDOWN."),
// and tied to ESPN's ids through the box score in the same reply. Each man's part is a stat line in Sleeper's keys, so it is
// scored as any other line is (./scoring). Only what is worth showing is kept: a reply is half a megabyte.

import { pool } from '@/shared/lib/pool'
import { sleeperTeam, summaryUrl } from './nfl'
import { cached } from './sleeper'
import type { StatLine } from './types'

export type PlayPart = {
  /** ESPN's id for him; null for a defense, and where the box score doesn't have him or has two he could be. */
  espnId: string | null
  /** His first name or its first letters, then the rest: "J Love", "A St. Brown". A defense's is its team. */
  name: string
  /** His whole name, where the box score has him. */
  full: string | null
  team: string
  /** A team's defense, special teams included. */
  unit: boolean
  /** What the play put on his stat line. */
  line: StatLine
}
export type GamePlay = {
  id: string
  /** The quarter; past 4 is overtime. */
  period: number
  clock: string
  /** When it was (ms), where ESPN says. */
  at: number | null
  /** The score after it. */
  away: number
  home: number
  /** The team that snapped or kicked the ball, and how far it had to the end zone. */
  off: string
  snap: number
  /** Where across the field it went, from that team's left (0 to 1); null where the text doesn't say. */
  lane: number | null
  /** For a ball that changed hands or was returned: where he got it and where he got to, in yards from his own goal line. */
  back: { from: number; to: number } | null
  parts: PlayPart[]
}
export type GamePlays = { away: string; home: string; plays: GamePlay[] }

/** Yards that make a gain a big one. */
export const BIG_GAIN = 20
const WORTH = ['pass_td', 'rush_td', 'rec_td', 'st_td', 'fum_rec_td', 'def_td', 'def_st_td', 'idp_def_td', 'fgm', 'safe', 'int', 'idp_int', 'fum_rec', 'def_st_fum_rec', 'idp_fum_rec']
/** Whether a part is a score, a takeaway or a big gain. */
export const worthShowing = (line: StatLine) => WORTH.some((k) => line[k]) || ['pass_yd', 'rush_yd', 'rec_yd'].some((k) => (line[k] ?? 0) >= BIG_GAIN)

// ---------- Names ----------

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '')
const SUFFIX = /\s+(jr|sr|ii|iii|iv|v)$/
/** A first name and the rest, as two sources would both write them. */
const split = (name: string) => {
  const [first, ...rest] = name.trim().split(/\s+/)
  return [plain(first), plain(rest.join(' ')).replace(SUFFIX, '').replace(/ /g, '')]
}
/** Whether a play's name for somebody ("Ja Williams") can be this man's ("Jameson Williams"), or one source's short name another's. */
export const canBe = (said: string, name: string) => {
  const [a, b] = [split(said), split(name)]
  return !!a[1] && a[1] === b[1] && (b[0].startsWith(a[0]) || a[0].startsWith(b[0]))
}

type Athlete = { id: string; name: string; team: string; did: Set<string> }
type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any -- a reply read a field at a time, with none of them promised
const athletesOf = (box: Json | undefined): Athlete[] => {
  const out = new Map<string, Athlete>()
  for (const t of box?.players ?? []) {
    const team = sleeperTeam(t.team?.abbreviation)
    for (const s of t.statistics ?? []) {
      for (const { athlete: a } of s.athletes ?? []) {
        if (!a?.id || !a.displayName) continue
        const id = String(a.id)
        if (!out.has(id)) out.set(id, { id, name: a.displayName, team, did: new Set() })
        out.get(id)!.did.add(s.name)
      }
    }
  }
  return [...out.values()]
}
/** The box score's table a line would be in. */
const tableOf = (l: StatLine) => (l.pass_att ? 'passing' : l.rush_att ? 'rushing' : l.rec || l.rec_yd != null ? 'receiving' : l.fgm ? 'kicking' : l.kr_yd != null ? 'kickReturns' : l.pr_yd != null ? 'puntReturns' : l.idp_int ? 'interceptions' : 'defensive')
const whoIs = (all: Athlete[], p: PlayPart): Pick<PlayPart, 'espnId' | 'full'> => {
  const fit = all.filter((a) => a.team === p.team && canBe(p.name, a.name))
  const did = fit.length > 1 ? fit.filter((a) => a.did.has(tableOf(p.line))) : fit
  return did.length === 1 ? { espnId: did[0].id, full: did[0].name } : { espnId: null, full: null }
}

// ---------- The text ----------

/** Teams as the league's play text writes them, where Sleeper writes another. */
const IN_TEXT: Record<string, string> = { ARZ: 'ARI', BLT: 'BAL', CLV: 'CLE', HST: 'HOU', LA: 'LAR' }
const teamIn = (abbr: string) => IN_TEXT[abbr] ?? abbr

const NAME = String.raw`(?<![\w.])[A-Z][A-Za-z'’]{0,3}\.(?:St\. ?|(?:[Vv]an|[Vv]on|[Dd]e|La) )?[A-Za-z][\w'’-]*(?: (?:Jr|Sr|II|III|IV|V)\b\.?)?`
/** What a play's text can say, read in the order it says it. */
const SAID = new RegExp(
  [
    String.raw`(?<passer>${NAME}) pass (?<miss>incomplete ?)?(?:(?:short|deep) ?)?(?:left ?|middle ?|right ?)?(?:to (?<target>${NAME}))?`,
    String.raw`INTERCEPTED by (?<thief>${NAME})`,
    String.raw`(?<sacked>${NAME}) sacked`,
    String.raw`(?<kicker>${NAME}) (?<long>\d+) yard field goal is (?<good>GOOD(?!, NULLIFIED))?`,
    String.raw`(?<punter>${NAME}) punt`,
    String.raw`(?<booter>${NAME}) kicks .*?from (?<tee>[A-Z]{2,3}) \d+`,
    String.raw`(?<block>BLOCKED)`,
    String.raw`Lateral to (?<lateral>${NAME})`,
    String.raw`(?:RECOVERED|recovered) by (?<side>[A-Z]{2,3})-(?<finder>${NAME})`,
    String.raw`(?<again>and recovers)`,
    String.raw`(?:(?<loser>${NAME}) )?(?<fumble>FUMBLES|MUFFS)(?: (?<aborted>\(Aborted\))|(?<forced> \())?`,
    String.raw`(?<score>TOUCHDOWN)(?! NULLIFIED)`,
    String.raw`(?<safety>SAFETY)(?! NULLIFIED)`,
    String.raw`for (?:(?<gain>-?\d+) yards?|no (?<none>gain))`,
    String.raw`\b(?:at|to) (?:(?<half>[A-Z]{2,3}) (?<yard>-?\d+)|(?<mid>50))\b`,
    String.raw`(?<runner>${NAME}) (?=scrambles|kneels|(?:left|right) (?:end|tackle|guard)|up the middle|(?:to|(?:pushed|ran) ob at) (?:[A-Z]{2,3} -?\d+|50)\b|for (?:-?\d+ yard|no gain))`,
  ].join('|'),
  'g',
)
const LANE = /pass (?:incomplete )?(?:(?:short|deep) )?(left|middle|right)\b|(left end|left tackle|left guard|up the middle|right guard|right tackle|right end)/
const LANES: Record<string, number> = { left: 0.2, middle: 0.5, right: 0.8, 'left end': 0.1, 'left tackle': 0.24, 'left guard': 0.38, 'up the middle': 0.5, 'right guard': 0.62, 'right tackle': 0.76, 'right end': 0.9 }

/** Scores as ESPN words them until the league's sentence is in: "Rome Odunze 6 Yd pass from Caleb Williams (Cairo Santos Kick)". */
const SOON = Object.entries({
  pass: String.raw`^(?<target>[^\d(]+?) (?<gain>-?\d+) Yd pass from (?<passer>[^\d(]+?)(?: \(|\.|$)`,
  complete: String.raw`^(?<passer>[^\d(]+?) Pass Complete for (?<gain>-?\d+) Yds? to (?<target>\S+ \S+(?: (?:Jr\.?|Sr\.?|II|III|IV|V)\b)?)`,
  run: String.raw`^(?<runner>[^\d(]+?) (?<gain>-?\d+) Yd (?:Run|Rush)\b`,
  kick: String.raw`^(?<kicker>[^\d(]+?) (?<long>\d+) Yd Field Goal`,
  back: String.raw`^(?<taker>[^\d(]+?) (?<gain>-?\d+) Yd (?<how>Interception|Fumble|Kickoff|Punt|Return of Blocked)`,
  safety: String.raw`\bSafety$`,
}).map(([kind, source]) => ({ kind, re: new RegExp(source, 'i') }))

/** The ruling that stood, without the try after a touchdown, and that try. */
const ruled = (text: string): [play: string, tried: string] => {
  const last = (s: string) => s.slice(s.lastIndexOf('REVERSED') < 0 || !/REVERSED\.?\s*\S/.test(s.slice(s.lastIndexOf('REVERSED'))) ? 0 : s.lastIndexOf('REVERSED') + 9)
  const t = text.replace(/\s+/g, ' ').trim()
  const i = t.search(/TWO-POINT CONVERSION ATTEMPT|\S+ extra point is/)
  return i < 0 ? [last(t), ''] : [last(t.slice(0, i)), last(t.slice(i))]
}

/** Everyone's part in a play as it is read. */
const newParts = () => {
  const all: PlayPart[] = []
  const add = (unit: boolean, team: string, name: string, more: StatLine) => {
    let p = all.find((x) => x.unit === unit && x.team === team && x.name === name)
    if (!p) all.push((p = { espnId: null, name, full: null, team, unit, line: {} }))
    for (const [k, v] of Object.entries(more)) p.line[k] = (p.line[k] ?? 0) + v
  }
  return {
    all,
    man: (team: string, name: string, more: StatLine) => add(false, team, name.replace(/^([^ .]+)\. ?(?=\S)/, '$1 '), more),
    unit: (team: string, more: StatLine) => add(true, team, team, more),
  }
}

const RANGE = (yd: number) => (yd >= 60 ? 'fgm_60p' : yd >= 50 ? 'fgm_50_59' : yd >= 40 ? 'fgm_40_49' : yd >= 30 ? 'fgm_30_39' : yd >= 20 ? 'fgm_20_29' : 'fgm_0_19')
const fieldGoal = (yd: number): StatLine => ({ fga: 1, fgm: 1, fgm_yds: yd, [RANGE(yd)]: 1, ...(yd >= 50 ? { fgm_50p: 1 } : {}), ...(yd > 30 ? { fgm_yds_over_30: yd - 30 } : {}) })
/** What a line's own yards and scores add to it: first downs, how long a catch was, a long touchdown. */
const extrasOf = (l: StatLine, toGo: number) => {
  for (const [did, yards, td, first, long] of [['pass_cmp', 'pass_yd', 'pass_td', 'pass_fd', 'pass_cmp_40p'], ['rec', 'rec_yd', 'rec_td', 'rec_fd', 'rec_40p'], ['rush_att', 'rush_yd', 'rush_td', 'rush_fd', 'rush_40p']]) {
    const yd = l[yards] ?? 0
    if (l[td]) for (const n of [40, 50]) if (yd >= n) l[`${td}_${n}p`] = 1
    if (l[did] && !l[td] && toGo > 0 && yd >= toGo) l[first] = 1
    if (l[did] && yd >= 40) l[long] = 1
    if (did === 'rec' && l.rec && yd >= 0 && yd < 40) l[yd >= 30 ? 'rec_30_39' : yd >= 20 ? 'rec_20_29' : yd >= 10 ? 'rec_10_19' : yd >= 5 ? 'rec_5_9' : 'rec_0_4'] = 1
  }
}

type Told = Pick<GamePlay, 'off' | 'lane' | 'back' | 'parts'>
/** Who did what on a play. `teams` are the game's two, `scorer` the one with more points after it than before, and `kicked` whether it began with a kick. */
const tell = (text: string, off: string, snap: number, toGo: number, teams: [string, string], scorer: string | null, kicked: boolean): Told => {
  const { all, man, unit } = newParts()
  const [play, tried] = ruled(text)
  const [did, ...flags] = play.split(/(?=Penalty on |PENALTY on )/)
  const other = (t: string) => (t === teams[0] ? teams[1] : teams[0])
  const lane = LANE.exec(did)
  const told: Told = { off, lane: lane ? LANES[lane[1] ?? lane[2]] : null, back: null, parts: all }
  if (/No Play/.test(play)) return told
  /** A spot in yards from a team's own goal line: the offense's, unless said. */
  const spotOf = (half: string | undefined, yard: string | undefined, team = off) => (!half ? 50 : teamIn(half) === team ? Number(yard) : 100 - Number(yard))
  // A foul by the offense takes back what was gained past where it was.
  const foul = flags.map((f) => /^PENALTY on ([A-Z]{2,3})\b.*enforced at (?:([A-Z]{2,3}) (-?\d+)|50)/.exec(f)).find((m) => m && teamIn(m[1]) === off)
  const most = foul ? spotOf(foul[2], foul[3]) - (100 - snap) : Infinity

  /** How the ball got to who has it: his yards and his score go by it. */
  let how: 'pass' | 'run' | 'sack' | 'kick' | 'punt' | 'block' | 'own' | 'taken' | null = null
  let has = off
  let who: string | null = null
  let passer: string | null = null
  /** Who last put it on the ground. */
  let dropped: { who: string; team: string } | null = null
  /** The offense's yards so far, and whether he has just picked up his own fumble, which counts from where he did. */
  let gone = 0
  let loose = false
  const credit = (to: number) => {
    const n = to - gone
    gone = to
    if (!who || !n) return
    if (how === 'run') man(off, who, { rush_yd: n })
    else if (passer) {
      man(off, who, { rec_yd: n })
      man(off, passer, { pass_yd: n })
    }
  }
  let returned = 0
  const gained = (yd: number) => {
    if (!who) return
    if (has !== off || how === 'taken') returned += yd
    if (has === off && how !== 'taken') {
      if (how === 'run' || how === 'pass') credit(Math.min(gone + yd, most))
    } else if (how === 'kick' || how === 'punt') {
      man(has, who, how === 'kick' ? { kr_yd: yd } : { pr_yd: yd })
      unit(has, how === 'kick' ? { def_kr_yd: yd } : { def_pr_yd: yd })
    } else if (how === 'taken') {
      const picked = all.some((p) => p.unit && p.line.int)
      man(has, who, picked ? { idp_int_ret_yd: yd } : { idp_fum_ret_yd: yd })
      unit(has, picked ? { int_ret_yd: yd } : { fum_ret_yd: yd })
    }
  }
  const scored = () => {
    if (!who) return
    if (how === 'pass') {
      man(off, who, { rec_td: 1 })
      man(off, passer!, { pass_td: 1 })
    } else if (how === 'run') man(off, who, { rush_td: 1 })
    else if (how === 'kick' || how === 'punt') {
      man(has, who, { st_td: 1, [how === 'kick' ? 'kr_td' : 'pr_td']: 1 })
      unit(has, { def_st_td: 1 })
    } else if (how === 'block') {
      man(has, who, { st_td: 1 })
      unit(has, { def_st_td: 1 })
    } else if (how === 'taken') {
      man(has, who, { idp_def_td: 1 })
      unit(has, { def_td: 1 })
    } else if (how === 'own') man(has, who, { fum_rec_td: 1 })
  }

  const soon = SOON.find((x) => x.re.test(did))
  if (soon) {
    const k = soon.kind
    const g = soon.re.exec(did)!.groups ?? {}
    const yd = Number(g.gain ?? 0)
    if (k === 'pass' || k === 'complete') {
      ;[how, who, passer] = ['pass', g.target, g.passer]
      man(off, who, { rec: 1, rec_tgt: 1 })
      man(off, passer, { pass_att: 1, pass_cmp: 1 })
      gained(yd)
      if (k === 'pass') scored()
    } else if (k === 'run') {
      ;[how, who] = ['run', g.runner]
      man(off, who, { rush_att: 1 })
      gained(yd)
      if (scorer === off) scored()
    } else if (k === 'kick') man(off, g.kicker, fieldGoal(Number(g.long)))
    else if (k === 'safety') unit(scorer ?? other(off), { safe: 1 })
    else if (scorer) {
      ;[has, who] = [scorer, g.taker]
      const kind = g.how.toLowerCase()
      how = kind === 'kickoff' ? 'kick' : kind === 'punt' ? 'punt' : kind === 'return of blocked' ? 'block' : has === off && !kicked ? 'own' : 'taken'
      if (kind === 'interception') {
        man(has, who, { idp_int: 1 })
        unit(has, { int: 1 })
      } else if (how === 'taken') {
        man(has, who, { idp_fum_rec: 1 })
        unit(has, kicked ? { def_st_fum_rec: 1 } : { fum_rec: 1 })
      }
      told.back = { from: 100 - yd, to: 100 }
      if (how === 'taken') gained(yd)
      scored()
    }
  } else {
    for (const { groups } of did.matchAll(SAID)) {
      const g = groups!
      if (g.passer) {
        ;[how, passer] = ['pass', g.passer]
        man(off, passer, { pass_att: 1 })
        if (g.miss != null || !g.target) {
          who = null
          continue
        }
        who = g.target
        man(off, passer, { pass_cmp: 1 })
        man(off, who, { rec: 1, rec_tgt: 1 })
      } else if (g.thief) {
        ;[how, has, who] = ['taken', other(off), g.thief]
        if (passer) man(off, passer, { pass_int: 1 })
        man(has, who, { idp_int: 1 })
        unit(has, { int: 1 })
        told.back = { from: NaN, to: NaN }
      } else if (g.sacked) {
        ;[how, who] = ['sack', g.sacked]
        man(off, who, { pass_sack: 1 })
        unit(other(off), { sack: 1 })
      } else if (g.kicker) {
        ;[how, who] = ['block', null]
        if (g.good) man(off, g.kicker, fieldGoal(Number(g.long)))
      } else if (g.punter) [how, who, has] = ['punt', null, other(off)]
      else if (g.booter) {
        told.off = off = teamIn(g.tee)
        ;[how, who, has] = ['kick', null, other(off)]
      } else if (g.block) {
        ;[how, has] = ['block', off]
        unit(other(off), { blk_kick: 1 })
      } else if (g.lateral) who = g.lateral
      else if (g.finder) {
        const had: string = has
        const kick: boolean = how === 'kick' || how === 'punt'
        // Lost behind where he had got to, those yards go with it.
        if (dropped?.team === off && (how === 'run' || how === 'pass')) {
          const spot = new RegExp(`${g.finder} at (?:([A-Z]{2,3}) (-?\\d+)|50)`).exec(did)
          if (spot) credit(Math.min(gone, spotOf(spot[1], spot[2]) - (100 - snap)))
        }
        ;[has, who] = [teamIn(g.side), g.finder]
        if (has !== had) {
          if (how !== 'block') {
            // Off a kick it is special teams' ball, which Sleeper counts apart.
            man(has, who, kick ? { st_fum_rec: 1 } : has === off ? {} : { idp_fum_rec: 1 })
            // One its offense gets back from whoever took it counts for a defense too.
            if (!kick) unit(has, { fum_rec: 1 })
            else if (dropped) unit(has, { def_st_fum_rec: 1 })
            if (dropped) man(dropped.team, dropped.who, { fum_lost: 1 })
            how = has === off && !kick ? 'own' : 'taken'
          }
          told.back = { from: NaN, to: NaN }
        } else if (how !== 'block') how = 'own'
      } else if (g.again) {
        if (how === 'run' || how === 'pass') loose = true
      } else if (g.fumble) {
        if (g.aborted && !how && g.loser) man(off, g.loser, { rush_att: 1 })
        const loser: string | null = g.loser ?? who
        if (!loser) continue
        man(has, loser, { fum: 1 })
        if (g.forced) unit(other(has), how === 'kick' || how === 'punt' ? { def_st_ff: 1 } : { ff: 1 })
        dropped = { who: loser, team: has }
      } else if (g.score) {
        scored()
        // The text gives a kick's spot before who fielded it.
        if (told.back) told.back = { from: told.back.from || 100 - returned, to: 100 }
      } else if (g.safety) unit(other(has), { safe: 1 })
      else if (g.gain ?? g.none) gained(Number(g.gain ?? 0))
      else if (g.yard ?? g.mid) {
        if (loose) {
          credit(spotOf(g.half, g.yard) - (100 - snap))
          loose = false
        }
        if (!told.back) continue
        const x = spotOf(g.half, g.yard, has)
        if (Number.isNaN(told.back.from)) told.back.from = x
        told.back.to = x
      } else if (g.runner) {
        if (!how) {
          how = 'run'
          man(off, g.runner, { rush_att: 1 })
        } else if (!told.back && has !== off) told.back = { from: NaN, to: NaN }
        who = g.runner
      }
    }
  }
  const good = /ATTEMPT\. (.*?) ?ATTEMPT SUCCEEDS/.exec(tried)?.[1]
  if (good && !/No Play/.test(tried)) {
    const pass = new RegExp(`(${NAME}) pass to (${NAME})`).exec(good)
    const run = new RegExp(`(${NAME}) (?:rushes|scrambles)`).exec(good)
    if (pass) {
      man(off, pass[1], { pass_2pt: 1 })
      man(off, pass[2], { rec_2pt: 1 })
    } else if (run) man(off, run[1], { rush_2pt: 1 })
  }
  for (const p of all) extrasOf(p.line, toGo)
  if (told.back && (Number.isNaN(told.back.from) || Number.isNaN(told.back.to))) told.back = null
  return told
}

type Raw = {
  id?: string
  text?: string
  type?: { text?: string }
  awayScore?: number
  homeScore?: number
  wallclock?: string
  period?: { number?: number }
  clock?: { displayValue?: string }
  start?: { distance?: number; yardsToEndzone?: number; team?: { id?: string } }
}
/** Every play of a game that put something on somebody's stat line, in order. A play the text of which says nothing we know is left out. */
export const parseSummary = (json: unknown): GamePlays => {
  const j = (json ?? {}) as Json
  const sides: Json[] = j.header?.competitions?.[0]?.competitors ?? []
  const teamOf = new Map(sides.map((x) => [String(x.id), sleeperTeam(x.team?.abbreviation)]))
  const [away, home] = (['away', 'home'] as const).map((k) => sleeperTeam(sides.find((x) => x.homeAway === k)?.team?.abbreviation))
  const all = athletesOf(j.boxscore)
  const plays: GamePlay[] = []
  const seen = new Set<string>()
  let score = [0, 0]
  // A drive under way can be among the finished ones too.
  for (const raw of [...(j.drives?.previous ?? []), j.drives?.current].flatMap((d: Json | undefined): Raw[] => d?.plays ?? [])) {
    if (!raw?.id || seen.has(raw.id)) continue
    seen.add(raw.id)
    const now = [raw.awayScore ?? score[0], raw.homeScore ?? score[1]]
    const scorer = now[0] > score[0] ? away : now[1] > score[1] ? home : null
    score = now
    const off = teamOf.get(String(raw.start?.team?.id))
    if (!raw.text || !off) continue
    const snap = raw.start?.yardsToEndzone ?? 0
    const told = tell(raw.text, off, snap, raw.start?.distance ?? 0, [away, home], scorer, /kick|punt/i.test(raw.type?.text ?? ''))
    if (!told.parts.length) continue
    for (const p of told.parts) if (!p.unit) Object.assign(p, whoIs(all, p))
    const at = Date.parse(raw.wallclock ?? '')
    plays.push({ id: raw.id, period: raw.period?.number ?? 0, clock: raw.clock?.displayValue ?? '', at: Number.isFinite(at) ? at : null, away: now[0], home: now[1], snap, ...told })
  }
  return { away, home, plays }
}

// ---------- Fetching ----------

/** How long the plays of a game under way are good for: less than the poll of its score, so each finds them new. */
const LIVE_TTL = 45_000
/** What a game's plays came to: the ones worth showing, with those who made them. A game `over` keeps for good. */
const loadGame = (event: string, over: boolean) =>
  cached<GamePlays>(
    `plays:${event}${over ? ':final' : ''}`,
    over ? Infinity : LIVE_TTL,
    async () => {
      const res = await fetch(summaryUrl(event), { headers: { accept: 'application/json' } })
      if (!res.ok) throw new Error(`${res.status} for ${summaryUrl(event)}`)
      const game = parseSummary(await res.json())
      if (!game.away || !game.home) throw new Error(`No game in ${summaryUrl(event)}`)
      return { ...game, plays: game.plays.flatMap((p) => {
        const parts = p.parts.filter((x) => worthShowing(x.line))
        return parts.length ? [{ ...p, parts }] : []
      }) }
    },
    over,
  )

/** The plays of these games by the caller's own key for each, three at a time; one that fails is left out. */
export const loadPlays = async (games: { key: string; event: string; over: boolean }[]): Promise<Record<string, GamePlays>> => {
  const read = await pool(games, 3, (g) => loadGame(g.event, g.over))
  return Object.fromEntries(games.flatMap((g, i) => (read[i] ? [[g.key, read[i]]] : [])))
}
