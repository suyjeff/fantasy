// How long the phone's engine is deaf at a time: while it loads, builds, reads again and saves, whatever a tap asks for
// waits for the call that is on. In JavaScriptCore with no JIT, as on a phone, with every reply and every file landing in a
// turn of its own.
//
//   npm run native:stalls                wk13
//   npm run native:stalls -- wk5         any others in scripts/golden/recordings.ts
//
// "deaf" is the longest stretch with no turn for anyone else, and "over 16" how much of the time went in stretches longer
// than a frame. A second visit opens on what the first one saved.
import { createHash } from 'node:crypto'
import { openBundle } from '../../src/native/__tests__/bare'
import { memoryHost } from '../../src/native/__tests__/everyScreen'
import { RECORDINGS } from '../golden/recordings'

process.env.TZ = 'America/New_York'

/** Runs `work` beside a clock that only ticks when the thread is free. */
const watch = async (name: string, work: () => unknown) => {
  const gaps: number[] = []
  let on = true
  let last = performance.now()
  const start = last
  const tick = () => {
    const now = performance.now()
    gaps.push(now - last)
    last = now
    if (on) setImmediate(tick)
  }
  setImmediate(tick)
  await work()
  gaps.push(performance.now() - last)
  on = false
  const long = gaps.filter((g) => g > 16).sort((a, b) => b - a)
  const sum = long.reduce((a, b) => a + b, 0)
  console.log(`  ${name.padEnd(22)}${(performance.now() - start).toFixed(0).padStart(6)} ms   deaf ${Math.max(...gaps).toFixed(0).padStart(5)}   over 16: ${sum.toFixed(0).padStart(5)} in ${long.length}  (${long.slice(0, 6).map((x) => x.toFixed(0)).join(', ')})`)
}

for (const name of process.argv.length > 2 ? process.argv.slice(2) : ['wk13']) {
  const from = RECORDINGS[name as keyof typeof RECORDINGS]?.read()
  if (!from) throw new Error(`No recording called ${name}: ${Object.keys(RECORDINGS).join(', ')}`)
  const later = { ...from, reply: (url: string) => new Promise((done) => setTimeout(() => done(from.reply(url)), 1)) } as unknown as typeof from
  const files = { replies: memoryHost().kept, leagues: memoryHost().kept, builds: memoryHost().kept }
  const host = { ...memoryHost(), files, version: 'stalls', hash: (text: string) => parseInt(createHash('md5').update(text).digest('hex').slice(0, 8), 16) }
  const arg = JSON.stringify({ username: from.username, leagueId: from.leagueId })
  for (const visit of ['first visit', 'second visit', 'an hour later']) {
    const { engine, setClock } = openBundle(later)
    engine.setHost(host)
    if (visit === 'an hour later') setClock(from.at + 3_600_000)
    console.log(`\n${name}, ${visit}`)
    await watch('load', () => engine.load(arg))
    await watch('build', () => engine.build())
    await watch('week', () => engine.ask('week'))
    let change = ''
    await watch('refresh', async () => (change = (JSON.parse(await engine.refresh()) as { change: string }).change))
    if (change === 'model') await watch('build again', () => engine.build())
    await watch('extras', () => engine.extras())
    await watch('save', () => engine.save())
    // The cache writes a reply a moment after it has it.
    await new Promise((done) => setTimeout(done, 2500))
  }
}
