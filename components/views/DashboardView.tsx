import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { WIDGETS, type Selection, type WidgetKind } from '../dashboard/widgets'
import { Button, PageHeader, cx, motionMs, motionToken, reducedMotion, useHitSpread } from '../ui'
import { Callout } from '../Callout'
import { ChevronIcon, CloseIcon, MoreIcon } from '../icons'

// A modular board in the manner of a trading terminal: widgets on a 12-column
// grid, each with a width and height, reorderable by dragging the title bar,
// and linked by colour channel. Widgets on the same channel share a selection:
// pick a team in Playoff odds and the Team widget on that channel follows.

type Widget = { id: string; kind: WidgetKind; w: number; h: number; ch: number }

const STORAGE = 'ff:dash:v1'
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
/** Two columns at md (half or full width), the widget's own span from xl. */
const spanClass = (w: number) => cx(w <= 6 ? 'md:col-span-6' : 'md:col-span-12', 'xl:[grid-column:span_var(--cols)_/_span_var(--cols)]')

const DEFAULT_LAYOUT: Widget[] = [
  // Each run of widgets adds up to the 12 columns, so the board starts with no gaps.
  { id: 'w1', kind: 'matchup', w: 4, h: 15, ch: 2 },
  { id: 'w2', kind: 'odds', w: 5, h: 12, ch: 1 },
  { id: 'w3', kind: 'player', w: 3, h: 12, ch: 2 },
  { id: 'w4', kind: 'trades', w: 7, h: 9, ch: 0 },
  { id: 'w5', kind: 'team', w: 5, h: 9, ch: 1 },
  { id: 'w13', kind: 'moves', w: 4, h: 9, ch: 2 },
  { id: 'w6', kind: 'consensus', w: 4, h: 9, ch: 2 },
  { id: 'w7', kind: 'injuries', w: 4, h: 9, ch: 2 },
  { id: 'w8', kind: 'activity', w: 4, h: 9, ch: 2 },
  { id: 'w11', kind: 'props', w: 4, h: 9, ch: 2 },
  { id: 'w12', kind: 'gameday', w: 4, h: 9, ch: 0 },
  { id: 'w9', kind: 'scoreboard', w: 6, h: 7, ch: 1 },
  { id: 'w10', kind: 'standings', w: 6, h: 7, ch: 1 },
]

const load = (): Widget[] => {
  try {
    const raw = window.localStorage.getItem(STORAGE)
    if (!raw) return DEFAULT_LAYOUT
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
    className="ff-hit-spread ff-hit-wide flex h-full w-8 shrink-0 items-center justify-center border-r border-ff-line hover:bg-ff-raised"
  >
    <span className={cx('flex h-3 w-3 items-center justify-center font-mono text-[8px] leading-none', !ch && 'border border-ff-line2 text-ff-muted')} style={ch ? { background: `rgb(var(--ff-c${ch}))`, color: 'rgb(var(--ff-panel))' } : undefined}>
      {ch || ''}
    </span>
  </button>
)

/** Outside edit mode, a linked widget keeps its channel's square, read-only: it says why a pick elsewhere changes it. */
const ChannelMark = ({ ch }: { ch: number }) => (
  <span className="flex w-7 shrink-0 items-center justify-center" title={`Linked on channel ${ch}: a pick in another widget on it updates this one`}>
    <span aria-hidden className="flex h-3 w-3 items-center justify-center font-mono text-[8px] leading-none" style={{ background: `rgb(var(--ff-c${ch}))`, color: 'rgb(var(--ff-panel))' }}>
      {ch}
    </span>
    <span className="sr-only">Linked on channel {ch}</span>
  </span>
)

const Menu = ({ widget, onChange, onRemove, onMove, close }: { widget: Widget; onChange: (p: Partial<Widget>) => void; onRemove: () => void; onMove: (d: -1 | 1) => void; close: () => void }) => {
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
  const cell = (active: boolean) => cx('inline-flex h-6 min-w-[26px] items-center justify-center gap-1 border border-ff-line px-1 font-mono text-[10.5px]', active ? 'bg-ff-text text-ff-panel' : 'text-ff-text2 hover:bg-ff-raised')
  return (
    <div ref={ref} role="menu" className="absolute right-0 top-full z-40 w-[232px] border border-ff-line2 bg-ff-panel p-2 shadow-[0_8px_24px_rgba(0,0,0,0.25)]">
      <div className="ff-label mb-1">width / 12</div>
      <div className="mb-2 flex flex-wrap gap-1">
        {WIDTHS.map((w) => (
          <button key={w} className={cell(widget.w === w)} onClick={() => onChange({ w })}>
            {w}
          </button>
        ))}
      </div>
      <div className="ff-label mb-1">height</div>
      <div className="mb-2 flex gap-1">
        {HEIGHTS.map(([k, h]) => (
          <button key={k} className={cell(widget.h === h)} onClick={() => onChange({ h })}>
            {k}
          </button>
        ))}
      </div>
      <div className="ff-label mb-1">channel</div>
      <div className="mb-2 flex gap-1">
        {Array.from({ length: CHANNELS + 1 }, (_, c) => (
          <button key={c} className={cell(widget.ch === c)} onClick={() => onChange({ ch: c })}>
            {c === 0 ? '—' : c}
          </button>
        ))}
      </div>
      <div className="flex gap-1 border-t border-ff-line pt-2">
        <button className={cell(false)} onClick={() => onMove(-1)}>
          <ChevronIcon dir="left" size={10} /> move
        </button>
        <button className={cell(false)} onClick={() => onMove(1)}>
          move <ChevronIcon dir="right" size={10} />
        </button>
        <button className={cx(cell(false), 'ml-auto text-ff-neg')} onClick={onRemove}>
          remove
        </button>
      </div>
    </div>
  )
}

const DashboardView = () => {
  const [layout, setLayout] = useState<Widget[]>(DEFAULT_LAYOUT)
  const [loaded, setLoaded] = useState(false)
  const [menu, setMenu] = useState<string | null>(null)
  const [catalog, setCatalog] = useState(false)
  const [drag, setDrag] = useState<{ id: string; over: string | null } | null>(null)
  const [resizing, setResizing] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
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
  const grid = useRef<HTMLDivElement>(null)
  // Phones: the widgets' small header controls (and small controls inside them) reach out to a thumb-sized target.
  useHitSpread(grid)
  // Channel 0 is "unlinked": each such widget keeps its own selection, keyed by id.
  const [selection, setSelection] = useState<Record<string, Selection>>({})

  useEffect(() => {
    setLayout(load())
    setLoaded(true)
  }, [])
  useEffect(() => {
    if (!loaded) return
    try {
      window.localStorage.setItem(STORAGE, JSON.stringify(layout))
    } catch {
      // Layout simply does not persist in a private window.
    }
  }, [layout, loaded])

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
    // What was undone, if it can be seen; otherwise the bar's own controls. Reset hides once edit mode is left on a
    // wide screen, so undoing a reset from there lands on Edit layout. Scroll-padding keeps it clear of the header.
    const shown = (el: HTMLElement | null) => (el && el.getClientRects().length > 0 ? el : null)
    const pick = (sel: string) => shown(document.querySelector<HTMLElement>(sel))
    ;(pick(focusBack) ?? pick('[data-dash-edit]') ?? pick('[data-dash-add]'))?.focus()
  }, [focusBack])
  const replace = (next: Widget[], note: string, label: string, back: string) => {
    setUndo({ note, label, prev: layout, after: next, back })
    setLayout(next)
    say(`${note}. Undo is available.`)
  }
  const reset = () => replace(DEFAULT_LAYOUT, 'Board reset', 'Undo reset', '[data-dash-reset]')
  const remove = (w: Widget) => {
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
    setLayout(undo.prev)
    setUndo(null)
    say(undo.back === '[data-dash-reset]' ? 'Board restored.' : `${undo.note.replace(/^Removed /, '')} restored.`)
    // Undo goes with the notice, so focus goes back to what was undone once the board has rendered.
    setFocusBack(undo.back)
  }

  const keyFor = (w: Widget) => (w.ch ? `ch${w.ch}` : w.id)
  const patch = (id: string, p: Partial<Widget>) => setLayout((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)))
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
    const m = WIDGETS[kind]
    setLayout((xs) => [...xs, { id: `w${Date.now().toString(36)}`, kind, w: m.w, h: m.h, ch: m.reads ? 1 : 0 }])
    setCatalog(false)
    setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 50)
  }
  // Drag a handle (right edge: width, bottom edge: height, corner: both); the widget snaps to whole columns and rows.
  const startResize = (e: React.PointerEvent<HTMLElement>, w: Widget, axes: 'x' | 'y' | 'xy') => {
    if (e.button !== 0 || !grid.current) return
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    // xl, as the grid's classes read it: 1280px of page, so a wider window while Assistant GM is docked (tailwind.config.js).
    const wide = window.matchMedia(document.documentElement.hasAttribute('data-asgm-dock') ? '(min-width: 1680px)' : '(min-width: 1280px)').matches
    const GAP = parseFloat(getComputedStyle(grid.current).columnGap) || 8
    const colW = (grid.current.clientWidth - GAP * 11) / 12
    const x0 = e.clientX
    const y0 = e.clientY
    const { w: w0, h: h0 } = w
    setResizing(w.id)
    const onMove = (ev: PointerEvent) => {
      // Width is the desktop column span; below xl the grid is two halves, so only height changes there.
      const nextW = wide && axes !== 'y' ? Math.max(MIN_W, Math.min(12, w0 + Math.round((ev.clientX - x0) / (colW + GAP)))) : w0
      const nextH = axes !== 'x' ? Math.max(MIN_H, Math.min(MAX_H, h0 + Math.round((ev.clientY - y0) / (ROW + GAP)))) : h0
      setLayout((xs) => {
        const cur = xs.find((x) => x.id === w.id)
        // Most moves stay inside one cell: keep the same array so nothing re-renders or re-saves.
        if (!cur || (cur.w === nextW && cur.h === nextH)) return xs
        return xs.map((x) => (x.id === w.id ? { ...x, w: nextW, h: nextH } : x))
      })
    }
    const onUp = () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      setResizing(null)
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
  const drop = (target: string) => {
    if (!drag || drag.id === target) return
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
                className="inline-flex h-7 shrink-0 items-center px-1.5 font-sans text-[12.5px] font-medium text-ff-accent hover:bg-ff-raised max-md:h-10"
              >
                Undo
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
          <>
            {/* Phones have no edit mode (widgets stack, and each one's size menu and × are always there), so Reset
                stays out on the bar; on wide screens it lives in edit mode, next to Done. */}
            <Button size="sm" data-dash-reset onClick={reset} disabled={isDefault} title={isDefault ? 'The board is already the default' : 'Restore the default board (you can undo)'} className={editing ? undefined : 'md:hidden'}>
              Reset
            </Button>
            <div className="relative">
              <Button size="sm" data-dash-add onClick={() => setCatalog((c) => !c)} aria-expanded={catalog} className={cx(catalog && '!border-ff-line2 !bg-ff-raised')}>
                + Widget
              </Button>
              {catalog && (
                <div className="fixed left-[var(--ff-gl)] right-[var(--ff-gr)] top-[calc(var(--ff-top)+56px)] z-40 border border-ff-line2 bg-ff-panel shadow-[0_8px_24px_rgba(0,0,0,0.25)] md:absolute md:left-auto md:right-0 md:top-full md:mt-1 md:w-[300px]">
                  <div className="ff-label border-b border-ff-line px-3 py-1.5">add widget</div>
                  <div className="ff-scroll max-h-[60dvh] overflow-y-auto overscroll-contain">
                    {(Object.keys(WIDGETS) as WidgetKind[]).map((k) => (
                      <button key={k} onClick={() => add(k)} className="block w-full border-b border-ff-line/60 px-3 py-2 text-left last:border-0 hover:bg-ff-raised">
                        <span className="flex items-baseline justify-between">
                          <span className="text-[12.5px] text-ff-text">{WIDGETS[k].title}</span>
                          <span className="num text-[10px] text-ff-muted">
                            {WIDGETS[k].w}×{WIDGETS[k].h}
                          </span>
                        </span>
                        <span className="block text-[11px] leading-snug text-ff-muted">{WIDGETS[k].blurb}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {/* The mode's way in and out, at the trailing end: Done is the one filled button while editing. */}
            <Button size="sm" data-dash-edit variant={editing ? 'primary' : 'outline'} onClick={() => setEditing((x) => !x)} title={editing ? 'Finish editing the layout' : 'Show resize handles and grid guides'} className="hidden md:inline-flex">
              {editing ? 'Done' : 'Edit layout'}
            </Button>
          </>
        }
      />
      <div role="status" aria-live="polite" className="sr-only">
        {said}
      </div>
      <div className="ff-canvas ff-bleed ff-gutter mt-0 min-h-[calc(100dvh-120px)] py-[var(--ff-gl)]">
        {/* Phones stack widgets at their natural height; the row grid starts at md. */}
        <div ref={grid} className={cx('ff-grid-gap grid grid-cols-1 md:grid-flow-row-dense md:auto-rows-[34px] md:grid-cols-12', editing && 'ff-grid-guides')}>
          {layout.map((w) => {
            const meta = WIDGETS[w.kind]
            const key = keyFor(w)
            const sel = selection[key] ?? {}
            const Body = meta.Body
            return (
              <section
                key={w.id}
                data-widget={w.id}
                onDragOver={(e) => {
                  if (!drag) return
                  e.preventDefault()
                  if (drag.over !== w.id) setDrag({ ...drag, over: w.id })
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  drop(w.id)
                  setDrag(null)
                }}
                className={cx(
                  'relative flex max-h-[72dvh] min-w-0 flex-col border border-ff-line bg-ff-panel md:max-h-none md:[grid-row:span_var(--rows)_/_span_var(--rows)]',
                  drag?.id === w.id && 'ff-dragging',
                  drag && drag.over === w.id && drag.id !== w.id && 'ff-drop-before',
                  spanClass(w.w),
                  'ff-widget',
                  resizing === w.id && 'ff-resizing',
                  editing && 'ff-editing',
                )}
                style={{ ['--rows' as string]: w.h, ['--cols' as string]: w.w }}
              >
                <header
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', w.id)
                    setDrag({ id: w.id, over: null })
                  }}
                  onDragEnd={() => setDrag(null)}
                  className="flex h-8 shrink-0 cursor-grab items-stretch border-b border-ff-line active:cursor-grabbing max-md:h-[41px]"
                >
                  {/* The channel: a control while editing; outside it, a linked widget keeps its square, read-only, so a pick
                      in one widget changing another is never a surprise. Unlinked widgets show nothing. */}
                  {editing ? <ChannelChip ch={w.ch} onClick={() => patch(w.id, { ch: (w.ch + 1) % (CHANNELS + 1) })} /> : w.ch > 0 && <ChannelMark ch={w.ch} />}
                  <span className={cx('flex min-w-0 flex-1 items-center gap-2 pr-2.5', !editing && w.ch > 0 ? 'pl-0' : 'pl-2.5')}>
                    <span className="ff-label truncate text-ff-text2">{meta.title}</span>
                    {editing && meta.reads && w.ch > 0 && <span className="hidden font-mono text-[9.5px] text-ff-muted lg:inline">follows channel {w.ch}</span>}
                  </span>
                  <span className="relative flex">
                    <button
                      data-menu-toggle={w.id}
                      onClick={() => setMenu(menu === w.id ? null : w.id)}
                      aria-haspopup="menu"
                      aria-expanded={menu === w.id}
                      className="ff-hit-spread ff-hit-wide flex h-full items-center px-2 text-ff-muted hover:bg-ff-raised hover:text-ff-text"
                      aria-label={`${meta.title}: size, channel and order`}
                      title="Size, channel and order"
                    >
                      <MoreIcon size={14} />
                    </button>
                    {menu === w.id && (
                      <Menu
                        widget={w}
                        onChange={(p) => patch(w.id, p)}
                        onRemove={() => remove(w)}
                        onMove={(d) => move(w.id, d)}
                        close={() => setMenu(null)}
                      />
                    )}
                    <button
                      onClick={() => remove(w)}
                      data-dash-remove={w.id}
                      className="ff-hit-spread ff-hit-wide flex h-full items-center px-2 text-ff-muted hover:bg-ff-raised hover:text-ff-neg"
                      aria-label={`Remove ${meta.title}`}
                      title="Remove"
                    >
                      <CloseIcon size={12} />
                    </button>
                  </span>
                </header>
                <div className="ff-widget-body ff-scroll min-h-0 flex-1 overflow-auto">
                  <Body sel={sel} select={(s) => setSelection((all) => ({ ...all, [key]: { ...(all[key] ?? {}), ...s } }))} w={w.w} h={w.h} />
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
                    aria-label={`Resize ${meta.title} ${what}: ${w.w} columns by ${w.h} rows`}
                    title={`Drag to change ${what}`}
                    onPointerDown={(e) => startResize(e, w, axes)}
                    className={cx('ff-handle', cls, axes === 'x' && 'max-xl:!hidden')}
                  />
                ))}
                <span aria-hidden className="ff-size num">
                  {w.w} × {w.h}
                </span>
              </section>
            )
          })}
        </div>
        {layout.length === 0 && (
          <div className="flex h-64 items-center justify-center px-3">
            <Callout kind="instruction" title="The board is empty" className="max-w-[420px]">
              Add a widget with <span className="text-ff-text">+ Widget</span> above, then drag and resize it in Edit layout.
            </Callout>
          </div>
        )}
      </div>
    </>
  )
}

export default DashboardView
