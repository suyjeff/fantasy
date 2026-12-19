// Service-worker audit (public/sw.js, lib/sw.ts), on production builds served statically. The app opens with ?sw=1 so
// the worker registers under ?asgm=mock (every other audit runs without it).
//
//   offline  a first visit, then the network gone: the page must open from cache and draw the league from IndexedDB,
//            and a view not yet opened must still load.
//   deploy   a tab open on build A across a deploy of build B (A's files gone, as a gh-pages deploy leaves them): the
//            tab must still open every view whose chunk B replaced (kept out of the tab until then), then see
//            "New version", and Reload must land on B.
//   data     a tab open on A across a redeploy of A with only a data snapshot added under /data/: no notice.
//   takeover (only when asked for) two tabs open on A across a deploy of B; Reload in one hands both to B's worker,
//            and the other, still running A's code, must still open every view from A's cache; A's caches are then
//            kept (its shell dropped) and, KEEP_DAYS on, dropped.
//
// Env: PORT or FF_URL for the server; MODE=offline,deploy,data (default; add takeover for it). For deploy and data: SITE, the directory
// that server serves (its contents are replaced), and A and B, two builds' out/ directories: a build, a one-line
// change to a view, another build (the same commit will do: the version is a digest of the code, not the build id).
// A may be a build from before the move to Vite (its code under /_next/static), to test a deploy that replaces one.
// W (default 390).
const fs = require('fs')
const path = require('path')
const { launch, context, base } = require('./har.cjs')

const W = Number(process.env.W || 390)
const MODE = process.env.MODE || 'offline,deploy,data'
const versionIn = (dir) => fs.readFileSync(path.join(dir, 'index.html'), 'utf8').match(/<meta name="ff-version" content="([^"]+)"/)[1]
const pageVersion = (p) => p.evaluate(() => document.querySelector('meta[name="ff-version"]')?.content)
const swap = (dir, extra, held) => {
  const { SITE } = process.env
  for (const f of fs.readdirSync(SITE)) fs.rmSync(path.join(SITE, f), { recursive: true, force: true })
  fs.cpSync(dir, SITE, { recursive: true })
  for (const [f, text] of Object.entries(extra ?? {})) {
    fs.mkdirSync(path.dirname(path.join(SITE, f)), { recursive: true })
    fs.writeFileSync(path.join(SITE, f), text)
  }
  if (held) holdImports(SITE)
}

/** A build's chunks, as URLs: Vite's (/assets) and, for a build from before the move to Vite, Next's. */
const chunks = (dir) => {
  const ls = (sub) => (fs.existsSync(path.join(dir, sub)) ? fs.readdirSync(path.join(dir, sub)).filter((f) => f.endsWith('.js')).map((f) => `/${sub}/${f}`) : [])
  return new Set([...ls('assets'), ...ls('_next/static/chunks')])
}

// Holding a chunk back until the deploy (deploy, below): Next loaded chunks with script tags, which the init script
// redirects; Vite loads them with import(), which no page script can catch, so the served copy of A's code asks
// window.__ffImport for each import's address. Only the copy the test serves is changed, and only in that.
const HELD = '/assets/held-by-audit.js'
const holdImports = (site) => {
  const dir = path.join(site, 'assets')
  if (!fs.existsSync(dir)) return
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const file = path.join(dir, f)
    const js = fs.readFileSync(file, 'utf8')
    const held = js.replace(/import\(`(\.\/[^`]+\.js)`\)/g, (_, u) => `import(globalThis.__ffImport?.(\`${u}\`,import.meta.url)??\`${u}\`)`)
    if (held !== js) fs.writeFileSync(file, held)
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

/**
 * A tab (or `tabs` tabs) open on A, served by A's worker, with every chunk of A's that B replaced kept out of it (as if
 * it had not got to them) until `release`: B is deployed over A and the tabs may load them again.
 */
const openOnA = async (b, name, tabs = 1) => {
  const { SITE, A, B } = process.env
  if (!SITE || !A || !B) throw new Error(`${name}: set SITE, A and B (see the header).`)
  if (versionIn(A) === versionIn(B)) throw new Error(`${name}: A and B are the same version`)
  const inB = chunks(B)
  // A's chunks that B replaced, but not the page's entry chunks: what an open tab would load later.
  const html = fs.readFileSync(path.join(A, 'index.html'), 'utf8')
  const entry = new Set([...html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="([^"]+)"/g)].map(([, u]) => u))
  const gone = [...chunks(A)].filter((u) => !inB.has(u) && !entry.has(u))
  swap(A, null, true)
  const ctx = await context(b, { width: W })
  // Until the deploy those chunks' scripts, preloads and imports fail.
  await ctx.addInitScript(({ gone, held }) => {
    window.__ffHold = true
    // A Vite build's chunks name each other by keys its page's import map turns into the files' names.
    let map = null
    const real = (u) => {
      const path = new URL(u, location.href).pathname
      map ??= JSON.parse(document.querySelector('script[type="importmap"]')?.textContent || '{}').imports ?? {}
      return map[path] ?? path
    }
    const isGone = (u) => window.__ffHold && gone.includes(real(u))
    window.__ffImport = (u, base) => (isGone(new URL(u, base).href) ? held : u)
    const append = Node.prototype.appendChild
    Node.prototype.appendChild = function (n) {
      if (n && n.tagName === 'SCRIPT' && isGone(n.src)) n.src = held
      if (n && n.tagName === 'LINK' && n.rel === 'modulepreload' && isGone(n.href)) n.href = held
      return append.call(this, n)
    }
  }, { gone, held: HELD })
  const pages = []
  for (let i = 0; i < tabs; i++) {
    const p = await ctx.newPage()
    await p.goto(`${base()}/?asgm=mock&sw=1#dash`, { waitUntil: 'domcontentloaded' })
    await drawn(p)
    await controlled(p)
    pages.push(p)
  }
  await pages[0].waitForFunction(async (gone) => {
    for (const g of gone) if (!(await caches.match(g))) return false
    return true
  }, gone, { timeout: 90000, polling: 500 })
  const release = async () => {
    swap(B)
    for (const p of pages) await p.evaluate(() => (window.__ffHold = false))
  }
  return { ctx, pages, gone, release }
}

/** The views whose code fails to load in `p`, opening each in turn. */
const failingViews = async (p) => {
  const rows = []
  for (const v of VIEWS) {
    await p.evaluate((v) => (location.hash = `#${v}`), v)
    await p.waitForTimeout(1500)
    if (await failed(p)) rows.push(v)
  }
  return rows
}

/** The notice's Reload in `p`: whether it was offered, and whether the page then runs B. */
const reloadOntoB = async (p) => {
  await p.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update())
  const note = await p.waitForSelector('text=New version', { timeout: 60000 }).then(() => true, () => false)
  let landed = false
  if (note) {
    await p.getByRole('button', { name: 'Reload' }).click()
    // The page reloads once B's worker takes over, or after lib/sw.ts's TAKEOVER_MS if it has not by then (which can
    // cut a slow first reload short with a second): wait out either until the page drawn is B's.
    const b = versionIn(process.env.B)
    for (const end = Date.now() + 30000; !landed && Date.now() < end; await p.waitForTimeout(250)) {
      landed = await p.evaluate((b) => document.querySelector('meta[name="ff-version"]')?.content === b && !!document.querySelector('main h1'), b).catch(() => false)
    }
  }
  return { note, landed }
}

const deploy = async (b) => {
  const { ctx, pages: [p], gone, release } = await openOnA(b, 'deploy')
  await release()
  const rows = await failingViews(p)
  const { note, landed } = await reloadOntoB(p)
  console.log(`deploy   ${W}  ${gone.length} replaced chunks · views that failed after the deploy: ${rows.join(', ') || 'none'} · notice ${note ? 'shown' : 'NOT shown'} · Reload ${landed ? 'landed on B' : 'did NOT land on B'}`)
  await ctx.close()
  return !rows.length && note && landed
}

/** The service worker's caches, and its note of replaced versions. */
const cacheState = (p) =>
  p.evaluate(async () => {
    const meta = await (await caches.open('ff-sw-meta')).match('/retired')
    return { names: (await caches.keys()).filter((n) => n.startsWith('ff-')).sort(), retired: meta ? await meta.json() : {} }
  })

const takeover = async (b) => {
  const [a, bv] = [versionIn(process.env.A), versionIn(process.env.B)]
  const { ctx, pages: [p1, p2], gone, release } = await openOnA(b, 'takeover', 2)
  await release()
  // One tab takes B; B's worker now serves the other, which still runs A's code.
  const { note, landed } = await reloadOntoB(p1)
  const served = await p2.evaluate(
    () =>
      new Promise((resolve) => {
        const ch = new MessageChannel()
        ch.port1.onmessage = (e) => resolve(e.data?.version ?? null)
        navigator.serviceWorker.controller?.postMessage({ type: 'version' }, [ch.port2])
        setTimeout(() => resolve(null), 3000)
      }),
  )
  const rows = await failingViews(p2)
  const after = await cacheState(p1)
  // A's code is kept for its tabs (its shell is not: nothing opens A again), and noted as replaced.
  const kept = after.names.includes(`ff-static-${a}`) && !after.names.includes(`ff-shell-${a}`) && !!after.retired[a]
  // KEEP_DAYS on: backdate A's replacement and let B tidy on idle, as it does on every visit.
  await p1.evaluate(async (a) => {
    const meta = await caches.open('ff-sw-meta')
    const retired = await (await meta.match('/retired')).json()
    retired[a] = Date.now() - 8 * 864e5
    await meta.put('/retired', new Response(JSON.stringify(retired), { headers: { 'content-type': 'application/json' } }))
    navigator.serviceWorker.controller.postMessage({ type: 'idle' })
  }, a)
  await p1.waitForTimeout(3000)
  const later = await cacheState(p1)
  const dropped = !later.names.some((n) => n.endsWith(`-${a}`)) && !later.retired[a]
  const own = later.names.includes(`ff-shell-${bv}`) && later.names.includes(`ff-static-${bv}`)
  console.log(
    `takeover ${W}  ${gone.length} replaced chunks · Reload in one tab ${landed ? 'landed on B' : `did NOT land on B (notice ${note ? 'shown' : 'NOT shown'})`} · the other tab served by ${served === bv ? 'B' : served === a ? 'A' : served} · its views that failed: ${rows.join(', ') || 'none'} · A's caches ${kept ? 'kept' : `NOT as expected (${after.names.join(' ')})`}, then ${dropped && own ? 'dropped after KEEP_DAYS' : `NOT dropped (${later.names.join(' ')})`}`,
  )
  await ctx.close()
  return note && landed && served === bv && !rows.length && kept && dropped && own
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
  if (MODE.includes('takeover')) ok = (await takeover(b)) && ok
  await b.close()
  process.exit(ok ? 0 : 1)
})()
