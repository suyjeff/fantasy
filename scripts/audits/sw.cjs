// Service-worker audit (public/sw.js, lib/sw.ts), on production builds served statically. The app opens with ?sw=1 so
// the worker registers under ?asgm=mock (every other audit runs without it).
//
//   offline  a first visit, then the network gone: the page must open from cache and draw the league from IndexedDB,
//            and a view not yet opened must still load.
//   deploy   a tab open on build A across a deploy of build B (A's files gone, as a gh-pages deploy leaves them): the
//            tab must still open every view whose chunk B replaced (kept out of the tab until then), then see
//            "New version", and Reload must land on B.
//   data     a tab open on A across a redeploy of A with only a data snapshot added under /data/: no notice.
//
// Env: PORT or FF_URL for the server; MODE=offline,deploy,data (default all). For deploy and data: SITE, the directory
// that server serves (its contents are replaced), and A and B, two builds' out/ directories: a build, a one-line
// change to a view, another build (the same commit will do: the version is a digest of the code, not the build id).
// W (default 390).
const fs = require('fs')
const path = require('path')
const { launch, context, base } = require('./har.cjs')

const W = Number(process.env.W || 390)
const MODE = process.env.MODE || 'offline,deploy,data'
const versionIn = (dir) => fs.readFileSync(path.join(dir, 'index.html'), 'utf8').match(/<meta name="ff-version" content="([^"]+)"/)[1]
const pageVersion = (p) => p.evaluate(() => document.querySelector('meta[name="ff-version"]')?.content)
const swap = (dir, extra) => {
  const { SITE } = process.env
  for (const f of fs.readdirSync(SITE)) fs.rmSync(path.join(SITE, f), { recursive: true, force: true })
  fs.cpSync(dir, SITE, { recursive: true })
  for (const [f, text] of Object.entries(extra ?? {})) {
    fs.mkdirSync(path.dirname(path.join(SITE, f)), { recursive: true })
    fs.writeFileSync(path.join(SITE, f), text)
  }
}

const VIEWS = ['dash', 'slate', 'trades', 'me', 'waivers', 'startsit', 'teams', 'playoffs', 'players', 'model']

const drawn = (p) => p.waitForSelector('main h1', { timeout: 120000 })
const failed = (p) => p.evaluate(() => [...document.querySelectorAll('[role=alert]')].some((e) => /Couldn.t load/.test(e.textContent)))
const controlled = (p) => p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 90000 })

const offline = async (b) => {
  // A build of its own when given one; otherwise whatever the server serves.
  if (process.env.SITE && process.env.A) swap(process.env.A)
  const ctx = await context(b, { width: W })
  const p = await ctx.newPage()
  await p.goto(`${base()}/?asgm=mock&sw=1#dash`, { waitUntil: 'domcontentloaded' })
  await drawn(p)
  await controlled(p)
  // The rest of the code is cached once the page is idle.
  await p.waitForTimeout(6000)
  await ctx.unrouteAll({ behavior: 'ignoreErrors' })
  await ctx.route(/^https?:\/\//, (r) => r.abort('internetdisconnected'))
  await ctx.setOffline(true)
  const t0 = Date.now()
  await p.reload({ waitUntil: 'domcontentloaded' })
  const ok = await drawn(p).then(() => true, () => false)
  const ms = Date.now() - t0
  await p.evaluate(() => (location.hash = '#trades'))
  await p.waitForTimeout(2500)
  const view = await p.evaluate(() => document.querySelector('main h1')?.textContent)
  const bad = await failed(p)
  console.log(`offline  ${W}  opened ${ok ? `in ${ms}ms` : 'NOT'} · a view not opened before: ${view} ${bad ? 'FAILED' : 'ok'}`)
  await ctx.close()
  return ok && !bad && view === 'Trades'
}

const deploy = async (b) => {
  const { SITE, A, B } = process.env
  if (!SITE || !A || !B) throw new Error('deploy: set SITE, A and B (see the header).')
  if (versionIn(A) === versionIn(B)) throw new Error('deploy: A and B are the same version')
  const files = (dir) => new Set(fs.readdirSync(path.join(dir, '_next/static/chunks')))
  const inB = files(B)
  // A's chunks that B replaced, but not the page's entry chunks: what an open tab would load later.
  const html = fs.readFileSync(path.join(A, 'index.html'), 'utf8')
  const gone = [...files(A)].filter((f) => f.endsWith('.js') && !inB.has(f) && !html.includes(f)).map((f) => `/_next/static/chunks/${f}`)
  swap(A)
  const ctx = await context(b, { width: W })
  // Until the deploy the tab never loads those chunks (as if it had not got to them): their scripts fail.
  await ctx.addInitScript((gone) => {
    window.__ffHold = true
    const append = Node.prototype.appendChild
    Node.prototype.appendChild = function (n) {
      if (window.__ffHold && n && n.tagName === 'SCRIPT' && gone.some((g) => String(n.src).endsWith(g))) n.src = '/_next/static/held-by-audit.js'
      return append.call(this, n)
    }
  }, gone)
  const p = await ctx.newPage()
  await p.goto(`${base()}/?asgm=mock&sw=1#dash`, { waitUntil: 'domcontentloaded' })
  await drawn(p)
  await controlled(p)
  await p.waitForFunction(async (gone) => {
    for (const g of gone) if (!(await caches.match(g))) return false
    return true
  }, gone, { timeout: 90000, polling: 500 })
  swap(B)
  await p.evaluate(() => (window.__ffHold = false))
  const rows = []
  for (const v of VIEWS) {
    await p.evaluate((v) => (location.hash = `#${v}`), v)
    await p.waitForTimeout(1500)
    if (await failed(p)) rows.push(v)
  }
  await p.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update())
  const note = await p.waitForSelector('text=New version', { timeout: 60000 }).then(() => true, () => false)
  let landed = false
  if (note) {
    await Promise.all([p.waitForNavigation({ timeout: 30000 }), p.getByRole('button', { name: 'Reload' }).click()])
    await drawn(p)
    landed = (await pageVersion(p)) === versionIn(B)
  }
  console.log(`deploy   ${W}  ${gone.length} replaced chunks · views that failed after the deploy: ${rows.join(', ') || 'none'} · notice ${note ? 'shown' : 'NOT shown'} · Reload ${landed ? 'landed on B' : 'did NOT land on B'}`)
  await ctx.close()
  return !rows.length && note && landed
}

const dataOnly = async (b) => {
  const { SITE, A } = process.env
  if (!SITE || !A) throw new Error('data: set SITE and A (see the header).')
  swap(A)
  const ctx = await context(b, { width: W })
  const p = await ctx.newPage()
  await p.goto(`${base()}/?asgm=mock&sw=1#dash`, { waitUntil: 'domcontentloaded' })
  await drawn(p)
  await controlled(p)
  swap(A, { 'data/manifest.json': JSON.stringify({ at: Date.now() }) })
  await p.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update())
  await p.waitForTimeout(5000)
  const note = !!(await p.$('text=New version'))
  const waiting = await p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting)
  console.log(`data     ${W}  a data-only redeploy: notice ${note ? 'SHOWN' : 'none'} · new worker ${waiting ? 'WAITING' : 'none'}`)
  await ctx.close()
  return !note && !waiting
}

;(async () => {
  const b = await launch()
  let ok = true
  if (MODE.includes('offline')) ok = (await offline(b)) && ok
  if (MODE.includes('deploy')) ok = (await deploy(b)) && ok
  if (MODE.includes('data')) ok = (await dataOnly(b)) && ok
  await b.close()
  process.exit(ok ? 0 : 1)
})()
