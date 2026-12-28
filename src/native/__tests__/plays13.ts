// ESPN's summaries of live13's games, made up from its stat lines and scores: the plays of the starters in your matchup, in the
// league's own words. All of a line's touchdowns, field goals and takeaways are there, and its big gains fit its yards.

import type { LeagueData } from '@/data/loadLeague'
import { summaryUrl } from '@/data/nfl'
import type { StatLine, TrimmedPlayer } from '@/data/types'
import { lastName } from '@/shared/lib/names'
import type { LiveArg } from '../types'
import { steady } from './live13'

type Board = { events: { id: string; date: string; competitions: { competitors: { homeAway: string; score: string; team: { abbreviation: string } }[]; status: { period: number; displayClock: string; type: { state: string } } }[] }[] }
type Made = { team: string; snap: number; text: string; type: string; points: number; yards: number }

/** Teams as the league's play text writes them. */
const IN_TEXT: Record<string, string> = { ARI: 'ARZ', BAL: 'BLT', CLE: 'CLV', HOU: 'HST', LAR: 'LA' }
const LANES = ['left end', 'left tackle', 'left guard', 'up the middle', 'right guard', 'right tackle', 'right end']
const SIDES = ['left', 'middle', 'right']

/** The plays of the week's games under way or over, by the address each is asked for at. */
export const summaries = (data: LeagueData, r: LiveArg): Record<string, string> => {
  const stats = r.stats as Record<string, StatLine>
  const matchups = r.matchups as { roster_id: number; matchup_id: number | null; starters: string[] | null }[]
  const mine = matchups.find((m) => m.roster_id === data.rosters.find((x) => x.owner_id === data.me.user_id)?.roster_id)!
  const starters = matchups.filter((m) => m.matchup_id === mine.matchup_id).flatMap((m) => m.starters ?? [])
  const all = Object.values(data.players)
  const pick = <T>(xs: T[], salt: string) => xs[Math.floor(steady(salt) * xs.length)]
  const on = (team: string, ...pos: string[]) => all.filter((p) => p.team === team && pos.includes(p.pos)).sort((a, b) => (a.depth ?? 9) - (b.depth ?? 9) || a.id.localeCompare(b.id))
  /** "J.Love", or "Ja.Williams" beside another J. Williams. */
  const said = (p: TrimmedPlayer) => {
    const rest = p.name.split(' ').slice(1).join(' ').replace(/ (Jr|Sr|II|III|IV|V)\.?$/, '')
    const twin = all.some((o) => o.id !== p.id && o.team === p.team && o.name[0] === p.name[0] && lastName(o.name) === lastName(p.name))
    return `${p.name.replace(/[^A-Za-z ]/g, '').slice(0, twin ? 2 : 1)}.${rest}`
  }
  const spot = (team: string, other: string, toGo: number) => (toGo === 50 ? '50' : toGo > 50 ? `${IN_TEXT[team] ?? team} ${100 - toGo}` : `${IN_TEXT[other] ?? other} ${toGo}`)

  /** A line's touchdowns and the gains of 20 yards or more it has room for. */
  const gainsOf = (id: string, yards: number, times: number, tds: number, longest: number) => {
    const out: { yd: number; td: boolean }[] = []
    let left = yards
    for (let i = 0; i < times && (i < tds || left >= 20); i++) {
      const luck = steady(`${id}:${longest}:${i}`)
      const yd = i < tds ? Math.max(1, Math.min(left, Math.round(3 + longest * luck))) : 20 + Math.floor(luck * Math.min(16, left - 19))
      out.push({ yd, td: i < tds })
      left -= yd
    }
    return out
  }

  const playsOf = (team: string, other: string): Made[] => {
    const out: Made[] = []
    const tackler = (salt: string) => said(pick(on(other, 'DB', 'LB'), salt))
    const kick = `${said(on(team, 'K')[0] ?? on(team, 'QB')[0])} extra point is GOOD, Center-T.Ott, Holder-T.Way.`
    const gain = (salt: string, yd: number, td: boolean, type: string, how: string) => {
      const snap = td ? yd : Math.min(92, yd + 4 + Math.floor(steady(`${salt}:snap`) * 60))
      const end = td ? `for ${yd} yards, TOUCHDOWN. ${kick}` : `to ${spot(team, other, snap - yd)} for ${yd} yards (${tackler(salt)}).`
      out.push({ team, snap, type: td ? `${type === 'Rush' ? 'Rushing' : 'Passing'} Touchdown` : type === 'Rush' ? type : 'Pass Reception', text: `${how} ${end}`, points: td ? 7 : 0, yards: yd })
    }
    const here = starters.filter((id) => data.players[id]?.team === team && stats[id]).map((id) => ({ p: data.players[id], l: stats[id] }))
    const passers = on(team, 'QB')
    const starting = here.find((x) => x.p.pos === 'QB')
    let [yards, tds] = [starting?.l.pass_yd ?? 0, starting?.l.pass_td ?? 0]
    const pass = (salt: string, yd: number, td: boolean, to: TrimmedPlayer) => {
      // Past what your passer has, somebody else threw it.
      const his = starting && yards >= yd && (!td || tds > 0)
      if (his) [yards, tds] = [yards - yd, tds - (td ? 1 : 0)]
      const by = his ? starting.p : passers.find((q) => q !== starting?.p) ?? passers[0]
      gain(salt, yd, td, 'Pass', `(Shotgun) ${said(by)} pass ${yd > 15 ? 'deep' : 'short'} ${pick(SIDES, `${salt}:side`)} to ${said(to)}`)
    }
    for (const { p, l } of here) {
      const caught = gainsOf(p.id, l.rec_yd ?? 0, l.rec ?? 0, l.rec_td ?? 0, 34)
      caught.forEach((g, i) => pass(`${p.id}:rec:${i}`, g.yd, g.td, p))
      const ran = p.pos === 'QB' ? [] : gainsOf(p.id, l.rush_yd ?? 0, l.rush_att ?? 0, l.rush_td ?? 0, 14).slice(0, 2)
      ran.forEach((g, i) => gain(`${p.id}:rush:${i}`, g.yd, g.td, 'Rush', `${said(p)} ${pick(LANES, `${p.id}:rush:${i}:lane`)}`))
      let kicked = l.fgm_yds ?? 0
      for (let i = 0; i < (p.pos === 'K' ? (l.fgm ?? 0) : 0); i++) {
        const long = i === l.fgm! - 1 ? kicked : Math.max(19, Math.min(kicked - 19, Math.round((l.fgm_yds! / l.fgm!) * (0.9 + 0.3 * steady(`${p.id}:fg:${i}`)))))
        kicked -= long
        out.push({ team, snap: long - 18, type: 'Field Goal Good', text: `${said(p)} ${long} yard field goal is GOOD, Center-T.Ott, Holder-T.Way.`, points: 3, yards: long })
      }
      if (p.pos !== 'DEF') continue
      const theirs = on(other, 'QB')[0]
      for (let i = 0; i < (l.int ?? 0) + (l.fum_rec ?? 0); i++) {
        const salt = `${p.id}:take:${i}`
        const snap = 25 + Math.floor(steady(`${salt}:snap`) * 50)
        const by = said(pick(on(team, 'DB', 'LB'), salt))
        const [at, back] = [Math.max(6, snap - 4 - Math.floor(steady(`${salt}:at`) * 14)), 2 + Math.floor(steady(`${salt}:back`) * 14)]
        const run = `${by} to ${spot(other, team, Math.min(97, at + back))} for ${Math.min(97, at + back) - at} yards (${said(on(other, 'WR')[0])}).`
        const picked = i < (l.int ?? 0)
        const text = picked
          ? `(Shotgun) ${said(theirs)} pass deep ${pick(SIDES, `${salt}:side`)} intended for ${said(on(other, 'WR')[0])} INTERCEPTED by ${by} at ${spot(other, team, at)}. ${run}`
          : `${said(on(other, 'RB').find((x) => !starters.includes(x.id))!)} ${pick(LANES, `${salt}:lane`)} to ${spot(other, team, at)} for ${snap - at} yards (${by}). FUMBLES (${by}), RECOVERED by ${IN_TEXT[team] ?? team}-${by} at ${spot(other, team, at)}. ${run}`
        out.push({ team: other, snap, type: picked ? 'Pass Interception Return' : 'Fumble Recovery (Opponent)', text: text, points: 0, yards: 0 })
      }
    }
    // What is left of your passer's line goes to men nobody in the league has.
    if (starting) {
      const free = on(team, 'WR', 'TE').filter((p) => !data.rosters.some((x) => x.players?.includes(p.id)))
      const rest = gainsOf(`${starting.p.id}:pass`, yards, 3, tds, 30)
      rest.forEach((g, i) => pass(`${starting.p.id}:pass:${i}`, g.yd, g.td, free[i % free.length]))
    }
    return out
  }

  /** The rest of a team's points, as scores nobody here made: touchdowns and field goals where they add up. */
  const others = (points: number, kinds: number[]): number[] | null => {
    if (points <= 0) return []
    for (const k of kinds) {
      const rest = k <= points ? others(points - k, kinds) : null
      if (rest) return [k, ...rest]
    }
    return null
  }

  const out: Record<string, string> = {}
  for (const e of (r.board as Board).events) {
    const c = e.competitions[0]
    if (c.status.type.state === 'pre') continue
    const [home, away] = ['home', 'away'].map((k) => c.competitors.find((x) => x.homeAway === k)!)
    const [m, s] = c.status.displayClock.split(':').map(Number)
    const played = c.status.period * 900 - (m * 60 + s)
    const kickoff = Date.parse(e.date)
    // Three hours and a bit to a game, or what there has been.
    const span = Math.min(3.1 * 3600_000, r.at - kickoff - 120_000)
    type Beat = { when: number; team: string; points: number; play: Made | null }
    const beats = [home, away].flatMap((x): Beat[] => {
      const team = x.team.abbreviation
      const made = playsOf(team, (x === home ? away : home).team.abbreviation)
      const more = Number(x.score) - made.reduce((a, p) => a + p.points, 0)
      const rest = others(more, [7, 3]) ?? others(more, [7, 3, 6, 8]) ?? others(more, [7, 3, 2]) ?? []
      return [...made.map((play) => ({ play, points: play.points, team })), ...rest.map((points) => ({ play: null, points, team }))].map((b, i) => ({ ...b, when: Math.floor(played * (0.02 + 0.96 * steady(`${e.id}:${team}:${i}`))) }))
    })
    beats.sort((a, b) => a.when - b.when || a.team.localeCompare(b.team))
    const score = { home: 0, away: 0 }
    const plays = beats.flatMap(({ when, team, points, play }, i) => {
      score[team === home.team.abbreviation ? 'home' : 'away'] += points
      if (!play) return []
      const left = 900 - (when % 900)
      return [{
        id: `${e.id}${String(i + 1).padStart(3, '0')}`,
        type: { text: play.type },
        text: play.text,
        awayScore: score.away,
        homeScore: score.home,
        scoringPlay: points > 0,
        statYardage: play.yards,
        period: { number: Math.floor(when / 900) + 1 },
        clock: { displayValue: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` },
        wallclock: new Date(kickoff + (span * when) / played).toISOString(),
        start: { distance: 10, yardsToEndzone: play.snap, team: { id: play.team } },
      }]
    })
    const box = (team: string) => all.filter((p) => p.team === team && p.espnId && stats[p.id]).map((p) => ({ athlete: { id: p.espnId, displayName: p.name } }))
    out[summaryUrl(e.id)] = JSON.stringify({
      boxscore: { players: [away, home].map((x) => ({ team: { abbreviation: x.team.abbreviation }, statistics: [{ name: 'passing', athletes: box(x.team.abbreviation) }] })) },
      drives: { previous: [{ plays: plays.slice(0, -1) }], current: { plays: plays.slice(-2) } },
      header: { competitions: [{ competitors: [home, away].map((x) => ({ id: x.team.abbreviation, homeAway: x.homeAway, team: { abbreviation: x.team.abbreviation } })) }] },
    })
  }
  return out
}

/** A network that has these besides what it had. */
export const withSummaries = <R>(made: Record<string, string>, reply: (url: string) => R) => (url: string) => {
  const body = made[url]
  return body == null ? reply(url) : { ok: true, status: 200, statusText: '', text: async () => body, json: async () => JSON.parse(body) as unknown }
}
