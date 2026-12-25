import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createContext, runInContext } from 'node:vm'
import { gunzipSync } from 'node:zlib'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { build as snapshot } from '../../../scripts/snapshot/build.mts'
import type { Host } from '../host'

// The loader as the iPhone app runs it: bundled to one script, in a context with nothing of a browser but fetch, timers and
// performance. Given a host (src/data/host), it reads the players, stats and projections from the site's snapshots, made
// here from the audit league's responses by the site's own producer; without one, all of them come from Sleeper.

const ROOT = resolve(__dirname, '../../..')
const FIXTURE = join(ROOT, 'scripts/audits/fixture')
const SLEEPER = 'https://api.sleeper.app'
const SITE = 'https://site.test'
const HOUR = 3_600_000
/** The payloads the site has snapshots of. */
const HEAVY = /^\/v1\/(players\/nfl$|stats\/|projections\/)/

type Reply = { ok: boolean; status: number; statusText: string; text: () => Promise<string>; json: () => Promise<unknown> }
const reply = (body: string | undefined): Reply => ({ ok: body != null, status: body != null ? 200 : 404, statusText: '', text: async () => body ?? '', json: async () => JSON.parse(body ?? 'null') as unknown })

const replies = new Map<string, string>()
/** Noon UTC the day before the fixture's week begins: every context's clock. */
let now = 0
let dir = ''
let script = ''

const bundle = async () => {
  const entry = join(ROOT, 'bare.js') // made below, not on disk
  const out = await build({
    root: ROOT,
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    resolve: { alias: { '@': join(ROOT, 'src') } },
    plugins: [
      {
        name: 'bare',
        enforce: 'pre',
        resolveId: (id) => (id === entry ? id : id === 'react' ? '\0react' : null),
        load: (id) => {
          if (id === entry) return `export { loadLeagueData as load } from '@/data/useLeagueData'\nexport { setHost } from '@/data/host'`
          // The loader's file also holds its hook, which nothing here calls.
          if (id === '\0react') return ['useCallback', 'useEffect', 'useMemo', 'useRef', 'useState', 'useSyncExternalStore'].map((h) => `export const ${h} = null`).join('\n')
          return null
        },
      },
    ],
    build: { write: false, minify: false, target: 'es2022', lib: { entry, formats: ['iife'], name: 'app' } },
  })
  const [made] = Array.isArray(out) ? out : [out]
  if (!made || !('output' in made)) throw new Error('no bundle')
  return made.output[0].code
}

const keyStore = () => {
  const m = new Map<string, string>()
  return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v), remove: (k: string) => void m.delete(k), keys: () => [...m.keys()] }
}
const nativeHost = (): Host => ({
  site: SITE,
  digest: async (algorithm, text) => createHash(algorithm === 'SHA-1' ? 'sha1' : 'sha256').update(text).digest('hex'),
  kept: keyStore(),
  session: keyStore(),
})

/** Loads the audit league in a bare context: the addresses it asked for, and the league as text. */
const load = async (host: Host | null) => {
  const calls: string[] = []
  const fetch = async (url: string) => {
    calls.push(url)
    if (!url.startsWith(`${SITE}/data/`)) return reply(replies.get(decodeURIComponent(url)))
    const file = url.slice(`${SITE}/data/`.length).split('?')[0] ?? ''
    return reply(await readFile(join(dir, file), 'utf8').catch(() => undefined))
  }
  const context = createContext({ fetch, setTimeout, clearTimeout, performance: { now: () => performance.now() }, host, now })
  runInContext('{ const Real = Date, at = now; globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [at])) } static now() { return at } } }', context)
  runInContext(script, context)
  const { username, leagueId } = JSON.parse(readFileSync(join(FIXTURE, 'league.json'), 'utf8')) as { username: string; leagueId: string }
  const league = (await runInContext(`if (host) app.setHost(host); app.load(${JSON.stringify({ username, leagueId })}).then((d) => JSON.stringify({ ...d, loadId: 0 }))`, context)) as string
  return { calls, league, globals: runInContext('[typeof window, typeof crypto, typeof indexedDB, typeof TextEncoder].join()', context) as string }
}
const paths = (calls: string[], origin: string) => calls.filter((u) => u.startsWith(origin)).map((u) => u.slice(origin.length))

describe('the loader in a bare context', () => {
  beforeAll(async () => {
    const har = JSON.parse(gunzipSync(readFileSync(join(FIXTURE, 'league.har.gz'))).toString()) as {
      log: { entries: { request: { url: string }; response: { content: { text: string; encoding?: string } } }[] }
    }
    for (const { request, response } of har.log.entries) replies.set(decodeURIComponent(request.url), Buffer.from(response.content.text, response.content.encoding === 'base64' ? 'base64' : 'utf8').toString())
    const games = JSON.parse(replies.get(`${SLEEPER}/schedule/nfl/regular/2026`)!) as { week: number; date: string }[]
    now = Math.min(...games.filter((g) => g.week === 13).map((g) => Date.parse(`${g.date}T12:00:00Z`))) - 24 * HOUR
    dir = await mkdtemp(join(tmpdir(), 'bare-'))
    vi.stubGlobal('fetch', async (url: string) => reply(replies.get(url)))
    // Made an hour before the load, so every kind of snapshot is still fresh.
    ;[script] = await Promise.all([bundle(), snapshot({ outDir: dir, previous: null, now: () => now - HOUR, pauseMs: 0 })])
    vi.unstubAllGlobals()
  }, 60_000)
  afterAll(() => rm(dir, { recursive: true, force: true }))

  it('reads every player, stat and projection from the site with a host, all of them from Sleeper without, and the same league', async () => {
    const without = await load(null)
    expect(without.globals).toBe('undefined,undefined,undefined,undefined')
    const heavy = paths(without.calls, SLEEPER).filter((p) => HEAVY.test(p)).sort()
    expect(paths(without.calls, SITE)).toEqual([])
    for (const kind of ['/players/nfl', '/stats/nfl/regular/2026/1', '/stats/nfl/regular/2026/12', '/stats/nfl/regular/2025', '/projections/nfl/regular/2026/13']) expect(heavy).toContain(`/v1${kind}`)

    const given = await load(nativeHost())
    expect(paths(given.calls, SLEEPER).filter((p) => HEAVY.test(p))).toEqual([])
    const { files } = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) as { files: Record<string, { file: string; hash: string }> }
    const wanted = heavy.map((p) => (files[p] ? `${files[p].file}?h=${files[p].hash}` : `no snapshot of ${p}`))
    expect(paths(given.calls, SITE).sort()).toEqual(['/data/manifest.json', ...wanted].sort())
    expect(given.league === without.league).toBe(true)
  }, 60_000)
})
