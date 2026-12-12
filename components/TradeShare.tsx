import React, { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { tradeValue } from '../lib/currency'
import { dealActive, type Deal } from '../lib/deal'
import { formText } from '../lib/momentum'
import { sharedUrl } from '../lib/sharedGrades'
import {
  NOTE_MAX,
  blockOn,
  buildCard,
  cardFileName,
  cardText,
  decodeDeal,
  linkMeta,
  linkProblem,
  ppwDefault,
  shareBlocks,
  slotFill,
  type Audience,
  type BlockState,
  type ShareBlockKey,
  type ShareContext,
  type ShareFacts,
  type ShareOptions,
  type TradeCard,
} from '../lib/tradeShare'
import { useFantasy } from './FantasyContext'
import { copyText, save } from './RevealShare'
import { useModal } from './Sheet'
import { postCard, toBlob } from './shareCards'
import SwipeSheet, { type SwipeSheetHandle } from './SwipeSheet'
import { CLOSE, Glyph, useDealRead } from './TradeBuilder'
import { useLeverages, useTradeSides } from './TradeCard'
import { useTradeDock } from './TradeDock'
import { cardSources, drawTradeCard, FORMATS, loadCardFonts, loadPictures, paletteOf, picturesReady, renderTradeCard, type CardFormat, type CardTheme } from './tradeShareCard'
import { Avatar, Button, Segmented, cx, usePhone } from './ui'
import { haptic } from '../lib/haptics'

// Sharing a trade: a Share button on every place a trade shows (a suggested card, the builder, a Compare column) opens
// this sheet. It shows the card as it will be sent and the few choices that shape it: who it is for, which figures go
// on it, the details, the colours and the size. Pitched to a partner, only what helps them can be switched on; the
// rest is listed, greyed, with why. Then out: a PNG, the image on the clipboard, the device's share sheet, or a link
// (workers/grades/src/trade.ts) whose preview is the wide card and which opens the deal in the app.

const SHARE = 'M7 9V1.5M4 4.25 7 1.25l3 3M2.5 7v5.5h9V7'
const TICK = 'M3.5 7.2l2.4 2.4 4.6-5'

/** Everything known about the deal for one recipient: the read, their odds, the slot it fills, value and timing. */
const useShareFacts = (deal: Deal, audience: Audience): ShareFacts | null => {
  const { data, analysis, models } = useFantasy()
  const read = useDealRead(deal)
  const me = analysis.myRosterId
  // Playoff odds come from the trade cards' cache (and are simulated in idle time if not there yet): two teams, you in it.
  const sidesOf = useTradeSides()
  const two = deal.teams.length === 2 && me != null && deal.teams.includes(me)
  const partner = two ? deal.teams.find((t) => t !== me)! : null
  const tradeSides = useMemo(
    () =>
      partner != null
        ? sidesOf(
            partner,
            deal.moves.filter((m) => m.from === me).map((m) => m.player),
            deal.moves.filter((m) => m.to === me).map((m) => m.player),
          )
        : null,
    [sidesOf, partner, deal, me],
  )
  const lev = useLeverages([tradeSides])[0]
  const form = useMemo(() => {
    const out: ShareFacts['form'] = {}
    for (const [id, f] of Object.entries(analysis.form)) out[id] = { kind: f.kind, name: f.name, text: formText(f) }
    return out
  }, [analysis.form])
  return useMemo(() => {
    if (!read) return null
    const rid = audience.kind === 'pitch' ? audience.to : null
    const side = rid != null ? read.sides.find((s) => s.rosterId === rid) : null
    const roster = rid != null ? (analysis.teamById[rid]?.players ?? []) : []
    const fill =
      side && data.horizon.length
        ? slotFill({ slots: analysis.slots, players: data.players, horizon: data.horizon, floor: analysis.horizonReplacement, capacity: analysis.capacity, pts: analysis.horizon.perWeek, roster, sends: side.sends, receives: side.receives })
        : null
    const perceived = models.perceived
    const consensus = side && perceived ? Math.round((tradeValue(side.receives, perceived, analysis.currency, false) - tradeValue(side.sends, perceived, analysis.currency, true)) * 100) / 100 : null
    const leverage = rid != null && rid === partner ? (lev === undefined ? undefined : lev ? { playoffs: lev.partner.playoffs, title: lev.partner.title, after: lev.after.partner.playoffs } : null) : null
    return { deal, read, leverage, mine: me != null && deal.teams.includes(me), fill, consensus, form }
  }, [read, audience, analysis, data, models.perceived, lev, partner, deal, form, me])
}

// ---- Small controls ----

/**
 * A labelled on/off switch: a native checkbox with the switch role, so keys and screen readers get it for free. Its
 * name is the label and the figure it would put on the card ("Lineup gain +0.4/wk"); the line under it is its
 * description. One that cannot be switched on keeps its words at full strength, since they say why: only the track
 * is drawn faint and dashed.
 */
const Switch = ({ label, detail, checked, disabled, onChange, value }: { label: string; detail?: ReactNode; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; value?: ReactNode }) => {
  const id = useId()
  const on = checked && !disabled
  return (
    <label htmlFor={id} className={cx('flex min-h-11 items-start gap-3 py-1.5 md:min-h-10', disabled ? 'cursor-default' : 'cursor-pointer')}>
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => {
          onChange(e.target.checked)
          haptic.toggle()
        }}
        aria-labelledby={value != null ? `${id}-l ${id}-v` : `${id}-l`}
        aria-describedby={detail ? `${id}-d` : undefined}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={cx(
          'relative mt-0.5 flex h-[18px] w-8 shrink-0 items-center border transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ff-accent',
          on ? 'border-ff-accent bg-ff-accent/15' : disabled ? 'border-dashed border-ff-line2 bg-transparent' : 'border-ff-line2 bg-ff-sunken',
        )}
      >
        <span className={cx('absolute left-[2px] top-[2px] h-3 w-3 transition-[transform,background-color] duration-ff-reveal ease-ff-out motion-reduce:transition-colors', on ? 'translate-x-[14px] bg-ff-accent' : disabled ? 'bg-ff-line2' : 'bg-ff-muted')} />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="flex items-baseline justify-between gap-2">
          <span id={`${id}-l`} className={cx('text-[13px]', disabled ? 'text-ff-text2' : 'text-ff-text')}>
            {label}
          </span>
          {value != null && (
            <span id={`${id}-v`} className={cx('num shrink-0 whitespace-nowrap text-[12px]', on ? 'text-ff-pos' : 'text-ff-muted')}>
              {value}
            </span>
          )}
        </span>
        {detail && (
          <span id={`${id}-d`} className="mt-0.5 block font-mono text-[10.5px] leading-snug text-ff-muted">
            {detail}
          </span>
        )}
      </span>
    </label>
  )
}

const Section = ({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) => (
  <section className="border-t border-ff-line px-4 py-3 first:border-t-0">
    <div className="mb-1.5 flex items-baseline justify-between gap-2">
      <h3 className="ff-label">{title}</h3>
      {aside && <span className="font-mono text-[10.5px] text-ff-muted">{aside}</span>}
    </div>
    {children}
  </section>
)

// ---- What was made, kept by what it was made from ----

const fileCache = new Map<string, Promise<File>>()
const linkCache = new Map<string, Promise<string>>()
const remember = <T,>(m: Map<string, Promise<T>>, key: string, make: () => Promise<T>) => {
  let hit = m.get(key)
  if (!hit) {
    hit = make()
    m.set(key, hit)
    hit.catch(() => m.get(key) === hit && m.delete(key))
    while (m.size > 8) m.delete(m.keys().next().value as string)
  }
  return hit
}

/** The worker takes a card of at most this many bytes (workers/grades/src/share.ts `MAX_PNG`). */
const OG_MAX = 400 * 1024
const TOO_LARGE = 'This trade’s card is too large to link. Copy or download the image instead.'
const LINK_FAILED = 'The link couldn’t be made. Retry, or copy the image instead.'

/** A link that cannot be made for this card, however often it is asked for: the reason is said as it is. */
class NoLink extends Error {}

/** Fewer shades of each colour: at link-preview size it does not show, and a card full of headshots packs far smaller. */
const posterize = (canvas: HTMLCanvasElement, levels: number) => {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = img.data
  const step = 255 / (levels - 1)
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.round(d[i] / step) * step
    d[i + 1] = Math.round(d[i + 1] / step) * step
    d[i + 2] = Math.round(d[i + 2] / step) * step
  }
  ctx.putImageData(img, 0, 0)
}

/** The wide picture within the worker's limit: as drawn, else with fewer shades; null when neither fits. */
const ogFor = async (card: TradeCard, theme: CardTheme): Promise<Blob | null> => {
  const canvas = await renderTradeCard(card, 'og', paletteOf(theme))
  const og = await toBlob(canvas)
  if (og.size <= OG_MAX) return og
  posterize(canvas, 16)
  const small = await toBlob(canvas)
  return small.size <= OG_MAX ? small : null
}

/** The worker's link for a card: the wide picture and the card's facts, uploaded once per card. */
const uploadLink = async (card: TradeCard, theme: CardTheme): Promise<string> => {
  const problem = linkProblem(card)
  if (problem) throw new NoLink(problem)
  const og = await ogFor(card, theme)
  if (!og) throw new NoLink(TOO_LARGE)
  try {
    const { base, id } = await postCard('/trade', linkMeta(card), og)
    return `${base}/t/${id}`
  } catch (e) {
    throw (e as Error)?.message === 'share 413' ? new NoLink(TOO_LARGE) : e
  }
}

/** `fallback`: the way asked for failed but another went through (downloaded instead, a link to copy by hand): shown as
 *  a problem, felt as nothing, since what follows (the download) answers for itself. */
type Status = null | { tone: 'ok' | 'bad' | 'fallback'; text: string }

// ---- The sheet ----

const SharePanel = ({ deal, onClose, titleId, phone }: { deal: Deal; onClose: () => void; titleId: string; phone: boolean }) => {
  const { data, analysis } = useFantasy()
  const me = analysis.myRosterId ?? -1
  const name = useCallback((rid: number) => analysis.teamById[rid]?.name ?? `Team ${rid}`, [analysis.teamById])
  const partners = deal.teams.filter((t) => t !== me)
  const [audience, setAudience] = useState<Audience>(() => (partners.length ? { kind: 'pitch', to: partners[0] } : { kind: 'league' }))
  const [include, setInclude] = useState<Partial<Record<ShareBlockKey, boolean>>>({})
  const [ppw, setPpw] = useState<boolean | null>(null)
  const [faab, setFaab] = useState(true)
  const [sender, setSender] = useState(true)
  const [note, setNote] = useState('')
  const [theme, setTheme] = useState<CardTheme>('app')
  const [format, setFormat] = useState<CardFormat>('square')
  const [status, setStatus] = useState<Status>(null)
  // `blocked`: this card cannot have a link at all (too big), so the button stays off and says why, rather than retry.
  const [link, setLink] = useState<{ key: string; url: string | null; state: 'working' | 'ready' | 'failed' | 'blocked'; reason?: string } | null>(null)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  // What came of a press: done is a light double, a failure three knocks, a fallback nothing. Late: making a link can
  // wait on the network.
  const say = useCallback((s: Status) => {
    if (s?.tone === 'ok') haptic.success({ late: true })
    else if (s?.tone === 'bad') haptic.error({ late: true })
    setStatus(s)
    window.clearTimeout(timer.current)
    if (s) timer.current = window.setTimeout(() => setStatus(null), s.tone === 'ok' ? 3000 : 6000)
  }, [])

  const facts = useShareFacts(deal, audience)
  const blocks: BlockState[] = useMemo(() => (facts ? shareBlocks(audience, facts, name) : []), [facts, audience, name])
  const ppwOn = ppw ?? (facts ? ppwDefault(audience, facts.read, analysis.horizon.perWeek) : true)
  const ctx: ShareContext = useMemo(
    () => ({
      league: data.league.name || 'Fantasy league',
      leagueId: data.league.league_id,
      season: String(data.league.season),
      week: Math.max(1, Math.min(30, data.horizon[0]?.week ?? Number(data.state.week) ?? 1)),
      provider: data.provider ?? 'sleeper',
      me,
      teams: Object.fromEntries(analysis.teams.map((t) => [t.rosterId, { name: name(t.rosterId), avatar: analysis.teamById[t.rosterId]?.avatar ?? null }])),
      players: data.players,
      ppw: analysis.horizon.perWeek,
    }),
    [data, analysis, me, name],
  )
  const opts: ShareOptions = useMemo(() => ({ audience, include, ppw: ppwOn, faab: data.tradeFaab ? faab : true, sender, note }), [audience, include, ppwOn, faab, sender, note, data.tradeFaab])
  const card = useMemo(() => (facts ? buildCard(ctx, facts, blocks, opts) : null), [ctx, facts, blocks, opts])
  const key = useMemo(() => (card ? JSON.stringify([card, theme]) : ''), [card, theme])
  const pal = useMemo(() => paletteOf(theme), [theme]) // eslint-disable-line react-hooks/exhaustive-deps

  // The preview: drawn straight onto the canvas on screen at every change (a few milliseconds), then again once
  // fonts and pictures have landed, if they had not.
  const canvas = useRef<HTMLCanvasElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [drawn, setDrawn] = useState(false)
  // Whether this size had to cut the note short to fit: said by the note field, so it never goes quietly.
  const [noteCut, setNoteCut] = useState(false)
  // Likewise the week-by-week strip, when it is switched on and this size has no room for it: said under its switch.
  const [weeksLeft, setWeeksLeft] = useState(false)
  // The picture is fitted to its frame by measurement: CSS alone either stretches a canvas or overflows the frame.
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Drawn at the size it is shown, in the screen's own pixels (zooming in or a sharper screen redraws it), so the
  // preview is as crisp as the image it stands for rather than a large picture scaled down.
  const shownW = box ? Math.floor(FORMATS[format].w * Math.min(box.w / FORMATS[format].w, box.h / FORMATS[format].h)) : 0
  const [dpr, setDpr] = useState(() => (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1))
  useEffect(() => {
    const mq = window.matchMedia(`(resolution: ${dpr}dppx)`)
    const on = () => setDpr(window.devicePixelRatio || 1)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [dpr])
  useEffect(() => {
    const el = canvas.current
    if (!el || !card || !shownW) return
    let live = true
    const scale = Math.min(2, (shownW * dpr) / FORMATS[format].w)
    const draw = () => {
      if (!live) return
      const said = { noteCut: false, weeksLeft: false }
      drawTradeCard(el, card, format, pal, { scale, said })
      setNoteCut(said.noteCut)
      setWeeksLeft(!!said.weeksLeft)
      setDrawn(true)
    }
    const raf = requestAnimationFrame(draw)
    const srcs = cardSources(card)
    if (!picturesReady(srcs)) Promise.all([loadCardFonts(), loadPictures(srcs)]).then(() => requestAnimationFrame(draw))
    else loadCardFonts().then(() => requestAnimationFrame(draw))
    return () => {
      live = false
      cancelAnimationFrame(raf)
    }
  }, [card, format, pal, shownW, dpr])

  // The PNG, made a beat after the last change, so Share has a file in hand when tapped (a share sheet opens only
  // straight from a tap).
  const fileKey = `${key}|${format}`
  const [file, setFile] = useState<{ key: string; file: File } | null>(null)
  useEffect(() => {
    if (!card) return
    const id = window.setTimeout(() => {
      fileFor().then((f) => setFile({ key: fileKey, file: f }), () => {})
    }, 350)
    return () => window.clearTimeout(id)
  }, [fileKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const fileFor = () =>
    remember(fileCache, fileKey, () =>
      renderTradeCard(card!, format, pal)
        .then(toBlob)
        .then((b) => new File([b], cardFileName(card!, format), { type: 'image/png' })),
    )
  const readyFile = file?.key === fileKey ? file.file : null

  const canShareFiles = useMemo(() => {
    try {
      const probe = new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' })
      return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] })
    } catch {
      return false
    }
  }, [])
  const canCopyImage = typeof window !== 'undefined' && typeof window.ClipboardItem === 'function' && !!navigator.clipboard?.write
  const worker = sharedUrl()

  const download = () => {
    if (!card) return
    fileFor().then(
      (f) => say({ tone: 'ok', text: save(f) === 'opened' ? 'Opened the image: press and hold to save it' : 'Downloaded the image' }),
      () => say({ tone: 'bad', text: 'Could not draw the image. Try again.' }),
    )
  }
  const copyImage = () => {
    if (!card) return
    if (!canCopyImage) return download()
    // The promise goes to the clipboard straight from the tap, as Safari asks.
    const blob = fileFor().then((f) => f as Blob)
    navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(
      () => say({ tone: 'ok', text: 'Image copied: paste it into a message' }),
      () => {
        say({ tone: 'fallback', text: 'This browser would not copy the image, so it was downloaded instead.' })
        download()
      },
    )
  }
  const shareFile = () => {
    const f = readyFile
    if (!f || !card) return
    // The title doubles as the caption, for chat apps that drop a shared file's title. It names the teams only: never
    // a figure of the sender's.
    const { title } = cardText(card)
    navigator.share({ files: [f], title, text: title }).then(
      () => say(null),
      (e) => ((e as DOMException)?.name === 'AbortError' ? say(null) : say({ tone: 'bad', text: 'Could not open the share sheet. Download the image instead.' })),
    )
  }
  const linkKey = key
  const curLink = link?.key === linkKey ? link : null
  const copyLink = () => {
    if (!card || !worker) return
    if (curLink?.state === 'working' || curLink?.state === 'blocked') return
    setLink({ key: linkKey, url: null, state: 'working' })
    remember(linkCache, linkKey, () => uploadLink(card, theme)).then(
      (url) => {
        setLink((l) => (l?.key === linkKey ? { key: linkKey, url, state: 'ready' } : l))
        copyText(url).then((ok) => say(ok ? { tone: 'ok', text: 'Link copied' } : { tone: 'fallback', text: 'Link made: copy it from the field.' }))
      },
      (e) => {
        const reason = e instanceof NoLink ? e.message : null
        setLink((l) => (l?.key === linkKey ? { key: linkKey, url: null, state: reason ? 'blocked' : 'failed', reason: reason ?? undefined } : l))
        // The same words as the line that stays once this one goes, so the message does not change under the reader.
        say({ tone: 'bad', text: reason ?? LINK_FAILED })
      },
    )
  }

  const flip = (k: ShareBlockKey, on: boolean) => setInclude((x) => ({ ...x, [k]: on }))
  const pickAudience = (a: Audience) => {
    setAudience(a)
    // What was switched by hand was for the other reader.
    setInclude({})
    setPpw(null)
  }

  const hasFaab = deal.faab.some((x) => x.dollars > 0)
  const hidden = blocks.filter((b) => !b.available)
  const shown = blocks.filter((b) => b.available)
  const fmtLabel = FORMATS[format]
  const fitScale = box ? Math.min(box.w / fmtLabel.w, box.h / fmtLabel.h) : 0

  const sizePicker = (
    <div className="flex items-center justify-between gap-3">
      {/* The large step: on a wide screen it closes the preview's column on the line the share buttons close theirs. */}
      <Segmented<CardFormat>
        size="lg"
        label="Size"
        value={format}
        onChange={setFormat}
        options={(Object.keys(FORMATS) as CardFormat[]).map((f) => ({ key: f, label: FORMATS[f].label, title: FORMATS[f].hint }))}
      />
      <span className="min-w-0 truncate font-mono text-[10.5px] text-ff-muted">{fmtLabel.hint}</span>
    </div>
  )
  // On a phone the preview stays pinned above the choices as they scroll, so every change shows where it lands; on a
  // screen too short for that (a small phone on its side, or zoomed in) it scrolls away with them, so the choices
  // keep the room.
  const preview = (
    <div className={cx('flex flex-col gap-2', phone ? 'top-0 z-[2] border-b border-ff-line bg-ff-panel px-4 pb-3 pt-1 [@media(min-height:700px)]:sticky' : 'min-h-0 flex-1 p-5')}>
      <div
        // Pinned, it keeps to a third of the screen; on a short one (a phone on its side, or zoomed in) it scrolls away
        // with the choices, so it may take most of the height.
        className={cx(
          'relative flex items-center justify-center border border-ff-line bg-ff-sunken',
          phone ? 'h-[min(34dvh,calc(100vw-50px))] shrink-0 p-2 [@media(max-height:699px)]:h-[min(72dvh,calc(100vw-50px))]' : 'min-h-0 flex-1 p-5',
        )}
      >
        <div ref={frame} className="absolute inset-2 md:inset-5" aria-hidden />
        <canvas
          ref={canvas}
          role="img"
          aria-label={card ? `Preview: ${cardText(card).title}. ${cardText(card).description}` : 'Preview'}
          className={cx('relative block border border-ff-line2 bg-ff-panel shadow-[0_10px_30px_-14px_rgb(0_0_0/0.5)]', (!drawn || !box) && 'invisible')}
          style={{ width: Math.floor(fmtLabel.w * fitScale), height: Math.floor(fmtLabel.h * fitScale) }}
        />
        {!card && <span className="absolute inset-0 flex items-center justify-center text-[12.5px] text-ff-muted">Add players to see the card</span>}
      </div>
      {!phone && sizePicker}
    </div>
  )

  const controls = (
    <>
      {phone && <Section title="Size">{sizePicker}</Section>}
      <Section title="For">
        {/* One choice of several, set out as the theme picker's options are: a framed row each, the chosen one in the
            accent with a tick, so it never reads as a checklist. */}
        <div role="radiogroup" aria-label="Who the card is for" className="flex flex-col gap-1.5">
          {[...partners.map((t) => ({ a: { kind: 'pitch', to: t } as Audience, label: `Pitch to ${name(t)}`, sub: 'Shows only what helps them', avatar: analysis.teamById[t]?.avatar ?? null, t })), { a: { kind: 'league' } as Audience, label: 'League view', sub: 'The trade and every team’s lineup change', avatar: null, t: null }].map((o) => {
            const on = audience.kind === o.a.kind && (o.a.kind === 'league' || (audience.kind === 'pitch' && audience.to === o.t))
            const oid = `${titleId}-aud-${o.t ?? 'league'}`
            return (
              <label
                key={o.t ?? 'league'}
                className={cx(
                  'flex min-h-11 cursor-pointer items-center gap-2.5 border px-2.5 py-2 transition-colors md:min-h-10',
                  on ? 'border-ff-accent bg-ff-accent/10' : 'border-ff-line hover:border-ff-line2 hover:bg-ff-raised',
                  'has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-ff-accent',
                )}
              >
                <input type="radio" name={`${titleId}-aud`} checked={on} onChange={() => (pickAudience(o.a), haptic.tick())} aria-labelledby={`${oid}-l`} aria-describedby={`${oid}-d`} className="sr-only" />
                {o.t != null ? (
                  <Avatar src={o.avatar} name={name(o.t)} size={20} />
                ) : (
                  <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center border border-ff-line2 font-mono text-[10px] text-ff-muted">
                    L
                  </span>
                )}
                <span className="min-w-0 flex-1 leading-tight">
                  <span id={`${oid}-l`} className="block break-words text-[13px] text-ff-text">
                    {o.label}
                  </span>
                  <span id={`${oid}-d`} className="mt-0.5 block font-mono text-[10.5px] leading-snug text-ff-muted">
                    {o.sub}
                  </span>
                </span>
                <span aria-hidden className={cx('flex h-4 w-4 shrink-0 items-center justify-center', on ? 'text-ff-accent' : 'invisible')}>
                  <Glyph d={TICK} />
                </span>
              </label>
            )
          })}
        </div>
      </Section>
      <Section title="On the card">
        {!facts && <p className="py-1 text-[12.5px] text-ff-muted">Calculating…</p>}
        {facts && audience.kind === 'pitch' && !shown.length && (
          <p className="mb-1.5 border-l-2 border-ff-warn bg-ff-warn/[0.08] px-2.5 py-1.5 text-[12px] leading-snug text-ff-text2">
            Nothing here helps {name(audience.to)} by the numbers, so the card shows just the trade.
          </p>
        )}
        {[...shown, ...hidden].map((b) => {
          const v = b.stats[0]
          // The figure as the card prints it, with the unit that tells points a week from percentage points.
          const unit = v?.unit === 'pts/wk' || v?.unit === '/wk' ? '/wk' : v?.unit === 'pt' ? '%' : ''
          const val = b.key === 'weeks' ? `${facts?.read.weeks.length ?? 0} wks` : v ? `${v.value}${unit}` : null
          return (
            <Switch
              key={b.key}
              label={audience.kind === 'league' && b.key === 'lineup' ? 'Lineup change, each team' : b.label}
              checked={blockOn(b, include)}
              disabled={!b.available}
              onChange={(on) => flip(b.key, on)}
              value={b.available && audience.kind === 'pitch' ? val : null}
              detail={
                b.available
                  ? b.key === 'lineup' && audience.kind === 'pitch'
                    ? v?.sub ?? undefined
                    : b.key === 'odds' || b.key === 'momentum'
                      ? v?.sub ?? undefined
                      : b.key === 'need'
                        ? v?.label
                        : b.key === 'weeks' && weeksLeft && blockOn(b, include)
                          ? `Doesn’t fit the ${fmtLabel.label} card with everything else.${format !== 'story' ? ' Try Tall.' : ''}`
                          : undefined
                  : `Hidden: ${b.reason}`
              }
            />
          )
        })}
        {audience.kind === 'pitch' && <p className="mt-1.5 text-[11.5px] leading-snug text-ff-muted">Your own gain, your ask and the odds they say yes never go on the card.</p>}
      </Section>
      <Section title="Details">
        <Switch
          label="Points per week"
          checked={ppwOn}
          onChange={setPpw}
          detail={audience.kind === 'pitch' && facts && !ppwDefault(audience, facts.read, analysis.horizon.perWeek) ? 'Off by default: what they send projects higher' : 'Each player’s projected points a week'}
        />
        {data.tradeFaab && hasFaab && <Switch label="FAAB in the trade" checked={faab} onChange={setFaab} detail="The dollars moving, on each side" />}
        <Switch
          label="Sign with your team"
          checked={sender}
          onChange={setSender}
          detail={sender ? `Proposed by ${name(me)}` : worker ? 'Your team’s name stays off the image and page. The link still opens the full trade in the app, where every team is visible to league members.' : 'Your team’s name stays off the image.'}
        />
        <div className="pt-2">
          <div className="mb-1 flex items-baseline justify-between">
            <label htmlFor={`${titleId}-note`} className="text-[13px] text-ff-text">
              Note <span className="text-ff-muted">(optional)</span>
            </label>
            {/* Read with the field, not announced at every key: the field itself stops at the limit. */}
            <span id={`${titleId}-note-n`} className={cx('num text-[10.5px]', note.length >= NOTE_MAX ? 'text-ff-warn' : 'text-ff-muted')}>
              {note.length}/{NOTE_MAX}
              <span className="sr-only"> characters</span>
            </span>
          </div>
          <input
            id={`${titleId}-note`}
            type="text"
            value={note}
            maxLength={NOTE_MAX}
            onChange={(e) => setNote(e.target.value)}
            aria-describedby={noteCut && note ? `${titleId}-note-n ${titleId}-note-cut` : `${titleId}-note-n`}
            placeholder={audience.kind === 'pitch' ? 'Open to tweaks. Let me know!' : 'Thoughts on this one?'}
            className="h-ctl-lg w-full border border-ff-line bg-ff-sunken px-2.5 text-[13px] text-ff-text max-md:text-[16px] placeholder:text-ff-muted focus:border-ff-accent focus:outline-none"
          />
          {noteCut && note && (
            <p id={`${titleId}-note-cut`} className="mt-1 font-mono text-[10.5px] leading-snug text-ff-muted">
              Too long for the {fmtLabel.label} card, so it’s cut short there.{worker ? ' It’s whole on the link.' : ''}
            </p>
          )}
        </div>
      </Section>
      <Section title="Colours">
        <Segmented<CardTheme>
          size="sm"
          block
          label="Colours"
          value={theme}
          onChange={setTheme}
          options={[
            { key: 'app', label: 'This theme', title: 'The app’s current colours' },
            { key: 'dark', label: 'Dark' },
            { key: 'light', label: 'Light' },
          ]}
        />
      </Section>
    </>
  )

  const shareWay = canShareFiles ? { key: 'share', label: readyFile ? 'Share…' : 'Preparing…', run: shareFile, disabled: !readyFile } : null
  const ways = [
    phone ? shareWay : null,
    canCopyImage ? { key: 'copy', label: 'Copy image', run: copyImage, disabled: !card } : null,
    { key: 'download', label: 'Download', run: download, disabled: !card },
    phone ? null : shareWay,
    worker
      ? {
          key: 'link',
          label: curLink?.state === 'working' ? 'Making link…' : curLink?.state === 'failed' ? 'Retry link' : curLink?.state === 'blocked' ? 'No link' : 'Copy link',
          run: copyLink,
          disabled: !card || curLink?.state === 'working' || curLink?.state === 'blocked',
        }
      : null,
  ].filter((w): w is { key: string; label: string; run: () => void; disabled: boolean } => !!w)
  const shown_ = curLink?.state === 'ready' && curLink.url ? curLink.url.replace(/^https?:\/\//, '') : null
  const actions = (
    <div className="border-t border-ff-line bg-ff-panel px-4 py-2.5">
      {shown_ && (
        <div className="mb-2 flex h-ctl-lg items-center border border-ff-line bg-ff-sunken pl-2.5 font-mono text-[11.5px] text-ff-text2">
          <span className="min-w-0 flex-1 truncate" title={curLink!.url!}>
            {shown_}
          </span>
          <button type="button" onClick={() => copyText(curLink!.url!).then((ok) => say(ok ? { tone: 'ok', text: 'Link copied' } : { tone: 'bad', text: 'Could not copy. Select the link and copy it.' }))} className="h-full shrink-0 border-l border-ff-line px-3 uppercase tracking-[0.08em] text-ff-accent transition-colors hover:bg-ff-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ff-accent/50">
            Copy
          </button>
        </div>
      )}
      {/* What a press did, and what the link does once it is ready: over the buttons, so a line arriving grows the bar
          upward and never moves them, and no room is held under them for a line that may never come. */}
      <p role="status" aria-live="polite" className={cx('mb-2 font-mono text-[11px] leading-snug empty:mb-0', status && status.tone !== 'ok' ? 'text-ff-neg' : 'text-ff-muted')}>
        {status?.text ?? (worker ? (curLink?.state === 'ready' ? 'The link shows the wide card in a message and opens the trade in the app.' : curLink?.state === 'blocked' ? curLink.reason : curLink?.state === 'failed' ? LINK_FAILED : '') : '')}
      </p>
      {/* One button per way out, and no two doing the same: where the image cannot be copied, downloading it is the
          first choice rather than a second button that says the same thing. On a phone with a share sheet, Share leads:
          it is how a picture gets into a chat there. Two to a row at every width (the panel is narrow on a desktop too),
          so each label has its padding; with an odd number the first, the main one, takes a row of its own. */}
      <div className="grid grid-cols-2 gap-2">
        {ways.map((w, i) => (
          <Button key={w.key} size="lg" variant={i === 0 ? 'primary' : 'outline'} onClick={w.run} disabled={w.disabled} className={cx('w-full min-w-0 px-3', ways.length % 2 === 1 && i === 0 && 'col-span-2')}>
            {w.label}
          </Button>
        ))}
      </div>
    </div>
  )

  const head = (
    <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-ff-line pl-4 pr-1.5">
      <h2 id={titleId} className="min-w-0 flex-1 truncate text-[15px] font-medium text-ff-text">
        Share trade
      </h2>
      <button type="button" onClick={onClose} aria-label="Close (Esc)" title="Close (Esc)" className="transition-colors flex size-ctl-md shrink-0 items-center justify-center text-ff-text2 hover:bg-ff-raised hover:text-ff-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ff-accent/50 max-md:h-11 max-md:w-11">
        <Glyph d={CLOSE} />
      </button>
    </header>
  )

  if (phone)
    return (
      <>
        {head}
        <div className="ff-scroll min-h-0 flex-1 overflow-y-auto">
          {preview}
          <div className="border-t border-ff-line">{controls}</div>
        </div>
        {actions}
      </>
    )
  return (
    <>
      {head}
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-h-0 flex-col border-r border-ff-line bg-ff-bg">{preview}</div>
        <div className="flex min-h-0 flex-col">
          <div className="ff-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">{controls}</div>
          {actions}
        </div>
      </div>
    </>
  )
}

/** The sheet: a bottom sheet on a phone, a dialog on a wide screen, over everything (the builder included). */
export const TradeShareSheet = ({ deal, onClose }: { deal: Deal; onClose: () => void }) => {
  const phone = usePhone()
  const panel = useRef<HTMLDivElement>(null)
  const swipe = useRef<SwipeSheetHandle>(null)
  const titleId = useId()
  const close = () => (phone && swipe.current ? swipe.current.dismiss() : onClose())
  useModal(panel, close)
  const host = typeof document !== 'undefined' ? (document.querySelector('.ff') ?? document.body) : null
  if (!host) return null
  const body = <SharePanel deal={deal} onClose={close} titleId={titleId} phone={phone} />
  return createPortal(
    phone ? (
      <SwipeSheet
        ref={swipe}
        side="bottom"
        fit="device"
        className="z-[60]"
        onDismissed={onClose}
        backdropClassName="bg-black/45"
        panelRef={panel}
        panelProps={{ role: 'dialog', 'aria-modal': true, 'aria-labelledby': titleId, tabIndex: -1 }}
        panelClassName="ff-rd-foot flex h-[calc(var(--ff-rd-h)-28px-var(--ff-rd-inset))] w-full flex-col bg-ff-panel outline-none"
      >
        <div className="flex h-3 shrink-0 items-end justify-center" aria-hidden>
          <span className="h-1 w-10 bg-ff-line2" />
        </div>
        {body}
      </SwipeSheet>
    ) : (
      <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 lg:p-6" role="presentation">
        <div className="ff-fade-in absolute inset-0 bg-black/45" onClick={onClose} />
        <div
          ref={panel}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className="ff-fade-in relative flex h-full max-h-[820px] w-full max-w-[1120px] flex-col border border-ff-line2 bg-ff-panel shadow-[0_24px_80px_-12px_rgba(0,0,0,0.5)] outline-none"
        >
          {body}
        </div>
      </div>
    ),
    host,
  )
}

/**
 * The Share control for a trade. `icon`: a square icon button (a header); `cell`: an icon filling its share of a row of
 * them (a Compare column); `compact`: icon only on a phone, icon and word from md up (a card's footer).
 */
export const ShareTradeButton = ({ deal, variant = 'compact', className, label = 'Share this trade' }: { deal: Deal; variant?: 'icon' | 'compact' | 'cell'; className?: string; label?: string }) => {
  const [open, setOpen] = useState(false)
  const ready = dealActive(deal) && deal.teams.length > 1
  const icon = variant === 'icon'
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={!ready}
        aria-haspopup="dialog"
        aria-label={label}
        title={ready ? label : 'Add players to share the trade'}
        className={cx(
          'transition-colors inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap text-ff-text2 hover:bg-ff-raised hover:text-ff-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ff-accent/40 disabled:pointer-events-none disabled:opacity-40',
          icon ? 'size-ctl-md' : variant === 'cell' ? 'h-ctl-md min-w-0 flex-1 border border-ff-line text-[13px]' : 'h-ctl-md w-10 border border-ff-line md:w-auto md:px-3 md:text-[12.5px]',
          open && 'bg-ff-raised text-ff-text',
          className,
        )}
      >
        <Glyph d={SHARE} size={13} />
        {variant === 'compact' && <span className="max-md:hidden">Share</span>}
      </button>
      {open && <TradeShareSheet deal={deal} onClose={() => setOpen(false)} />}
    </>
  )
}

/**
 * A shared trade link, once its league is on screen (useDeepLink): the deal goes into the builder, at its review, for
 * whoever opened it. Players who have moved since are left out, with a note; a visitor with no team here, or a link
 * that is not a deal, gets a plain note instead.
 */
export const SharedTradeOpener = ({ trade, finish }: { trade: string | null; finish: (note?: string) => void }) => {
  const { analysis } = useFantasy()
  const dock = useTradeDock()
  useEffect(() => {
    if (!trade) return
    const deal = decodeDeal(trade)
    if (!deal) return finish('That trade link is incomplete, so it can’t open. Ask whoever sent it for a new one.')
    if (!dock) return finish('This account has no team in that league, so the trade can’t open in the builder. Use “Switch user” (or “Switch league or team” for ESPN) in Settings to open it as a member.')
    if (deal.teams.some((t) => !analysis.teamById[t])) return finish('A team in that trade has left the league, so it can’t open. Ask whoever sent it for a new one.')
    const moved = deal.moves.filter((m) => !analysis.teamById[m.from]?.players.includes(m.player))
    const live: Deal = { ...deal, moves: deal.moves.filter((m) => !moved.includes(m)) }
    if (!dealActive(live)) return finish('Everyone in that trade has moved since it was shared, so there is nothing left to open.')
    dock.open(live, 'review')
    finish(moved.length ? `${moved.length === 1 ? 'One player' : `${moved.length} players`} in that trade moved since it was shared, so ${moved.length === 1 ? 'he is' : 'they are'} left out.` : undefined)
  }, [trade]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}
