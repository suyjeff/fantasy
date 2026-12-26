// Milliseconds for the phone's bundle in JavaScriptCore with no JIT, which is what an iPhone app gets: the script itself, a
// league read and built, each job, and each screen. Every screen should answer in under 50 (ios/CLAUDE.md).
//
//   npm run native:times                 preseason and superflex9
//   npm run native:times -- wk13 wk5     any others in scripts/golden/recordings.ts
//
// "first" is a screen's slowest answer the first time it is asked in the walk (everyScreen.ts), with whatever it shares with
// others still to work out if it comes before them; "after" its slowest once something has landed and nothing it worked out
// for itself still stands; "again" with nothing changed. The network answers at once, so a load is all parsing and joining.
import { openBundle } from '../../src/native/__tests__/bare'
import { asker, everyScreen } from '../../src/native/__tests__/everyScreen'
import type { Engine, ScreenName } from '../../src/native'
import type { JobKind } from '../../src/native/types'
import { RECORDINGS } from '../golden/recordings'

process.env.TZ = 'America/New_York'
const SLOW = 50
const timed = <T>(f: () => T): [number, T] => {
  const t = performance.now()
  const out = f()
  return [performance.now() - t, out]
}
const ms = (n: number) => n.toFixed(1).padStart(8)

for (const name of process.argv.length > 2 ? process.argv.slice(2) : ['preseason', 'superflex9']) {
  const from = RECORDINGS[name as keyof typeof RECORDINGS]?.read()
  if (!from) throw new Error(`No recording called ${name}: ${Object.keys(RECORDINGS).join(', ')}`)
  const app = openBundle(from)
  const { engine } = app
  let t = performance.now()
  const league = await app.load()
  const load = performance.now() - t
  const [build] = timed(() => engine.build())
  t = performance.now()
  await engine.extras()
  console.log(`\n${name}: script ${app.evaluated.toFixed(1)}, load ${load.toFixed(0)}, build ${build.toFixed(0)}, extras ${(performance.now() - t).toFixed(0)}`)

  // Week and the widget are asked before any job has run.
  const cold = (['week', 'widget', 'lineup'] as const).map((s) => `${s} ${timed(() => engine.ask(s))[0].toFixed(1)}`)
  console.log(`  before any job: ${cold.join(', ')}`)

  const first = new Map<string, { took: number; arg: string }>()
  const jobs = new Map<string, { total: number; steps: number; longest: number; kind: string }>()
  const watched: Engine = {
    ...engine,
    ask: (screen, arg) => {
      const [took, out] = timed(() => engine.ask(screen, arg))
      if (!asked.has(`${screen} ${arg}`) && took > (first.get(screen)?.took ?? 0)) first.set(screen, { took, arg: arg ?? '' })
      asked.add(`${screen} ${arg}`)
      return out
    },
    start: (kind: JobKind, arg) => {
      const out = engine.start(kind, arg)
      jobs.set((JSON.parse(out) as { id: string }).id, { total: 0, steps: 0, longest: 0, kind })
      return out
    },
    // As the phone steps them: a frame's worth at a time.
    step: (id) => {
      const [took, out] = timed(() => engine.step(id, 8))
      const j = jobs.get(id)!
      jobs.set(id, { ...j, total: j.total + took, steps: j.steps + 1, longest: Math.max(j.longest, took) })
      return out
    },
  }
  const asked = new Set<string>()
  const cases = everyScreen(watched, league)
  for (const { kind, total, steps, longest } of jobs.values()) console.log(`  job ${kind.padEnd(12)}${ms(total)} in ${steps} steps, the longest ${longest.toFixed(1)}`)

  console.log(`  ${'screen'.padEnd(14)}   first   after   again`)
  const { ask } = asker(engine)
  for (const [screen, all] of Object.entries(cases) as [ScreenName, { arg: object }[]][]) {
    let after = 0
    let again = 0
    for (const { arg } of all) {
      engine.setRead('{"player":"","pct":0}') // changes no read, and clears what screens had worked out
      after = Math.max(after, timed(() => ask(screen, arg))[0])
      again = Math.max(again, timed(() => ask(screen, arg))[0])
    }
    const { took: one, arg: worst } = first.get(screen) ?? { took: 0, arg: '' }
    console.log(`  ${screen.padEnd(14)}${ms(one)}${ms(after)}${ms(again)}${Math.max(one, after) > SLOW ? `   over ${SLOW}${one > SLOW ? `, first asked ${worst.slice(0, 80)}` : ''}` : ''}`)
  }
}
