// Records a week of live football for one Sleeper league: every reply the app reads, each time it is read, so the
// week can be played back when no games are on. It only reads public addresses.
//
//   node scripts/record-live.mjs <sleeper username> [league id]    start, or carry on after a stop
//   node scripts/record-live.mjs                                   the same league as last time
//   node scripts/record-live.mjs --check                           what the latest recording holds
//
// Start it before the first game and leave it: it reads every 30 seconds around games and every 5 minutes otherwise,
// and stops an hour after the week's last game. Stopping it (Ctrl-C) and starting it again adds to the same recording.
// On a Mac it keeps the machine awake, but only while it is plugged in with its lid open.
//
// Written to .audit/live (gitignored: it holds the league's real names, and this repo is public):
//   league.json                       {"username", "leagueId"}, the shape scripts/audits/har.cjs reads
//   <season>-w<week>-<league id>/
//     log.jsonl                       a line per request: when it landed (t), how long it took (ms), its url, and its
//                                     status, content type and body, or an error
//     bodies/<sha1>.gz                each different body once, as received
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync, gzipSync } from 'node:zlib'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.audit', 'live')
const SLEEPER = 'https://api.sleeper.app'
const V1 = `${SLEEPER}/v1`
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl'
const CONSENSUS = 'https://raw.githubusercontent.com/dynastyprocess/data/master/files/db_fpecr_latest.csv'

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
/** Between live reads, around games and otherwise. */
const FAST = 30 * SECOND
const SLOW = 5 * MINUTE
const LAST_WEEK = 18

const sleep = (ms, signal) =>
  new Promise((done) => {
    if (signal?.aborted) return done()
    const end = () => {
      clearTimeout(id)
      signal?.removeEventListener('abort', end)
      done()
    }
    const id = setTimeout(end, Math.max(0, ms))
    signal?.addEventListener('abort', end)
  })
const sha1 = (buf) => createHash('sha1').update(buf).digest('hex')
const weeks = (n, from = 1) => Array.from({ length: Math.max(0, n - from + 1) }, (_, i) => from + i)

// ---------- What is read ----------

/** The addresses that move with the games (src/shared/hooks/useLiveWeek.ts, useBroadcasts.ts). */
export const liveUrls = ({ leagueId, season, week }) => [
  `${SLEEPER}/schedule/nfl/regular/${season}`,
  `${V1}/stats/nfl/regular/${season}/${week}`,
  `${V1}/league/${leagueId}/matchups/${week}`,
  `${ESPN}/scoreboard?seasontype=2&week=${week}&dates=${season}`,
]

/**
 * Everything else a load reads (src/data/useLeagueData.ts, src/features/playoffs/History.tsx, src/data/news.ts), with
 * how often to read it again. `past` is the league's earlier seasons, latest first.
 */
export const otherUrls = ({ username, userId, leagueId, season, week, draftIds, past }) => {
  const out = new Map()
  const add = (every, ...urls) => urls.forEach((u) => out.has(u) || out.set(u, every))
  const league = `${V1}/league/${leagueId}`
  add(10 * MINUTE, `${league}/rosters`, `${league}/transactions/${week}`, `${league}/winners_bracket`, `${league}/losers_bracket`)
  add(10 * MINUTE, `${ESPN}/news?limit=50`)
  add(20 * MINUTE, `${V1}/state/nfl`, `${V1}/projections/nfl/regular/${season}/${week}`, `${SLEEPER}/lines/available?sports%5B%5D=nfl`)
  add(HOUR, league, `${league}/users`, `${V1}/players/nfl/trending/add?lookback_hours=24&limit=50`)
  // Sleeper asks for the player list at most once a day.
  add(24 * HOUR, `${V1}/players/nfl`, CONSENSUS)
  add(Infinity, `${V1}/user/${encodeURIComponent(username)}`, `${V1}/user/${userId}/leagues/nfl/${season}`, `${league}/drafts`)
  for (const id of draftIds) add(Infinity, `${V1}/draft/${id}/picks`)
  for (const w of weeks(LAST_WEEK)) {
    add(Infinity, `${league}/matchups/${w}`, `${V1}/projections/nfl/regular/${season}/${w}`)
    if (w < week) add(Infinity, `${V1}/stats/nfl/regular/${season}/${w}`, `${league}/transactions/${w}`)
  }
  for (const back of [1, 2]) add(Infinity, `${V1}/stats/nfl/regular/${Number(season) - back}`)
  past.forEach((id, i) => {
    const l = `${V1}/league/${id}`
    add(Infinity, l, `${l}/rosters`, `${l}/users`, `${l}/winners_bracket`)
    for (const w of weeks(LAST_WEEK)) {
      add(Infinity, `${l}/matchups/${w}`)
      if (i === 0) add(Infinity, `${l}/transactions/${w}`)
    }
  })
  // The live reads have these.
  for (const u of liveUrls({ leagueId, season, week })) out.delete(u)
  return out
}

// ---------- When ----------

const over = (g) => g.status === 'complete' || g.status === 'canceled'
const on = (g) => g.status === 'in_game' || g.status === 'in_progress'
const easternDay = (at) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(at)

/** Whether the week's games call for fast reads at `now`. `games` is Sleeper's schedule, `board` ESPN's scoreboard. */
export const gamesNear = (games, board, now) => {
  if (games.some(on)) return true
  const events = board?.events ?? []
  // No kickoff times without ESPN: any day with a game still to finish counts.
  if (!events.length) return games.some((g) => !over(g) && g.date === easternDay(now))
  return events.some((e) => {
    const state = e.status?.type?.state
    const start = Date.parse(e.date)
    // Up to six hours past a kickoff that has not been marked as started: a delay, or a feed that has stalled.
    return state === 'in' || (state === 'pre' && now > start - 20 * MINUTE && now < start + 6 * HOUR)
  })
}

// ---------- The recording ----------

const openRecording = (dir) => {
  const bodies = path.join(dir, 'bodies')
  const log = path.join(dir, 'log.jsonl')
  fs.mkdirSync(bodies, { recursive: true })
  /** When each address last answered, from earlier runs too. */
  const last = new Map()
  for (const e of readLog(dir)) if (e.body) last.set(e.url, e.t)
  // Ends a line that a crash cut short, so the next one starts clean.
  if (fs.existsSync(log) && !fs.readFileSync(log, 'utf8').endsWith('\n')) fs.appendFileSync(log, '\n')
  const append = (e) => fs.appendFileSync(log, `${JSON.stringify(e)}\n`)
  return {
    dir,
    last,
    save: ({ buf, ...e }) => {
      const body = sha1(buf)
      const file = path.join(bodies, `${body}.gz`)
      // The body first, in one step, so the log never names one that is missing or cut short.
      if (!fs.existsSync(file)) {
        fs.writeFileSync(`${file}.part`, gzipSync(buf))
        fs.renameSync(`${file}.part`, file)
      }
      append({ ...e, body })
      last.set(e.url, e.t)
    },
    fail: append,
  }
}

const readLog = (dir) => {
  const file = path.join(dir, 'log.jsonl')
  if (!fs.existsSync(file)) return []
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((line) => {
      // A line cut short by a crash is dropped.
      try {
        return line ? [JSON.parse(line)] : []
      } catch {
        return []
      }
    })
}
const readBody = (dir, hash) => gunzipSync(fs.readFileSync(path.join(dir, 'bodies', `${hash}.gz`)))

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

const parse = (text) => {
  try {
    return text == null ? null : JSON.parse(text)
  } catch {
    return null
  }
}

// ---------- Which league ----------

const ask = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(25 * SECOND) })
  if (!res.ok) throw new Error(`${res.status} from ${url}`)
  return res.json()
}

/**
 * The week with games left. Sleeper can turn the week before Monday's game ends, so the week before still counts while
 * a game of it from today or yesterday is unfinished; and once a week's games are all over, the next is the one.
 */
export const weekToRecord = (games, current, now) => {
  const left = (w) => games.filter((g) => g.week === w && !over(g))
  const yesterday = easternDay(now - 24 * HOUR)
  if (left(current - 1).some((g) => g.date >= yesterday)) return current - 1
  return weeks(LAST_WEEK, Math.max(1, current)).find((w) => left(w).length)
}

export const findLeague = async (username, leagueId) => {
  const [state, user] = await Promise.all([ask(`${V1}/state/nfl`), ask(`${V1}/user/${encodeURIComponent(username)}`)])
  if (!user?.user_id) throw new Error(`Sleeper has no user called ${username}.`)
  if (state.season_type !== 'regular') throw new Error('The regular season is over: there is no week to record.')
  const leagues = (await ask(`${V1}/user/${user.user_id}/leagues/nfl/${state.season}`)) ?? []
  const league = leagueId ? leagues.find((l) => l.league_id === leagueId) : leagues.length === 1 ? leagues[0] : null
  if (!league) {
    const list = leagues.map((l) => `  ${l.league_id}  ${l.name}`).join('\n')
    throw new Error(leagues.length ? `Add one of these league ids to the command:\n${list}` : `${username} has no ${state.season} leagues.`)
  }
  const games = await ask(`${SLEEPER}/schedule/nfl/regular/${state.season}`)
  const week = weekToRecord(games, state.week, Date.now())
  if (!week) throw new Error('Every game has been played: there is no week to record.')
  const past = []
  for (let id = league.previous_league_id; id && id !== '0' && past.length < 10; ) {
    past.push(id)
    id = (await ask(`${V1}/league/${id}`).catch(() => null))?.previous_league_id
  }
  const drafts = (await ask(`${V1}/league/${league.league_id}/drafts`)) ?? []
  const draftIds = [...new Set([league.draft_id, ...drafts.map((d) => d.draft_id)].filter(Boolean))]
  return { username, userId: user.user_id, leagueId: league.league_id, name: league.name, season: state.season, week, draftIds, past }
}

// ---------- Recording ----------

export const record = async (league, { root = ROOT, signal, say = console.log, fast = FAST } = {}) => {
  const dir = path.join(root, `${league.season}-w${league.week}-${league.leagueId}`)
  const rec = openRecording(dir)
  fs.writeFileSync(path.join(root, 'league.json'), JSON.stringify({ username: league.username, leagueId: league.leagueId }))

  const live = liveUrls(league)
  const others = otherUrls(league)
  const stop = new AbortController()
  signal?.addEventListener('abort', () => stop.abort())
  if (signal?.aborted) stop.abort()

  let games = []
  let board = null
  let near = true
  let nearUntil = 0
  let doneAt = null
  const down = new Set()

  const liveLoop = async () => {
    while (!stop.signal.aborted) {
      const from = Date.now()
      const [schedule, stats, matchups, scores] = await Promise.all(live.map((u) => read(rec, u)))
      const now = Date.now()
      const rows = parse(schedule)
      if (Array.isArray(rows)) games = rows.filter((g) => g.week === league.week)
      board = parse(scores) ?? board
      if (gamesNear(games, board, now)) nearUntil = now + 30 * MINUTE
      near = now < nearUntil

      for (const [source, failed] of [['Sleeper', stats == null || matchups == null], ['ESPN', scores == null]]) {
        if (failed && !down.has(source)) say(`${clock(now)}  ${source} isn't answering. Still trying.`)
        if (!failed && down.has(source)) say(`${clock(now)}  ${source} is answering again.`)
        if (failed) down.add(source)
        else down.delete(source)
      }

      doneAt = games.length && games.every(over) ? (doneAt ?? now) : null
      if (doneAt && now - doneAt >= HOUR) {
        // A last look at everything that can still have moved.
        await inTurn([...others].filter(([, every]) => every < 24 * HOUR).map(([u]) => u), () => false)
        say(`${clock(Date.now())}  Week ${league.week} is over.`)
        stop.abort()
        return
      }
      await sleep(from + (near ? fast : SLOW) - Date.now(), stop.signal)
    }
  }

  // A few at a time, so the first pass (a few hundred addresses) stays well inside Sleeper's limit.
  const inTurn = async (urls, stopped = () => stop.signal.aborted) => {
    const queue = [...urls]
    const one = async () => {
      while (queue.length && !stopped()) await read(rec, queue.shift(), 2 * MINUTE)
    }
    await Promise.all([one(), one(), one(), one()])
  }

  const otherLoop = async () => {
    const tried = new Map()
    let first = true
    while (!stop.signal.aborted) {
      const now = Date.now()
      const due = [...others].filter(([u, every]) => now - (rec.last.get(u) ?? -Infinity) >= every && now - (tried.get(u) ?? 0) >= Math.min(every, 5 * MINUTE)).map(([u]) => u)
      due.forEach((u) => tried.set(u, now))
      await inTurn(due)
      if (first && !stop.signal.aborted) {
        const missing = [...others.keys()].filter((u) => !rec.last.has(u))
        say(`${clock(Date.now())}  The league's season so far is saved${missing.length ? `, except ${missing.length} it will ask for again` : ''}.`)
        first = false
      }
      await sleep(10 * SECOND, stop.signal)
    }
  }

  const sayLoop = async () => {
    while (!stop.signal.aborted) {
      await sleep(near ? 5 * MINUTE : 30 * MINUTE, stop.signal)
      if (stop.signal.aborted) return
      const left = games.filter((g) => !over(g)).length
      const state = games.some(on) ? `${games.filter(on).length} on` : near ? 'around a game' : 'waiting'
      say(`${clock(Date.now())}  ${state}, ${left} of ${games.length} games left, ${size(dir)} MB`)
    }
  }

  // A full disk must end it loudly: nothing else should end it.
  await Promise.all(
    [liveLoop, otherLoop, sayLoop].map((loop) =>
      loop().catch((e) => {
        stop.abort()
        throw e
      }),
    ),
  )
  return dir
}

const clock = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const size = (dir) => {
  const bodies = path.join(dir, 'bodies')
  return Math.round(fs.readdirSync(bodies).reduce((n, f) => n + fs.statSync(path.join(bodies, f)).size, 0) / 1e6)
}

// ---------- What a recording holds ----------

/** Each game with whether its start and end were seen and the longest wait between stats reads while it was on. */
export const check = (dir) => {
  const log = readLog(dir)
  const [, season, week] = /(\d+)-w(\d+)-/.exec(path.basename(dir)).map(Number)
  const [scheduleUrl, statsUrl] = liveUrls({ leagueId: '', season, week })
  const bad = []
  const good = new Set()
  for (const e of log) {
    if (!e.body || good.has(e.body) || bad.includes(e.body)) continue
    try {
      if (sha1(readBody(dir, e.body)) !== e.body) throw new Error('changed')
      good.add(e.body)
    } catch {
      bad.push(e.body)
    }
  }
  const statuses = new Map()
  const seen = new Map()
  for (const e of log.filter((x) => x.url === scheduleUrl && good.has(x.body))) {
    if (!statuses.has(e.body)) statuses.set(e.body, JSON.parse(readBody(dir, e.body)).filter((g) => g.week === week))
    for (const g of statuses.get(e.body)) {
      const s = seen.get(g.game_id) ?? { game: `${g.away} at ${g.home}`, date: g.date }
      if (over(g)) s.end ??= e.t
      else if (on(g)) s.start ??= e.t
      else s.before = true
      seen.set(g.game_id, s)
    }
  }
  const reads = log.filter((e) => e.url === statsUrl && good.has(e.body)).map((e) => e.t)
  const lastRead = log.at(-1)?.t ?? 0
  const games = [...seen.values()].map(({ game, date, before, start, end }) => {
    if (!start) return { game, date, state: end ? 'missed' : 'to come' }
    const to = end ?? lastRead
    const inside = [start, ...reads.filter((t) => t > start && t < to), to]
    const gap = Math.max(...inside.slice(1).map((t, i) => t - inside[i]))
    return { game, date, state: !end ? 'on' : before ? 'whole' : 'joined late', gap: Math.round(gap / SECOND) }
  })
  return {
    games: games.sort((a, b) => a.date.localeCompare(b.date)),
    reads: reads.length,
    versions: new Set(log.filter((e) => e.url === statsUrl).map((e) => e.body)).size,
    failed: log.filter((e) => !e.body).length,
    bad: bad.length,
    mb: size(dir),
  }
}

const report = (dir) => {
  const c = check(dir)
  console.log(`\n${dir}\n`)
  for (const g of c.games) console.log(`  ${g.date}  ${g.game.padEnd(10)}  ${g.state}${g.gap != null ? `, longest gap ${g.gap}s` : ''}`)
  console.log(`\n  ${c.reads} stats reads, ${c.versions} different. ${c.failed} failed requests. ${c.mb} MB.`)
  if (c.bad) console.log(`  ${c.bad} saved replies are damaged.`)
}

const latest = () => {
  const dirs = fs.existsSync(ROOT) ? fs.readdirSync(ROOT).filter((d) => /^\d+-w\d+-/.test(d)).map((d) => path.join(ROOT, d)) : []
  const at = (d) => fs.statSync(path.join(d, 'log.jsonl'), { throwIfNoEntry: false })?.mtimeMs ?? 0
  return dirs.sort((a, b) => at(b) - at(a))[0]
}

const main = async () => {
  const args = process.argv.slice(2)
  if (args[0] === '--check') {
    const dir = latest()
    if (!dir) throw new Error('Nothing has been recorded yet.')
    return report(dir)
  }
  let [username, leagueId] = args
  if (!username) {
    const saved = parse(fs.existsSync(path.join(ROOT, 'league.json')) ? fs.readFileSync(path.join(ROOT, 'league.json'), 'utf8') : null)
    if (!saved) throw new Error('Add your Sleeper username: node scripts/record-live.mjs <username>')
    ;({ username, leagueId } = saved)
  }
  const league = await findLeague(username, leagueId)
  if (process.platform === 'darwin') spawn('caffeinate', ['-is', '-w', String(process.pid)], { stdio: 'ignore' }).on('error', () => {})
  console.log(`Recording week ${league.week} of ${league.name}. Leave this window open. Ctrl-C stops it, and running it again carries on.`)
  const stop = new AbortController()
  process.once('SIGINT', () => stop.abort())
  process.once('SIGTERM', () => stop.abort())
  report(await record(league, { signal: stop.signal }))
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e?.message ?? e)
    process.exit(1)
  })
