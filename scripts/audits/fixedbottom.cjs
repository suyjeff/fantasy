// Lists every visible element whose computed position is fixed and whose bottom is at the viewport's foot (>= innerHeight - 1),
// on the dashboard, players, trades, the GM page, and with a player sheet open; at 390 and 420, with and without ?rd=420:912:3:compact:68.
const { launch, context, out, base } = require('./har.cjs')
const { install, settle, pool } = require('./settle.cjs')
const OUT = out('fixedbottom')
const scan = (p) => p.evaluate(() => {
  const out = []
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el)
    if (cs.position !== 'fixed') continue
    if (cs.display === 'none' || cs.visibility === 'hidden') continue
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) continue
    if (r.bottom >= innerHeight - 1) out.push(`${el.tagName.toLowerCase()}${el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : ''}.${String(el.className).split(' ').slice(0, 4).join('.')} bottom=${Math.round(r.bottom)}/${innerHeight}`)
  }
  return out
})
const HASHES = ['dash', 'players', 'trades', 'startsit', 'gm', 'players+sheet', 'dash+drawer']
;(async () => {
  const b = await launch()
  const screens = [390, 420].flatMap((width) => [false, true].map((rd) => ({ width, rd })))
  await pool(screens, () => async (screen, log) => {
    if (!screen) return
    const { width, rd } = screen
    const ctx = await context(b, { width, height: width === 420 ? 786 : 700 })
    await install(ctx)
    const p = await ctx.newPage()
    const q = `?asgm=mock${rd ? '&rd=420:912:3:compact:68' : ''}`
    for (const [n, hash] of HASHES.entries()) {
      const [h, extra] = hash.split('+')
      // The sections one after another in one page; the sheet and the drawer each from a load of their own.
      if (n && !extra) await p.evaluate((h) => { location.hash = h; window.scrollTo(0, 0) }, h)
      else {
        await p.goto(`${base()}/${q}&n=${n}#${h}`, { waitUntil: 'domcontentloaded' })
        await p.waitForSelector('main h1, main [role="table"], main table, main section', { timeout: 240000 })
      }
      await settle(p)
      if (extra === 'sheet') {
        await p.evaluate(() => window.scrollTo(0, 1200))
        await settle(p)
        await p.locator('main .ff-pn-name').nth(8).evaluate((e) => e.click())
        await settle(p)
      }
      if (extra === 'drawer') {
        await p.click('button[aria-label="Open menu"]')
        await settle(p)
      }
      const hits = await scan(p)
      log(`${width}${rd ? ' rd' : '   '} ${hash.padEnd(14)} ${hits.length ? hits.join(' | ') : 'none'}`)
      if (extra) await p.screenshot({ path: `${OUT}/fixed-${width}${rd ? '-rd' : ''}-${h}-${extra}.png` })
    }
    await ctx.close()
  })
  await b.close()
})()
