import { CROWN_BAND, CROWN_NODES, CROWN_NODE_R, CROWN_PATH } from '@/shared/ui/RevealBanner'
import { POOP_BODY, POOP_FACE } from '@/shared/ui/RevealArt'
import { sharedUrl } from '@/data/sharedGrades'
import { fmt } from '@/shared/ds'
import { DEFAULT_THEME, themeById, themeVars, type Mode, type Theme } from '@/shared/lib/themes'

// The pictures the Power Rank reveal shares, drawn straight onto a canvas so they are the same on every device and
// need no library: the full-ranking card (a download) and the 1200×630 link-preview card (RevealShare.tsx).

export type CardTeam = { rosterId: number; name: string; avatar: string | null; rank: number; move: number; score: number }
export type CardInput = { league: string; week: number; teams: CardTeam[] }

const W = 1080
const PAD = 56
const HEAD = 270
const FOOT = 96

/** The colours a card draws in, as "r g b" triplets, and the variable each is on the page. */
const VARS = {
  panel: '--ff-panel',
  sunken: '--ff-sunken',
  line: '--ff-line',
  line2: '--ff-line2',
  text: '--ff-text',
  text2: '--ff-text2',
  muted: '--ff-muted',
  pos: '--ff-pos',
  neg: '--ff-neg',
  gold: '--ff-gold',
  goldInk: '--ff-gold-ink',
  accent: '--ff-accent',
}
export type Palette = Record<keyof typeof VARS, string>
const paletteFrom = (read: (name: string) => string) => Object.fromEntries(Object.entries(VARS).map(([k, name]) => [k, read(name)])) as Palette
export const themePalette = (theme: Theme, mode: Mode) => {
  const vars = themeVars(theme, mode)
  return paletteFrom((name) => vars[name])
}
/** The default theme's own, for a card whose colours are not the page's. */
export const LIGHT = themePalette(themeById(DEFAULT_THEME), 'light')
export const DARK = themePalette(themeById(DEFAULT_THEME), 'dark')

/** The page's colours, as its variables hold them. */
export const readPalette = (): Palette => {
  const cs = getComputedStyle(document.querySelector('.ff') ?? document.documentElement)
  return paletteFrom((name) => cs.getPropertyValue(name).trim())
}
export const rgb = (t: string, a = 1) => `rgb(${t} / ${a})`

// The app's own faces: Plex Sans for words, and Chivo Mono for numbers and labels (the `.num` and `.ff-label` classes).
export const SANS = '"IBM Plex Sans", system-ui, sans-serif'
export const MONO = '"Chivo Mono", ui-monospace, Menlo, monospace'

/** A team's picture, or null if it cannot be had for the canvas (blocked, missing, or no cross-origin permission). */
export const loadImage = (src: string | null) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    if (!src) return resolve(null)
    const img = new Image()
    // Without this the canvas would be tainted and could not be exported.
    img.crossOrigin = 'anonymous'
    const timer = window.setTimeout(() => resolve(null), 8000)
    img.onload = () => {
      window.clearTimeout(timer)
      resolve(img.naturalWidth ? img : null)
    }
    img.onerror = () => {
      window.clearTimeout(timer)
      resolve(null)
    }
    // Safari reuses the copy the page already loaded without cross-origin headers and then refuses it for the canvas;
    // a query of its own makes this a separate, cross-origin request.
    img.src = /^https?:/.test(src) ? `${src}${src.includes('?') ? '&' : '?'}ff-card=1` : src
  })

/** The text cut to a width with an ellipsis. */
export const fit = (ctx: CanvasRenderingContext2D, text: string, max: number) => {
  if (ctx.measureText(text).width <= max) return text
  let s = text
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1)
  return `${s.trimEnd()}…`
}

/** The reveal's crown (RevealBanner.tsx), drawn at `size` px wide with its top-left corner at 0,0 of the current transform. */
export const crown = (ctx: CanvasRenderingContext2D, size: number, p: Palette) => {
  ctx.save()
  ctx.scale(size / 32, size / 32)
  ctx.fillStyle = rgb(p.gold)
  ctx.fill(new Path2D(CROWN_PATH))
  ctx.strokeStyle = rgb(p.panel, 0.7)
  ctx.lineWidth = 1
  ctx.stroke(new Path2D(CROWN_BAND))
  for (const [x, y] of CROWN_NODES) {
    ctx.beginPath()
    ctx.moveTo(x, y - CROWN_NODE_R)
    ctx.lineTo(x + CROWN_NODE_R, y)
    ctx.lineTo(x, y + CROWN_NODE_R)
    ctx.lineTo(x - CROWN_NODE_R, y)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

/** A solid triangle of `w` px wide, pointing up or down, centred on x,y. */
const triangle = (ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, up: boolean) => {
  const h = w * 0.86
  ctx.beginPath()
  if (up) {
    ctx.moveTo(cx, cy - h / 2)
    ctx.lineTo(cx + w / 2, cy + h / 2)
    ctx.lineTo(cx - w / 2, cy + h / 2)
  } else {
    ctx.moveTo(cx - w / 2, cy - h / 2)
    ctx.lineTo(cx + w / 2, cy - h / 2)
    ctx.lineTo(cx, cy + h / 2)
  }
  ctx.closePath()
  ctx.fill()
}

/** Fonts load on first use, so each cut is asked for with the text it will draw (the right slice of it), then the page's own. */
export const cardFonts = (sans: string[], words: string, mono: string[], digits: string) =>
  Promise.all([...sans.map((w) => document.fonts.load(`${w} 40px "IBM Plex Sans"`, words)), ...mono.map((w) => document.fonts.load(`${w} 40px "Chivo Mono"`, digits))])
    .then(() => document.fonts.ready)
    // Failed: drawn with whatever is there.
    .catch(() => undefined)

/** A canvas with the card's ground, and the reveal's rule along the top: the accent running into the crown's gold. */
const newCard = (w: number, h: number, p: Palette) => {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no canvas')
  ctx.textBaseline = 'middle'
  ctx.fillStyle = rgb(p.panel)
  ctx.fillRect(0, 0, w, h)
  const bar = ctx.createLinearGradient(0, 0, w, 0)
  bar.addColorStop(0, rgb(p.accent))
  bar.addColorStop(1, rgb(p.gold))
  ctx.fillStyle = bar
  ctx.fillRect(0, 0, w, 10)
  /** Sets the letter spacing of what is drawn next. Not every canvas has it; there the labels sit a touch tighter. */
  const spaced = (px: number) => {
    ;(ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${px}px`
  }
  return { canvas, ctx, spaced }
}

/** A team's picture in a square, covering it from the top as the app does, or the team's first letter in one. */
const face = (ctx: CanvasRenderingContext2D, p: Palette, img: HTMLImageElement | null, name: string, x: number, y: number, size: number, line: number) => {
  ctx.fillStyle = rgb(p.sunken)
  ctx.fillRect(x, y, size, size)
  if (img) {
    const s = Math.min(img.naturalWidth, img.naturalHeight)
    ctx.drawImage(img, (img.naturalWidth - s) / 2, 0, s, s, x, y, size, size)
  } else {
    ctx.fillStyle = rgb(p.muted)
    ctx.font = `500 ${Math.round(size * 0.42)}px ${MONO}`
    ctx.textAlign = 'center'
    ctx.fillText((Array.from(name.trim())[0] ?? '?').toUpperCase(), x + size / 2, y + size / 2 + 1)
    ctx.textAlign = 'left'
  }
  ctx.strokeStyle = rgb(p.line2)
  ctx.lineWidth = line
  ctx.strokeRect(x + line / 2, y + line / 2, size - line, size - line)
}

/** Draws the card and returns its canvas. Waits for the fonts and the pictures first. */
export const renderRankCard = async ({ league, week, teams }: CardInput, p: Palette): Promise<HTMLCanvasElement> => {
  const n = teams.length
  const rowH = Math.max(40, Math.min(96, Math.floor((1350 - HEAD - FOOT) / Math.max(1, n))))
  const H = Math.max(1080, HEAD + n * rowH + FOOT)
  const k = rowH / 86

  await cardFonts(
    ['500', '600'],
    `Power Rank Week 0123456789 ${league} ${teams.map((t) => t.name).join(' ')}`,
    ['400', '500'],
    `0123456789.–· PWRKMOVETA ff.sujeff.com chance to beat an average team${league.toUpperCase()}`,
  )
  const images = await Promise.all(teams.map((t) => loadImage(t.avatar)))
  const { canvas, ctx, spaced } = newCard(W, H, p)

  // Heading.
  ctx.textAlign = 'left'
  ctx.fillStyle = rgb(p.muted)
  ctx.font = `500 26px ${MONO}`
  spaced(3)
  ctx.fillText(fit(ctx, league.toUpperCase(), W - PAD * 2), PAD, 82)
  spaced(0)
  ctx.fillStyle = rgb(p.text)
  ctx.font = `600 66px ${SANS}`
  ctx.fillText('Power Rank', PAD, 154)
  const titleW = ctx.measureText('Power Rank').width
  ctx.fillStyle = rgb(p.muted)
  ctx.font = `400 40px ${MONO}`
  ctx.fillText(`· Week ${week}`, PAD + titleW + 22, 156)

  // Column labels over a hairline.
  const right = W - PAD - 20
  const moveR = right - 150
  const label = (s: string, x: number, align: CanvasTextAlign) => {
    ctx.textAlign = align
    ctx.fillText(s, x, HEAD - 22)
  }
  ctx.fillStyle = rgb(p.muted)
  ctx.font = `400 21px ${MONO}`
  spaced(2.5)
  label('RK', PAD + 20, 'left')
  label('TEAM', PAD + 20 + Math.round(76 * k) + 4, 'left')
  label('MOVE', moveR, 'right')
  label('PWR', right, 'right')
  spaced(0)
  ctx.fillStyle = rgb(p.line2)
  ctx.fillRect(PAD, HEAD - 1, W - PAD * 2, 2)

  // Rows.
  teams.forEach((t, i) => {
    const y = HEAD + i * rowH
    const mid = y + rowH / 2
    const first = i === 0
    const last = i === n - 1 && n >= 4
    if (first) {
      ctx.fillStyle = rgb(p.gold, 0.12)
      ctx.fillRect(PAD, y, W - PAD * 2, rowH)
      ctx.fillStyle = rgb(p.gold)
      ctx.fillRect(PAD, y, 5, rowH)
    } else if (last) {
      ctx.fillStyle = rgb(p.neg, 0.09)
      ctx.fillRect(PAD, y, W - PAD * 2, rowH)
      ctx.fillStyle = rgb(p.neg)
      ctx.fillRect(PAD, y, 5, rowH)
    }
    if (i < n - 1) {
      ctx.fillStyle = rgb(p.line)
      ctx.fillRect(PAD, y + rowH - 1, W - PAD * 2, 1.5)
    }

    // Rank.
    ctx.textAlign = 'left'
    ctx.fillStyle = rgb(first ? p.goldInk : last ? p.neg : p.muted)
    ctx.font = `500 ${Math.round(38 * k)}px ${MONO}`
    ctx.fillText(String(t.rank).padStart(2, '0'), PAD + 20, mid + 1)

    // Picture.
    const size = Math.round(rowH - 24)
    const ax = PAD + 20 + Math.round(76 * k) + 4
    const ay = Math.round(mid - size / 2)
    face(ctx, p, images[i], t.name, ax, ay, size, 1.5)
    if (first) {
      ctx.save()
      ctx.translate(ax - 12, ay - 11)
      ctx.rotate((-14 * Math.PI) / 180)
      crown(ctx, Math.round(size * 0.58), p)
      ctx.restore()
    }

    // Name.
    const nx = ax + size + 22
    ctx.fillStyle = rgb(p.text)
    ctx.font = `${first ? 600 : 500} ${Math.round(37 * k + 1)}px ${SANS}`
    ctx.textAlign = 'left'
    ctx.fillText(fit(ctx, t.name, moveR - 110 - nx), nx, mid + 1)

    // Move: a triangle and the places, or a dash.
    const col = t.move > 0 ? p.pos : t.move < 0 ? p.neg : p.muted
    ctx.fillStyle = rgb(col)
    ctx.textAlign = 'right'
    ctx.font = `500 ${Math.round(32 * k + 2)}px ${MONO}`
    if (t.move === 0) ctx.fillText('–', moveR, mid + 1)
    else {
      const num = String(Math.abs(t.move))
      ctx.fillText(num, moveR, mid + 1)
      const nw = ctx.measureText(num).width
      const tw = Math.round(24 * k + 4)
      triangle(ctx, moveR - nw - 10 - tw / 2, mid, tw, t.move > 0)
    }

    // Power.
    ctx.fillStyle = rgb(p.text)
    ctx.font = `500 ${Math.round(40 * k + 2)}px ${MONO}`
    ctx.textAlign = 'right'
    ctx.fillText(fmt(t.score, 1), right, mid + 1)
  })

  // Footer.
  const fy = H - FOOT / 2 + 4
  ctx.fillStyle = rgb(p.line2)
  ctx.fillRect(PAD, H - FOOT, W - PAD * 2, 2)
  ctx.textAlign = 'left'
  ctx.fillStyle = rgb(p.text2)
  ctx.font = `500 26px ${MONO}`
  ctx.fillText('ff.sujeff.com', PAD, fy)
  ctx.textAlign = 'right'
  ctx.fillStyle = rgb(p.muted)
  ctx.font = `400 21px ${MONO}`
  ctx.fillText('PWR · chance to beat an average team', W - PAD, fy)
  return canvas
}

// ---------------------------------------------------------------------------------------------------------------
// The link preview: 1200×630, in the app's dark colours whatever the theme, with few rows and large type so it reads as
// a thumbnail in a message.

export type OgInput = CardInput & {
  /** Your own team, shown when it sits outside the top rows. */
  mine?: number | null
}

export const OG_W = 1200
export const OG_H = 630
const OG_ROWS = 3

/** Who moved most, and who is last: the highlights under the top rows. */
export const ogHighlights = (teams: CardTeam[]) => {
  const climb = teams.reduce<CardTeam | null>((m, t) => (t.move > 0 && (!m || t.move > m.move || (t.move === m.move && t.rank < m.rank)) ? t : m), null)
  const drop = teams.reduce<CardTeam | null>((m, t) => (t.move < 0 && (!m || t.move < m.move || (t.move === m.move && t.rank > m.rank)) ? t : m), null)
  const last = teams.length >= 4 ? teams[teams.length - 1] : null
  return { climb, drop, last }
}

/** The words a link preview carries besides the picture: the title, and a line with the top of the ranking. */
export const ogText = ({ league, week, teams }: CardInput) => {
  const top = teams.slice(0, OG_ROWS)
  const mv = (t: CardTeam) => (t.move > 0 ? ` ▲${t.move}` : t.move < 0 ? ` ▼${-t.move}` : '')
  const { last } = ogHighlights(teams)
  return {
    title: `${league} · Power Rank, Week ${week}`,
    description: `${top.map((t) => `${t.rank}. ${t.name} ${fmt(t.score, 1)}${mv(t)}`).join(' · ')}${last ? ` · Last: ${last.name}` : ''}`,
  }
}

/** Last place's mark, stroked as line art, `size` px wide with its top-left at the origin of the current transform. */
const poop = (ctx: CanvasRenderingContext2D, size: number, p: Palette) => {
  ctx.save()
  ctx.scale(size / 64, size / 64)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.lineWidth = 2.6
  ctx.strokeStyle = rgb(p.neg)
  for (const d of POOP_BODY) ctx.stroke(new Path2D(d))
  ctx.lineWidth = 2.2
  for (const d of POOP_FACE) ctx.stroke(new Path2D(d))
  ctx.restore()
}

/** The link-preview card: the top rows of the ranking, who moved most, who is last, and where the sharer stands. */
export const renderOgCard = async ({ league, week, teams, mine }: OgInput): Promise<HTMLCanvasElement> => {
  const p = DARK
  const top = teams.slice(0, OG_ROWS)
  const names = `${league} ${teams.map((t) => t.name).join(' ')}`
  await cardFonts(
    ['500', '600'],
    `Power Rank Week 0123456789 ${names}`,
    ['400', '500', '600'],
    `0123456789.–·▲▼+ PWR WEEK BIGGEST CLIMB DROP LAST PLACE YOU ff.sujeff.com chance to beat an average team${names.toUpperCase()}`,
  )
  const images = await Promise.all(top.map((t) => loadImage(t.avatar)))
  const { canvas, ctx, spaced } = newCard(OG_W, OG_H, p)
  const PAD = 60
  ctx.fillStyle = rgb(p.line2, 0.8)
  for (let y = 12; y < OG_H; y += 24) for (let x = 12; x < OG_W; x += 24) ctx.fillRect(x, y, 2, 2)
  // Registration crosshairs at the corners, like a plotted sheet.
  ctx.strokeStyle = rgb(p.line2)
  ctx.lineWidth = 2
  for (const [x, y] of [[28, 38], [OG_W - 28, 38], [28, OG_H - 28], [OG_W - 28, OG_H - 28]]) {
    ctx.beginPath()
    ctx.moveTo(x - 7, y)
    ctx.lineTo(x + 7, y)
    ctx.moveTo(x, y - 7)
    ctx.lineTo(x, y + 7)
    ctx.stroke()
  }

  // Header: the crown, the title, the league, the week.
  ctx.save()
  ctx.translate(PAD, 40)
  crown(ctx, 84, p)
  ctx.restore()
  ctx.textAlign = 'left'
  ctx.fillStyle = rgb(p.text)
  ctx.font = `600 54px ${SANS}`
  ctx.fillText('Power Rank', PAD + 112, 60)
  ctx.fillStyle = rgb(p.muted)
  ctx.font = `500 22px ${MONO}`
  spaced(2.5)
  ctx.fillText(fit(ctx, league.toUpperCase(), 560), PAD + 114, 104)
  spaced(0)
  ctx.textAlign = 'right'
  ctx.fillStyle = rgb(p.goldInk)
  ctx.font = `600 54px ${MONO}`
  ctx.fillText(`WK ${String(week).padStart(2, '0')}`, OG_W - PAD, 62)

  // The top rows.
  const y0 = 130
  const rowH = 104
  const right = OG_W - PAD - 24
  const moveR = right - 168
  top.forEach((t, i) => {
    const y = y0 + i * rowH
    const mid = y + rowH / 2
    if (i === 0) {
      ctx.fillStyle = rgb(p.gold, 0.13)
      ctx.fillRect(PAD, y, OG_W - PAD * 2, rowH)
      ctx.fillStyle = rgb(p.gold)
      ctx.fillRect(PAD, y, 6, rowH)
    }
    ctx.fillStyle = rgb(p.line)
    ctx.fillRect(PAD, y, OG_W - PAD * 2, 2)
    ctx.textAlign = 'left'
    ctx.fillStyle = rgb(i === 0 ? p.goldInk : p.muted)
    ctx.font = `600 64px ${MONO}`
    ctx.fillText(String(t.rank).padStart(2, '0'), PAD + 26, mid + 2)
    // Avatar.
    const size = 80
    const ax = PAD + 138
    face(ctx, p, images[i], t.name, ax, Math.round(mid - size / 2), size, 2)
    // Name.
    const nx = ax + size + 28
    ctx.fillStyle = rgb(p.text)
    ctx.font = `600 52px ${SANS}`
    ctx.fillText(fit(ctx, t.name, moveR - 110 - nx), nx, mid + 2)
    // Move.
    ctx.textAlign = 'right'
    ctx.font = `500 38px ${MONO}`
    ctx.fillStyle = rgb(t.move > 0 ? p.pos : t.move < 0 ? p.neg : p.muted)
    if (t.move === 0) ctx.fillText('–', moveR, mid + 2)
    else {
      const num = String(Math.abs(t.move))
      ctx.fillText(num, moveR, mid + 2)
      triangle(ctx, moveR - ctx.measureText(num).width - 24, mid + 1, 28, t.move > 0)
    }
    // Power.
    ctx.fillStyle = rgb(p.text)
    ctx.font = `500 54px ${MONO}`
    ctx.fillText(fmt(t.score, 1), right, mid + 2)
  })
  ctx.fillStyle = rgb(p.line)
  ctx.fillRect(PAD, y0 + OG_ROWS * rowH, OG_W - PAD * 2, 2)

  // Highlights: three short facts, side by side.
  const { climb, drop, last } = ogHighlights(teams)
  const chips: { label: string; team: CardTeam; kind: 'up' | 'down' | 'last' }[] = []
  if (climb) chips.push({ label: 'BIGGEST CLIMB', team: climb, kind: 'up' })
  if (drop) chips.push({ label: 'BIGGEST DROP', team: drop, kind: 'down' })
  if (last) chips.push({ label: 'LAST PLACE', team: last, kind: 'last' })
  const cy = y0 + OG_ROWS * rowH + 20
  const ch = 100
  const gap = 16
  const cw = chips.length ? Math.floor((OG_W - PAD * 2 - gap * (chips.length - 1)) / chips.length) : 0
  chips.forEach((c, i) => {
    const x = PAD + i * (cw + gap)
    ctx.fillStyle = rgb(p.sunken)
    ctx.fillRect(x, cy, cw, ch)
    ctx.strokeStyle = rgb(c.kind === 'last' ? p.neg : p.line2, c.kind === 'last' ? 0.6 : 1)
    ctx.lineWidth = 2
    ctx.strokeRect(x + 1, cy + 1, cw - 2, ch - 2)
    ctx.textAlign = 'left'
    ctx.fillStyle = rgb(c.kind === 'last' ? p.neg : p.muted)
    ctx.font = `500 18px ${MONO}`
    spaced(2)
    ctx.fillText(c.label, x + 20, cy + 26)
    spaced(0)
    let tx = x + 20
    const my = cy + 66
    if (c.kind === 'last') {
      ctx.save()
      ctx.translate(x + cw - 70, cy + 20)
      poop(ctx, 56, p)
      ctx.restore()
    } else {
      ctx.fillStyle = rgb(c.kind === 'up' ? p.pos : p.neg)
      triangle(ctx, tx + 12, my, 22, c.kind === 'up')
      tx += 34
      ctx.font = `600 34px ${MONO}`
      ctx.fillText(String(Math.abs(c.team.move)), tx, my + 1)
      tx += ctx.measureText(String(Math.abs(c.team.move))).width + 14
    }
    ctx.fillStyle = rgb(p.text)
    ctx.font = `600 31px ${SANS}`
    ctx.fillText(fit(ctx, c.team.name, x + cw - 20 - (c.kind === 'last' ? 66 : 0) - tx), tx, my + 1)
  })

  // Footer.
  const fy = OG_H - 30
  ctx.textAlign = 'left'
  ctx.fillStyle = rgb(p.text2)
  ctx.font = `500 22px ${MONO}`
  ctx.fillText('ff.sujeff.com', PAD, fy)
  const me = mine != null ? teams.find((t) => t.rosterId === mine) : null
  ctx.textAlign = 'right'
  if (me && me.rank > OG_ROWS) {
    const mv = me.move > 0 ? `  ▲${me.move}` : me.move < 0 ? `  ▼${-me.move}` : ''
    ctx.fillStyle = rgb(p.accent)
    ctx.font = `500 22px ${MONO}`
    spaced(1)
    ctx.fillText(fit(ctx, `YOU · #${me.rank}${mv} · ${me.name}`, 640), OG_W - PAD, fy)
    spaced(0)
  } else {
    ctx.fillStyle = rgb(p.muted)
    ctx.font = `400 18px ${MONO}`
    ctx.fillText('PWR · chance to beat an average team', OG_W - PAD, fy)
  }
  return canvas
}

export const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('could not encode the image'))), 'image/png'))

/**
 * Posts a card and its facts to the worker (`/share` for a ranking, `/trade` for a trade) and answers with the new
 * link's id and the worker it lives on. Gives up after 20 seconds; a refusal throws with the worker's status.
 */
export const postCard = async (path: '/share' | '/trade', meta: unknown, blob: Blob): Promise<{ base: string; id: string }> => {
  const base = sharedUrl()
  if (!base) throw new Error('no worker')
  const form = new FormData()
  form.set('meta', JSON.stringify(meta))
  form.set('png', blob, 'card.png')
  const ctl = new AbortController()
  const timer = window.setTimeout(() => ctl.abort(), 20000)
  try {
    const r = await fetch(`${base}${path}`, { method: 'POST', body: form, signal: ctl.signal })
    if (!r.ok) throw new Error(`share ${r.status}`)
    const { id } = (await r.json()) as { id?: string }
    if (!id || !/^[A-Za-z0-9]{10,32}$/.test(id)) throw new Error('bad id')
    return { base, id }
  } finally {
    window.clearTimeout(timer)
  }
}
