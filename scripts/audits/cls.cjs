// Layout-shift harness (fix-layout-shift). Every route at 390 (iPhone emulation, CPU x4) and 1280, cold cache, DevTools
// Slow 4G on the app's own files and a 700ms delay on each recorded league response (HAR replay). Records each
// layout-shift entry with what moved, CLS (largest session window, no recent input) on load, then a flow phase: every
// tab in the page's tab strip, a player sheet, a team sheet, the first expandable row, the first "show more".
// Env: PORT (3040: npm run dev; 3041: npm run preview, a production build) LABEL W=390,1280 ONLY=dash,players FLOWS=0 SHOTS=1
// JOBS=2 (pages at once: half the cores by default, since each phone page runs its CPU throttled)
const { chromium, devices, HAR, identity, out, base } = require('./har.cjs')
const { install, settle: still, pool } = require('./settle.cjs')
const fs = require('fs')
const LABEL = process.env.LABEL || 'before'
const OUT = out(`cls/${LABEL}`)
fs.mkdirSync(OUT, { recursive: true })
const WIDTHS = (process.env.W || '390,1280').split(',').map(Number)
const ROUTES = ['dash', 'slate', 'trades', 'me', 'waivers', 'startsit', 'teams', 'teams/1', 'playoffs', 'players', 'monke', 'model', 'gm']
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const FLOWS = process.env.FLOWS !== '0'
const DATA_DELAY = 700

const observer = () => {
  const sel = (n) => {
    if (!n || n.nodeType !== 1) return n ? '#text' : '?'
    const one = (e) => {
      let s = e.tagName.toLowerCase()
      if (e.id) s += '#' + e.id
      const c = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean).slice(0, 3) : []
      if (c.length) s += '.' + c.join('.')
      const role = e.getAttribute('role')
      if (role) s += `[role=${role}]`
      const lab = e.getAttribute('aria-label')
      if (lab) s += `[aria-label=${lab.slice(0, 24)}]`
      return s
    }
    const parts = [one(n)]
    let p = n.parentElement
    for (let i = 0; i < 2 && p; i++, p = p.parentElement) parts.unshift(one(p))
    return parts.join(' > ')
  }
  window.__shifts = []
  window.__phase = 'load'
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      window.__shifts.push({
        t: Math.round(e.startTime),
        value: e.value,
        afterInput: e.hadRecentInput,
        phase: window.__phase,
        sources: e.sources.map((s) => ({
          node: sel(s.node),
          interactive: !!(s.node && s.node.nodeType === 1 ? s.node : s.node?.parentElement)?.closest?.('a, button, input, select, textarea, [role=button], [role=tab]'),
          from: [Math.round(s.previousRect.x), Math.round(s.previousRect.y), Math.round(s.previousRect.width), Math.round(s.previousRect.height)],
          to: [Math.round(s.currentRect.x), Math.round(s.currentRect.y), Math.round(s.currentRect.width), Math.round(s.currentRect.height)],
        })),
      })
    }
  }).observe({ type: 'layout-shift', buffered: true })
}

// Chrome's CLS: the largest session window of no-input shifts, gaps < 1s, window <= 5s.
const cls = (shifts) => {
  let best = 0, cur = 0, start = -1, last = -1
  for (const s of shifts.filter((x) => !x.afterInput)) {
    if (start < 0 || s.t - last >= 1000 || s.t - start >= 5000) { cur = 0; start = s.t }
    cur += s.value
    last = s.t
    best = Math.max(best, cur)
  }
  return best
}

const context = async (browser, width) => {
  const phone = width < 768
  const opts = phone
    ? { ...devices['iPhone 13'], viewport: { width, height: 844 }, screen: { width, height: 844 }, deviceScaleFactor: 3 }
    : { viewport: { width, height: 900 } }
  const ctx = await browser.newContext({ ...opts, colorScheme: 'light' })
  await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort())
  await ctx.routeFromHAR(HAR, { url: /^https:\/\/(?!localhost)/, notFound: 'fallback' })
  await ctx.route(/^https:\/\/(?!localhost)/, async (r) => {
    await new Promise((res) => setTimeout(res, DATA_DELAY))
    await r.fallback()
  })
  await ctx.addInitScript((id) => {
    localStorage.setItem('ff:prefs', JSON.stringify({ onboarded: true, provider: 'sleeper', username: id.username, leagueId: id.leagueId, scheme: 'light' }))
    localStorage.setItem('ff:tour:v1', '1')
    for (const ss of ['2025', '2026']) for (let w = 1; w <= 18; w++) localStorage.setItem(`ff:reveal:${id.leagueId}:${ss}:${w}`, '1')
  }, identity())
  await ctx.addInitScript(observer)
  await install(ctx)
  return { ctx, phone }
}

const throttle = async (page, phone) => {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 562.5 * 0.9, downloadThroughput: (1.6e6 * 0.9) / 8, uploadThroughput: (750e3 * 0.9) / 8 })
  if (phone) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  return cdp
}

const phase = (p, name) => p.evaluate((n) => (window.__phase = n), name)
// Half a second of stillness with nothing left to do: long enough that a shift still to come would have started.
const settle = async (p, max = 2500) => {
  await p.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
  await still(p, { max, quiet: 500 })
}
const closeTop = async (p) => {
  await p.keyboard.press('Escape').catch(() => {})
  await still(p, { max: 900 })
}

// Trusted clicks (CDP input), so shifts within 500ms carry hadRecentInput as they would for a person.
const mark = (p, fn, arg) => p.evaluate(([src, arg]) => {
  document.querySelectorAll('[data-bi]').forEach((e) => e.removeAttribute('data-bi'))
  const el = new Function('arg', src)(arg)
  if (!el) return null
  el.setAttribute('data-bi', '1')
  el.scrollIntoView({ block: 'center' })
  return (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)
}, [fn, arg])
const hit = async (p) => {
  await p.waitForTimeout(400)
  await p.locator('[data-bi]').first().click({ force: true, timeout: 5000 })
}
const flows = async (p, route) => {
  const nTabs = await p.evaluate(() => document.querySelector('main [role=tablist]')?.querySelectorAll('[role=tab]').length || 0)
  for (let i = 0; i < nTabs; i++) {
    const name = await mark(p, "return document.querySelector('main [role=tablist]')?.querySelectorAll('[role=tab]')[arg]", i)
    if (!name) continue
    await p.evaluate(() => window.scrollTo(0, 0))
    await phase(p, `tab:${name.slice(0, 16)}`)
    await hit(p)
    await settle(p, 2000)
  }
  if (nTabs) {
    await mark(p, "return document.querySelector('main [role=tablist]')?.querySelectorAll('[role=tab]')[0]")
    await hit(p)
    await settle(p, 1000)
  }
  for (const [label, src, idx] of [['player-sheet', "return document.querySelectorAll('main .ff-pn-name')[arg]", 2], ['team-sheet', "return document.querySelectorAll('main .ff-tn')[arg]", 1]]) {
    let name = await mark(p, src, idx)
    if (!name) name = await mark(p, src, 0)
    if (!name) continue
    await phase(p, label)
    await hit(p)
    await settle(p, 3000)
    await closeTop(p)
  }
  const expSrc = "return [...document.querySelectorAll('main button[aria-expanded=\"false\"]')].find((x) => x.offsetParent && !x.closest('[role=tablist]') && !x.hasAttribute('data-menu-toggle'))"
  const exp = await mark(p, expSrc)
  if (exp) {
    await phase(p, `expand:${exp}`)
    await hit(p)
    await settle(p, 2000)
  }
  const moreSrc = "return [...document.querySelectorAll('main button')].find((x) => x.offsetParent && /^(Show|Load) (more|all)|^More\\b|^Show \\d+ more/i.test((x.textContent || '').trim()))"
  const more = await mark(p, moreSrc)
  if (more) {
    await phase(p, `more:${more}`)
    await hit(p)
    await settle(p, 2000)
  }
}

;(async () => {
  const b = await chromium.launch()
  const results = []
  const pages = WIDTHS.flatMap((width) => ROUTES.filter((r) => !ONLY || ONLY.includes(r)).map((route) => ({ width, route })))
  await pool(pages, () => async (page, log) => {
    if (!page) return
    const { width, route } = page
    const { ctx, phone } = await context(b, width)
    const p = await ctx.newPage()
    await throttle(p, phone)
    const t0 = Date.now()
    let err = null
    try {
      await p.goto(`${base()}/?asgm=mock#${route}`, { waitUntil: 'load', timeout: 240000 })
      await p.waitForSelector('main h1, main section, main [role=table], main table', { timeout: 240000 })
      await settle(p, 3000)
    } catch (e) {
      err = String(e).slice(0, 120)
    }
    const loadMs = Date.now() - t0
    const loadShifts = await p.evaluate(() => window.__shifts.filter((s) => s.phase === 'load')).catch(() => [])
    if (process.env.SHOTS !== '0') await p.screenshot({ path: `${OUT}/${route.replace('/', '-')}-${width}.png` }).catch(() => {})
    let flowShifts = []
    if (FLOWS && !err) {
      try {
        await flows(p, route)
      } catch (e) {
        err = 'flow: ' + String(e).slice(0, 120)
      }
      flowShifts = await p.evaluate(() => window.__shifts.filter((s) => s.phase !== 'load')).catch(() => [])
    }
    const r = { route, width, loadMs, err, cls: +cls(loadShifts).toFixed(4), n: loadShifts.length, interactive: loadShifts.filter((s) => s.sources.some((x) => x.interactive)).length, loadShifts, flowShifts }
    results[pages.indexOf(page)] = r
    const fl = {}
    for (const s of flowShifts) if (!s.afterInput) fl[s.phase] = (fl[s.phase] || 0) + s.value
    log(`${route.padEnd(9)} ${width}  CLS ${r.cls.toFixed(4)}  shifts ${r.n} (interactive ${r.interactive})  ${Math.round(loadMs / 1000)}s ${err || ''}  flow(no-input): ${Object.entries(fl).map(([k, v]) => `${k}=${v.toFixed(3)}`).join(' ') || '-'}`)
    fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results.filter(Boolean), null, 1))
    await ctx.close()
  }, Number(process.env.JOBS) || Math.max(1, require('os').cpus().length >> 1))
  await b.close()
})()
