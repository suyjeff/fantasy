import React, { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { belowViewport, FitEdge, useDeviceFit, useScreenFit } from './deviceFit'
import { canFreeze, lockScroll, scrollFrozen, scrollHeld } from './scrollLock'
import { cx } from './cx'
import { motionMs, reducedMotion } from './hooks'
import { sheetFeel } from './sheetFeel'

// A phone sheet whose swipe is the browser's own scroll, after React Aria's Sheet
// (react-aria-components, Apache-2.0). The sheet sits in a scroll container two
// screens long with mandatory snapping: one snap rests the sheet on screen, the
// others rest it just off. Dragging is native scrolling, so momentum, flicks and
// rubber-banding behave exactly as the platform does, and content scrolled to its
// edge hands the gesture on to the sheet (scroll chaining). An IntersectionObserver
// reports when the sheet has fully left the screen, and that is the dismissal.
//
// A bottom sheet arrives and leaves on the native sheet's spring rather than the browser's
// smooth scroll; a swipe is still the platform's own. It comes in two fits, chosen where it
// is used. `device`, for a glance at something (a player, a team, a game): it fits the phone,
// after rounded-drawer (MIT; see deviceFit.tsx), floating an inset clear of the screen's sides
// and foot, its outline following the display's corners. `square`, for a workspace that takes
// the screen (settings, Assistant GM, the trade builder, the power-rank reveal): the house's
// square panel, edge to edge.
//
// In iOS 26 Safari on a known iPhone (deviceFit's ScreenFit.aligned) either fit runs under the
// translucent toolbar to the screen's foot: the page is frozen at the document's origin while
// it is up (scrollLock), and the layer is placed from that origin, as tall as the screen,
// rather than fixed to the viewport, which stops above the toolbar. Its controls stay above
// the toolbar: --ff-rd-under is how far the toolbar reaches into the panel, which the panels'
// foot padding (ff-rd-foot, ff-sq-foot in fantasy.css) and the composer take.
//
// Safari paints under its toolbar only what is placed against the initial containing block: a
// layer inside anything fixed (or transformed, or otherwise a containing block) is clipped at
// the layout viewport's foot, the toolbar's top edge. So that layer is rendered into body
// (BodyLayer, below), as rounded-drawer's portal is, inside a copy of the app's `.ff` root, so
// its styles, theme and density hold as they did in place.

export type SwipeSheetHandle = {
  /** Slide the sheet off screen, then report it dismissed. */
  dismiss: () => void
  /** A sheet mounted `held`: show `px` of it, as a finger drags it in from outside the sheet. */
  track: (px: number) => void
  /** A sheet mounted `held`: let go at `v` px/s (positive toward open), springing open or away as a swipe would. */
  release: (v: number) => void
}

type Side = 'bottom' | 'left'
export type SheetFit = 'device' | 'square'

// The native iOS sheet's spring, as rounded-drawer fits it: unit mass, stiffness 400,
// damping 42 (a touch over critical, so it settles without overshooting).
const STIFFNESS = 400
const DAMPING = 42

// The stage clips what its panel holds (see below) but not the panel's own shadow: it reaches this far above the
// panel's top, as far as the square sheets' drop shadow casts up (0 -8px 40px, the Assistant's 0 -12px 40px -8px).
const SHADOW_ROOM = '48px'

// iOS Safari paints content behind its toolbar, below what even 100lvh reports, so a
// bottom sheet needs extra travel to leave the screen entirely (React Aria's figure).
const iosSafari = () => {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  const ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)
}

// The status bar's tint (.ff-sbtint) is one strip shared by every sheet under the toolbar: it follows the scrim that
// shows most, so a sheet opened over another (a share sheet over the trade builder) never fades it while the scrim
// beneath is still full. Each sheet's share, by sheet, while it is up.
const tints = new Map<object, number>()
const tintStrip = (key: object, shown: number | null) => {
  if (shown == null) tints.delete(key)
  else tints.set(key, shown)
  const el = document.querySelector<HTMLElement>('.ff-sbtint')
  // Back to full once none is up (the page unfreezes, hiding it, then).
  if (el) el.style.opacity = tints.size ? String(Math.max(...tints.values())) : ''
}

const SwipeSheet = forwardRef<
  SwipeSheetHandle,
  {
    side: Side
    /** A bottom sheet's shape: inset and rounded to the phone, or square and edge to edge (see above). */
    fit?: SheetFit
    /** Called once the sheet is off screen, by swipe or by dismiss(). */
    onDismissed: () => void
    /** Mount just off screen and stay there for track() and release() (a drag from outside, the phone's top bar),
     *  rather than springing in. */
    held?: boolean
    /** The overlay's stacking, e.g. "z-50". */
    className?: string
    backdropClassName: string
    panelClassName: string
    panelProps?: React.HTMLAttributes<HTMLDivElement>
    panelRef?: React.Ref<HTMLDivElement>
    children: ReactNode
  }
>(({ side, fit: shape = 'device', onDismissed, held = false, className, backdropClassName, panelClassName, panelProps, panelRef, children }, ref) => {
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement | null>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const done = useRef(false)
  const dismissedRef = useRef(onDismissed)
  dismissedRef.current = onDismissed
  const y = side === 'bottom'
  const screen = useScreenFit()
  // Run to the screen's foot, under the toolbar (see above). Decided as the sheet mounts and kept for its life: the
  // page lock is decided as it is taken and kept while held, and the layout has to match it (placed from the
  // document's origin only on a frozen page), so a rotation or a zoom while the sheet is up changes neither, nor the
  // travel and the dismissal margin below, which are read once. A page already held the other way (a sheet up since
  // before the screen became aligned) keeps this one in the viewport.
  const mounted = useRef<boolean | null>(null)
  mounted.current ??= y && !!screen?.aligned && canFreeze() && (!scrollHeld() || scrollFrozen())
  const aligned = mounted.current
  const [iosPad] = useState(() => (side === 'bottom' && iosSafari() ? 'calc(100lvh - 100svh + 58px)' : '0px'))
  // Below the viewport, iOS Safari still paints: the travel a sheet needs to leave the screen entirely. A sheet that
  // runs to the screen's foot already has it.
  const pad = aligned ? '0px' : iosPad
  const padPx = useRef<{ pad: string; px: number } | null>(null)
  const square = !y || shape === 'square'
  // A device sheet takes the phone's outline; the square ones (and the side drawer) stay square against the edge.
  // Its foot meets the screen's only where it runs there: a sheet kept in the viewport on an aligned screen stops above
  // the toolbar, so its foot takes the sheet's own corner.
  const fit = useDeviceFit(panel, !square, aligned || !screen?.aligned)
  const glide = useRef<{ v: number; stop: (resnap?: boolean) => void } | null>(null)
  // The sheet's size along the swipe, kept by a ResizeObserver so scrolling never reads layout.
  const size = useRef(1)
  const fallback = useRef<number | undefined>(undefined)
  // While a finger outside the sheet drags it (held), the scroll position it rests at off screen; null once let go.
  const hold = useRef<number | null>(null)
  // The tick at the line where letting go changes the outcome (half shown), as the finger crosses it or, on iOS, as it
  // lifts (sheetFeel).
  const feel = useRef<ReturnType<typeof sheetFeel> | undefined>(undefined)
  feel.current ??= sheetFeel()

  const finish = () => {
    if (done.current) return
    done.current = true
    dismissedRef.current()
  }
  // The two resting positions, in px: on screen, and the far end of travel off it.
  const positions = () => {
    const el = scroller.current!
    const max = y ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth
    return y ? { open: max, gone: 0 } : { open: 0, gone: max }
  }
  // How much of the sheet is on screen, 0–1, from the scroll position alone.
  const shown = () => {
    const el = scroller.current
    if (!el) return 0
    const at = y ? el.scrollTop - (positions().open - size.current) : size.current - el.scrollLeft
    return Math.max(0, Math.min(1, at / size.current))
  }
  const at = () => (y ? scroller.current!.scrollTop : scroller.current!.scrollLeft)
  const place = (to: number) => {
    const el = scroller.current!
    if (y) el.scrollTop = to
    else el.scrollLeft = to
  }
  // Snapping holds the scroll to its resting points, so it is off while the spring drives it.
  const snapping = (on: boolean) => {
    if (scroller.current) scroller.current.style.scrollSnapType = on ? `${y ? 'y' : 'x'} mandatory` : 'none'
  }
  // The scroll position at which the sheet has just left the screen (the strip behind the iOS toolbar counting as on
  // it), so a spring there spends all its travel in view.
  const justGone = () => {
    const el = scroller.current!
    const sheet = panel.current
    if (!sheet) return positions().gone
    const r = sheet.getBoundingClientRect()
    const s = el.getBoundingClientRect()
    if (!y) return Math.min(positions().gone, at() + (r.right - s.left) + 1)
    if (padPx.current?.pad !== pad) padPx.current = { pad, px: toPx(pad) }
    return Math.max(0, at() - (s.bottom + padPx.current.px - r.top) - 1)
  }
  // Glide the scroll to `to` on the spring, keeping any speed a glide in progress had. A touch or a wheel on the
  // sheet stops it where it is and hands over to the finger (see the mount effect below).
  const springTo = (to: number, then?: () => void, v0?: number) => {
    const from = at()
    const v = v0 ?? glide.current?.v ?? 0
    glide.current?.stop(false)
    snapping(false)
    let x = from - to
    let last = performance.now()
    let raf = 0
    const g = {
      v,
      stop: (resnap = true) => {
        cancelAnimationFrame(raf)
        if (glide.current === g) glide.current = null
        if (resnap) snapping(true)
      },
    }
    const step = (now: number) => {
      // A frame's timestamp is when the frame began, which after a long render (the sheet's own mount) can be earlier
      // than the call above: a negative step runs the spring backwards and flings it past its end in one frame.
      const dt = Math.min(0.05, Math.max(0, now - last) / 1000)
      last = Math.max(last, now)
      // Small fixed steps keep the integration steady through a dropped frame.
      const n = Math.max(1, Math.ceil(dt / 0.004))
      for (let i = 0; i < n; i++) {
        g.v += (-STIFFNESS * x - DAMPING * g.v) * (dt / n)
        x += g.v * (dt / n)
      }
      if (Math.abs(x) < 0.5 && Math.abs(g.v) < 30) {
        place(to)
        g.stop()
        then?.()
        return
      }
      place(to + x)
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    glide.current = g
  }

  const dismiss = () => {
    if (done.current || !scroller.current) return
    // Under reduced motion it fades out where it is (and fades in on arrival: .ff-swipe in fantasy.css).
    if (reducedMotion()) {
      root.current?.setAttribute('data-leaving', '')
      window.clearTimeout(fallback.current)
      fallback.current = window.setTimeout(finish, motionMs('reveal'))
      return
    }
    springTo(justGone(), finish)
    // The observer closes it as it leaves. This covers a browser that never lets it get there, unless
    // the sheet has been grabbed and pulled back meanwhile.
    window.clearTimeout(fallback.current)
    fallback.current = window.setTimeout(() => shown() < 0.05 && finish(), 900)
  }
  // Scroll units per px toward open: a bottom sheet opens as its scroll grows, the side drawer as it shrinks.
  const toward = y ? 1 : -1
  const track = (px: number) => {
    const base = hold.current
    if (base == null || done.current || !scroller.current) return
    const { open } = positions()
    place(Math.max(Math.min(open, base), Math.min(Math.max(open, base), base + toward * Math.max(0, px))))
    feel.current!.tracked(shown())
  }
  // Open on a flick toward open, away on one back, else by whether half the sheet shows: what the snap points decide
  // for a swipe on the sheet itself. The spring carries on at the finger's speed.
  const release = (v: number) => {
    if (hold.current == null || done.current || !scroller.current) return
    hold.current = null
    const open = v > 400 || (v > -400 && shown() >= 0.5)
    feel.current!.released(open)
    const sv = toward * Math.max(-4000, Math.min(4000, v))
    if (open) springTo(positions().open, undefined, sv)
    else springTo(justGone(), finish, sv)
  }
  useImperativeHandle(ref, () => ({ dismiss, track, release }))

  // Under the toolbar: freeze the page at the document's origin (taken here as well as by the sheet's modal, so it is
  // frozen before anything below is measured). The layer, in body, is placed against the initial containing block,
  // whose origin is then the document's.
  useLayoutEffect(() => {
    if (!aligned) return
    return lockScroll(true)
  }, [aligned])

  // Mount just off screen, then spring in: the same travel a swipe makes. Under reduced motion it is in place at once
  // and fades in (.ff-swipe).
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    if (reducedMotion()) {
      place(positions().open)
      return
    }
    snapping(false)
    place(positions().open)
    place(justGone())
    if (held) {
      // Rests just off screen, measured now, for the finger to bring in (track) and let go (release).
      hold.current = at()
      if (panel.current) size.current = (y ? panel.current.offsetHeight : panel.current.offsetWidth) || 1
    } else springTo(positions().open)
    // A touch or a wheel mid-glide catches the sheet where it is drawn. Snapping stays off while it is in hand: turned
    // back on between its resting points it would re-snap at once, jumping the sheet out from under the finger. Once
    // the finger is up and the scroll has come to rest (any momentum spent), the spring takes it to whichever resting
    // point is nearer and turns snapping back on there.
    let caught = false
    let touching = false
    let rest = 0
    const settle = () => {
      window.clearTimeout(rest)
      rest = window.setTimeout(() => {
        if (!caught || touching) return
        caught = false
        // A tap that started something else meanwhile (a tap outside, which dismisses) has its own glide.
        if (glide.current || done.current) return
        if (shown() >= 0.5) springTo(positions().open)
        else springTo(justGone(), finish)
      }, 120)
    }
    // The touches' targets, which hear their own end even once a re-render has taken them out of the document (and the
    // end no longer reaches the scroller or the window).
    let targets: EventTarget[] = []
    const unwatch = () => {
      for (const t of targets) {
        t.removeEventListener('touchend', lift)
        t.removeEventListener('touchcancel', lift)
      }
      targets = []
    }
    const grab = (e: Event) => {
      if (e.type === 'touchstart') {
        touching = true
        feel.current!.grab(shown())
        if (e.target && !targets.includes(e.target)) {
          targets.push(e.target)
          e.target.addEventListener('touchend', lift, { passive: true })
          e.target.addEventListener('touchcancel', lift, { passive: true })
        }
      }
      if (!glide.current) return
      glide.current.stop(false)
      caught = true
      if (e.type === 'wheel') settle()
    }
    // In hand until the last finger is up: lifting one of two leaves the sheet held.
    function lift(e: Event) {
      touching = ((e as TouchEvent).touches?.length ?? 0) > 0
      if (!touching) feel.current!.lift(shown(), performance.now())
      if (touching) return
      unwatch()
      if (caught) settle()
    }
    const scrolled = () => caught && !touching && settle()
    el.addEventListener('touchstart', grab, { passive: true })
    el.addEventListener('wheel', grab, { passive: true })
    // On the window too, captured, so an end nothing passes on still lets go.
    window.addEventListener('touchend', lift, { passive: true, capture: true })
    window.addEventListener('touchcancel', lift, { passive: true, capture: true })
    el.addEventListener('scroll', scrolled, { passive: true })
    return () => {
      glide.current?.stop(false)
      window.clearTimeout(rest)
      unwatch()
      el.removeEventListener('touchstart', grab)
      el.removeEventListener('wheel', grab)
      window.removeEventListener('touchend', lift, { capture: true })
      window.removeEventListener('touchcancel', lift, { capture: true })
      el.removeEventListener('scroll', scrolled)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Backdrop follows how much of the sheet shows; a dismissal is the sheet (all but a sliver) gone.
  useEffect(() => {
    const el = scroller.current
    const sheet = panel.current
    if (!el || !sheet) return
    // Under the toolbar the status bar's tint (.ff-sbtint, shown while the page is frozen) is this scrim at the screen's
    // top, so it fades with it as the sheet is dragged (or with the one beneath, where that shows more: tintStrip);
    // written to the strip itself, never a variable everything inherits.
    const key = {}
    // From a scroll (the sheet moved) or a resize (the line moved under it): only the first can tick.
    const shade = (byScroll: boolean) => {
      const s = shown()
      if (scroller.current) feel.current!.moved(s, toward * at(), performance.now(), byScroll)
      if (backdrop.current) backdrop.current.style.opacity = String(s)
      if (aligned) tintStrip(key, s)
    }
    const ro = new ResizeObserver(() => {
      size.current = (y ? sheet.offsetHeight : sheet.offsetWidth) || 1
      shade(false)
    })
    ro.observe(sheet)
    const scrolled = () => shade(true)
    el.addEventListener('scroll', scrolled, { passive: true })
    let entered = false
    const io = new IntersectionObserver(
      ([entry]) => {
        // Entered once at least 1% has shown, so the first sliver of the entrance never reads as a dismissal.
        entered ||= entry.intersectionRatio >= 0.01
        // Under 1% left on screen counts as gone: a snap can land a fraction of a pixel short of the edge.
        // A finger dragging it from outside (held) may take it back off screen and bring it in again.
        if (entered && entry.intersectionRatio < 0.01 && hold.current == null) finish()
      },
      // Count the strip behind the iOS toolbar as on screen (below the viewport), so the sheet closes only once truly gone.
      { threshold: [0, 0.01, 1], rootMargin: `0px 0px ${y ? (aligned ? belowViewport() : toPx(pad)) : 0}px 0px` },
    )
    io.observe(sheet)
    return () => {
      if (aligned) tintStrip(key, null)
      ro.disconnect()
      el.removeEventListener('scroll', scrolled)
      io.disconnect()
      window.clearTimeout(fallback.current)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const setPanel = (node: HTMLDivElement | null) => {
    panel.current = node
    if (typeof panelRef === 'function') panelRef(node)
    else if (panelRef) (panelRef as React.MutableRefObject<HTMLDivElement | null>).current = node
  }
  const tapOutside = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) dismiss()
  }
  const P = pad
  const marker = (style: React.CSSProperties) => <div aria-hidden style={{ position: 'absolute', pointerEvents: 'none', ...style }} />
  // The screen's height for the layout below (--ff-rd-h, which the panels' heights use too), the gap under the panel,
  // and how far the toolbar reaches into it (--ff-rd-under, for the controls at its foot).
  const vars = {
    '--ff-rd-h': aligned ? 'var(--ff-rd-screen-bottom)' : '100dvh',
    '--ff-rd-gap': square ? '0px' : 'var(--ff-rd-inset, 8px)',
    '--ff-rd-under': aligned ? 'max(0px, calc(var(--ff-rd-screen-bottom) - var(--ff-rd-gap) - var(--ff-rd-visible-bottom)))' : '0px',
  } as React.CSSProperties
  // Placed from the document's origin under the toolbar, else fixed to the viewport.
  const layer: React.CSSProperties = aligned ? { position: 'absolute', top: 0, left: 0, width: '100%', height: 'var(--ff-rd-screen-bottom)', ...vars } : vars

  const content = (
    <div ref={root} data-fit={y ? (square ? 'square' : 'device') : undefined} data-aligned={aligned || undefined} className={cx('ff-swipe', !aligned && 'fixed inset-0', className)} style={layer}>
      <div ref={backdrop} className={cx('absolute inset-0', backdropClassName)} style={{ opacity: 0 }} />
      <div
        ref={scroller}
        className="absolute inset-0"
        style={{
          overflowX: y ? 'hidden' : 'auto',
          overflowY: y ? 'auto' : 'hidden',
          scrollSnapType: `${y ? 'y' : 'x'} mandatory`,
          overscrollBehavior: 'contain',
          scrollbarWidth: 'none',
        }}
      >
        {y ? (
          <div style={{ position: 'relative', height: `calc(2 * var(--ff-rd-h) + ${P})` }}>
            {/* Gone: the top of travel. */}
            {marker({ top: 0, left: 0, width: 1, height: 'var(--ff-rd-h)', scrollSnapAlign: 'start' })}
            <div
              onClick={tapOutside}
              // A device sheet floats in an inset, clear of the screen's sides and foot (and a landscape notch).
              className={square ? undefined : 'ff-rd-stage'}
              style={{
                position: 'absolute',
                // From SHADOW_ROOM above the screen's top when open (off screen there), so the panel's shadow falls
                // inside the clip rather than being cut into a band along the stage's top edge.
                top: `calc(var(--ff-rd-h) + ${P} - ${SHADOW_ROOM})`,
                left: 0,
                width: '100%',
                height: `calc(var(--ff-rd-h) + ${SHADOW_ROOM})`,
                // Something positioned against the sheet from inside its scrolling body (a screen-reader-only label far
                // down a list) escapes that body's clip; clipped here, it never lengthens the travel, which would put
                // the open position past the sheet and leave the backdrop clear. The stage's foot is the travel's end.
                overflow: 'clip',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-end',
              }}
            >
              <div ref={setPanel} {...panelProps} className={cx('relative', panelClassName)}>
                {/* Just gone: the sheet's top at the bottom of the screen, so half the sheet's height decides a slow drag. */}
                {marker({ top: 0, left: 0, width: 1, height: 1, scrollSnapAlign: 'start', scrollMarginTop: `calc(var(--ff-rd-h) + ${P})` })}
                <FitEdge d={fit} />
                {children}
              </div>
            </div>
            {/* Open: the stage fills the screen. */}
            {marker({ top: `calc(var(--ff-rd-h) + ${P})`, left: 0, width: 1, height: 'var(--ff-rd-h)', scrollSnapAlign: 'end' })}
          </div>
        ) : (
          <div style={{ position: 'relative', width: '200vw', height: '100%' }}>
            {/* Open: the stage fills the screen. */}
            {marker({ top: 0, left: 0, width: '100vw', height: 1, scrollSnapAlign: 'start' })}
            <div onClick={tapOutside} style={{ position: 'absolute', top: 0, left: 0, width: '100vw', height: '100%', display: 'flex' }}>
              <div ref={setPanel} {...panelProps} className={cx('relative', panelClassName)}>
                {/* Just gone: the sheet's right edge at the left of the screen. */}
                {marker({ top: 0, right: 0, width: 1, height: 1, scrollSnapAlign: 'end', scrollMarginRight: '100vw' })}
                {children}
              </div>
            </div>
            {/* Gone: the far end of travel. */}
            {marker({ top: 0, left: '100vw', width: '100vw', height: 1, scrollSnapAlign: 'end' })}
          </div>
        )}
      </div>
    </div>
  )
  return aligned ? <BodyLayer>{content}</BodyLayer> : content
})
SwipeSheet.displayName = 'SwipeSheet'

/**
 * Renders a sheet's layer into body, so nothing it is drawn in can clip it short of the screen's foot (see above). It
 * goes inside a copy of the `.ff` root it was rendered in (its class, with the theme, the type and the text colour,
 * and its data attributes), kept in step with it, and `display: contents`, so it is no box of its own: the layer's
 * containing block stays the initial one, and every `.ff` style and custom property applies as it did in place.
 * React's context, events and focus are the tree's, as for any portal; the layers stack by when they opened.
 */
const BodyLayer = ({ children }: { children: ReactNode }) => {
  const anchor = useRef<HTMLSpanElement>(null)
  const [scope, setScope] = useState<Record<string, string>>({ className: 'ff' })
  useLayoutEffect(() => {
    const from = anchor.current?.closest<HTMLElement>('.ff')
    if (!from) return
    const read = () => {
      const next: Record<string, string> = { className: from.className }
      for (const a of Array.from(from.attributes)) if (a.name.startsWith('data-')) next[a.name] = a.value
      setScope((prev) => (Object.keys(next).length === Object.keys(prev).length && Object.keys(next).every((k) => prev[k] === next[k]) ? prev : next))
    }
    read()
    const watch = new MutationObserver(read)
    watch.observe(from, { attributes: true })
    return () => watch.disconnect()
  }, [])
  return (
    <>
      <span ref={anchor} hidden />
      {typeof document !== 'undefined' &&
        createPortal(
          <div {...scope} data-ff-layer="" style={{ display: 'contents' }}>
            {children}
          </div>,
          document.body,
        )}
    </>
  )
}

/** Resolve a CSS length (calc with viewport units) to px by measuring it. */
const toPx = (length: string) => {
  if (length === '0px') return 0
  const probe = document.createElement('div')
  probe.style.cssText = `position:absolute;top:0;left:0;visibility:hidden;contain:strict;height:${length}`
  document.body.appendChild(probe)
  const px = probe.getBoundingClientRect().height
  probe.remove()
  return px
}

export default SwipeSheet
