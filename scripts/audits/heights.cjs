// Control-height audit. Visits every section and each of its tabs at 320, 390, 430 and 1280, opens the key sheets and
// dialogs (player sheet, team sheet, trade builder, Settings and its tabs, Assistant GM, the widget menu, the command
// palette), reports every control clipped by its own frame (CLIP), groups the visible controls into rows (controls whose vertical centres sit within 4px of each other, or
// that share a top or bottom edge, under the lowest ancestor they share with another control) and reports every row whose heights differ by more than 1px.
//
// Units measured: button, a styled as a button (border or fill), [role=tab]'s tablist, [role=radio]'s radiogroup,
// [role=combobox], [role=switch], select, input (text-like), textarea.
// Exclusions (each is counted and listed with its reason at the end):
//   text-link   a or button with no border, no fill and no box-shadow that sits in a run of text (display inline, or
//               inline-block inside a text block): inline text links and name links (PlayerName, TeamName).
//   content-link a chromeless text button with no set height (no h-/min-h-/size- class), sized by its text: a player
//               name in a lineup, a team in the scoreboard, a card title. It reads as content, not as a control.
//   in-text     a control inside a p, li text run, h1-h6 or label text, e.g. an info mark (Footnote, InsightMark).
//   table-cell  anything inside td, th or [role=cell]/[role=gridcell]/[role=rowheader]/[role=columnheader]: a table's
//               row height belongs to the table, and a sortable header is a header, not a control row.
//   cover       a row-cover button (absolute inset-0) that makes a whole card or row tappable; it is the row, not a
//               control in it.
//   inset       a button set inside a field's own frame (the Assistant GM composer's send gem, a search box's clear
//               button): it is part of the field, not a control beside it.
//   native-tick input type checkbox, radio, range, color, file, hidden.
//   hidden      zero size, visibility hidden, opacity 0, aria-hidden or inert.
// Env: W=320,390 ONLY=dash,players,... STATES=routes,sheets SHOTS=1 (screenshot each offending row) DENSITY=comfortable
// PORT=3040 JOBS=4 (pages at once) DUMP=file.json (every excluded control, by reason).
const { launch, context, out, base } = require('./har.cjs')
const { install, settle, pool } = require('./settle.cjs')
const OUT = out('heights')
const WIDTHS = (process.env.W || '320,390,430,1280').split(',').map(Number)
const ROUTES = ['dash', 'slate', 'trades', 'me', 'waivers', 'startsit', 'teams', 'teams/1', 'playoffs', 'players', 'monke', 'model', 'gm']
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const STATES = (process.env.STATES || 'routes,sheets').split(',')
const SHOTS = !!process.env.SHOTS
const TAG = process.env.TAG || 'audit'

const still = (p) => p.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' })
const go = async (p, hash) => {
  // A task's first load forgets what the last task left behind (open trades, tabs picked), so the order tasks happen to
  // run in never changes what one of them sees.
  const fresh = p.stale ? '&fresh=1' : ''
  p.stale = false
  await p.goto(`${base()}/?asgm=mock&r=${Math.random()}${fresh}#${hash}`, { waitUntil: 'domcontentloaded' })
  await p.waitForSelector('main [data-page] > *, main h1, main section', { timeout: 240000 })
  await still(p)
  await settle(p)
}
/** To another section in the page that is already open: what a tap on the menu does, without a load. */
const visit = async (p, hash) => {
  await p.evaluate((h) => { location.hash = h; window.scrollTo(0, 0) }, hash)
  await settle(p)
}

// In the page: find the rows. `scope` is a selector for the root to measure (the top dialog or menu), or null for the page.
function measure(scopeSel) {
  const roots = scopeSel ? [...document.querySelectorAll(scopeSel)] : [document.body]
  const root = roots[roots.length - 1]
  if (!root) return { rows: [], excluded: {}, units: 0, note: `no ${scopeSel}` }
  const excluded = {}
  const ex = (why, el) => {
    excluded[why] = excluded[why] || []
    if (excluded[why].length < 400) excluded[why].push(label(el))
    return false
  }
  const label = (el) => {
    const t = (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || el.textContent || el.value || '').replace(/\s+/g, ' ').trim()
    return `${el.tagName.toLowerCase()}${el.getAttribute('role') ? `[${el.getAttribute('role')}]` : ''}"${t.slice(0, 28)}"`
  }
  const transparent = (c) => c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c)
  const chromed = (el) => {
    const cs = getComputedStyle(el)
    const border = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] !== 'none' && !transparent(cs[`border${s}Color`]))
    return border || !transparent(cs.backgroundColor) || (cs.boxShadow !== 'none' && !/inset/.test(cs.boxShadow) ? true : false) || cs.backgroundImage !== 'none'
  }
  const hidden = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) return true
    if (el.closest('[aria-hidden="true"], [inert]')) return true
    for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a)
      if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) === 0) return true
    }
    return false
  }
  const SEL = 'button, a[href], [role=tab], [role=radio], [role=combobox], [role=switch], [role=button], select, input, textarea'
  const units = new Set()
  for (const el of root.querySelectorAll(SEL)) {
    if (scopeSel === null && el.closest('[role=dialog][aria-modal=true]')) continue
    if (hidden(el)) { ex('hidden', el); continue }
    if (el.tagName === 'INPUT' && /^(checkbox|radio|range|color|file|hidden)$/.test(el.type)) { ex('native-tick', el); continue }
    if (el.closest('td, th, [role=cell], [role=gridcell], [role=rowheader], [role=columnheader]')) { ex('table-cell', el); continue }
    const cs = getComputedStyle(el)
    if (cs.position === 'absolute' && el.parentElement) {
      const r = el.getBoundingClientRect(), pr = el.parentElement.getBoundingClientRect()
      if (Math.abs(r.width - pr.width) < 2 && Math.abs(r.height - pr.height) < 2) { ex('cover', el); continue }
    }
    // A button set inside a field's own frame (the composer's send gem, a search box's clear button) is part of that
    // field, not a control beside it.
    if (el.matches('button, [role=button]')) {
      let inset = false
      for (let a = el.parentElement, n = 0; a && n < 4 && !inset; a = a.parentElement, n++) {
        const f = a.querySelector('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea')
        if (!f || f === el || f.contains(el) || !chromed(a)) continue
        // Only the field's own frame: it hugs the field (and the button in it), it is not a panel that holds one.
        const ar = a.getBoundingClientRect(), fr = f.getBoundingClientRect(), br = el.getBoundingClientRect()
        if (ar.height <= Math.max(fr.height, br.height) + 16 && ar.width <= fr.width + br.width + 48 && br.top >= ar.top - 1 && br.bottom <= ar.bottom + 1) inset = true
      }
      if (inset) { ex('inset', el); continue }
    }
    // A radio or tab counts as its group; a group of one-per-row radios (a vertical list) is not a row control.
    let unit = el
    if (el.matches('[role=radio]')) unit = el.closest('[role=radiogroup]') || el
    else if (el.matches('[role=tab]')) unit = el.closest('[role=tablist]') || el
    if (unit !== el) {
      const ur = unit.getBoundingClientRect(), r = el.getBoundingClientRect()
      if (ur.height > r.height * 1.6 + 4) unit = el // stacked or wrapped options: each option is its own control
    }
    // Controls sharing one frame (a stepper: ‹ picker ›, a button pair in a bordered strip) count as that frame, as a
    // Segmented does: the frame is the edge the eye reads.
    if (unit === el) {
      const r = el.getBoundingClientRect()
      for (let a = el.parentElement, n = 0; a && n < 3; a = a.parentElement, n++) {
        const ar = a.getBoundingClientRect()
        if (ar.height - r.height > 3 || ar.height < r.height) break
        // (or a bordered wrapper around one control, a field with a prefix: its border is the control's edge)
        if (chromed(a) && getComputedStyle(a).borderTopWidth !== '0px' && (a.querySelectorAll(SEL).length >= 2 || a.querySelectorAll(SEL).length === 1 || ar.width - r.width <= 3)) { unit = a; break }
      }
    }
    if (unit === el && el.matches('a, button, [role=button]') && (!el.getAttribute('role') || el.getAttribute('role') === 'button') && !chromed(el)) {
      const parentCs = el.parentElement ? getComputedStyle(el.parentElement) : null
      const inline = cs.display === 'inline' || (cs.display === 'inline-block' && parentCs && /block|inline/.test(parentCs.display) && !/flex|grid/.test(parentCs.display))
      if (inline) { ex('text-link', el); continue }
      // A chromeless text button sized by its own text (a name in a lineup, a team in the scoreboard) reads as
      // content, not as a control; one with a set height (a ghost button) or with only an icon still counts.
      const sized = /(^|\s)(max-md:|md:|sm:)?!?(h|size|min-h)-/.test(el.getAttribute('class') || '')
      const iconOnly = !(el.textContent || '').trim() && el.querySelector('svg, img')
      if (!sized && !iconOnly) { ex('content-link', el); continue }
    }
    if (el.closest('p, h1, h2, h3, h4, h5, h6, label') && !el.matches('input, textarea, select') && getComputedStyle(el).display.startsWith('inline') && !getComputedStyle(el).display.includes('flex')) { ex('in-text', el); continue }
    units.add(unit)
  }
  const list = [...units].filter((u) => ![...units].some((o) => o !== u && o.contains(u)))
  // Clipping: a control taller than the frame it sits in (a Segmented's option forced past the frame's content box), or
  // a control whose own content is cut off (scrollHeight past its box while it clips).
  const clips = []
  for (const u of list) {
    const ur = u.getBoundingClientRect(), ucs = getComputedStyle(u)
    const top = ur.top + parseFloat(ucs.borderTopWidth), bottom = ur.bottom - parseFloat(ucs.borderBottomWidth)
    const kids = u.matches(SEL) ? [] : [...u.querySelectorAll(SEL)].filter((k) => !hidden(k))
    // A Segmented's option that stops short of the frame leaves the picked fill floating in it.
    const fills = u.matches('[role=radiogroup].ff-scroll-x')
    for (const k of kids) {
      const kr = k.getBoundingClientRect()
      if (fills && bottom - top - kr.height > 1) { clips.push(`${label(k)}=${Math.round(kr.height * 10) / 10} short of ${label(u)} content ${Math.round((bottom - top) * 10) / 10}`); break }
      if (kr.bottom > bottom + 0.5 || kr.top < top - 0.5) { clips.push(`${label(k)}=${Math.round(kr.height * 10) / 10} in ${label(u)} content ${Math.round((bottom - top) * 10) / 10}`); break }
    }
    for (const k of [u, ...kids]) {
      const kcs = getComputedStyle(k)
      if (/hidden|clip|auto|scroll/.test(kcs.overflowY) && k.scrollHeight > k.clientHeight + 1) { clips.push(`${label(k)} content ${k.scrollHeight} > box ${k.clientHeight}`); break }
    }
  }
  const info = list.map((el) => {
    const r = el.getBoundingClientRect()
    return { el, top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height, cy: r.top + r.height / 2 }
  })
  const parent = info.map((_, i) => i)
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  const union = (a, b) => (parent[find(a)] = find(b))
  info.forEach((u, i) => {
    let a = u.el.parentElement
    while (a && a !== document.body && !info.some((o, j) => j !== i && a.contains(o.el))) a = a.parentElement
    if (!a) return
    info.forEach((o, j) => {
      if (j === i || !a.contains(o.el)) return
      // Side by side: centres within 4px, or a shared top or bottom edge (a row aligned to start or end, where the
      // centres of a short and a tall control drift apart).
      const sameRow = Math.abs(o.cy - u.cy) <= 4 || ((Math.abs(o.top - u.top) <= 1.5 || Math.abs(o.bottom - u.bottom) <= 1.5) && o.top < u.bottom && u.top < o.bottom)
      if (!sameRow) return
      if (o.left < u.right - 1 && u.left < o.right - 1) return // overlapping columns: stacked, not side by side
      union(i, j)
    })
  })
  const groups = {}
  info.forEach((u, i) => (groups[find(i)] = groups[find(i)] || []).push(u))
  const where = (el) => {
    const sec = el.closest('section, header, [role=dialog], [role=menu], nav, aside, footer, form')
    const h = sec && sec.querySelector('h1, h2, h3, .ff-label')
    return `${sec ? sec.tagName.toLowerCase() + (sec.getAttribute('aria-label') ? `[${sec.getAttribute('aria-label')}]` : '') : 'body'}${h ? ` "${(h.textContent || '').trim().slice(0, 30)}"` : ''}`
  }
  const rows = []
  for (const g of Object.values(groups)) {
    if (g.length < 2) continue
    const hs = g.map((u) => u.h)
    const spread = Math.max(...hs) - Math.min(...hs)
    if (spread <= 1 && !window.__allRows) continue
    g.sort((a, b) => a.left - b.left)
    const top = Math.min(...g.map((u) => u.top)), bottom = Math.max(...g.map((u) => u.bottom))
    const left = Math.min(...g.map((u) => u.left)), right = Math.max(...g.map((u) => u.right))
    rows.push({ where: where(g[0].el), spread: Math.round(spread * 10) / 10, items: g.map((u) => `${label(u.el)}=${Math.round(u.h * 10) / 10}`), box: { x: left, y: top, w: right - left, h: bottom - top } })
  }
  return { rows, excluded, units: list.length, clips }
}

/** What to visit at a width, each on its own: a section with its tabs, or a sheet and what leads to it. */
const tasksAt = (width) => {
  const phone = width < 768
  const tasks = []
  const add = (fn, section = null) => tasks.push({ width, section, fn })
  if (STATES.includes('routes')) for (const route of ROUTES) {
    if (ONLY && !ONLY.includes(route)) continue
    add(async ({ p, run }) => {
      const tabs = await p.evaluate(() => [...(document.querySelector('main [role=tablist]')?.querySelectorAll('[role=tab]') || [])].map((t) => t.textContent.trim()))
      if (!tabs.length) await run(route)
      for (let i = 0; i < tabs.length; i++) {
        await p.evaluate((i) => document.querySelector('main [role=tablist]').querySelectorAll('[role=tab]')[i].click(), i)
        await settle(p)
        await run(`${route}/${tabs[i].replace(/\s+\d+$/, '')}`)
      }
    }, route)
  }
  if (!STATES.includes('sheets')) return tasks
  const want = (k) => !ONLY || ONLY.includes(k)
  // The widget menu.
  if (want('dash') || want('menu')) add(async ({ p, run, log }) => {
    await go(p, 'dash')
    const t = p.locator('[data-menu-toggle]').first()
    if (await t.count()) {
      await t.click()
      await settle(p)
      await run('dash+widget-menu', '[role=menu]')
      await p.keyboard.press('Escape')
    } else log(`${width} no widget menu toggle`)
  })
  // Start or sit: the player picker, and the full comparison of four.
  if (want('startsit') || want('picker')) add(async ({ p, run, log }) => {
    await go(p, 'startsit/players')
    await p.evaluate(() => [...document.querySelectorAll('main button')].find((x) => /^Add a/.test(x.textContent.trim()))?.click())
    await settle(p)
    await run('startsit-picker', '[role=dialog][aria-modal=true]')
    await p.keyboard.press('Escape')
  })
  // Player sheet.
  if (want('players') || want('playersheet')) add(async ({ p, run, log }) => {
    await go(p, 'players')
    await p.locator('main .ff-pn-name').nth(2).evaluate((e) => e.click())
    await settle(p)
    await run('player-sheet', '[role=dialog][aria-modal=true]')
  })
  // Team sheet.
  if (want('teams') || want('teamsheet')) add(async ({ p, run, log }) => {
    await go(p, 'teams')
    await p.locator('main .ff-tn').nth(1).evaluate((e) => e.click())
    await settle(p)
    await run('team-sheet', '[role=dialog][aria-modal=true]')
  })
  // Trade builder: empty, then from a trade card.
  if (want('trades') || want('builder')) add(async ({ p, run, log }) => {
    await go(p, 'trades')
    await p.evaluate(() => [...document.querySelectorAll('main button')].find((x) => /Build a trade/.test(x.textContent))?.click())
    await settle(p)
    await run('builder-empty', '[role=dialog]')
    await go(p, 'trades')
    await p.evaluate(() => [...document.querySelectorAll('main button')].find((x) => /Open in builder/.test(x.textContent))?.click())
    await settle(p)
    await run('builder-trade', '[role=dialog]')
    // A FAAB line with an amount (its remove button and destination beside the field), then a third team (a
    // destination picker on every line).
    const faab = p.locator('[role=dialog] input[type=number]:visible').first()
    if (await faab.count()) {
      await faab.fill('5')
      await settle(p)
      await run('builder-faab', '[role=dialog]')
    } else log(`${width} no FAAB field`)
    let third = p.locator('[role=dialog] button:visible').filter({ hasText: /Add a third team/ }).first()
    if (!(await third.count())) {
      // A phone's builder opens a trade on its review step; the teams are on the first.
      await p.locator('[role=dialog] [role=tab]:visible').filter({ hasText: /Pick/ }).first().click().catch(() => {})
      await settle(p)
      third = p.locator('[role=dialog] button:visible').filter({ hasText: /Add a third team/ }).first()
    }
    if (await third.count()) {
      await third.click()
      await settle(p)
      const pickT = await p.evaluate(() => {
        const d = [...document.querySelectorAll('[role=dialog]')].pop()
        const b = d.querySelector('ul[aria-label="Teams in the league"] button')
        if (b) { b.click(); return b.textContent }
        return null
      })
      await settle(p)
      if (pickT) await run('builder-three', '[role=dialog]')
      else log(`${width} could not pick a third team`)
    } else log(`${width} no Add a third team`)
    // A second trade: the header grows the open trades' tabs beside New, Minimize and Close.
    const nu = p.locator('button[aria-label="New trade"]:visible').first()
    if (await nu.count()) {
      await nu.click()
      await settle(p)
      await run('builder-two', '[role=dialog]')
    } else log(`${width} no New trade button`)
  })
  // Settings, each tab.
  if (want('settings')) add(async ({ p, run, log }) => {
    await go(p, 'dash')
    await p.evaluate(() => (location.hash = 'settings'))
    await settle(p)
    const tabs = await p.evaluate(() => [...([...document.querySelectorAll('[role=dialog]')].pop()?.querySelectorAll('[role=tab]') || [])].map((t) => t.textContent.trim()))
    if (!tabs.length) await run('settings', '[role=dialog]')
    for (let i = 0; i < tabs.length; i++) {
      await p.evaluate((i) => [...document.querySelectorAll('[role=dialog]')].pop().querySelectorAll('[role=tab]')[i].click(), i)
      await settle(p)
      await run(`settings/${tabs[i]}`, '[role=dialog]')
    }
  })
  // Assistant GM panel (the header button) and the GM page composer.
  if (want('gm') || want('asgm')) add(async ({ p, run, log }) => {
    await go(p, 'dash')
    const bt = p.locator('[data-asgm-trigger]:visible').first()
    if (await bt.count() && await bt.isVisible()) {
      await bt.click()
      await settle(p)
      await run('asgm-panel', '[role=dialog]')
      for (const pane of ['Settings', 'Past conversations']) {
        const b = p.locator(`[role=dialog] button[aria-label="${pane}"]`).first()
        if (!(await b.count())) { log(`${width} no ${pane} in Assistant GM`); continue }
        await b.click()
        await settle(p)
        await run(`asgm-panel/${pane}`, '[role=dialog]')
        await b.click().catch(() => {})
        await settle(p)
      }
      await p.keyboard.press('Escape')
    } else log(`${width} no Assistant GM button visible`)
  })
  // An answer on the GM page (the mock provider): its cards and its action buttons.
  if (want('gm') || want('gmanswer')) add(async ({ p, run, log }) => {
    await go(p, 'gm')
    const box = p.locator('textarea[aria-label="Message Assistant GM"]:visible').first()
    if (await box.count()) {
      await box.fill('Find me a trade for a running back')
      await box.press('Enter')
      await settle(p, { max: 9000 })
      await run('gm-answer')
    } else log(`${width} no composer on the GM page`)
  })
  // Command palette.
  if (want('palette')) add(async ({ p, run, log }) => {
    await go(p, 'dash')
    await p.keyboard.press('Control+k')
    await settle(p)
    await run('palette', '[role=dialog]')
    await p.keyboard.press('Escape')
  })
  // The tour (first steps) and the weekly power reveal (start and end), from the palette.
  const fromPalette = async (p, text) => {
    await go(p, 'dash')
    await p.keyboard.press('Control+k')
    await settle(p)
    await p.keyboard.type(text)
    await settle(p)
    await p.keyboard.press('Enter')
    await settle(p)
  }
  if (want('tour')) add(async ({ p, run, log }) => {
    await fromPalette(p, 'Replay the tour')
    for (let i = 0; i < 3; i++) {
      await run(`tour/${i + 1}`, '[role=dialog]')
      const next = p.locator('[role=dialog] button').filter({ hasText: /^Next/ }).last()
      if (!(await next.count())) break
      await next.click()
      await settle(p)
    }
  })
  if (want('reveal')) add(async ({ p, run, log }) => {
    await fromPalette(p, 'Replay the week')
    await run('reveal/start', '[role=dialog]')
    const skip = p.locator('[role=dialog] button').filter({ hasText: /^Skip/i }).last()
    if (await skip.count()) {
      await skip.click()
      await settle(p)
      await run('reveal/end', '[role=dialog]')
    }
    const share = p.locator('[role=dialog] button[title="Share the power rank"]:visible').last()
    if (await share.count()) {
      await share.click()
      await settle(p)
      await run('reveal/share', '[role=dialog]')
    }
  })
  if (want('tradeshare')) add(async ({ p, run, log }) => {
    await go(p, 'trades')
    await p.evaluate(() => [...document.querySelectorAll('main button')].find((x) => /Open in builder/.test(x.textContent))?.click())
    await settle(p)
    const share = p.locator('[role=dialog] button[aria-label="Share this trade"], [role=dialog] button[title="Share this trade"], button[aria-label="Share this trade"]')
    if (await share.count()) {
      await share.first().click()
      await settle(p)
      await run('trade-share', '[role=dialog]')
    } else log(`${width} no trade share button`)
  })
  // Phone trades: the Filters row opened.
  if (phone && want('filters')) add(async ({ p, run, log }) => {
    await go(p, 'trades')
    const f = p.locator('main button').filter({ hasText: /^Filters/ }).first()
    if (await f.count()) {
      await f.click()
      await settle(p)
      await run('trades+filters')
    }
  })
  // The phone drawer.
  if (phone && (want('drawer'))) add(async ({ p, run, log }) => {
    await go(p, 'dash')
    await p.click('button[aria-label="Open menu"]')
    await settle(p)
    await run('drawer', '[role=dialog][aria-label="Menu"]')
  })
  return tasks
}

;(async () => {
  const b = await launch()
  const found = []
  const exclusions = {}
  let states = 0
  // A worker keeps its page for as long as the width does. Sections are visited in the open page; a sheet's task loads
  // the page afresh, and so does the first section after one.
  const worker = () => {
    let ctx = null
    let p = null
    let at = null
    let clean = false
    const open = async (width) => {
      if (at === width) return
      await ctx?.close()
      ctx = await context(b, { width, height: width < 768 ? 800 : 900 })
      if (process.env.DENSITY) await ctx.addInitScript((d) => {
        const prefs = JSON.parse(localStorage.getItem('ff:prefs') || '{}')
        localStorage.setItem('ff:prefs', JSON.stringify({ ...prefs, density: d }))
      }, process.env.DENSITY)
      await ctx.addInitScript(() => {
        if (!new URLSearchParams(location.search).has('fresh')) return
        const seeded = /^ff:(prefs$|tour:|reveal:)/ // har.cjs writes these on every load
        for (const k of Object.keys(localStorage)) if (!seeded.test(k)) localStorage.removeItem(k)
        sessionStorage.clear()
      })
      await install(ctx)
      p = await ctx.newPage()
      at = width
      clean = false
    }
    return async (task, log) => {
      if (!task) return ctx?.close()
      const { width } = task
      await open(width)
      p.stale = true
      if (task.section) await (clean ? visit : go)(p, task.section)
      clean = !!task.section
      const run = async (name, scope = null) => {
        states++
        const r = await p.evaluate(measure, scope)
        for (const [k, v] of Object.entries(r.excluded)) {
          exclusions[k] = exclusions[k] || new Set()
          v.forEach((x) => exclusions[k].add(x))
        }
        if (r.note) log(`${width} ${name}: ${r.note}`)
        for (const c of r.clips || []) {
          found.push({ width, name, clip: c })
          log(`CLIP ${width} ${name} :: ${c}`)
        }
        const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        if (ov > 0) log(`OVERFLOW ${width} ${name} ${ov}px`)
        log(`STATE ${width} ${name} controls=${r.units}`)
        for (const row of r.rows) {
          const n = found.push({ width, name, ...row })
          log(`MISMATCH ${width} ${name} :: ${row.where} :: spread ${row.spread} :: ${row.items.join(' | ')}`)
          if (SHOTS) {
            const bx = row.box
            try {
              await p.screenshot({ path: `${OUT}/${TAG}-${width}-${name.replace(/[^a-z0-9]+/gi, '_')}-${n}.png`, fullPage: false, clip: { x: Math.max(0, bx.x - 12), y: Math.max(0, bx.y - 12), width: Math.min(width - Math.max(0, bx.x - 12), bx.w + 24), height: bx.h + 24 } })
            } catch {}
          }
        }
      }
      await task.fn({ p, run, log })
    }
  }
  await pool(WIDTHS.flatMap(tasksAt), worker)
  console.log(`\n${states} states, ${found.filter((f) => !f.clip).length} mismatched rows, ${found.filter((f) => f.clip).length} clipped controls`)
  if (process.env.DUMP) require('fs').writeFileSync(process.env.DUMP, JSON.stringify(Object.fromEntries(Object.entries(exclusions).map(([k, v]) => [k, [...v]])), null, 1))
  console.log('\nExclusions:')
  for (const [k, v] of Object.entries(exclusions)) console.log(`  ${k}: ${v.size} distinct, e.g. ${[...v].slice(0, 8).join(', ')}`)
  await b.close()
})()
