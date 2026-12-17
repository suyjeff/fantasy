// Shared Playwright setup for the audits: replays recorded league data from a HAR so runs are deterministic and
// offline, and seeds the app's prefs so it opens straight into that league.
//
// Local inputs (never committed; this repo is public):
//   .audit/league.har   a HAR of the Sleeper API responses for one league (or set FF_HAR; .har or .har.gz)
//   .audit/league.json  {"username": "...", "leagueId": "..."} for that league, read from beside the HAR (or set
//                       FF_USERNAME, FF_LEAGUE)
// Without .audit/league.har (CI), the audits replay the anonymized fixture in scripts/audits/fixture, made from it by
// anonymize-har.cjs.
// Record a HAR by loading the app in Chromium with DevTools' "Save all as HAR", or Playwright's recordHar.
// Env: PORT (default 3040) or FF_URL for the app, OUT for artifacts (default .audit/out/<audit>), PLAYWRIGHT for a
// Playwright install outside node_modules.
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const AUDIT = path.join(ROOT, '.audit')

const playwright = () => {
  for (const p of [process.env.PLAYWRIGHT, 'playwright', '/opt/node-tools/node_modules/playwright'].filter(Boolean)) {
    try {
      return require(p)
    } catch {}
  }
  throw new Error('Playwright not found: npm i -D playwright, or set PLAYWRIGHT to its path.')
}
const { chromium, devices } = playwright()

const FIXTURE = path.join(__dirname, 'fixture', 'league.har.gz')
const SOURCE = path.resolve(process.env.FF_HAR || (fs.existsSync(path.join(AUDIT, 'league.har')) ? path.join(AUDIT, 'league.har') : FIXTURE))
// Playwright replays a plain .har: a .har.gz is unpacked once into the temp directory, keyed by its size and time.
const playable = (src) => {
  if (!src.endsWith('.gz') || !fs.existsSync(src)) return src
  const st = fs.statSync(src)
  const dst = path.join(require('os').tmpdir(), `ff-audit-${st.size}-${Math.round(st.mtimeMs)}.har`)
  if (!fs.existsSync(dst)) {
    fs.writeFileSync(`${dst}.part`, require('zlib').gunzipSync(fs.readFileSync(src)))
    fs.renameSync(`${dst}.part`, dst)
  }
  return dst
}
const HAR = playable(SOURCE)
const identity = () => {
  let file = {}
  try {
    file = JSON.parse(fs.readFileSync(path.join(path.dirname(SOURCE), 'league.json'), 'utf8'))
  } catch {}
  const id = { username: process.env.FF_USERNAME || file.username, leagueId: process.env.FF_LEAGUE || file.leagueId }
  if (!id.username || !id.leagueId) throw new Error(`Set FF_USERNAME and FF_LEAGUE, or write league.json beside ${SOURCE}.`)
  return id
}
const base = () => process.env.FF_URL || `http://localhost:${process.env.PORT || 3040}`
const out = (name) => {
  const dir = process.env.OUT || path.join(AUDIT, 'out', name)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

const launch = () => chromium.launch()
// Phones: iPhone Safari emulation (UA, touch, DPR 3) at the given width. Wide: a plain desktop context.
const context = async (browser, { width, height, scheme = 'light', reduce = false, standalone = false } = {}) => {
  if (!fs.existsSync(HAR)) throw new Error(`No HAR at ${HAR}: see scripts/audits/har.cjs.`)
  const phone = width < 768
  const ip = devices['iPhone 13']
  const opts = phone
    ? { ...ip, viewport: { width, height: height ?? 700 }, screen: { width, height: height ?? 844 }, deviceScaleFactor: 3 }
    : { viewport: { width, height: height ?? 900 } }
  const ctx = await browser.newContext({ ...opts, colorScheme: scheme, reducedMotion: reduce ? 'reduce' : 'no-preference' })
  await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort())
  await ctx.routeFromHAR(HAR, { url: /^https:\/\/(?!localhost)/, notFound: 'fallback' })
  await ctx.addInitScript(({ scheme, standalone, id }) => {
    localStorage.setItem('ff:prefs', JSON.stringify({ onboarded: true, provider: 'sleeper', username: id.username, leagueId: id.leagueId, scheme }))
    localStorage.setItem('ff:tour:v1', '1')
    for (const ss of ['2025', '2026']) for (let w = 1; w <= 18; w++) localStorage.setItem(`ff:reveal:${id.leagueId}:${ss}:${w}`, '1')
    if (standalone) Object.defineProperty(navigator, 'standalone', { get: () => true })
    document.addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style')
      st.textContent = 'nextjs-portal { display: none !important; }'
      document.head.appendChild(st)
    })
  }, { scheme, standalone, id: identity() })
  return ctx
}
const ready = async (page, hash = 'players') => {
  await page.goto(`${base()}/?asgm=mock#${hash}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('main h1, main [role="table"], main table', { timeout: 240000 })
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await page.waitForTimeout(1200)
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const sheetBox = (page) => page.evaluate(() => {
  const d = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].pop()
  if (!d) return null
  const r = d.getBoundingClientRect()
  const cs = getComputedStyle(d)
  return { l: r.left, r: innerWidth - r.right, b: innerHeight - r.bottom, top: r.top, w: r.width, h: r.height, clip: cs.clipPath.slice(0, 60), pb: cs.paddingBottom, label: d.getAttribute('aria-label') || d.getAttribute('aria-labelledby') }
})
module.exports = { chromium, devices, HAR, identity, base, out, launch, context, ready, overflow, sheetBox }
