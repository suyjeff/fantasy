// Lists every visible element whose computed position is fixed and whose bottom is at the viewport's foot (>= innerHeight - 1),
// on the dashboard, players, trades, the GM page, and with a player sheet open; at 390 and 420, with and without ?rd=420:912:3:compact.
const { launch, context, out, base } = require('./har.cjs')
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
;(async () => {
  const b = await launch()
  const rows = []
  for (const width of [390, 420]) for (const rd of [false, true]) {
    const ctx = await context(b, { width, height: width === 420 ? 786 : 700 })
    const p = await ctx.newPage()
    const q = `?asgm=mock${rd ? '&rd=420:912:3:compact' : ''}`
    for (const hash of ['dash', 'players', 'trades', 'startsit', 'gm', 'players+sheet', 'dash+drawer']) {
      const [h, extra] = hash.split('+')
      await p.goto(`${base()}/${q}&n=${rows.length}#${h}`, { waitUntil: 'domcontentloaded' })
      await p.waitForSelector('main h1, main [role="table"], main table, main section', { timeout: 240000 })
      await p.waitForTimeout(1800)
      if (extra === 'sheet') {
        await p.evaluate(() => window.scrollTo(0, 1200))
        await p.waitForTimeout(300)
        await p.locator('main .ff-pn-name').nth(8).evaluate((e) => e.click())
        await p.waitForTimeout(1500)
      }
      if (extra === 'drawer') {
        await p.click('button[aria-label="Open menu"]')
        await p.waitForTimeout(1200)
      }
      const hits = await scan(p)
      rows.push(`${width}${rd ? ' rd' : '   '} ${hash.padEnd(14)} ${hits.length ? hits.join(' | ') : 'none'}`)
      if (extra) await p.screenshot({ path: `${OUT}/fixed-${width}${rd ? '-rd' : ''}-${h}-${extra}.png` })
    }
    await ctx.close()
  }
  console.log(rows.join('\n'))
  await b.close()
})()
