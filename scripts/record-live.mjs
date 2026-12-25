// Records a week of live football: every reply about the NFL that the app reads, each time it is read, so the live
// screens can be played back when no games are on. .github/workflows/record-live.yml runs it through each game day.
//
//   node scripts/record-live.mjs <folder> [--minutes 60] [--wait 0] [--no-daily] [--anyway]
//       records while a game is near, for at most that long, first waiting up to --wait minutes for one. --no-daily leaves out the player list, consensus and
//       later projections (one copy a day is plenty). --anyway records with no game near, to try it out.
//   node scripts/record-live.mjs --check <folder>
//       says what the recordings under a folder hold
//
// Nothing here names a league, as this repo is public. A league's side needs no recording: Sleeper keeps each week's
// lineups, and its live points are these stats in the league's scoring (src/data/scoring.ts scoreStatLine), which
// matched Sleeper's own for all 2,238 player weeks of the fixture league.
//
// Each run writes one folder:
//   log.jsonl         a line per request: when it landed (t), how long it took (ms), its url, and its status, content
//                     type and body, or an error
//   bodies/<sha1>.gz  each different body once, as received
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync, gzipSync } from 'node:zlib'

const SLEEPER = 'https://api.sleeper.app'
const V1 = `${SLEEPER}/v1`
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl'
const CONSENSUS = 'https://raw.githubusercontent.com/dynastyprocess/data/master/files/db_fpecr_latest.csv'

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const LAST_WEEK = 18
/** How long before a kickoff a recording starts, for the last lineup news. */
const BEFORE = HOUR
/** How long after a kickoff it goes on, for the last corrections to a game that is over. */
const AFTER = 4.5 * HOUR

const sleep = (ms) => new Promise((done) => setTimeout(done, Math.max(0, ms)))
const sha1 = (buf) => createHash('sha1').update(buf).digest('hex')
const parse = (text) => {
  try {
    return text == null ? null : JSON.parse(text)
  } catch {
    return null
  }
}

// ---------- What is read ----------

const scheduleUrl = (season) => `${SLEEPER}/schedule/nfl/regular/${season}`
const statsUrl = (season, week) => `${V1}/stats/nfl/regular/${season}/${week}`
const boardUrl = (season, week) => `${ESPN}/scoreboard?seasontype=2&week=${week}&dates=${season}`

/** What moves with the games (src/shared/hooks/useLiveWeek.ts, useBroadcasts.ts), read every 30 seconds. */
export const liveUrls = (season, week) => [scheduleUrl(season), statsUrl(season, week), boardUrl(season, week)]

/** The rest of what a load reads about the NFL and can't be had later, with how often to read it. */
export const otherUrls = (season, week, daily) =>
  new Map([
    [`${ESPN}/news?limit=50`, 10 * MINUTE],
    [`${V1}/state/nfl`, 20 * MINUTE],
    [`${V1}/projections/nfl/regular/${season}/${week}`, 20 * MINUTE],
    [`${SLEEPER}/lines/available?sports%5B%5D=nfl`, 20 * MINUTE],
    [`${V1}/players/nfl/trending/add?lookback_hours=24&limit=50`, HOUR],
    ...(daily
      ? [`${V1}/players/nfl`, CONSENSUS, ...Array.from({ length: LAST_WEEK - week }, (_, i) => `${V1}/projections/nfl/regular/${season}/${week + 1 + i}`)].map((u) => [u, Infinity])
      : []),
  ])

// ---------- When ----------

const over = (g) => g.status === 'complete' || g.status === 'canceled'
const on = (g) => g.status === 'in_game' || g.status === 'in_progress'
const easternDay = (at) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(at)

/** Whether a game is about to start, on, or just over. `games` is Sleeper's schedule, `board` ESPN's scoreboard. */
export const gamesNear = (games, board, now) => {
  const today = easternDay(now)
  // A status left on from days ago is a stuck feed, not a game.
  if (games.some((g) => on(g) && g.date >= easternDay(now - 24 * HOUR))) return true
  const events = board?.events ?? []
  // No kickoff times without ESPN: any day with a game still to finish counts.
  if (!events.length) return games.some((g) => !over(g) && g.date === today)
  return events.some((e) => {
    const start = Date.parse(e.date)
    return e.status?.type?.state === 'in' || (now > start - BEFORE && now < start + AFTER)
  })
}

/** How long until the next kickoff is near, by ESPN's times; null when none is to come. */
export const untilNear = (board, now) => {
  const waits = (board?.events ?? []).map((e) => Date.parse(e.date) - BEFORE - now).filter((ms) => ms > 0)
  return waits.length ? Math.min(...waits) : null
}

/**
 * The week to record. Sleeper can turn the week before Monday's game ends, so the week before still counts while a
 * game of it from today or yesterday is unfinished; and once a week's games are all over, the next is the one.
 */
export const weekToRecord = (games, current, now) => {
  const left = (w) => games.filter((g) => g.week === w && !over(g))
  const yesterday = easternDay(now - 24 * HOUR)
  if (left(current - 1).some((g) => g.date >= yesterday)) return current - 1
  // A week whose last game ended today is still settling.
  if (!left(current).length && games.some((g) => g.week === current && g.date >= yesterday)) return current
  for (let w = Math.max(1, current); w <= LAST_WEEK; w++) if (left(w).length) return w
  return null
}

// ---------- Recording ----------

const open = (dir) => {
  const bodies = path.join(dir, 'bodies')
  const log = path.join(dir, 'log.jsonl')
  fs.mkdirSync(bodies, { recursive: true })
  const append = (e) => fs.appendFileSync(log, `${JSON.stringify(e)}\n`)
  return {
    save: ({ buf, ...e }) => {
      const body = sha1(buf)
      const file = path.join(bodies, `${body}.gz`)
      if (!fs.existsSync(file)) fs.writeFileSync(file, gzipSync(buf))
      append({ ...e, body })
    },
    fail: append,
  }
}

/** One request, saved or its failure noted. The body as text, or null when there was no usable answer. */
const read = async (rec, url, timeout = 25 * SECOND) => {
  const from = Date.now()
  let res
  let buf
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(timeout) })
    buf = Buffer.from(await res.arrayBuffer())
  } catch (e) {
    rec.fail({ t: Date.now(), ms: Date.now() - from, url, error: String(e?.cause?.code || e?.cause?.message || e?.message || e) })
    return null
  }
  const t = Date.now()
  if (!res.ok) {
    rec.fail({ t, ms: t - from, url, status: res.status })
    return null
  }
  // Outside the try: a full disk ends the recording with its own message rather than passing for an outage.
  rec.save({ t, ms: t - from, url, status: res.status, type: res.headers.get('content-type'), buf })
  return buf.toString('utf8')
}

const ask = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(25 * SECOND) })
  if (!res.ok) throw new Error(`${res.status} from ${url}`)
  return res.json()
}

/** Records into `dir` until no game is near or the time is up. The week recorded, or null when no game was near. */
export const record = async (dir, { minutes = 60, wait = 0, daily = true, anyway = false, every = 30 * SECOND } = {}) => {
  const state = await ask(`${V1}/state/nfl`)
  if (state.season_type !== 'regular') return null
  const { season } = state
  let games = await ask(scheduleUrl(season))
  const week = weekToRecord(games, state.week, Date.now())
  if (!week) return null
  let board = await ask(boardUrl(season, week)).catch(() => null)
  const ofWeek = (rows) => rows.filter((g) => g.week === week)
  games = ofWeek(games)
  const near = () => anyway || gamesNear(games, board, Date.now())
  if (!near()) {
    const ms = untilNear(board, Date.now())
    if (ms == null || ms > wait * MINUTE) return null
    console.log(`Waiting ${Math.ceil(ms / MINUTE)} minutes for the next game.`)
    await sleep(ms + SECOND)
  }
  const until = Date.now() + minutes * MINUTE

  const rec = open(dir)
  let going = true
  const live = async () => {
    try {
      while (near() && Date.now() < until) {
        const from = Date.now()
        const [schedule, , scores] = await Promise.all(liveUrls(season, week).map((u) => read(rec, u)))
        const rows = parse(schedule)
        if (Array.isArray(rows)) games = ofWeek(rows)
        board = parse(scores) ?? board
        await sleep(Math.min(from + every, until) - Date.now())
      }
    } finally {
      going = false
    }
  }
  const others = async () => {
    const next = new Map([...otherUrls(season, week, daily).keys()].map((u) => [u, 0]))
    const gap = otherUrls(season, week, daily)
    while (going) {
      for (const [url, at] of next) {
        if (!going || Date.now() < at) continue
        const got = await read(rec, url, 2 * MINUTE)
        next.set(url, Date.now() + (got == null ? MINUTE : gap.get(url)))
      }
      await sleep(Math.min(SECOND, every))
    }
  }
  await Promise.all([live(), others()])
  return week
}

// ---------- What a recording holds ----------

const readLog = (dir) =>
  fs
    .readFileSync(path.join(dir, 'log.jsonl'), 'utf8')
    .split('\n')
    .flatMap((line) => {
      const e = parse(line)
      return e ? [{ ...e, dir }] : []
    })
const recordings = (root) =>
  fs
    .readdirSync(root, { recursive: true })
    .filter((f) => path.basename(f) === 'log.jsonl')
    .map((f) => path.dirname(path.join(root, f)))

/** Each game with whether its start and end were seen, and the longest wait between stats reads while it was on. */
export const check = (root) => {
  const log = recordings(root)
    .flatMap(readLog)
    .sort((a, b) => a.t - b.t)
  const bodies = new Map()
  const bad = new Set()
  /** A saved body as text, once it is known to be whole. */
  const body = (e) => {
    if (!bodies.has(e.body)) {
      let text = null
      try {
        const buf = gunzipSync(fs.readFileSync(path.join(e.dir, 'bodies', `${e.body}.gz`)))
        if (sha1(buf) === e.body) text = e.url.includes('/schedule/') ? buf.toString('utf8') : ''
      } catch {
        // Counted below.
      }
      bodies.set(e.body, text)
      if (text == null) bad.add(e.body)
    }
    return bodies.get(e.body)
  }
  const saved = log.filter((e) => e.body && body(e) != null)
  const stats = saved.filter((e) => /\/stats\/nfl\/regular\/\d+\/\d+$/.test(e.url))
  const weeks = new Set(stats.map((e) => Number(e.url.split('/').at(-1))))
  const seen = new Map()
  const rows = new Map()
  for (const e of saved.filter((x) => x.url.includes('/schedule/'))) {
    if (!rows.has(e.body)) rows.set(e.body, JSON.parse(body(e)).filter((g) => weeks.has(g.week)))
    for (const g of rows.get(e.body)) {
      const s = seen.get(g.game_id) ?? { game: `${g.away} at ${g.home}`, date: g.date }
      if (over(g)) s.end ??= e.t
      else if (on(g)) s.start ??= e.t
      else s.before = true
      seen.set(g.game_id, s)
    }
  }
  const games = [...seen.values()].map(({ game, date, before, start, end }) => {
    if (!start) return { game, date, state: end ? 'not recorded' : 'to come' }
    const to = end ?? log.at(-1).t
    const times = [start, ...stats.map((e) => e.t).filter((t) => t > start && t < to), to]
    const gap = Math.max(...times.slice(1).map((t, i) => t - times[i]))
    return { game, date, state: !end ? 'still on' : before ? 'start to finish' : 'joined late', gap: Math.round(gap / SECOND) }
  })
  return {
    games: games.sort((a, b) => a.date.localeCompare(b.date)),
    reads: stats.length,
    versions: new Set(stats.map((e) => e.body)).size,
    failed: log.filter((e) => !e.body).length,
    bad: bad.size,
  }
}

const report = (root) => {
  const c = check(root)
  for (const g of c.games) if (g.state !== 'to come') console.log(`${g.date}  ${g.game.padEnd(10)}  ${g.state}${g.gap != null ? `, longest gap ${g.gap}s` : ''}`)
  console.log(`${c.games.filter((g) => g.state === 'to come').length} games to come. ${c.reads} stats reads, ${c.versions} different. ${c.failed} failed requests, ${c.bad} damaged replies.`)
}

const main = async () => {
  const args = process.argv.slice(2)
  const flag = (name) => args.includes(name)
  const number = (name, otherwise) => (flag(name) ? Number(args[args.indexOf(name) + 1]) : otherwise)
  const minutes = number('--minutes', 60)
  const wait = number('--wait', 0)
  const dir = args.find((a, i) => !a.startsWith('--') && !['--minutes', '--wait'].includes(args[i - 1]))
  if (!dir || !(minutes > 0) || !(wait >= 0)) throw new Error('Usage: node scripts/record-live.mjs <folder> [--minutes 60] [--wait 0] [--no-daily] [--anyway], or --check <folder>')
  if (flag('--check')) return report(dir)
  const week = await record(dir, { minutes, wait, daily: !flag('--no-daily'), anyway: flag('--anyway') })
  if (!week) return console.log('No game is near.')
  report(dir)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e?.message ?? e)
    process.exit(1)
  })
