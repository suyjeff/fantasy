// The checks, side by side: `npm run check` runs the types, the lint, the tests and the build at once, then the audits
// CI runs (control heights at 390 and 1280, fixed elements on the phone's bottom edge) against that build. One line for
// each as it ends, and the whole output of any that fails.
//
//   npm run check                      everything
//   npm run check -- types lint tests  only those (types, lint, tests, changed, build, audits)
//   npm run check -- types changed     while working: `changed` is the tests that the branch's changes reach
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'

const bin = (name) => `node_modules/.bin/${name}`
const PARTS = {
  types: [bin('tsc'), '--noEmit', '-p', '.', '--incremental', '--tsBuildInfoFile', 'node_modules/.cache/check.tsbuildinfo'],
  lint: ['npm', 'run', '--silent', 'lint'],
  tests: [bin('vitest'), 'run', '--passWithNoTests'],
  changed: [bin('vitest'), 'run', '--passWithNoTests', '--changed', 'origin/main'],
  build: ['npm', 'run', '--silent', 'build'],
}
const asked = process.argv.slice(2)
const want = asked.length ? asked : ['types', 'lint', 'tests', 'build', 'audits']
const unknown = want.filter((w) => w !== 'audits' && !PARTS[w])
if (unknown.length) {
  console.error(`check: no part called ${unknown.join(', ')} (${[...Object.keys(PARTS), 'audits'].join(', ')})`)
  process.exit(2)
}

let failed = false
const report = (name, ok, ms, output) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(14)} ${(ms / 1000).toFixed(1)}s`)
  if (ok) return
  failed = true
  console.log(output.trimEnd())
}
/** Runs a command and reports it; `judge` reads its output where the exit code does not say. */
const run = (name, [cmd, ...args], { env = {}, judge = () => true } = {}) =>
  new Promise((resolve) => {
    const t0 = Date.now()
    let output = ''
    const end = (ok) => {
      report(name, ok, Date.now() - t0, output)
      resolve(ok)
    }
    const child = spawn(cmd, args, { env: { ...process.env, ...env } })
    child.stdout.on('data', (d) => (output += d))
    child.stderr.on('data', (d) => (output += d))
    child.on('error', (e) => { output += String(e); end(false) })
    child.on('close', (code) => end(code === 0 && judge(output)))
  })

const freePort = () =>
  new Promise((resolve) => {
    const s = createServer().listen(0, () => {
      const { port } = s.address()
      s.close(() => resolve(port))
    })
  })

const audits = async () => {
  const PORT = String(await freePort())
  const server = spawn(bin('vite'), ['preview', '--port', PORT], { stdio: 'ignore' })
  try {
    const up = async () => fetch(`http://localhost:${PORT}/`).then((r) => r.ok, () => false)
    for (let i = 0; !(await up()); i++) {
      if (i === 100) return report('audits', false, 10000, `nothing answered on port ${PORT}`)
      await new Promise((r) => setTimeout(r, 100))
    }
    await run('heights', ['node', 'scripts/audits/heights.cjs'], { env: { PORT, W: '390,1280' }, judge: (o) => o.includes(' 0 mismatched rows, 0 clipped controls') })
    // A sheet's or the drawer's own gesture layer is the one thing allowed there (checks.yml).
    const allowed = /^div\.ff-swipe\.fixed\.inset-0\./
    const clean = (o) => o.trim() !== '' && o.trim().split('\n').every((row) => {
      const hits = row.replace(/^\d+( rd| {3}) \S+ +/, '')
      return hits === 'none' || hits.split(' | ').every((h) => allowed.test(h))
    })
    await run('fixed bottom', ['node', 'scripts/audits/fixedbottom.cjs'], { env: { PORT }, judge: clean })
  } finally {
    server.kill()
  }
}

const t0 = Date.now()
const built = want.includes('audits') && !want.includes('build') ? ['build', ...want] : want
const results = await Promise.all(built.filter((w) => PARTS[w]).map(async (w) => [w, await run(w, PARTS[w])]))
if (want.includes('audits') && results.find(([w]) => w === 'build')[1]) await audits()
console.log(`${failed ? 'FAILED' : 'All passed'} in ${((Date.now() - t0) / 1000).toFixed(0)}s`)
process.exit(failed ? 1 : 0)
