// The next launch: the league and its build come back from files with nothing put together, and say on every screen what
// ios/Fixtures has (screens.test.ts asks the same of a fresh build). Anything a model reads moving since makes the build again.

import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { LEAGUES } from '../../../scripts/golden/leagues'
import { RECORDINGS, type Recording } from '../../../scripts/golden/recordings'
import type { FileArea, KeyStore } from '@/data/host'
import type { LeagueData } from '@/data/loadLeague'
import type { LoadedSlice, RefreshSlice, RosterSlice, WeekSlice } from '../types'
import { everyScreen, memoryHost, type League } from './everyScreen'
import { FIXTURES } from './openLeague'
import { liveReplies, sendLive } from './live13'
import { summaries } from './plays13'

const OUT = join(resolve(__dirname, '../../..'), 'ios/Fixtures')
const HOUR = 3600_000

type Files = Record<FileArea, KeyStore>
const files = (): Files => {
  const { kept: replies, session: leagues } = memoryHost()
  return { replies, leagues, builds: memoryHost().kept }
}
const built = vi.hoisted(() => ({ count: 0 }))
vi.mock('@/engine/models', async (original) => {
  const real = await original<typeof import('@/engine/models')>()
  return { ...real, buildModels: (...a: Parameters<typeof real.buildModels>) => (built.count++, real.buildModels(...a)) }
})

/** The app opened on these files, as a program of its own. */
const launch = async (on: Files, version = '1') => {
  vi.resetModules()
  const engine = (await import('..')).default
  engine.setHost({ ...memoryHost(), files: on, version })
  return engine
}
type App = Awaited<ReturnType<typeof launch>>
const open = async (app: App, arg: object) => JSON.parse(await app.load(JSON.stringify(arg))) as LoadedSlice
/** Long enough for the responses to be written: they wait for an idle moment, then go a few at a time. */
const settle = () => new Promise((r) => setTimeout(r, 1500))

const asked: string[] = []
const network = (from: Recording | null, change: (url: string) => string | undefined = () => undefined) =>
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    const body = change(url)
    if (body != null) return { ok: true, status: 200, statusText: '', text: async () => body, json: async () => JSON.parse(body) }
    if (!from) throw new TypeError('offline')
    // A league with a week missing isn't saved. The recording has none for the weeks nobody played in; Sleeper sends an empty one.
    const empty = { ok: true, status: 200, statusText: '', text: async () => '[]', json: async () => [] }
    const r = from.reply(url)
    return !r.ok && /\/(matchups|transactions)\/\d+$/.test(url) ? empty : r
  })

const zone = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'America/New_York'
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterEach(() => vi.unstubAllGlobals())
afterAll(() => {
  vi.useRealTimers()
  if (zone == null) delete process.env.TZ
  else process.env.TZ = zone
})

/** A league opened, built and saved, and how to ask for it again. */
const saved = async (name: string) => {
  const on = files()
  const app = await launch(on)
  if (name === 'asgm11') {
    const data = await LEAGUES.asgm11.load()
    const arg = { username: data.me.username ?? '', leagueId: data.league.league_id }
    ;(await import('../session')).adopt({ ...arg, season: null }, data)
    app.build()
    await app.save()
    return { on, arg, from: null }
  }
  const from = RECORDINGS[name as keyof typeof RECORDINGS].read()
  vi.setSystemTime(from.at)
  network(from)
  const arg = { username: from.username, leagueId: from.leagueId }
  expect((await open(app, arg)).saved).toBe(false)
  app.build()
  await app.save()
  await settle()
  return { on, arg, from }
}

describe('a league read ahead', () => {
  it('waits for nothing when it is opened, and is the league it was', async () => {
    const from = RECORDINGS.wk13.read()
    vi.setSystemTime(from.at)
    network(from)
    const app = await launch(files())
    const arg = { username: from.username, leagueId: from.leagueId }
    await app.readAhead(JSON.stringify(arg))
    // What failed is asked for again, by itself.
    asked.length = 0
    const league = await open(app, arg)
    const again = asked.filter((url) => from.reply(url).ok)
    expect([again, league.leagueId]).toEqual([[], from.leagueId])
    app.build()
    expect((JSON.parse(app.ask('week')) as WeekSlice).week).toBe(13)
  }, 30_000)
})

describe('a league saved', () => {
  it.each(FIXTURES)('%s says the same on every screen', async (name) => {
    const live = name === 'live13'
    const { on, arg, from } = await saved(live ? 'wk13' : name)
    // Nothing is asked of the network, and nothing built.
    network(null)
    asked.length = built.count = 0
    const app = await launch(on)
    const league = await open(app, arg)
    app.build()
    expect([league.saved, asked, built.count]).toEqual([true, [], 0])

    if (from) network(from)
    if (live) {
      const { session } = await import('../session')
      const data = session().data as LeagueData
      const replies = await liveReplies(data)
      const made = summaries(data, replies)
      network(from, (url) => made[url])
      vi.setSystemTime(replies.at)
      sendLive(app, replies)
    }
    await app.extras()
    await app.readPlays()
    const now: League = { me: league.me ?? '', teams: league.teams.map((t) => t.id), week: league.week }
    for (const [screen, cases] of Object.entries(everyScreen(app, now))) {
      // The one thing the fixture says of the weeks it has no moves for, which are here empty.
      const want = readFileSync(join(OUT, name, `${screen}.json`), 'utf8').replace(/,?"Moves missing for [^"]*"/, '')
      expect(`[\n${cases.map((c) => JSON.stringify(c)).join(',\n')}\n]\n` === want, `${name} ${screen}`).toBe(true)
    }
  }, 60_000)

  describe('is built again', () => {
    let at: Awaited<ReturnType<typeof saved>>
    beforeAll(async () => void (at = await saved('wk13')), 60_000)
    const copy = (): Files => {
      const to = files()
      for (const area of ['replies', 'leagues', 'builds'] as const) for (const k of at.on[area].keys()) to[area].set(k, at.on[area].get(k)!)
      return to
    }
    const from = () => at.from!
    const text = async (path: string) => (await from().reply(`https://api.sleeper.app/v1${path}`).text())
    /** The next launch, `later`, with the network changed: opened, then read again where due. */
    const again = async (later: number, change?: (url: string) => string | undefined, version?: string) => {
      vi.setSystemTime(from().at + later)
      network(from(), change)
      const app = await launch(copy(), version)
      const league = await open(app, at.arg)
      built.count = 0
      app.build()
      const before = built.count
      const { change: moved } = JSON.parse(await app.refresh()) as RefreshSlice
      if (moved === 'model') app.build()
      return { app, saved: league.saved, before, moved, after: built.count }
    }

    it('not when nothing has moved', async () => {
      expect(await again(HOUR)).toMatchObject({ saved: true, before: 0, moved: 'none', after: 0 })
    }, 30_000)

    it('for a roster', async () => {
      const path = `/league/${from().leagueId}/rosters`
      const rosters = JSON.parse(await text(path)) as { roster_id: number; owner_id: string; players: string[]; starters: string[] }[]
      const me = JSON.parse(await text(`/user/${from().username}`)) as { user_id: string }
      const mine = rosters.find((r) => r.owner_id === me.user_id)!
      const gone = mine.players.find((p) => !mine.starters.includes(p))!
      mine.players = mine.players.filter((p) => p !== gone)
      const r = await again(HOUR, (url) => (url.endsWith(path) ? JSON.stringify(rosters) : undefined))
      expect(r).toMatchObject({ saved: true, before: 0, moved: 'model', after: 1 })
      expect((JSON.parse(r.app.ask('roster')) as RosterSlice).rows.map((x) => x.player.id)).not.toContain(gone)
    }, 30_000)

    it('for a setting', async () => {
      const path = `/league/${from().leagueId}`
      const league = JSON.parse(await text(path)) as { scoring_settings: Record<string, number> }
      league.scoring_settings.rec += 0.5
      const change = (url: string) => (url.endsWith(path) ? JSON.stringify(league) : undefined)
      expect(await again(HOUR, change)).toMatchObject({ saved: true, before: 0, moved: 'model', after: 1 })
      // Asked for with other settings of ours, it is another load.
      const app = await launch(copy())
      expect((await open(app, { ...at.arg, horizon: 'next6' })).saved).toBe(false)
    }, 30_000)

    it('for a kickoff', async () => {
      const path = '/schedule/nfl/regular/2026'
      const games = (JSON.parse(await (await from().reply(`https://api.sleeper.app${path}`)).text()) as { week: number; home: string; status: string }[]).map((g) => (g.week === 13 && g.home === 'DEN' ? { ...g, status: 'in_game' } : g))
      expect(await again(HOUR, (url) => (url.endsWith(path) ? JSON.stringify(games) : undefined))).toMatchObject({ saved: true, before: 0, moved: 'model', after: 1 })
    }, 30_000)

    it('for the hour alone: final injury reports in, a day of games over', async () => {
      const later = 5 * 24 * HOUR
      expect(await again(later)).toMatchObject({ saved: false, before: 1 })
      // Open all the while, with not one response changed.
      vi.setSystemTime(from().at)
      const app = await launch(copy())
      await open(app, at.arg)
      app.build()
      vi.setSystemTime(from().at + later)
      expect(JSON.parse(await app.refresh())).toMatchObject({ change: 'model', unread: null })
      app.build()
      expect(JSON.parse(await app.refresh())).toMatchObject({ change: 'none', unread: null })
    }, 30_000)

    it('for another version of the engine', async () => {
      expect(await again(HOUR, undefined, '2')).toMatchObject({ saved: false, before: 1, after: 1 })
    }, 30_000)

    it('and not saved again as it was opened; nor its build, when only points have moved', async () => {
      const on = copy()
      const set: string[] = []
      for (const area of ['leagues', 'builds'] as const) {
        const store = on[area]
        on[area] = { ...store, set: (k, v) => (set.push(area), store.set(k, v)) }
      }
      vi.setSystemTime(from().at)
      const app = await launch(on)
      await open(app, at.arg)
      app.build()
      set.length = 0
      await app.save()
      expect(set).toEqual([])
      const path = `/league/${from().leagueId}/matchups/13`
      const rows = (JSON.parse(await text(path)) as { points: number }[]).map((m) => ({ ...m, points: m.points + 1 }))
      vi.setSystemTime(from().at + HOUR)
      network(from(), (url) => (url.endsWith(path) ? JSON.stringify(rows) : undefined))
      expect(JSON.parse(await app.refresh())).toMatchObject({ change: 'figures' })
      await app.save()
      await settle()
      expect(new Set(set)).toEqual(new Set(['leagues']))
      const week = app.ask('week')
      built.count = 0
      const next = await launch(on)
      expect((await open(next, at.arg)).saved).toBe(true)
      next.build()
      expect([built.count, next.ask('week')]).toEqual([0, week])
    }, 30_000)

    it('and saved whole, or not at all', async () => {
      const on = copy()
      network(null)
      // Each file lost in turn: a miss, never a wrong answer or a failure.
      for (const [area, name] of [['builds', 0], ['leagues', 1]] as const) {
        const lost = copy()
        const key = lost[area].keys().filter((k) => k !== 'when')[name]
        lost[area].remove(key)
        const app = await launch(lost)
        vi.setSystemTime(from().at)
        expect((await open(app, at.arg)).saved).toBe(false)
        app.build()
        expect((JSON.parse(app.ask('week')) as WeekSlice).week).toBe(13)
      }
      expect(on.builds.keys().length).toBeGreaterThan(1)
    }, 30_000)

    it('for new lines, ready for the launch after', async () => {
      const on = copy()
      const lines = 'https://api.sleeper.app/lines/available?sports%5B%5D=nfl'
      const board = JSON.parse(await (await from().reply(lines)).text()) as object[]
      vi.setSystemTime(from().at + HOUR)
      network(from(), (url) => (url === lines ? JSON.stringify(board.slice(0, -40)) : undefined))
      const app = await launch(on)
      await open(app, at.arg)
      app.build()
      built.count = 0
      // The board on screen is recent enough to stand.
      expect(JSON.parse(await app.refresh())).toMatchObject({ change: 'none', unread: null })
      await app.save()
      await settle()
      expect(built.count).toBe(1)
      // Scores save it again every minute: nothing is put together for the same responses, and no refresh between changes that.
      await app.save()
      await app.refresh()
      await app.save()
      expect(built.count).toBe(1)
      const next = await launch(on)
      expect((await open(next, at.arg)).saved).toBe(true)
      next.build()
      expect(built.count).toBe(1)

      // The board moves once more.
      vi.setSystemTime(from().at + 1.5 * HOUR)
      network(from(), (url) => (url === lines ? JSON.stringify(board.slice(0, -80)) : undefined))
      await app.refresh()
      await app.save()
      expect(built.count).toBe(2)
    }, 30_000)
  })
})
