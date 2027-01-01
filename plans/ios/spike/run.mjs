// Writes the Swift kernel's fixtures, over every league of the golden check (scripts/golden). The bundle goes to
// .audit/ios-spike (gitignored).
//
//   node plans/ios/spike/run.mjs build               bundle the engine
//   node plans/ios/spike/run.mjs fixtures            the same runs as src/engine/kernelHost.ts flattens them, with the
//                                                    TypeScript's counts, for the Swift kernel's tests (KernelTests/Fixtures)
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const here = import.meta.dirname
const root = path.resolve(here, '../../..')
const out = path.join(root, '.audit/ios-spike')
fs.mkdirSync(out, { recursive: true })
const mode = process.argv[2]
const file = (name) => path.join(out, name)

const drain = (steps) => {
  let s = steps.next()
  while (!s.done) s = steps.next()
  return s.value
}

const commands = { build, fixtures }
if (!commands[mode]) throw new Error(`one of: ${Object.keys(commands).join(', ')}`)
await commands[mode]()
process.exit()

async function build() {
  const { build } = await import('vite')
  // The loader's file also holds its React hook, which nothing here calls (PLAN.md task 1.1 splits them). The golden
  // leagues set their clock through vitest, which doesn't run under Bun.
  const hooks = ['useCallback', 'useEffect', 'useMemo', 'useRef', 'useState', 'useSyncExternalStore']
  const stubs = {
    react: hooks.map((h) => `export const ${h} = () => { throw new Error('React in the engine') }`).join('\n'),
    vitest: `const Real = Date
      let at = null
      globalThis.Date = class extends Real {
        constructor(...a) { a.length ? super(...a) : super(at ?? Real.now()) }
        static now() { return at ?? Real.now() }
      }
      export const vi = { setSystemTime: (t) => { at = +new Real(t) }, stubGlobal: (k, v) => { globalThis[k] = v } }`,
  }
  const plugin = {
    name: 'spike',
    enforce: 'pre',
    resolveId: (id) => (id in stubs ? `\0${id}` : null),
    load: (id) => stubs[id.slice(1)] ?? null,
    transform: (code, id) => {
      if (!id.includes('/scripts/golden/') && !id.includes('/scripts/audits/')) return null
      return code.replaceAll('import.meta.url', JSON.stringify(pathToFileURL(id).href))
    },
  }
  await build({
    root,
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    plugins: [plugin],
    define: { 'import.meta.env.PROD': 'false', 'import.meta.env.VITE_FF_GRADES_URL': '""' },
    resolve: { alias: { '@': path.join(root, 'src') } },
    build: {
      outDir: out,
      emptyOutDir: false,
      minify: false,
      target: 'es2022',
      lib: { entry: path.join(here, 'entry.js'), formats: ['es'], name: 'engine', fileName: () => 'entry.mjs' },
      rollupOptions: { external: [/^node:/] },
    },
  })
}

function engine() {
  return import(file('entry.mjs'))
}

/** Every run a season asks for: as it stands, each game won and lost, a trade's changed ratings, and picked winners. */
async function* seasons(g) {
  for (const name of Object.keys(g.LEAGUES)) {
    const data = await g.LEAGUES[name].load()
    const { core, models } = g.buildEngine(data, g.DEFAULT_MODEL)
    const f = models.forecast
    if (!f) continue
    const me = core.myRosterId
    const base = f.simInput
    const idea = g.searchTrades(data, core).ideas[0]
    const swap = (roster, off, on) => core.teamById[roster].players.filter((p) => !off.includes(p)).concat(on)
    const trade = idea && g.leverageRun(models.forecastInput, f, { me, partner: idea.partnerId, myRoster: swap(me, idea.give, idea.get), theirRoster: swap(idea.partnerId, idea.get, idea.give) })
    const locks = Object.fromEntries(base.schedule.flatMap((q, i) => (i % 5 === 1 ? [[g.lockKey(q), i % 2 ? q.a : q.b]] : [])))
    const sets = { free: [base, ...g.stakesRuns(f).flatMap((r) => [r.aWins, r.bWins]), ...(trade ? [trade] : [])], picks: [{ ...base, locks }] }
    yield { name, me, base, sets }
  }
}

/**
 * One file a league, little-endian. How many sets, then each: my index, how many runs, and for each run its ints (Int32),
 * nums (Float64), and the counts of `play` for me and of `reach` (Int32); then how many times its first run's levers were
 * asked, each with its cap on seasons and the counts. Every list has its length first, as an Int32.
 */
async function fixtures() {
  const g = await engine()
  const { bank } = g
  const folder = path.join(root, 'ios/Packages/Engine/Tests/KernelTests/Fixtures')
  fs.mkdirSync(folder, { recursive: true })
  const same = (a, b) => {
    if (g.canon(a) !== g.canon(b)) throw new Error('the counts lose something the engine had')
  }
  for await (const { name, me, base, sets } of seasons(g)) {
    const parts = []
    const int = (x) => parts.push(Buffer.from(Int32Array.of(x).buffer))
    const list = (xs) => (int(xs.length), parts.push(Buffer.from(xs.buffer, xs.byteOffset, xs.byteLength)))
    const mi = base.teams.indexOf(me)
    int(Object.keys(sets).length)
    for (const runs of Object.values(sets)) {
      const host = g.testKernel()
      const drawn = drain(bank.drawSteps(bank.newBank(base)))
      const handle = host.draw(...g.flatten(base, g.compile(base)))
      int(mi)
      int(runs.length)
      for (const x of runs) {
        const c = g.compile(x)
        const flat = g.flatten(x, c)
        const played = host.play(handle, ...flat, mi)
        same(g.readPlay(played, base.sims, x, c, mi), drain(bank.bankSteps(drawn, x, me)))
        for (const xs of [...flat, played, host.reach(handle, ...flat)]) list(xs)
      }
      const caps = [base.sims, 1500]
      int(caps.length)
      for (const cap of caps) {
        int(cap)
        list(host.levers(handle, ...g.flatten(runs[0], g.compile(runs[0])), mi, cap))
      }
    }
    const body = Buffer.concat(parts)
    fs.writeFileSync(path.join(folder, `${name}.runs`), body)
    console.log(`${name}: ${Object.values(sets).flat().length} runs, ${Math.round(body.length / 1024)} KB`)
  }
}

