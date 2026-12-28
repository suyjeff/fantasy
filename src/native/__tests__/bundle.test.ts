// The built engine.js (vite.native.config.mts), which is committed so the iPhone app builds with no Node. A change to anything
// it is made of (src/native, src/engine, src/data, src/yours, src/shared/lib) fails here until it is built again:
//
//   npm run native:build

import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { LEAGUES } from '../../../scripts/golden/leagues'
import { RECORDINGS } from '../../../scripts/golden/recordings'
import { BUNDLE, openBundle } from './bare'
import { everyScreen } from './everyScreen'
import { liveReplies } from './live13'
import { summaries, withSummaries } from './plays13'

const ROOT = resolve(__dirname, '../../..')
const built = async () => {
  const out = await build({ configFile: join(ROOT, 'vite.native.config.mts'), logLevel: 'error', build: { write: false } })
  const [made] = Array.isArray(out) ? out : [out]
  if (!made || !('output' in made)) throw new Error('no bundle')
  expect(made.output.map((f) => f.fileName)).toEqual(['engine.js'])
  return made.output[0].code
}

const zone = process.env.TZ
beforeAll(() => void (process.env.TZ = 'America/New_York'))
afterAll(() => {
  if (zone == null) delete process.env.TZ
  else process.env.TZ = zone
})

describe('engine.js', () => {
  it('is what this commit builds, twice over, and under 400 KB', async () => {
    const committed = readFileSync(BUNDLE, 'utf8')
    vi.stubEnv('VITE_FF_GRADES_URL', 'https://grades.test')
    const [a, b] = [await built(), await built()]
    vi.unstubAllEnvs()
    expect(a === b).toBe(true)
    expect(a === committed, 'engine.js is stale: run npm run native:build').toBe(true)
    expect(Buffer.byteLength(committed)).toBeLessThan(400_000)
  }, 30_000)

  // Preseason, the league least like the others, and a Sunday with games on; the Swift tests ask the same of it in JavaScriptCore.
  it.each(['preseason', 'superflex9', 'live13'] as const)('answers every screen of %s on its own, as ios/Fixtures has it', async (name) => {
    const live = name === 'live13'
    const from = RECORDINGS[live ? 'wk13' : name].read()
    let made: Record<string, string> = {}
    const app = openBundle({ ...from, reply: (url) => withSummaries(made, from.reply)(url) })
    expect(app.added).toEqual(['engine'])
    const league = await app.load()
    app.engine.build()
    if (live) {
      vi.useFakeTimers({ toFake: ['Date'] })
      const data = await LEAGUES.wk13.load()
      const replies = await liveReplies(data)
      made = summaries(data, replies)
      vi.useRealTimers()
      vi.unstubAllGlobals()
      app.setClock(replies.at)
      app.engine.live(JSON.stringify(replies))
    }
    await app.engine.extras()
    await app.engine.readPlays()
    const got = everyScreen(app.engine, league)
    expect(Object.keys(got).sort()).toEqual([...app.engine.screens].sort())
    const wrong = Object.entries(got).filter(([screen, cases]) => JSON.stringify(cases) !== JSON.stringify(JSON.parse(readFileSync(join(ROOT, 'ios/Fixtures', name, `${screen}.json`), 'utf8'))))
    expect(wrong.map(([screen]) => screen)).toEqual([])
  }, 60_000)
})
