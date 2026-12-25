// The engine numbers in plans/ios/PLAN.md, from the anonymized fixture league (scripts/audits/fixture). Output goes to
// .audit/ios-spike (gitignored). Bun is JavaScriptCore; BUN_JSC_useJIT=0 is how an iOS app has to run it.
//
//   node plans/ios/spike/run.mjs build                    bundle the loader and engine
//   node plans/ios/spike/run.mjs                          V8
//   bun plans/ios/spike/run.mjs                           JavaScriptCore with its JIT
//   BUN_JSC_useJIT=0 bun plans/ios/spike/run.mjs          JavaScriptCore without
//   ... run.mjs bare                                      any of them in a context given `fetch`, `setTimeout` and
//                                                         `performance` and nothing else: what the code needs from its
//                                                         host. The sandbox slows it, so take times without.
//   clang -O2 -ffp-contract=off plans/ios/spike/kernel.c -o .audit/ios-spike/kernel -lm
//   .audit/ios-spike/kernel .audit/ios-spike/late.txt | cmp - .audit/ios-spike/late.want     (and early)
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { gunzipSync } from 'node:zlib'

const here = import.meta.dirname
const root = path.resolve(here, '../../..')
const out = path.join(root, '.audit/ios-spike')
fs.mkdirSync(out, { recursive: true })

if (process.argv[2] === 'build') {
  const { build } = await import('vite')
  // The loader's file also holds its React hook, which a bare context never calls (PLAN.md phase 1 splits them).
  const noReact = path.join(out, 'no-react.js')
  const hooks = ['useCallback', 'useEffect', 'useMemo', 'useRef', 'useState', 'useSyncExternalStore']
  fs.writeFileSync(noReact, hooks.map((h) => `export const ${h} = () => { throw new Error('React in the engine') }\n`).join(''))
  await build({
    root,
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    resolve: { alias: { react: noReact, '@': path.join(root, 'src') } },
    build: { outDir: out, emptyOutDir: false, minify: false, target: 'es2022', lib: { entry: path.join(here, 'engine.ts'), formats: ['iife'], name: 'engine', fileName: () => 'engine.js' } },
  })
  process.exit()
}

const har = JSON.parse(gunzipSync(fs.readFileSync(path.join(root, 'scripts/audits/fixture/league.har.gz'))))
const { username, leagueId } = JSON.parse(fs.readFileSync(path.join(root, 'scripts/audits/fixture/league.json')))
const replies = new Map()
for (const { request, response } of har.log.entries) {
  const { text = '', encoding } = response.content
  replies.set(request.url, { status: response.status, text: encoding === 'base64' ? Buffer.from(text, 'base64').toString() : text })
}
const fetch = async (url) => {
  const { status, text } = replies.get(String(url)) ?? { status: 404, text: 'null' }
  return { ok: status < 400, status, headers: { get: () => null }, json: async () => JSON.parse(text), text: async () => text }
}

const context = process.argv[2] === 'bare' ? vm.createContext({ fetch, setTimeout, performance: { now: () => performance.now() } }) : null
if (!context) globalThis.fetch = fetch
const call = context ? (code) => vm.runInContext(code, context) : globalThis.eval
call(fs.readFileSync(path.join(out, 'engine.js'), 'utf8'))

const t = performance.now()
const league = await call(`load(${JSON.stringify(username)}, ${JSON.stringify(leagueId)})`)
const loadMs = Math.round(performance.now() - t)
const fresh = [1, 2, 3].map(() => Math.round(call('build(true)')))
const hash = createHash('sha1').update(call('text(12)')).digest('hex').slice(0, 12)
const again = [1, 2, 3].map(() => Math.round(call('build(false)')))
const kernels = {}
for (const k of ['late', 'early']) {
  const { ms, flat, want, covered } = call(`kernel(${k === 'early'})`)
  if (!covered) throw new Error('kernel.c has no median games or locked results')
  fs.writeFileSync(path.join(out, `${k}.txt`), flat)
  fs.writeFileSync(path.join(out, `${k}.want`), want)
  kernels[k] = Math.round(ms)
}
console.log(JSON.stringify({ league, loadMs, fresh, again, hash, kernels, heavy: call('heavy()') }))
process.exit()
