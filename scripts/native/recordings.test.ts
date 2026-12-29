// What the Swift tests need to open the golden leagues in JavaScriptCore with no Node: every reply a league is loaded from,
// and walk.js to ask what ios/Fixtures was asked. Both are committed in the test target's Recordings folder, made from the
// anonymized league alone. A change to either fails here until they are written again:
//
//   npm run native:recordings
// Beside them is the site's own /data/ for the week 13 league, made by the script the site is deployed with.
//
// asgm11 has no replies to load from (it was captured as a built league), so it is left out.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { build } from 'vite'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type { ScheduleGame } from '@/engine/context'
import { revealGate } from '@/engine/recap'
import { openBundle } from '../../src/native/__tests__/bare'
import { gameDay, liveReplies } from '../../src/native/__tests__/live13'
import { summaries } from '../../src/native/__tests__/plays13'
import { ESPN_LEAGUE, espnRecording } from '../golden/espn'
import { LEAGUES } from '../golden/leagues'
import { RECORDINGS, type Recording } from '../golden/recordings'
import { build as buildSite } from '../snapshot/build.mts'

const ROOT = resolve(__dirname, '../..')
const OUT = join(ROOT, 'ios/Packages/Engine/Tests/Golden/Recordings')
const WRITE = !!process.env.NATIVE_RECORDINGS

/** Every league's replies are changed from one recording, so most are the same: each body once, and which address had it. */
type File = {
  bodies: string[]
  leagues: Record<string, { username: string; leagueId: string; at: number; replies: Record<string, number> }>
  /** The live Sunday's round of replies, as each server would send it, and ESPN's summaries of its games by address. */
  live: { league: string; week: number; at: number; board: string; schedule: string; stats: string; matchups: string; plays: Record<string, string> }
  /** When each week's reveal unlocks, weeks 1 to 18. */
  gates: number[]
}

const zone = process.env.TZ
beforeAll(() => void (process.env.TZ = 'America/New_York'))
afterAll(() => {
  if (zone == null) delete process.env.TZ
  else process.env.TZ = zone
})

/** The addresses the phone asks for in opening a league. */
const asked = async (from: Recording) => {
  const urls = new Set<string>()
  const app = openBundle({ ...from, reply: (url) => (urls.add(url), from.reply(url)) })
  await app.load()
  app.engine.build()
  await app.engine.extras()
  return [...urls].sort()
}

const record = async (): Promise<File> => {
  const bodies = new Map<string, number>()
  const leagues: File['leagues'] = {}
  let schedule = ''
  for (const [name, { read }] of Object.entries(RECORDINGS)) {
    const from = read()
    const replies: Record<string, number> = {}
    for (const url of await asked(from)) {
      const r = from.reply(url)
      if (!r.ok) continue
      const body = await r.text()
      if (!bodies.has(body)) bodies.set(body, bodies.size)
      replies[url] = bodies.get(body)!
      if (name === 'wk13' && /\/schedule\/nfl\/regular\/\d+$/.test(url)) schedule = body
    }
    leagues[name] = { username: from.username, leagueId: from.leagueId, at: from.at, replies }
  }
  vi.useFakeTimers({ toFake: ['Date'] })
  const data = await LEAGUES.wk13.load()
  const live = await liveReplies(data)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  const games = JSON.parse(schedule) as ScheduleGame[]
  return {
    bodies: [...bodies.keys()],
    leagues,
    live: {
      league: data.league.league_id,
      week: data.state.week,
      at: live.at,
      board: JSON.stringify(live.board),
      schedule: JSON.stringify(live.schedule),
      stats: JSON.stringify(live.stats),
      matchups: JSON.stringify(live.matchups),
      plays: summaries(data, live),
    },
    gates: Array.from({ length: 18 }, (_, i) => revealGate(games, i + 1)!.getTime()),
  }
}

const walk = async () => {
  const out = await build({
    configFile: false,
    root: ROOT,
    publicDir: false,
    envFile: false,
    logLevel: 'error',
    resolve: { alias: { '@': join(ROOT, 'src') } },
    build: { write: false, target: 'es2022', minify: true, lib: { entry: join(__dirname, 'walk.ts'), name: 'walk', formats: ['iife'], fileName: () => 'walk.js' }, rolldownOptions: { output: { exports: 'default' } } },
  })
  const [made] = Array.isArray(out) ? out : [out]
  if (!made || !('output' in made)) throw new Error('no walk.js')
  return made.output[0].code
}

/** What the site publishes, by address, as deployed an hour before the league was read. */
const site = async (): Promise<Record<string, string>> => {
  const from = RECORDINGS.wk13.read()
  const dir = mkdtempSync(join(tmpdir(), 'site-'))
  vi.stubGlobal('fetch', async (url: string) => from.reply(url))
  try {
    const manifest = await buildSite({ outDir: dir, previous: null, pauseMs: 0, now: () => from.at - 3600_000 })
    const files = Object.values(manifest.files).map((f) => f.file)
    return Object.fromEntries(['/data/manifest.json', ...files].map((f) => [f, readFileSync(join(dir, f.replace('/data/', '')), 'utf8')]))
  } finally {
    vi.unstubAllGlobals()
    rmSync(dir, { recursive: true })
  }
}

/** The week 13 league again as a public ESPN one: only what ESPN answers, the rest being wk13's. */
const espn = async () => {
  const from = await espnRecording()
  const urls = new Set<string>()
  const { engine } = openBundle({ ...from, reply: (url) => (urls.add(url), from.reply(url)) })
  await engine.findEspn(ESPN_LEAGUE)
  await engine.load(JSON.stringify({ provider: 'espn', leagueId: ESPN_LEAGUE, teamId: from.team }))
  const theirs = [...urls].filter((url) => url.includes('espn.com')).sort()
  return { league: ESPN_LEAGUE, team: from.team, replies: Object.fromEntries(await Promise.all(theirs.map(async (url) => [url, await (await from.reply(url)).text()]))) }
}

const STALE = 'run npm run native:recordings'
/** Raw DEFLATE, which is what Foundation calls zlib. The text is compared, not the bytes: one text can be compressed more ways than one. */
const holds = (name: string, value: unknown, most: number) => {
  const text = JSON.stringify(value)
  const path = join(OUT, name)
  if (WRITE) {
    mkdirSync(OUT, { recursive: true })
    writeFileSync(path, deflateRawSync(text, { level: 9 }))
  }
  expect(inflateRawSync(readFileSync(path)).toString() === text, STALE).toBe(true)
  expect(readFileSync(path).length).toBeLessThan(most)
}

it('has every reply the Swift tests load the golden leagues from', async () => {
  holds('leagues.json.deflate', await record(), 6_000_000)
}, 120_000)

it('has a Sunday of the week 13 league, made up', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const day = await gameDay(await LEAGUES.wk13.load())
  vi.useRealTimers()
  vi.unstubAllGlobals()
  holds('gameday.json.deflate', day, 700_000)
}, 60_000)

it('has the week 13 league as ESPN would send it', async () => {
  holds('espn.json.deflate', await espn(), 200_000)
}, 60_000)

it('has the site’s snapshots of the week 13 league', async () => {
  holds('site.json.deflate', await site(), 1_500_000)
}, 60_000)

it('has the walk that wrote ios/Fixtures', async () => {
  const code = await walk()
  const path = join(OUT, 'walk.js')
  if (WRITE) writeFileSync(path, code)
  expect(readFileSync(path, 'utf8') === code, STALE).toBe(true)
}, 30_000)
