// The built engine.js as the iPhone runs it: in a context of its own with nothing of a browser but fetch, timers and
// performance, a host, and a league's recorded responses for a network. Free of vitest, so scripts/native/times.ts can run it
// in JavaScriptCore.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createContext, runInContext } from 'node:vm'
import type { Recording } from '../../../scripts/golden/recordings'
import type { Engine } from '..'
import type { LoadedSlice } from '../types'
import { memoryHost, type League } from './everyScreen'

export const BUNDLE = join(resolve(__dirname, '../../..'), 'ios/Packages/Engine/Sources/Engine/Resources/engine.js')

/** Evaluates the bundle beside a network that answers as `from` recorded it, at the time it did. */
export const openBundle = (from: Recording) => {
  const context = createContext({ fetch: async (url: string) => from.reply(url), setTimeout, clearTimeout, performance: { now: () => performance.now() }, clock: from.at })
  runInContext('{ const Real = Date; globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [clock])) } static now() { return clock } } }', context)
  const script = readFileSync(BUNDLE, 'utf8')
  const had = new Set(runInContext('Object.getOwnPropertyNames(globalThis)', context) as string[])
  const t = performance.now()
  runInContext(script, context)
  const evaluated = performance.now() - t
  const engine = runInContext('engine', context) as Engine
  engine.setHost({ ...memoryHost(), digest: async (algorithm, text) => createHash(algorithm === 'SHA-1' ? 'sha1' : 'sha256').update(text).digest('hex') })
  return {
    engine,
    /** Milliseconds to run the script. */
    evaluated,
    /** What it left on globalThis. */
    added: (runInContext('Object.getOwnPropertyNames(globalThis)', context) as string[]).filter((k) => !had.has(k)),
    setClock: (at: number) => void runInContext(`clock = ${at}`, context),
    load: async (): Promise<League> => {
      const { me, teams, week } = JSON.parse(await engine.load(JSON.stringify({ username: from.username, leagueId: from.leagueId }))) as LoadedSlice
      return { me: me ?? '', teams: teams.map((t) => t.id), week }
    },
  }
}
