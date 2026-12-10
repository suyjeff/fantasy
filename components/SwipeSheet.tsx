import React, { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { FitEdge, useDeviceFit } from './deviceFit'
import { cx, motionMs, reducedMotion } from './ui'

// A phone sheet whose swipe is the browser's own scroll, after React Aria's Sheet
// (react-aria-components, Apache-2.0). The sheet sits in a scroll container two
// screens long with mandatory snapping: one snap rests the sheet on screen, the
// others rest it just off. Dragging is native scrolling, so momentum, flicks and
// rubber-banding behave exactly as the platform does, and content scrolled to its
// edge hands the gesture on to the sheet (scroll chaining). An IntersectionObserver
// reports when the sheet has fully left the screen, and that is the dismissal.
//
// A bottom sheet fits the phone, after rounded-drawer (MIT; see deviceFit.tsx): it floats
// an inset clear of the screen's sides and foot, its outline follows the display's
// corners, and it arrives and leaves on the native sheet's spring rather than the
// browser's smooth scroll. A swipe is still the platform's own.

export type SwipeSheetHandle = {
  /** Slide the sheet off screen, then report it dismissed. */
  dismiss: () => void
}

type Side = 'bottom' | 'left'

// The native iOS sheet's spring, as rounded-drawer fits it: unit mass, stiffness 400,
// damping 42 (a touch over critical, so it settles without overshooting).
const STIFFNESS = 400
const DAMPING = 42

// iOS Safari paints content behind its toolbar, below what even 100lvh reports, so a
// bottom sheet needs extra travel to leave the screen entirely (React Aria's figure).
const iosSafari = () => {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  const ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)
}

const SwipeSheet = forwardRef<
  SwipeSheetHandle,
  {
    side: Side
    /** Called once the sheet is off screen, by swipe or by dismiss(). */
    onDismissed: () => void
    /** The overlay's stacking, e.g. "z-50". */
    className?: string
    backdropClassName: string
    panelClassName: string
    panelProps?: React.HTMLAttributes<HTMLDivElement>
    panelRef?: React.Ref<HTMLDivElement>
    children: ReactNode
  }
>(({ side, onDismissed, className, backdropClassName, panelClassName, panelProps, panelRef, children }, ref) => {
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement | null>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const done = useRef(false)
  const dismissedRef = useRef(onDismissed)
  dismissedRef.current = onDismissed
  const [pad] = useState(() => (side === 'bottom' && iosSafari() ? 'calc(100lvh - 100svh + 58px)' : '0px'))
  const padPx = useRef<number | null>(null)
  const y = side === 'bottom'
  // Every bottom sheet is a phone's, and fits it; the side drawer stays square against its edge.
  const fit = useDeviceFit(panel, y)
  const glide = useRef<{ v: number; stop: (resnap?: boolean) => void } | null>(null)
  // The sheet's size along the swipe, kept by a ResizeObserver so scrolling never reads layout.
  const size = useRef(1)
  const fallback = useRef<number>()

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
    padPx.current ??= toPx(pad)
    return Math.max(0, at() - (s.bottom + padPx.current - r.top) - 1)
  }
  // Glide the scroll to `to` on the spring, keeping any speed a glide in progress had. A touch or a wheel on the
  // sheet stops it where it is and hands over to the finger and the snap points.
  const springTo = (to: number, then?: () => void) => {
    const from = at()
    const v = glide.current?.v ?? 0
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
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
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
  useImperativeHandle(ref, () => ({ dismiss }))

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
    springTo(positions().open)
    const stop = () => glide.current?.stop()
    el.addEventListener('touchstart', stop, { passive: true })
    el.addEventListener('wheel', stop, { passive: true })
    return () => {
      glide.current?.stop(false)
      el.removeEventListener('touchstart', stop)
      el.removeEventListener('wheel', stop)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Backdrop follows how much of the sheet shows; a dismissal is the sheet (all but a sliver) gone.
  useEffect(() => {
    const el = scroller.current
    const sheet = panel.current
    if (!el || !sheet) return
    const shade = () => {
      if (backdrop.current) backdrop.current.style.opacity = String(shown())
    }
    const ro = new ResizeObserver(() => {
      size.current = (y ? sheet.offsetHeight : sheet.offsetWidth) || 1
      shade()
    })
    ro.observe(sheet)
    el.addEventListener('scroll', shade, { passive: true })
    let entered = false
    const io = new IntersectionObserver(
      ([entry]) => {
        // Entered once at least 1% has shown, so the first sliver of the entrance never reads as a dismissal.
        entered ||= entry.intersectionRatio >= 0.01
        // Under 1% left on screen counts as gone: a snap can land a fraction of a pixel short of the edge.
        if (entered && entry.intersectionRatio < 0.01) finish()
      },
      // Count the strip behind the iOS toolbar as on screen, so the sheet closes only once truly gone.
      { threshold: [0, 0.01, 1], rootMargin: `0px 0px ${y ? toPx(pad) : 0}px 0px` },
    )
    io.observe(sheet)
    return () => {
      ro.disconnect()
      el.removeEventListener('scroll', shade)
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

  return (
    <div ref={root} className={cx('ff-swipe fixed inset-0', className)}>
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
          <div style={{ position: 'relative', height: `calc(200dvh + ${P})` }}>
            {/* Gone: the top of travel. */}
            {marker({ top: 0, left: 0, width: 1, height: '100dvh', scrollSnapAlign: 'start' })}
            <div
              onClick={tapOutside}
              // The inset the sheet floats in, clear of the screen's sides and foot (and a landscape notch).
              className="ff-rd-stage"
              style={{
                position: 'absolute',
                top: `calc(100dvh + ${P})`,
                left: 0,
                width: '100%',
                height: '100dvh',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-end',
              }}
            >
              <div ref={setPanel} {...panelProps} className={cx('relative', panelClassName)}>
                {/* Just gone: the sheet's top at the bottom of the screen, so half the sheet's height decides a slow drag. */}
                {marker({ top: 0, left: 0, width: 1, height: 1, scrollSnapAlign: 'start', scrollMarginTop: `calc(100dvh + ${P})` })}
                <FitEdge d={fit} />
                {children}
              </div>
            </div>
            {/* Open: the stage fills the screen. */}
            {marker({ top: `calc(100dvh + ${P})`, left: 0, width: 1, height: '100dvh', scrollSnapAlign: 'end' })}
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
})
SwipeSheet.displayName = 'SwipeSheet'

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
