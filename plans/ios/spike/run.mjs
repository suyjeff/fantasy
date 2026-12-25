// The engine numbers in plans/ios/PLAN.md, over every league of the golden check (scripts/golden). Output goes to
// .audit/ios-spike (gitignored). Bun is JavaScriptCore; BUN_JSC_useJIT=0 is how an iOS app has to run it.
//
//   node plans/ios/spike/run.mjs build               bundle the engine
//   node plans/ios/spike/run.mjs times [league…]     V8. With bun: JavaScriptCore; with BUN_JSC_useJIT=0 bun: no JIT
//   node plans/ios/spike/run.mjs text v8             every model output, written out. The same with bun, tagged jit, nojit
//   node plans/ios/spike/run.mjs compare v8 nojit    where two of those differ
//   node plans/ios/spike/run.mjs bare                load, build and answer with only fetch, setTimeout and performance
//   node plans/ios/spike/run.mjs kernel              what the simulation is given and says, then kernel.c against it
//   node plans/ios/spike/run.mjs fixtures            the same runs as src/engine/kernelHost.ts flattens them, with the
//                                                    TypeScript's counts, for the Swift kernel's tests (KernelTests/Fixtures)
//   node plans/ios/spike/run.mjs replay <folder>     a recorded game day through the live week. The folder holds
//                                                    record-live.mjs's own: <run>/log.jsonl and <run>/bodies
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'
import { gunzipSync, gzipSync } from 'node:zlib'

const here = import.meta.dirname
const root = path.resolve(here, '../../..')
const out = path.join(root, '.audit/ios-spike')
fs.mkdirSync(out, { recursive: true })
const [mode, ...args] = process.argv.slice(2)
const file = (name) => path.join(out, name)

const drain = (steps) => {
  let s = steps.next()
  while (!s.done) s = steps.next()
  return s.value
}
const clock = (fn) => {
  const t = performance.now()
  fn()
  return performance.now() - t
}
const at = (xs, p) => +[...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))].toFixed(1)
const times = (n, fn) => Array.from({ length: n }, () => clock(fn))

const commands = { build, times: timeAll, text, compare, bare, kernel, fixtures, replay }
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
      // `load` and `advance` are private to the golden leagues; replay needs them to move a league to week 16.
      return code.replace(/^const (load|advance) = /gm, 'export const $1 = ').replaceAll('import.meta.url', JSON.stringify(pathToFileURL(id).href))
    },
  }
  for (const [entry, format] of [['entry', 'es'], ['bare', 'iife']])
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
        lib: { entry: path.join(here, `${entry}.js`), formats: [format], name: 'engine', fileName: () => `${entry}.mjs` },
        rollupOptions: { external: [/^node:/] },
      },
    })
}

function engine() {
  return import(file('entry.mjs'))
}

async function timeAll() {
  const g = await engine()
  for (const name of args.length ? args : Object.keys(g.LEAGUES)) {
    let data
    const t = performance.now()
    data = await g.LEAGUES[name].load()
    const row = { load: Math.round(performance.now() - t) }
    let built
    const builds = times(7, () => (built = g.buildEngine(data, g.DEFAULT_MODEL)))
    row.build = [at(builds, 0.5), at(builds, 0.95)]
    const f = built.models.forecast
    if (f) {
      const bank = drain(g.bank.drawSteps(g.bank.newBank(f.simInput)))
      row.games = f.simInput.schedule.length
      row.sim = at(times(3, () => drain(g.bank.simSteps(f.simInput))), 0.5)
      row.season = at(times(3, () => drain(g.bank.seasonSteps(f))), 0.5)
      row.levers = at(times(3, () => drain(g.bank.leverSteps(bank, f.simInput, built.core.myRosterId))), 0.5)
    }
    row.trades = Math.round(clock(() => drain(g.tradeSteps(data, built.core, { ...g.DEFAULT_TRADE_CONFIG, ...g.SUGGESTED_TRADE_CONFIG }))))
    row.packedKB = Math.round(JSON.stringify(g.pack(built, data)).length / 1024)
    row.leagueKB = Math.round(JSON.stringify(data).length / 1024)
    console.log(name, JSON.stringify(row))
  }
}

async function text() {
  const g = await engine()
  for (const name of Object.keys(g.LEAGUES)) {
    const s = g.sections(await g.LEAGUES[name].load(), Date.now())
    const body = Object.entries(s).map(([k, v]) => `${JSON.stringify(k)}:${g.canon(v)}`)
    fs.writeFileSync(file(`${args[0]}-${name}.json.gz`), gzipSync(`{${body.join(',')}}`, { level: 1 }))
  }
}

function compare() {
  const [a, b] = args
  const read = (tag, name) => JSON.parse(gunzipSync(fs.readFileSync(file(`${tag}-${name}.json.gz`))))
  const names = fs.readdirSync(out).flatMap((f) => (f.startsWith(`${a}-`) && f.endsWith('.json.gz') ? [f.slice(a.length + 1, -8)] : []))
  for (const name of names) {
    let numbers = 0
    let differ = 0
    let worst = 0
    const real = []
    const walk = (x, y, at) => {
      if (typeof x === 'number' && typeof y === 'number') {
        numbers++
        if (x === y) return
        differ++
        const off = Math.abs(x - y) / Math.max(Math.abs(x), Math.abs(y), 1)
        worst = Math.max(worst, off)
        if (off > 1e-9) real.push(at)
      } else if (x && y && typeof x === 'object' && typeof y === 'object') {
        for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], `${at}.${k}`)
      } else if (x !== y) real.push(at)
    }
    walk(read(a, name), read(b, name), '')
    console.log(name, { numbers, differ, worst: worst.toExponential(1), real: real.length }, ...real.slice(0, 4))
  }
}

async function bare() {
  const fixture = path.join(root, 'scripts/audits/fixture')
  const har = JSON.parse(gunzipSync(fs.readFileSync(path.join(fixture, 'league.har.gz'))))
  const who = JSON.parse(fs.readFileSync(path.join(fixture, 'league.json')))
  const replies = new Map(har.log.entries.map((e) => [decodeURIComponent(e.request.url), Buffer.from(e.response.content.text, e.response.content.encoding ?? 'utf8').toString()]))
  const fetch = async (url) => {
    const body = replies.get(decodeURIComponent(String(url)))
    return { ok: body != null, status: body != null ? 200 : 404, headers: { get: () => null }, text: async () => body ?? '', json: async () => JSON.parse(body ?? 'null') }
  }
  const context = vm.createContext({ fetch, setTimeout, performance: { now: () => performance.now() } })
  vm.runInContext(fs.readFileSync(file('bare.mjs'), 'utf8'), context)
  console.log(await vm.runInContext(`go(${JSON.stringify(who.username)}, ${JSON.stringify(who.leagueId)})`, context))
}

/** One run as the numbers kernel.c reads: what `compile` makes of it, flattened. */
function flat(g, x) {
  const c = g.compile(x)
  const rec = x.teams.map((t) => x.record[t] ?? { wins: 0, ties: 0, pf: 0 })
  return [
    ...[x.seed, x.from ?? 0, x.sims, x.sigma, x.tau, x.teams.length, c.nPlayoff, c.size, c.byes, c.games.length, c.rounds.length, x.median ? 1 : 0, x.divisions ? 1 : 0],
    ...x.teams,
    ...rec.map((r) => r.wins + r.ties * 0.5),
    ...rec.map((r) => r.pf),
    ...x.teams.map((t) => x.divisions?.[t] ?? -1),
    ...c.order,
    ...c.rounds.flatMap((weeks, r) => [weeks.length, ...weeks, ...c.roundMean[r]]),
    ...c.games.flatMap((q) => [q.week, q.ia, q.ib, q.ma, q.mb, q.lock === undefined ? -1 : q.lock === q.a ? 1 : 0]),
  ]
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

async function kernel() {
  const g = await engine()
  const { bank } = g
  const bin = file('kernel')
  execFileSync('clang', ['-O2', '-Wall', path.join(here, 'kernel.c'), '-o', bin, '-lm'], { stdio: 'inherit' })
  for await (const { name, me, base, sets } of seasons(g)) {
    for (const [set, runs] of Object.entries(sets)) {
      const drawn = drain(bank.drawSteps(bank.newBank(base)))
      const want = []
      for (const x of runs) {
        const { counts, mine } = drain(bank.bankSteps(drawn, x, me))
        const { teams } = counts
        const { reach, win } = drain(bank.reachSteps(drawn, x))
        for (const t of x.teams) {
          const o = teams[t]
          const rounds = reach[t].map((v, i) => `${Math.round(v * x.sims)}/${Math.round(win[t][i] * x.sims)}`)
          want.push([t, o.wins, o.playoffs, o.bye, o.final, o.title, ...o.seeds.slice(1), ...rounds].join(' '))
        }
        // Your own path: records in your open games, and who you meet in each round and from each seed (first, a bye).
        const met = (opp = {}) => [-1, ...x.teams].map((t) => opp[t] ?? 0)
        want.push(['mine', ...mine.byRecord.map((q) => `${q.n}/${q.in}`), ...mine.rounds.flatMap((q) => met(q.opp)), ...x.teams.flatMap((_, i) => met(mine.firstBySeed[i + 1]))].join(' '))
      }
      const levers = new Map(drain(bank.leverSteps(drawn, runs[0], me)).map((l) => [l.key, l]))
      const open = g.compile(runs[0]).games.map((q) => levers.get(g.lockKey(q)))
      for (const l of open) want.push(l ? `${l.ifA} ${l.ifB}` : '0 0')
      const input = file(`${name}-${set}.txt`)
      fs.writeFileSync(input, [runs.length, base.teams.indexOf(me), ...runs.flatMap((x) => flat(g, x))].join(' '))
      const got = execFileSync(bin, [input], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trimEnd().split('\n')
      // The kernel prints how many seasons; the app shows them as chances to three places.
      const chance = (count) => Math.round((count / base.sims) * 1000) / 1000
      for (let i = want.length - open.length; i < got.length; i++) got[i] = got[i].split(' ').map(chance).join(' ')
      const wrong = want.filter((line, i) => line !== got[i]).length + Math.abs(want.length - got.length)
      console.log(`${name} ${set}: ${runs.length} runs, ${want.length} lines, ${wrong} wrong`)
      if (wrong) process.exitCode = 1
    }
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

async function replay() {
  const g = await engine()
  const [folder] = args
  const runs = fs.readdirSync(folder).sort().filter((d) => fs.existsSync(path.join(folder, d, 'log.jsonl')))
  const log = runs.flatMap((dir) => fs.readFileSync(path.join(folder, dir, 'log.jsonl'), 'utf8').trim().split('\n').map((l) => ({ ...JSON.parse(l), dir })))
  const body = (r) => JSON.parse(gunzipSync(fs.readFileSync(path.join(folder, r.dir, 'bodies', `${r.body}.gz`))))
  const of = (part) => log.filter((r) => r.url.includes(part) && r.status === 200)
  const before = (rs, t) => rs.findLast((r) => r.t <= t + 2000) ?? rs[0]
  const [boards, schedules] = [of('scoreboard'), of('/schedule/nfl')]
  const week = 16

  // The fixture league moved to the recorded week, with that week's real players, projections and schedule.
  const data = await g.load((n) => {
    g.advance(n, week)
    n.set('/players/nfl', body(of('/players/nfl').find((r) => !r.url.includes('trending'))))
    for (const w of [16, 17, 18]) n.set(`/projections/nfl/regular/2026/${w}`, body(of(`/projections/nfl/regular/2026/${w}`)[0]))
    n.set('https://api.sleeper.app/schedule/nfl/regular/2026', body(schedules[0]))
    const matchups = `/league/${n.id}/matchups/${week}`
    n.set(matchups, n.get(matchups).map((m, i) => ({ ...m, matchup_id: 1 + (i >> 1) })))
  })
  const { core, models } = g.buildEngine(data, g.DEFAULT_MODEL)
  const rules = data.league.scoring_settings
  // Sleeper's own half-PPR rules, to check its published total for each player against its own stat line.
  const half = { pass_yd: 0.04, pass_td: 4, pass_int: -1, pass_2pt: 2, rush_yd: 0.1, rush_td: 6, rush_2pt: 2, rec: 0.5, rec_yd: 0.1, rec_td: 6, rec_2pt: 2, fum_lost: -2, st_td: 6, st_ff: 1, st_fum_rec: 1, fum_rec_td: 6 }
  const sum = (line, by) => Object.keys(by).reduce((x, k) => x + (line[k] ?? 0) * by[k], 0)
  const n = { ticks: 0, scores: 0, wrong: 0, players: 0, notSleepers: 0, still: 0, wentDown: 0, badOdds: 0 }
  const [parsing, slate] = [[], []]
  let prev = null
  let from = null
  let jump = 0
  for (const r of of('/v1/stats/nfl')) {
    let stats, casts, games, s
    const pts = {}
    parsing.push(clock(() => {
      stats = body(r)
      casts = g.parseScoreboard(body(before(boards, r.t)))
      games = g.weekGames(body(before(schedules, r.t)), week)
    }))
    if (!Object.values(casts).length) continue
    for (const c of Object.values(casts)) c.at = r.t
    slate.push(clock(() => {
      for (const id in stats) if (!id.startsWith('TEAM_')) pts[id] = g.scoreStatLine(stats[id], rules)
      const live = g.feedFrom(casts, r.t)
      s = g.leagueSlate(data, core, models, { games, feed: live.feed, elapsed: live.elapsed, pointsAt: 0, actuals: { pts, at: r.t }, now: r.t })
    }))
    n.ticks++
    // Each team's score added up again from the raw stat lines, without the engine's scoring.
    for (const side of s.matchups.flatMap((m) => [m.a, m.b])) {
      let want = 0
      for (const id of side.starters) {
        const line = stats[id]
        if (line) want += Math.round(sum(line, rules) * 100) / 100
      }
      n.scores++
      if (Math.abs(want - side.banked) > 0.011) n.wrong++
    }
    for (const [id, line] of Object.entries(stats)) {
      if (line.pts_half_ppr == null || !['QB', 'RB', 'WR', 'TE'].includes(data.players[id]?.pos)) continue
      n.players++
      if (Math.abs(sum(line, half) - line.pts_half_ppr) > 0.011) n.notSleepers++
    }
    const odds = s.matchups.map((m) => m.pA)
    n.badOdds += odds.filter((p) => !(p >= 0 && p <= 1)).length
    if (from) jump = Math.max(jump, ...odds.map((p, i) => Math.abs(p - from[i])))
    from = odds
    if (prev) {
      const changed = Object.keys(pts).filter((id) => pts[id] !== prev[id])
      if (!changed.length) n.still++
      n.wentDown += changed.filter((id) => pts[id] < (prev[id] ?? 0)).length
    }
    prev = pts
  }
  console.log({ ...n, largestOddsMove: +jump.toFixed(3), parsing: [at(parsing, 0.5), at(parsing, 0.95)], slate: [at(slate, 0.5), at(slate, 0.95)] })
}
