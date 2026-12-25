import React, { startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { WIDGETS, type Selection, type WidgetKind } from './widgets'
import {
  Button,
  PageHeader,
  PhoneBarActions,
  cx,
  motionMs,
  motionToken,
  reducedMotion,
  useHitSpread,
  usePhone,
  useXl,
  Callout,
  ChevronIcon,
  CloseIcon,
  MoreIcon,
  HapticSwitch,
} from '@/shared/ds'
import { DashboardPlayoffs } from '@/features/playoffs/PlayoffBanner'
import { usePlayoffs } from '@/shared/hooks/usePlayoffs'
import { useFantasy } from '@/shared/store/fantasy'
import { tradeWindow } from '@/engine/playoffMode'
import { haptic } from '@/shared/lib/haptics'
import { feedback } from '@/shared/lib/feedback'
import { afterPaint, mayScrollBack } from '@/shared/lib/firstPaint'
import { pack, type Ask } from './lib/pack'

// A modular board in the manner of a trading terminal: widgets on a 12-column
// grid, each with a width and height, reorderable by dragging the title bar,
// and linked by colour channel. The board always tiles: ./lib/pack places the
// widgets and gives or takes a column or a few rows so no gap is left. Widgets on the same channel share a selection:
// pick a team in Playoff odds and the Team widget on that channel follows.

type Widget = { id: string; kind: WidgetKind; w: number; h: number; ch: number }

const STORAGE = 'ff:dash:v1'
/** The widget last sized by hand at two columns, so a reload fits the board around it the same way. */
const HELD = 'ff:dash:held'
const WIDTHS = [3, 4, 5, 6, 7, 8, 12]
const HEIGHTS: [string, number][] = [
  ['S', 7],
  ['M', 9],
  ['L', 11],
  ['XL', 15],
]
const CHANNELS = 4
const MIN_W = 2
const MIN_H = 4
const MAX_H = 24
/** Grid row unit in px; it matches auto-rows-[34px] below. The gap is the page gutter, read off the grid when a drag starts. */
const ROW = 34
/** The widget's slot: from md in two columns (--h*), from xl in twelve (--g*). Both are set, so the styles pick one. */
const SLOT = 'md:col-[var(--hx)/span_var(--hw)] md:row-[var(--hy)/span_var(--hh)] xl:col-[var(--gx)/span_var(--gw)] xl:row-[var(--gy)/span_var(--gh)]'

/** At `halves`, a span of 6 or less is half the board and more is all of it. */
const HALF = 6

export const DEFAULT_LAYOUT: Widget[] = [
  // Sizes are what each widget asks for; ./lib/pack fits them together. In this order they come within a row or a column
  // of it at both widths, trades open or closed (pack.test.ts).
  { id: 'w1', kind: 'matchup', w: 4, h: 15, ch: 2 },
  { id: 'w2', kind: 'odds', w: 5, h: 12, ch: 1 },
  { id: 'w3', kind: 'player', w: 3, h: 12, ch: 2 },
  { id: 'w5', kind: 'team', w: 5, h: 9, ch: 1 },
  { id: 'w13', kind: 'moves', w: 4, h: 9, ch: 2 },
  { id: 'w6', kind: 'consensus', w: 4, h: 9, ch: 2 },
  { id: 'w4', kind: 'trades', w: 7, h: 9, ch: 0 },
  { id: 'w7', kind: 'injuries', w: 4, h: 9, ch: 2 },
  { id: 'w8', kind: 'activity', w: 4, h: 9, ch: 2 },
  { id: 'w11', kind: 'props', w: 4, h: 9, ch: 2 },
  { id: 'w9', kind: 'scoreboard', w: 6, h: 7, ch: 1 },
  { id: 'w12', kind: 'gameday', w: 4, h: 9, ch: 0 },
  { id: 'w10', kind: 'standings', w: 6, h: 7, ch: 1 },
]
/** The default's order before it was fitted. Every board is saved, so one still in it was never arranged by hand. */
const OLD_ORDER = ['w1', 'w2', 'w3', 'w4', 'w5', 'w13', 'w6', 'w7', 'w8', 'w11', 'w12', 'w9', 'w10']
const OLD_DEFAULT = JSON.stringify(OLD_ORDER.map((id) => DEFAULT_LAYOUT.find((w) => w.id === id)))

const load = (): Widget[] => {
  try {
    const raw = window.localStorage.getItem(STORAGE)
    if (!raw || raw === OLD_DEFAULT) return DEFAULT_LAYOUT
    const xs = JSON.parse(raw) as Widget[]
    const ok = Array.isArray(xs) && xs.every((x) => x && typeof x.id === 'string' && x.kind in WIDGETS && Number.isInteger(x.w) && Number.isInteger(x.h))
    // The matchup widget's old default height (12) predates the lineup head-to-head, which needs XL; a board still
    // at that default grows to fit, and a height someone picked themselves stays.
    return ok ? xs.map((x) => (x.kind === 'matchup' && x.h === 12 ? { ...x, h: 15 } : x)) : DEFAULT_LAYOUT
  } catch {
    return DEFAULT_LAYOUT
  }
}

const ChannelChip = ({ ch, onClick }: { ch: number; onClick: () => void }) => (
  <button
    onClick={onClick}
    title={ch ? `Linked on channel ${ch}. Click to change.` : 'Not linked. Click to link to a channel.'}
    aria-label={ch ? `Channel ${ch}` : 'Unlinked'}
    className="ff-hit-spread flex h-full w-8 shrink-0 max-md:min-w-11 items-center justify-center border-e border-ff-line hover:bg-ff-raised"
  >
    <span className={cx('flex size-3 items-center justify-center font-mono text-8 leading-none', !ch && 'border border-ff-line2 text-ff-muted')} style={ch ? { background: `rgb(var(--ff-c${ch}))`, color: 'rgb(var(--ff-panel))' } : undefined}>
      {ch || ''}
    </span>
    <HapticSwitch />
  </button>
)

/** Outside edit mode, a linked widget keeps its channel's square, read-only: it says why a pick elsewhere changes it. */
const ChannelMark = ({ ch }: { ch: number }) => (
  <span className="flex w-7 shrink-0 items-center justify-center" title={`Linked on channel ${ch}: a pick in another widget on it updates this one`}>
    <span aria-hidden className="flex size-3 items-center justify-center font-mono text-8 leading-none" style={{ background: `rgb(var(--ff-c${ch}))`, color: 'rgb(var(--ff-panel))' }}>
      {ch}
    </span>
    <span className="sr-only">Linked on channel {ch}</span>
  </span>
)

/**
 * How the board lays widgets out at this width, and so which of a widget's settings do anything: `stack` (phones) is
 * one column at each widget's natural height, so only the order counts; `halves` (md to xl) is two columns, a widget
 * half or full width by its span, on the row grid; `grid` (xl) is the 12-column grid, span for span.
 */
export type Tier = 'stack' | 'halves' | 'grid'
/** The settings a widget's menu offers at a tier: only those that change the board there. */
export const menuControls = (tier: Tier) => ({
  width: tier === 'stack' ? null : tier === 'halves' ? ('halves' as const) : ('cols' as const),
  height: tier !== 'stack',
  channel: true,
  order: tier === 'stack' ? ('vertical' as const) : ('horizontal' as const),
})

const Menu = ({ widget, tier, onChange, onRemove, onMove, canMove, close }: { widget: Widget; tier: Tier; onChange: (p: Partial<Widget>) => void; onRemove: () => void; onMove: (d: -1 | 1) => void; /** A step it can take (one past either end of the board is silent). */ canMove: (d: -1 | 1) => boolean; close: () => void }) => {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // A press on this widget's own toggle is left to the toggle, so clicking it closes the menu instead of reopening it.
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null
      if (ref.current?.contains(t as Node) || t?.closest?.(`[data-menu-toggle="${widget.id}"]`)) return
      close()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [close, widget.id])
  const show = menuControls(tier)
  // A pick that changes the widget ticks, as a segmented control does; one that changes nothing is silent.
  const set = (p: Partial<Widget>) => {
    if (Object.entries(p).some(([k, v]) => widget[k as keyof Widget] !== v)) haptic.tick()
    onChange(p)
  }
  // The small control step: one height through the menu, and a thumb's 40px on a phone, where a row's cells share its width.
  const cell = (active: boolean) => cx('inline-flex h-ctl-sm min-w-[26px] items-center justify-center gap-1 border border-ff-line px-1 font-mono text-10.5', active ? 'bg-ff-text text-ff-panel' : 'text-ff-text2 hover:bg-ff-raised')
  return (
    <div ref={ref} role="menu" className="absolute inset-e-0 top-full z-40 w-[232px] border border-ff-line2 bg-ff-panel p-2 shadow-[0_8px_24px_rgba(0,0,0,0.25)]">
      {show.width === 'cols' && (
        <>
          <div className="ff-label mb-1">width</div>
          <div className="mb-2 flex flex-wrap gap-1 max-md:[&>button]:flex-1">
            {WIDTHS.map((w) => (
              <button key={w} className={cell(widget.w === w)} onClick={() => set({ w })}>
                {w}
                <HapticSwitch when={widget.w !== w} />
              </button>
            ))}
          </div>
        </>
      )}
      {show.width === 'halves' && (
        <>
          <div className="ff-label mb-1">width</div>
          <div className="mb-2 flex gap-1 max-md:[&>button]:flex-1">
            {/* Two columns here: half or full. A pick keeps the span when it is already on that side. */}
            <button className={cell(widget.w <= HALF)} onClick={() => widget.w > HALF && set({ w: HALF })}>
              half
              <HapticSwitch when={widget.w > HALF} />
            </button>
            <button className={cell(widget.w > HALF)} onClick={() => widget.w <= HALF && set({ w: 12 })}>
              full
              <HapticSwitch when={widget.w <= HALF} />
            </button>
          </div>
        </>
      )}
      {show.height && (
        <>
          <div className="ff-label mb-1">height</div>
          <div className="mb-2 flex gap-1 max-md:[&>button]:flex-1">
            {HEIGHTS.map(([k, h]) => (
              <button key={k} className={cell(widget.h === h)} onClick={() => set({ h })}>
                {k}
                <HapticSwitch when={widget.h !== h} />
              </button>
            ))}
          </div>
        </>
      )}
      <div className="ff-label mb-1">channel</div>
      <div className="mb-2 flex gap-1 max-md:[&>button]:flex-1">
        {Array.from({ length: CHANNELS + 1 }, (_, c) => (
          <button key={c} className={cell(widget.ch === c)} onClick={() => set({ ch: c })}>
            {c === 0 ? '—' : c}
            <HapticSwitch when={widget.ch !== c} />
          </button>
        ))}
      </div>
      <div className="flex gap-1 border-t border-ff-line pt-2">
        {/* One column on a phone: the order is top to bottom. */}
        <button className={cell(false)} onClick={() => onMove(-1)}>
          <ChevronIcon dir={show.order === 'vertical' ? 'up' : 'left'} size={10} /> {show.order === 'vertical' ? 'up' : 'move'}
          <HapticSwitch when={canMove(-1)} />
        </button>
        <button className={cell(false)} onClick={() => onMove(1)}>
          {show.order === 'vertical' ? 'down' : 'move'} <ChevronIcon dir={show.order === 'vertical' ? 'down' : 'right'} size={10} />
          <HapticSwitch when={canMove(1)} />
        </button>
        <button
          className="ms-auto inline-flex h-ctl-sm items-center justify-center border border-ff-neg/40 px-1.5 font-mono text-10.5 text-ff-neg transition-colors hover:border-ff-neg/70 hover:bg-ff-neg/8 active:bg-ff-neg/16"
          onClick={onRemove}
        >
          remove
          <HapticSwitch />
        </button>
      </div>
    </div>
  )
}

/**
 * The board's controls in one menu (Add widget, Edit layout on a wide screen, Reset layout): a top-bar cell on a phone,
 * a small button in the title row on a wide screen. Escape or a press outside closes it and focus goes back.
 */
const LayoutMenu = ({ phone, editing, isDefault, onAdd, onEdit, onReset }: { phone: boolean; editing: boolean; isDefault: boolean; onAdd: (k: WidgetKind) => void; onEdit: () => void; onReset: () => void }) => {
  const [open, setOpen] = useState<'menu' | 'catalog' | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const close = (refocus = true) => {
    setOpen(null)
    if (refocus) trigger.current?.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (!open) return
    // Into the popover: its first item, so arrows and Enter work at once.
    pop.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled]), [data-widget-kind]')?.focus({ preventScroll: true })
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
        return
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      const items = [...(pop.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])]
      if (!items.length) return
      e.preventDefault()
      const i = items.indexOf(document.activeElement as HTMLElement)
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus()
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps -- close only sets state and focuses a ref, the same on every render
  const item = 'flex w-full items-center px-3 text-left text-12.5 text-ff-text hover:bg-ff-raised focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent disabled:text-ff-muted disabled:hover:bg-transparent max-md:h-11 md:h-8'
  return (
    <div
      ref={root}
      className={cx('relative flex', phone && 'h-full')}
      onBlur={(e) => {
        // Focus that leaves the trigger and its popover (Tab past the last item) closes it.
        if (open && !root.current?.contains(e.relatedTarget as Node | null) && e.relatedTarget) setOpen(null)
      }}
    >
      <button
        ref={trigger}
        type="button"
        data-dash-layout=""
        onClick={() => setOpen((o) => (o ? null : 'menu'))}
        aria-haspopup="menu"
        aria-expanded={!!open}
        aria-label={phone ? 'Dashboard layout' : undefined}
        title="Add, edit or reset widgets"
        className={
          phone
            ? cx('flex h-full items-center border-s border-ff-line px-3 text-ff-text2', open && 'bg-ff-raised text-ff-text')
            : cx(
                'transition-colors inline-flex h-ctl-sm items-center gap-1.5 border px-2 text-11.5 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ff-accent/40',
                open ? 'border-ff-line2 bg-ff-raised text-ff-text' : 'border-ff-line bg-ff-panel text-ff-text hover:border-ff-line2 hover:bg-ff-raised',
              )
        }
      >
        {phone ? (
          <MoreIcon size={16} />
        ) : (
          <>
            Layout
            <ChevronIcon open={!!open} size={10} className="text-ff-muted" />
          </>
        )}
      </button>
      {open === 'menu' && (
        <div ref={pop} role="menu" aria-label="Dashboard layout" className={cx('z-40 w-[200px] border border-ff-line2 bg-ff-panel py-1 shadow-[0_8px_24px_rgba(0,0,0,0.25)]', phone ? 'fixed inset-e-(--ff-gr) top-[calc(var(--ff-top)+4px)]' : 'absolute inset-e-0 top-full mt-1')}>
          <button type="button" role="menuitem" className={item} onClick={() => setOpen('catalog')}>
            Add widget
          </button>
          {!phone && (
            <button
              type="button"
              role="menuitem"
              className={item}
              onClick={() => {
                close()
                onEdit()
              }}
            >
              {editing ? 'Finish editing' : 'Edit layout'}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            data-dash-reset=""
            disabled={isDefault}
            className={item}
            onClick={() => {
              // Focus waits on the Undo that Reset brings, so it is not sent back to the trigger.
              close(false)
              onReset()
            }}
          >
            Reset layout
            <HapticSwitch disabled={isDefault} />
          </button>
        </div>
      )}
      {open === 'catalog' && (
        <div
          ref={pop}
          role="dialog"
          aria-label="Add widget"
          className={cx(
            'z-40 border border-ff-line2 bg-ff-panel shadow-[0_8px_24px_rgba(0,0,0,0.25)]',
            phone ? 'fixed inset-s-(--ff-gl) inset-e-(--ff-gr) top-[calc(var(--ff-top)+4px)]' : 'absolute inset-e-0 top-full mt-1 w-[300px]',
          )}
        >
          <div className="flex h-8 items-center justify-between border-b border-ff-line ps-3 max-md:h-11">
            <span className="ff-label">Add widget</span>
            <button type="button" onClick={() => close()} aria-label="Close" title="Close (Esc)" className="flex h-full w-10 items-center justify-center text-ff-muted hover:bg-ff-raised hover:text-ff-text max-md:w-11">
              <CloseIcon size={12} />
            </button>
          </div>
          <div className="ff-scroll max-h-[60dvh] overflow-y-auto overscroll-contain">
            {(Object.keys(WIDGETS) as WidgetKind[]).map((k) => (
              <button
                key={k}
                type="button"
                data-widget-kind={k}
                onClick={() => {
                  close(false)
                  onAdd(k)
                }}
                className="block w-full border-b border-ff-line/60 px-3 py-2 text-start last:border-0 hover:bg-ff-raised focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent"
              >
                <span className="flex items-baseline justify-between">
                  <span className="text-12.5 text-ff-text">{WIDGETS[k].title}</span>
                  <span className="num text-10 text-ff-muted">
                    {WIDGETS[k].w}×{WIDGETS[k].h}
                  </span>
                </span>
                <span className="block text-11 leading-snug text-ff-muted">{WIDGETS[k].blurb}</span>
                <HapticSwitch />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** Playoff mode's head over the board (src/features/playoffs/PlayoffBanner), when the season is at that point. */
const PlayoffTop = () => {
  const p = usePlayoffs()
  if (p.phase === 'regular') return null
  return (
    <div className="mb-(--ff-gl)">
      <DashboardPlayoffs p={p} />
    </div>
  )
}

/** The dashboard has been drawn whole this visit. */
let whole = false

/**
 * How many widgets the first draw of a visit fills in: those that reach the foot of the screen. The rest get their
 * frames, and are filled in just after it is painted (all of them are, on any later draw, and when the browser may be
 * about to scroll back down the page).
 */
const useFilled = (grid: React.RefObject<HTMLElement | null>, layout: Widget[], tops: (w: Widget) => number) => {
  const [first, setFirst] = useState(() => {
    if (whole || mayScrollBack()) return null
    const foot = window.innerHeight / ROW
    return new Set(layout.filter((w) => tops(w) < foot).map((w) => w.id))
  })
  // One that came out shorter than it asked can bring an empty widget into view: then none waits.
  useLayoutEffect(() => {
    if (!first) return
    const next = [...(grid.current?.children ?? [])].find((el) => !first.has((el as HTMLElement).dataset.widget ?? ''))
    if (next && next.getBoundingClientRect().top < window.innerHeight) setFirst(null)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- only the first draw is measured
  useEffect(() => {
    whole = true
    return afterPaint(() => startTransition(() => setFirst(null)))
  }, [])
  return (w: Widget) => !first || first.has(w.id)
}

const DashboardView = () => {
  // The saved board from the first render (the page only draws once prefs are read, on the client), so the default
  // board is never mounted first and then swapped out.
  const [layout, setLayout] = useState<Widget[]>(load)
  const poSet = usePlayoffs().set
  // Past the trade deadline the trade-ideas widget is a one-line notice: it takes two rows of the board, whatever size
  // it was given, so the widgets after it close up (the saved size comes back with trades, and while editing).
  const { data } = useFantasy('data')
  const tradesClosed = useMemo(() => tradeWindow(data).closed, [data])
  // Whether the board has been saved since mount (the first save is skipped when storage already holds it).
  const loaded = useRef(false)
  const [menu, setMenu] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ id: string; over: string | null } | null>(null)
  const [resizing, setResizing] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const notice = (w: Widget) => w.kind === 'trades' && tradesClosed && !editing
  // The widget sized by hand, which keeps its size while the others make room: for as long as the board is the one it was
  // sized on (`of`), so a reset, an undo or a reorder lets it go.
  const [hold, setHold] = useState<{ id: string; of: Widget[] } | null>(() => {
    try {
      const id = window.localStorage.getItem(HELD)
      return id ? { id, of: layout } : null
    } catch {
      return null
    }
  })
  const held = hold?.of === layout ? hold.id : null
  const asksOf = (xs: Widget[], hold: string | null): Ask[] => xs.map((w) => ({ id: w.id, w: w.w, h: notice(w) ? 2 : w.h, rigid: notice(w), held: w.id === hold }))
  const phone = usePhone()
  const grid = useRef<HTMLDivElement>(null)
  // Phones stack the widgets as they come: there is no board to fit.
  const slots = useMemo(() => {
    if (phone) return null
    const asks = asksOf(layout, held)
    // The wide grid saves the sizes it draws (settle), so there the hold lasts only as long as the drag.
    return { grid: pack(resizing ? asks : asksOf(layout, null), 12), halves: pack(asks.map((a) => ({ ...a, w: a.w <= HALF ? 1 : 2 })), 2) }
  }, [phone, layout, held, resizing, tradesClosed, editing]) // eslint-disable-line react-hooks/exhaustive-deps -- asksOf reads only tradesClosed and editing, both listed
  // Where each widget starts, in rows: on a phone, below what the ones before it asked for.
  const filled = useFilled(grid, layout, (w) => (slots ? Math.min(slots.grid.get(w.id)!.y, slots.halves.get(w.id)!.y) : layout.slice(0, layout.indexOf(w)).reduce((y, x) => y + (notice(x) ? 2 : x.h), 0)))
  // The way back from Reset or a removed widget: the board before it, kept until the board changes again.
  // `label` names the Undo button ("Undo removing My matchup"); `back` is where focus returns once undone: the
  // restored widget's ×, or Reset.
  const [undo, setUndo] = useState<{ note: string; label: string; prev: Widget[]; after: Widget[]; back: string } | null>(null)
  const undoButton = useRef<HTMLButtonElement>(null)
  // What the live region says. It is always in the page and only its text changes, so screen readers announce it.
  const [said, setSaid] = useState('')
  const say = (text: string) => setSaid((was) => (was === text ? `${text}\u00a0` : text))
  // Focus that waits for the board to commit: set with the layout it belongs to, applied after that render.
  const [focusBack, setFocusBack] = useState<string | null>(null)
  // What a widget's settings can change at this width; the menu follows a resize or Assistant GM docking.
  const xl = useXl()
  const tier: Tier = phone ? 'stack' : xl ? 'grid' : 'halves'
  // Phones: the widgets' small header controls (and small controls inside them) reach out to a thumb-sized target.
  useHitSpread(grid)
  // Channel 0 is "unlinked": each such widget keeps its own selection, keyed by id.
  const [selection, setSelection] = useState<Record<string, Selection>>({})

  useEffect(() => {
    try {
      const next = JSON.stringify(layout)
      // On mount, only a board that load() corrected (an old default height, a corrupt one replaced) is written back.
      if (!loaded.current) {
        loaded.current = true
        if (window.localStorage.getItem(STORAGE) === next) return
      }
      window.localStorage.setItem(STORAGE, next)
      if (held) window.localStorage.setItem(HELD, held)
      else window.localStorage.removeItem(HELD)
    } catch {
      // Layout simply does not persist in a private window.
    }
  }, [layout, held])

  useEffect(() => {
    if (undo && layout !== undo.after) setUndo(null)
  }, [layout, undo])
  // The control that did it has gone (Reset greys out, a removed widget's × goes with it), so focus waits on Undo.
  useEffect(() => {
    if (undo) undoButton.current?.focus({ preventScroll: true })
  }, [undo])
  const isDefault = useMemo(() => JSON.stringify(layout) === JSON.stringify(DEFAULT_LAYOUT), [layout])
  useEffect(() => {
    if (!focusBack) return
    setFocusBack(null)
    // What was undone, if it can be seen; otherwise the layout menu's trigger (Reset lives in that menu, closed by
    // then). Scroll-padding keeps it clear of the header.
    const shown = (el: HTMLElement | null) => (el && el.getClientRects().length > 0 ? el : null)
    const pick = (sel: string) => shown(document.querySelector<HTMLElement>(sel))
    ;(pick(focusBack) ?? pick('[data-dash-layout]'))?.focus()
  }, [focusBack])
  const replace = (next: Widget[], note: string, label: string, back: string) => {
    setUndo({ note, label, prev: layout, after: next, back })
    setLayout(next)
    say(`${note}. Undo is available.`)
  }
  // Taking widgets away knocks twice (it can be undone); the undo and an added widget tap once.
  const reset = () => {
    feedback.warn()
    replace(DEFAULT_LAYOUT, 'Layout reset', 'Undo reset', '[data-dash-reset]')
  }
  const remove = (w: Widget) => {
    feedback.warn()
    const title = WIDGETS[w.kind].title
    replace(
      layout.filter((x) => x.id !== w.id),
      `Removed ${title}`,
      `Undo removing ${title}`,
      `[data-dash-remove="${w.id}"]`,
    )
    setMenu(null)
  }
  const restore = () => {
    if (!undo) return
    feedback.undo()
    setLayout(undo.prev)
    setUndo(null)
    say(undo.back === '[data-dash-reset]' ? 'Layout restored.' : `${undo.note.replace(/^Removed /, '')} restored.`)
    // Undo goes with the notice, so focus goes back to what was undone once the board has rendered.
    setFocusBack(undo.back)
  }

  const keyFor = (w: Widget) => (w.ch ? `ch${w.ch}` : w.id)
  /** A channel is no size: the board stays as it is drawn, hold and all. */
  const channel = (id: string, p: Partial<Widget>) => {
    const next = layout.map((x) => (x.id === id ? { ...x, ...p } : x))
    setLayout(next)
    if (held) setHold({ id: held, of: next })
  }
  /** A widget at the size it is drawn at this width. */
  const drawn = (w: Widget): Widget => {
    const s = slots?.[tier === 'grid' ? 'grid' : 'halves'].get(w.id)
    return s ? { ...w, w: tier === 'grid' ? s.w : s.w * HALF, h: s.h } : w
  }
  /**
   * The board with every widget asking for the size it is drawn at, so sizing one by hand starts from what is on
   * screen and the board stays put when it is let go. Only on the 12-column grid: a half-width board's heights would
   * not suit it. The closed trades notice keeps the size it had.
   */
  const settle = (xs: Widget[], hold: string | null) => {
    if (tier !== 'grid') return xs
    const at = pack(asksOf(xs, hold), 12)
    return xs.map((x) => ({ ...x, w: at.get(x.id)!.w, h: notice(x) ? x.h : at.get(x.id)!.h }))
  }
  /** A size picked in the widget's menu. */
  const size = (w: Widget, { w: cols, ...p }: Partial<Widget>) => {
    // At two columns, a half or full the widget already asks for keeps its span on the wide grid.
    const same = cols === undefined || (tier === 'halves' && cols <= HALF === w.w <= HALF)
    const sized = settle(layout, null).map((x) => (x.id === w.id ? { ...x, ...p, ...(same ? {} : { w: cols }) } : x))
    const next = settle(sized, w.id)
    setLayout(next)
    setHold(tier === 'grid' ? null : { id: w.id, of: next })
  }
  const canMove = (id: string, d: -1 | 1) => {
    const to = layout.findIndex((x) => x.id === id) + d
    return to >= 0 && to < layout.length
  }
  const move = (id: string, d: -1 | 1) =>
    setLayout((xs) => {
      const i = xs.findIndex((x) => x.id === id)
      const j = i + d
      if (i < 0 || j < 0 || j >= xs.length) return xs
      const out = [...xs]
      ;[out[i], out[j]] = [out[j], out[i]]
      return out
    })
  const add = (kind: WidgetKind) => {
    feedback.tap()
    const m = WIDGETS[kind]
    setLayout((xs) => [...xs, { id: `w${Date.now().toString(36)}`, kind, w: m.w, h: m.h, ch: m.reads ? 1 : 0 }])
    setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: reducedMotion() ? 'instant' : 'smooth' }), 50)
  }
  // Drag a handle (right edge: width, bottom edge: height, corner: both); the widget snaps to whole columns and rows.
  const startResize = (e: React.PointerEvent<HTMLElement>, w: Widget, axes: 'x' | 'y' | 'xy') => {
    if (e.button !== 0 || !grid.current) return
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    // xl, as the grid's classes read it: 1280px of page, so a wider window while Assistant GM is docked
    // (styles/globals.css, the xl variant).
    const wide = window.matchMedia(document.documentElement.hasAttribute('data-asgm-dock') ? '(min-width: 1680px)' : '(min-width: 1280px)').matches
    const GAP = parseFloat(getComputedStyle(grid.current).columnGap) || 8
    const colW = (grid.current.clientWidth - GAP * 11) / 12
    const x0 = e.clientX
    const y0 = e.clientY
    const { w: w0, h: h0 } = drawn(w)
    const start = settle(layout, null)
    let now = layout
    setResizing(w.id)
    // Each whole column or row it snaps to ticks (a touch screen's resize; src/shared/lib/haptics ignores the mouse).
    let at = `${w0}x${h0}`
    const onMove = (ev: PointerEvent) => {
      // Width is the desktop column span; below xl the grid is two halves, so only height changes there.
      const nextW = wide && axes !== 'y' ? Math.max(MIN_W, Math.min(12, w0 + Math.round((ev.clientX - x0) / (colW + GAP)))) : w0
      const nextH = axes !== 'x' && !notice(w) ? Math.max(MIN_H, Math.min(MAX_H, h0 + Math.round((ev.clientY - y0) / (ROW + GAP)))) : h0
      // Most moves stay inside one cell: nothing re-renders or re-saves.
      if (`${nextW}x${nextH}` === at) return
      at = `${nextW}x${nextH}`
      haptic.tick()
      now = start.map((x) => (x.id === w.id ? { ...x, ...(wide && { w: nextW }), ...(!notice(w) && { h: nextH }) } : x))
      setHold({ id: w.id, of: now })
      setLayout(now)
    }
    const onUp = () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      setResizing(null)
      if (now === layout || !wide) return
      setLayout(settle(now, w.id))
      setHold(null)
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
  }
  // A drop re-flows the grid; each widget that moved slides from where it was drawn to its new slot (on-screen
  // movement: the travel timing on the in-out curve), so the eye can follow what went where. Drawn positions are read
  // before the change, so a drop made while the last one is still sliding picks up from mid-slide.
  const flip = useRef<Map<string, DOMRect> | null>(null)
  const slides = useRef<Animation[]>([])
  const widgets = () => Array.from(grid.current?.querySelectorAll<HTMLElement>(':scope > [data-widget]') ?? [])
  useLayoutEffect(() => {
    const before = flip.current
    flip.current = null
    if (!before) return
    slides.current.forEach((a) => a.cancel())
    slides.current = []
    for (const el of widgets()) {
      const was = before.get(el.dataset.widget ?? '')
      if (!was) continue
      const now = el.getBoundingClientRect()
      const dx = was.left - now.left
      const dy = was.top - now.top
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
      slides.current.push(el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: motionMs('travel'), easing: motionToken('ease-in-out') }))
    }
  }, [layout])
  // Whether the widget being dragged was set down somewhere new: a drag that ends any other way is let go.
  const moved = useRef(false)
  const drop = (target: string) => {
    if (!drag || drag.id === target) return
    moved.current = true
    feedback.drop()
    if (!reducedMotion()) flip.current = new Map(widgets().map((el) => [el.dataset.widget ?? '', el.getBoundingClientRect()]))
    setLayout((xs) => {
      const from = xs.findIndex((x) => x.id === drag.id)
      const item = xs[from]
      const rest = xs.filter((x) => x.id !== drag.id)
      const to = rest.findIndex((x) => x.id === target)
      rest.splice(to, 0, item)
      return rest
    })
  }

  return (
    <>
      <PageHeader
        title="Dashboard"
        meta={
          undo ? (
            // What just happened and the way back, where the board's status sits. The live region below speaks it.
            <span className="inline-flex max-w-full items-center gap-0.5">
              <span className="truncate text-ff-text2">{undo.note}</span>
              <button
                ref={undoButton}
                type="button"
                onClick={restore}
                aria-label={undo.label}
                className="inline-flex h-ctl-sm shrink-0 items-center px-1.5 font-sans text-12.5 font-medium text-ff-accent hover:bg-ff-raised"
              >
                Undo
                <HapticSwitch />
              </button>
            </span>
          ) : editing ? (
            <span className="inline-flex items-baseline gap-1.5">
              <span className="text-ff-text2">Editing layout</span>
              <span className="hidden truncate lg:inline">Drag a title bar to move, an edge to resize.</span>
            </span>
          ) : undefined
        }
        actions={
          phone ? undefined : (
            <>
              {/* Edit mode's way out, the one filled button while it lasts; the way in is in the menu. */}
              {editing && (
                <Button size="sm" variant="primary" onClick={() => setEditing(false)} title="Finish editing the layout">
                  Done
                </Button>
              )}
              <LayoutMenu phone={false} editing={editing} isDefault={isDefault} onAdd={add} onEdit={() => setEditing((x) => !x)} onReset={reset} />
            </>
          )
        }
      />
      {phone && (
        <PhoneBarActions>
          <LayoutMenu phone editing={false} isDefault={isDefault} onAdd={add} onEdit={() => {}} onReset={reset} />
        </PhoneBarActions>
      )}
      <div role="status" aria-live="polite" className="sr-only">
        {said}
      </div>
      <div className="ff-canvas ff-bleed ff-gutter mt-0 min-h-[calc(100dvh-120px)] py-(--ff-gl)">
        <PlayoffTop />
        {/* Phones stack widgets at their natural height; the row grid starts at md. */}
        <div ref={grid} className={cx('ff-grid-gap grid grid-cols-1 md:auto-rows-[34px] md:grid-cols-12', editing && 'ff-grid-guides')}>
          {layout.map((w) => {
            const meta = WIDGETS[w.kind]
            const key = keyFor(w)
            const sel = selection[key] ?? {}
            const Body = meta.Body
            const at = drawn(w)
            const h = slots?.halves.get(w.id)
            const g = slots?.grid.get(w.id)
            return (
              <section
                key={w.id}
                data-widget={w.id}
                onDragOver={(e) => {
                  if (!drag) return
                  e.preventDefault()
                  if (drag.over !== w.id) {
                    // Into a new slot: a tick, as a reorder's item passes another (not over its own place).
                    if (w.id !== drag.id) haptic.tick()
                    setDrag({ ...drag, over: w.id })
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  drop(w.id)
                  setDrag(null)
                }}
                className={cx(
                  'relative flex max-h-[72dvh] min-w-0 flex-col border border-ff-line bg-ff-panel md:max-h-none',
                  drag?.id === w.id && 'ff-dragging',
                  drag && drag.over === w.id && drag.id !== w.id && 'ff-drop-before',
                  SLOT,
                  'ff-widget',
                  resizing === w.id && 'ff-resizing',
                  editing && 'ff-editing',
                )}
                style={
                  h &&
                  g &&
                  ({
                    '--hx': h.x * HALF + 1,
                    '--hy': h.y + 1,
                    '--hw': h.w * HALF,
                    '--hh': h.h,
                    '--gx': g.x + 1,
                    '--gy': g.y + 1,
                    '--gw': g.w,
                    '--gh': g.h,
                  } as React.CSSProperties)
                }
              >
                <header
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', w.id)
                    moved.current = false
                    feedback.lift()
                    setDrag({ id: w.id, over: null })
                  }}
                  onDragEnd={() => {
                    if (!moved.current) feedback.cancel()
                    setDrag(null)
                  }}
                  className="flex h-8 shrink-0 cursor-grab items-stretch border-b border-ff-line active:cursor-grabbing max-md:h-[41px]"
                >
                  {/* The channel: a control while editing; outside it, a linked widget keeps its square, read-only, so a pick
                      in one widget changing another is never a surprise. Unlinked widgets show nothing. */}
                  {editing ? <ChannelChip ch={w.ch} onClick={() => (haptic.tick(), channel(w.id, { ch: (w.ch + 1) % (CHANNELS + 1) }))} /> : w.ch > 0 && <ChannelMark ch={w.ch} />}
                  <span className={cx('flex min-w-0 flex-1 items-center gap-2 pe-2.5', !editing && w.ch > 0 ? 'ps-0' : 'ps-2.5')}>
                    <span className="ff-label truncate text-ff-text2">{(poSet && meta.poTitle) || meta.title}</span>
                    {editing && meta.reads && w.ch > 0 && <span className="hidden font-mono text-9.5 text-ff-muted lg:inline">follows channel {w.ch}</span>}
                  </span>
                  <span className="relative flex">
                    <button
                      data-menu-toggle={w.id}
                      onClick={() => setMenu(menu === w.id ? null : w.id)}
                      aria-haspopup="menu"
                      aria-expanded={menu === w.id}
                      className="ff-hit-spread flex h-full items-center px-2 max-md:min-w-11 max-md:justify-center text-ff-muted hover:bg-ff-raised hover:text-ff-text"
                      aria-label={`${meta.title}: size, channel and order`}
                      title="Size, channel and order"
                    >
                      <MoreIcon size={14} />
                    </button>
                    {menu === w.id && (
                      <Menu
                        widget={at}
                        tier={tier}
                        onChange={(p) => (p.ch === undefined ? size(w, p) : channel(w.id, p))}
                        onRemove={() => remove(w)}
                        onMove={(d) => {
                          // A step it can take ticks; one past either end of the board is silent.
                          if (canMove(w.id, d)) haptic.tick()
                          move(w.id, d)
                        }}
                        canMove={(d) => canMove(w.id, d)}
                        close={() => setMenu(null)}
                      />
                    )}
                    <button
                      onClick={() => remove(w)}
                      data-dash-remove={w.id}
                      className="ff-hit-spread flex h-full items-center px-2 max-md:min-w-11 max-md:justify-center text-ff-muted hover:bg-ff-raised hover:text-ff-neg"
                      aria-label={`Remove ${meta.title}`}
                      title="Remove"
                    >
                      <CloseIcon size={12} />
                      <HapticSwitch />
                    </button>
                  </span>
                </header>
                <div className="ff-widget-body ff-scroll min-h-0 flex-1 overflow-auto">
                  {filled(w) ? (
                    <Body sel={sel} select={(s) => setSelection((all) => ({ ...all, [key]: { ...(all[key] ?? {}), ...s } }))} w={w.w} h={w.h} />
                  ) : (
                    // About the length it will be, so the page is too.
                    <div aria-hidden style={phone ? { height: w.h * ROW } : undefined} />
                  )}
                </div>
                {/* Selection frame, in the manner of a design tool: an accent outline, square handles on the
                    right edge (width), bottom edge (height) and corner (both), and the size under the frame. */}
                <span aria-hidden className="ff-frame" />
                {(
                  [
                    ['x', 'ff-handle-e', 'width'],
                    ['y', 'ff-handle-s', 'height'],
                    ['xy', 'ff-handle-se', 'size'],
                  ] as const
                ).map(([axes, cls, what]) => (
                  <span
                    key={axes}
                    role="separator"
                    aria-label={`Resize ${meta.title} ${what}: ${at.w} columns by ${at.h} rows`}
                    title={`Drag to change ${what}`}
                    onPointerDown={(e) => startResize(e, w, axes)}
                    className={cx('ff-handle', cls, axes === 'x' && 'max-xl:hidden!')}
                  />
                ))}
                <span aria-hidden className="ff-size num">
                  {at.w} × {at.h}
                </span>
              </section>
            )
          })}
        </div>
        {layout.length === 0 && (
          <div className="flex h-64 items-center justify-center px-3">
            <Callout kind="instruction" title="The board is empty" className="max-w-[420px]">
              {phone ? (
                <>
                  Add one from the <MoreIcon size={12} className="inline align-[-1px]" /> menu in the top bar.
                </>
              ) : (
                <>
                  Add one from <span className="text-ff-text">Layout</span>, then drag and resize it in Edit layout.
                </>
              )}
            </Callout>
          </div>
        )}
      </div>
    </>
  )
}

export default DashboardView
