// A playoff round's recap as a picture to share, drawn on a canvas in the reveal's look (src/features/share/shareCards): the
// dot grid, corner ticks, the gold rule, then each result and who is left with their title odds.

import { isUpset, type BGame, type Bracket } from '@/engine/bracket'
import type { TeamInfo } from '@/engine/analysis'
import { save } from '@/features/share/RevealShare'
import { MONO, SANS, crown, fit, loadImage, readPalette, rgb, toBlob } from '@/features/share/shareCards'
import { fmt, odds } from '@/shared/ds'

export type RecapInput = {
  league: string
  season: string
  round: string
  weeks: number[]
  games: BGame[]
  me: number | null
  team: (t: number) => TeamInfo | undefined
  left: { t: number; p: number }[]
  champion: number | null
  bracket: Bracket
}

const W = 1080
const PAD = 64

export const renderRecap = async (r: RecapInput): Promise<HTMLCanvasElement> => {
  const p = readPalette()
  const rows = r.games.length
  const leftRows = r.champion == null ? Math.min(6, r.left.length) : 0
  const H = Math.max(1080, 300 + rows * 196 + (leftRows ? 110 + leftRows * 64 : 0) + 120)
  try {
    const words = `${r.round} ${r.league} Upset Still standing title by ${r.games.map((g) => [g.a.team, g.b.team].map((t) => r.team(t ?? -1)?.name ?? '').join(' ')).join(' ')}`
    await Promise.all([
      ...['500', '600'].map((w) => document.fonts.load(`${w} 40px "IBM Plex Sans"`, words)),
      document.fonts.load(`400 40px "Chivo Mono"`, `0123456789.–·% ${r.league.toUpperCase()} PLAYOFFS WK UPSET TITLE ff.sujeff.com`),
    ])
    await document.fonts.ready
  } catch {
    // draw with whatever is there
  }
  const ids = [...new Set(r.games.flatMap((g) => [g.a.team, g.b.team]).concat(r.left.map((x) => x.t)))].filter((t): t is number => t != null)
  const imgs = new Map(await Promise.all(ids.map(async (t) => [t, await loadImage(r.team(t)?.avatar ?? null)] as const)))

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no canvas')
  const spaced = (px: number) => ((ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${px}px`)
  ctx.textBaseline = 'middle'
  ctx.fillStyle = rgb(p.panel)
  ctx.fillRect(0, 0, W, H)
  // The engineering sheet: a dot grid and corner ticks.
  ctx.fillStyle = rgb(p.text, 0.1)
  for (let y = 24; y < H; y += 32) for (let x = 24; x < W; x += 32) ctx.fillRect(x, y, 2, 2)
  ctx.strokeStyle = rgb(p.text2, 0.6)
  ctx.lineWidth = 2
  const t = 28
  for (const [x, y, dx, dy] of [
    [24, 24, 1, 1],
    [W - 24, 24, -1, 1],
    [24, H - 24, 1, -1],
    [W - 24, H - 24, -1, -1],
  ]) {
    ctx.beginPath()
    ctx.moveTo(x + dx * t, y)
    ctx.lineTo(x, y)
    ctx.lineTo(x, y + dy * t)
    ctx.stroke()
  }
  ctx.fillStyle = rgb(p.gold)
  ctx.fillRect(0, 0, W, 10)

  ctx.textAlign = 'left'
  ctx.fillStyle = rgb(p.muted)
  ctx.font = `400 24px ${MONO}`
  spaced(3)
  ctx.fillText(fit(ctx, `${r.league.toUpperCase()} · ${r.season} PLAYOFFS · WK ${r.weeks.join('–')}`, W - PAD * 2 - 90), PAD, 92)
  spaced(0)
  ctx.fillStyle = rgb(p.text)
  ctx.font = `600 72px ${SANS}`
  ctx.fillText(r.round, PAD, 170)
  ctx.save()
  ctx.translate(W - PAD - 80, 60)
  crown(ctx, 80, p)
  ctx.restore()

  const card = (g: BGame, y: number) => {
    const w = g.winner!
    const pw = w === g.a.team ? g.pa : g.pb
    const pl = w === g.a.team ? g.pb : g.pa
    const sw = w === g.a.team ? g.a.seed : g.b.seed
    const sl = w === g.a.team ? g.b.seed : g.a.seed
    const mine = g.a.team === r.me || g.b.team === r.me
    ctx.fillStyle = rgb(p.panel)
    ctx.fillRect(PAD, y, W - PAD * 2, 168)
    ctx.strokeStyle = mine ? rgb(p.accent) : rgb(p.line2)
    ctx.lineWidth = 2
    ctx.strokeRect(PAD + 1, y + 1, W - PAD * 2 - 2, 166)
    const line = (team: number, seed: number | null, pts: number | null, won: boolean, yy: number) => {
      ctx.globalAlpha = won ? 1 : 0.55
      ctx.textAlign = 'right'
      ctx.fillStyle = rgb(p.muted)
      ctx.font = `400 24px ${MONO}`
      ctx.fillText(seed != null ? String(seed) : '', PAD + 56, yy)
      const img = imgs.get(team)
      if (img) {
        ctx.save()
        ctx.beginPath()
        ctx.arc(PAD + 96, yy, 22, 0, Math.PI * 2)
        ctx.clip()
        ctx.drawImage(img, PAD + 74, yy - 22, 44, 44)
        ctx.restore()
      } else {
        ctx.fillStyle = rgb(p.sunken)
        ctx.beginPath()
        ctx.arc(PAD + 96, yy, 22, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.textAlign = 'left'
      ctx.fillStyle = team === r.me ? rgb(p.accent) : rgb(won ? p.text : p.text2)
      ctx.font = `${won ? 600 : 500} 36px ${SANS}`
      ctx.fillText(fit(ctx, r.team(team)?.name ?? '?', W - PAD * 2 - 330), PAD + 136, yy)
      ctx.textAlign = 'right'
      ctx.fillStyle = rgb(won ? p.text : p.muted)
      ctx.font = `${won ? 500 : 400} 38px ${MONO}`
      ctx.fillText(fmt(pts), W - PAD - 28, yy)
      ctx.globalAlpha = 1
    }
    line(w, sw, pw, true, y + 44)
    ctx.fillStyle = rgb(p.line)
    ctx.fillRect(PAD + 24, y + 84, W - PAD * 2 - 48, 2)
    line(g.loser!, sl, pl, false, y + 122)
    if (isUpset(g)) {
      ctx.textAlign = 'right'
      ctx.fillStyle = rgb(p.gold)
      ctx.font = `500 20px ${MONO}`
      spaced(2)
      ctx.fillText('UPSET', W - PAD - 28, y + 84)
      spaced(0)
    }
  }
  r.games.forEach((g, i) => card(g, 240 + i * 196))

  let y = 240 + rows * 196 + 30
  if (leftRows) {
    ctx.textAlign = 'left'
    ctx.fillStyle = rgb(p.muted)
    ctx.font = `400 22px ${MONO}`
    spaced(3)
    ctx.fillText('STILL STANDING', PAD, y)
    ctx.textAlign = 'right'
    ctx.fillText('TITLE', W - PAD, y)
    spaced(0)
    y += 30
    for (const { t, p: pt } of r.left.slice(0, leftRows)) {
      y += 64
      ctx.textAlign = 'left'
      ctx.fillStyle = t === r.me ? rgb(p.accent) : rgb(p.text)
      ctx.font = `500 32px ${SANS}`
      ctx.fillText(fit(ctx, r.team(t)?.name ?? '?', W - PAD * 2 - 200), PAD, y - 20)
      ctx.textAlign = 'right'
      ctx.fillStyle = rgb(p.text)
      ctx.font = `500 32px ${MONO}`
      ctx.fillText(odds(pt), W - PAD, y - 20)
    }
  }
  ctx.textAlign = 'left'
  ctx.fillStyle = rgb(p.muted)
  ctx.font = `400 22px ${MONO}`
  ctx.fillText('ff.sujeff.com', PAD, H - 64)
  return canvas
}

/** Shares the picture where the device can, else saves it. */
export const shareRecap = async (r: RecapInput): Promise<'shared' | 'cancelled' | 'downloaded' | 'opened' | 'failed'> => {
  try {
    const blob = await toBlob(await renderRecap(r))
    const file = new File([blob], `${r.round.toLowerCase().replace(/\s+/g, '-')}-${r.season}.png`, { type: 'image/png' })
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
    if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: `${r.round}, ${r.league}` })
        return 'shared'
      } catch (e) {
        if ((e as Error).name === 'AbortError') return 'cancelled'
      }
    }
    return save(file)
  } catch {
    return 'failed'
  }
}
