import React, { useEffect, useRef, type ReactNode } from 'react'
import { STICK_MIN, columnEnters, stickCut, stickMax } from '@/shared/lib/stickyScroll'
import { FadeStrip, cx } from '@/shared/ds'

/** A data column coming into view in a sticky table: its `data-col` key, its place among the data columns, its head. */
export type ColumnEnter = { key: string; index: number; el: HTMLElement; scroller: HTMLElement }
type ColumnListener = (e: ColumnEnter) => void

const listeners = new Set<ColumnListener>()
/**
 * Every sticky table's columns as they come into view, app-wide (each table's own `onColumnEnter` gets its own): the
 * hook for anything that responds to the scroll as a whole, such as a light tick. Returns the unsubscribe.
 */
export const subscribeColumnEnter = (fn: ColumnListener) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** A node that is, or holds, a data column's head or a first-column cell. */
const carries = (n: Node) => n instanceof Element && (n.matches('[data-col], .ff-stick') || !!n.querySelector('[data-col], .ff-stick'))
/** Whether a mutation can change the first column's width or the heads in the table. */
const matters = (r: MutationRecord) => {
  const at = r.target instanceof Element ? r.target : r.target.parentElement
  if (at?.closest('.ff-stick')) return true
  if (r.type !== 'childList') return false
  for (const n of r.addedNodes) if (carries(n)) return true
  for (const n of r.removedNodes) if (carries(n)) return true
  return false
}

/** Whether the browser drives the column's width off the scroll itself (styles/fantasy.css, .ff-stick-scroll). */
const scrollDriven = () => typeof CSS !== 'undefined' && !!CSS.supports?.('animation-timeline: scroll()')

/**
 * The box for a table that scrolls sideways under a sticky first column. Mark the first column's head and cells
 * `ff-stick` (with their sticky classes) and wrap what each holds in `ff-stick-name`; mark each data column's head
 * `data-col="<key>"`. As the table scrolls, the first column gives up width one pixel per pixel scrolled (down to
 * STICK_MIN of contents, the names cut to an ellipsis), so more of the data shows, and takes it back at the start.
 * The column is clipped, never resized, so the table's layout and scroll range hold still. Where the browser can,
 * the scroll drives it in CSS; elsewhere one passive listener writes a CSS variable once a frame. No re-render either
 * way. The full names stay a tap away: every such row opens its team.
 *
 * `onColumnEnter` fires as a data column comes into view past the first column (not for those in view on first
 * draw); subscribeColumnEnter hears every table's.
 */
export const StickyScroll = ({
  children,
  className,
  min = STICK_MIN,
  fade = true,
  onColumnEnter,
}: {
  children: ReactNode
  className?: string
  /** The narrowest the first column's contents get. */
  min?: number
  /** Fade the trailing edge on a phone while more sits beyond it (FadeStrip). */
  fade?: boolean
  onColumnEnter?: (e: ColumnEnter) => void
}) => {
  const ref = useRef<HTMLDivElement | null>(null)
  const enter = useRef(onColumnEnter)
  enter.current = onColumnEnter
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const driven = scrollDriven()
    let max = 0
    let edge = -1
    let frame = 0
    let io: IntersectionObserver | null = null
    const watched = new Set<Element>()
    let pending = 0
    const track = columnEnters()
    const write = () => {
      frame = 0
      const cut = stickCut(el.scrollLeft, max)
      if (!driven) el.style.setProperty('--ff-cut', `${cut}px`)
      // The hairline at the column's edge, only while something sits under it: once the column has given up all it
      // can, the table goes on scrolling beneath it.
      const stuck = el.scrollLeft > max + 1
      if ((el.dataset.stuck === '') !== stuck) {
        if (stuck) el.dataset.stuck = ''
        else delete el.dataset.stuck
      }
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(write)
    }
    // Data columns count as in view once most of one shows past the first column at its narrowest.
    const observe = (left: number) => {
      if (left !== edge) {
        edge = left
        io?.disconnect()
        watched.clear()
        io = new IntersectionObserver(
        (entries) => {
          const batch = entries.map((e) => ({ key: (e.target as HTMLElement).dataset.col ?? '', visible: e.isIntersecting }))
          for (const key of track(batch)) {
            const heads = [...el.querySelectorAll<HTMLElement>('[data-col]')]
            const head = heads.find((h) => h.dataset.col === key)
            if (!head) continue
            const e = { key, index: heads.indexOf(head), el: head, scroller: el }
            enter.current?.(e)
            listeners.forEach((fn) => fn(e))
          }
        },
        { root: el, rootMargin: `0px 0px 0px -${Math.max(0, Math.round(left))}px`, threshold: 0.6 },
        )
      }
      // The heads there now: ones that mounted since (a new week, data arriving) are watched, gone ones let go.
      const heads = new Set(el.querySelectorAll('[data-col]'))
      for (const h of watched)
        if (!heads.has(h)) {
          io!.unobserve(h)
          watched.delete(h)
        }
      for (const h of heads)
        if (!watched.has(h)) {
          io!.observe(h)
          watched.add(h)
        }
    }
    const measure = () => {
      const head = el.querySelector<HTMLElement>('.ff-stick')
      if (!head) return
      // The column's own width, at rest: let go of the last measure first (and of the names' fit to it, which would
      // otherwise size the column off itself).
      delete el.dataset.measured
      for (const k of ['--ff-stick-w', '--ff-stick-in', '--ff-cut-max']) el.style.removeProperty(k)
      const w = head.getBoundingClientRect().width
      const cs = getComputedStyle(head)
      const inner = w - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0)
      max = stickMax(inner, min)
      el.style.setProperty('--ff-stick-w', `${w}px`)
      el.style.setProperty('--ff-stick-in', `${inner}px`)
      el.style.setProperty('--ff-cut-max', `${max}px`)
      el.dataset.measured = ''
      write()
      observe(w - max)
    }
    measure()
    el.addEventListener('scroll', onScroll, { passive: true })
    // The box's width, and the table's own (rows, names, data arriving).
    const ro = new ResizeObserver(() => measure())
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    // Rows and heads that change without changing the table's size (a new week's columns, a renamed team): measured
    // again once a frame at most, which also picks up heads mounted since. Only a change that can move the first
    // column or the set of heads counts: text in the data cells (live scores, ticking every few seconds in every
    // table) is let go without a layout read.
    const mo = new MutationObserver((records) => {
      if (pending || !records.some(matters)) return
      pending = requestAnimationFrame(() => ((pending = 0), measure()))
    })
    mo.observe(el, { childList: true, subtree: true, characterData: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      ro.disconnect()
      mo.disconnect()
      if (pending) cancelAnimationFrame(pending)
      io?.disconnect()
      if (frame) cancelAnimationFrame(frame)
    }
  }, [min])
  return fade ? (
    <FadeStrip trailingOnly scrollRef={ref} className={cx('ff-scroll ff-stick-scroll', className)}>
      {children}
    </FadeStrip>
  ) : (
    <div ref={ref} className={cx('ff-scroll ff-scroll-x ff-stick-scroll', className)}>
      {children}
    </div>
  )
}
