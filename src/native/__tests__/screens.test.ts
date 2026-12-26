// What the phone shows, written out: every screen's answer for every golden league, in ios/Fixtures/<league>/<screen>.json, as a
// list of what it was asked and what it said. The Swift types decode them, the previews draw them, and the Swift tests ask
// the same of engine.js. A change to what a screen says fails here until they are written again:
//
//   npm run native:fixtures
//
// V8 and JavaScriptCore part in the 14th digit of a logarithm or a power, so the Swift tests compare numbers to twelve; they
// leave the bundle at six decimals, which takes nothing from anything shown.

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { host, setHost } from '@/data/host'
import engine from '..'
import type { Case } from './everyScreen'
import { everyScreenNow, FIXTURES, openLeague } from './openLeague'

const ROOT = resolve(__dirname, '../../..')
const OUT = join(ROOT, 'ios/Fixtures')
const WRITE = !!process.env.NATIVE_FIXTURES

/** One line a case, so a change shows in a diff where it is. */
const text = (cases: Case[]) => `[\n${cases.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`

/** Names of people, teams and leagues in the two anonymized recordings. */
const allowed = () => {
  const out = new Set(['', 'Unowned'])
  const take = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(take)
    if (!v || typeof v !== 'object') return
    for (const [k, x] of Object.entries(v)) {
      if (typeof x === 'string' && ['name', 'team_name', 'display_name', 'username'].includes(k)) out.add(x.trim())
      else take(x)
    }
  }
  const har = JSON.parse(gunzipSync(readFileSync(join(ROOT, 'scripts/audits/fixture/league.har.gz'))).toString()) as { log: { entries: { request: { url: string }; response: { content: { text: string; encoding?: string } } }[] } }
  for (const { request, response: { content } } of har.log.entries) if (/\/(league|user)\//.test(request.url)) take(JSON.parse(content.encoding === 'base64' ? Buffer.from(content.text, 'base64').toString() : content.text))
  const asgm = JSON.parse(gunzipSync(readFileSync(join(ROOT, 'src/__tests__/fixtures/asgm-league.json.gz'))).toString()) as { data: { league: unknown; leagues: unknown; users: unknown; me: unknown } }
  take([asgm.data.league, asgm.data.leagues, asgm.data.users, asgm.data.me])
  return out
}

/** Every field's kinds of value by its path, and which paths an object at each path has. */
const shapes = { kinds: new Map<string, Set<string>>(), keys: new Map<string, string>(), mixed: new Set<string>() }
const shape = (path: string, v: unknown) => {
  const kind = v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v
  if (!shapes.kinds.has(path)) shapes.kinds.set(path, new Set())
  shapes.kinds.get(path)!.add(kind)
  if (Array.isArray(v)) v.forEach((x) => shape(`${path}[]`, x))
  else if (v && typeof v === 'object') {
    const keys = Object.keys(v).sort().join()
    if ((shapes.keys.get(path) ?? keys) !== keys) shapes.mixed.add(`${path}: ${keys} / ${shapes.keys.get(path)}`)
    shapes.keys.set(path, keys)
    for (const [k, x] of Object.entries(v)) shape(`${path}.${k}`, x)
  }
}

const zone = process.env.TZ
const before = host
beforeAll(() => {
  // "clears Thu" is the reader's own day.
  process.env.TZ = 'America/New_York'
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterEach(() => vi.unstubAllGlobals())
afterAll(() => {
  vi.useRealTimers()
  setHost(before)
  if (zone == null) delete process.env.TZ
  else process.env.TZ = zone
})

describe('every screen', () => {
  const names = allowed()
  it.each(FIXTURES)('%s says what ios/Fixtures has', async (name) => {
    await openLeague(name)
    const got = everyScreenNow()
    expect(Object.keys(got).sort()).toEqual([...engine.screens].sort())
    for (const [screen, cases] of Object.entries(got)) for (const c of cases) shape(screen, c.out)

    // Nobody's name but the recordings' made-up ones.
    const seen = new Set<string>()
    JSON.stringify(got, (k, v: unknown) => {
      if (v && typeof v === 'object' && 'owner' in v && 'mine' in v) for (const x of ['name', 'owner'] as const) seen.add(String((v as Record<string, unknown>)[x]).trim())
      if ((k === 'league' || k === 'user') && typeof v === 'string') seen.add(v.trim())
      return v
    })
    expect([...seen].filter((x) => !names.has(x) && !/^Team \d+$/.test(x))).toEqual([])

    const dir = join(OUT, name)
    const files = Object.fromEntries(Object.entries(got).map(([screen, cases]) => [`${screen}.json`, text(cases)]))
    if (WRITE) {
      rmSync(dir, { recursive: true, force: true })
      mkdirSync(dir, { recursive: true })
      for (const [file, body] of Object.entries(files)) writeFileSync(join(dir, file), body)
      return
    }
    const stale = Object.keys(files).filter((f) => !existsSync(join(dir, f)) || readFileSync(join(dir, f), 'utf8') !== files[f])
    expect(stale, 'run npm run native:fixtures and look over what changed').toEqual([])
    expect(readdirSync(dir).filter((f) => !(f in files))).toEqual([])
  }, 60_000)

  // What lets a Swift struct be written from one look at a file.
  it('gives a field one shape wherever it is', () => {
    expect([...shapes.mixed]).toEqual([])
    expect([...shapes.kinds].filter(([, k]) => [...k].filter((x) => x !== 'null').length > 1).map(([p, k]) => `${p}: ${[...k].join()}`)).toEqual([])
  })
})
