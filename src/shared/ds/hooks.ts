import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'

/** The command palette's shortcut as this platform writes it. */
export const shortcutLabel = () => (typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform || navigator.userAgent) ? '⌘K' : 'Ctrl K')

/**
 * Whether the page is at xl as the `xl:` classes read it: 1280px of page, so a 1680px window while Assistant GM is
 * docked beside it (styles/globals.css, the xl variant). For a choice made in script that has to agree with what an
 * xl: class shows.
 */
export const useXl = () => {
  const read = () =>
    typeof window !== 'undefined' && window.matchMedia(document.documentElement.hasAttribute('data-asgm-dock') ? '(min-width: 1680px)' : '(min-width: 1280px)').matches
  // Starts false on the server and on the first client render alike, then reads the page in the effect: no hydration mismatch.
  const [xl, setXl] = useState(false)
  useEffect(() => {
    const update = () => setXl(read())
    const a = window.matchMedia('(min-width: 1280px)')
    const b = window.matchMedia('(min-width: 1680px)')
    a.addEventListener('change', update)
    b.addEventListener('change', update)
    const mo = new MutationObserver(update)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-asgm-dock'] })
    update()
    return () => {
      a.removeEventListener('change', update)
      b.removeEventListener('change', update)
      mo.disconnect()
    }
  }, [])
  return xl
}

/** Whether a media query matches, kept live across rotation and resizing. */
export const useMedia = (query: string) => {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatch(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return match
}

/** Whether the viewport is phone-width (below md). */
export const usePhone = () => useMedia('(max-width: 767px)')

/** Whether motion should be kept to a minimum, read at the moment it is asked. */
export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Mirrors the tokens at the top of the `.ff` block in styles/fantasy.css, for when they do not resolve (stylesheet not
// applied yet, no `.ff` ancestor, jsdom): `el.animate({ easing: '' })` throws and a 0ms leave timer cuts the exit short.
const MOTION_FALLBACK: Record<string, string> = {
  'dur-press': '100ms',
  'dur-quick': '120ms',
  'dur-reveal': '160ms',
  'dur-panel': '200ms',
  'dur-travel': '240ms',
  'ease-out': 'cubic-bezier(0.23, 1, 0.32, 1)',
  'ease-in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
  'ease-drawer': 'cubic-bezier(0.32, 0.72, 0, 1)',
}
/** A motion token from styles/fantasy.css ("Motion"), for motion driven from script (WAAPI, leave timers). */
export const motionToken = (name: string) => {
  const fallback = MOTION_FALLBACK[name] ?? ''
  if (typeof document === 'undefined') return fallback
  return getComputedStyle(document.querySelector('.ff') ?? document.documentElement).getPropertyValue(`--ff-${name}`).trim() || fallback
}
/** A duration token in ms: `motionMs('panel')`. Read in either unit: a CSS minifier may write 160ms as .16s. */
export const motionMs = (name: 'press' | 'quick' | 'reveal' | 'panel' | 'travel') => {
  const t = motionToken(`dur-${name}`)
  const ms = parseFloat(t) * (t.endsWith('s') && !t.endsWith('ms') ? 1000 : 1)
  return ms || parseFloat(MOTION_FALLBACK[`dur-${name}`])
}

// How the last action came in. A panel opened or closed from the keyboard (a shortcut, Enter on a focused control,
// Escape) appears and goes at once: keys are pressed far more often than panels are clicked, and motion after a key
// press only reads as lag. A modifier alone does not count; the next pointer press switches back.
// Only a recent key counts: a panel that opens long after the last key (the weekly reveal, a `#settings` link, back/forward)
// was not opened by it.
const KEY_RECENT_MS = 400
let lastInput: 'key' | 'pointer' = 'pointer'
let lastKeyAt = 0
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) && ((lastInput = 'key'), (lastKeyAt = performance.now())), true)
  window.addEventListener('pointerdown', () => (lastInput = 'pointer'), true)
}
/** Whether the action being handled came from the keyboard (the last input was a key, pressed just now). */
export const byKeyboard = () => lastInput === 'key' && performance.now() - lastKeyAt < KEY_RECENT_MS

const HIT_SIDES = ['--hit-t', '--hit-b', '--hit-l', '--hit-r']
const PRESSABLE = 'button, a[href], [role="button"], input, select, textarea, summary'
/**
 * Phone hit areas for small controls set inside text (a player's name in a sentence, "+Player" in a line of moves):
 * each `.ff-hit-spread` under `root` reaches out toward 44x44 (its ::before, styles/fantasy.css) without changing a
 * pixel of the layout, as far as it can go before it would meet another control's target. Where two of them face
 * each other (names on consecutive lines), they split the space between them, so the one above reaches up and the
 * one below reaches down. Measured after layout and again whenever the box resizes, its contents change or something inside it scrolls; wide screens keep the control's
 * own size.
 */
export const useHitSpread = (root: React.RefObject<HTMLElement | null>) => {
  const phone = usePhone()
  // Marks the root (in a layout effect, so every instance is marked before any passive effect looks for a marked
  // ancestor): a list inside a grid that already spreads its targets leaves the work to the grid.
  useIsoLayoutEffect(() => {
    const box = root.current
    if (!phone || !box || box.parentElement?.closest('[data-hit-root]')) return
    box.setAttribute('data-hit-root', '')
    return () => box.removeAttribute('data-hit-root')
  }, [phone]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const box = root.current
    if (!phone || !box || box.parentElement?.closest('[data-hit-root]')) return
    let raf = 0
    /** Each target's reach as last set, by HIT_SIDES. */
    const written = new WeakMap<HTMLElement, number[]>()
    const measure = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        // Read first, all of it, then write: a read after a write would lay the page out again for each target.
        const writes: { el: HTMLElement; reach: number[] }[] = []
        const near = box.getBoundingClientRect()
        // Every pressable thing in the box near its targets, the targets included.
        const all = [...box.querySelectorAll<HTMLElement>(PRESSABLE)].map((el) => ({ el, r: el.getBoundingClientRect(), spread: el.classList.contains('ff-hit-spread') }))
        const targets = all.filter((o) => o.spread)
        const others = all.filter(({ r }) => r.width && r.bottom > near.top - 60 && r.top < near.bottom + 60)
        for (const { el, r } of targets) {
          // First the room on each side (up to the whole shortfall), then the shortfall shared out: half each way
          // where both sides have room, the rest from the side that has it where one does not.
          const tall = Math.max(0, 44 - r.height)
          const wide = Math.max(0, 44 - r.width)
          let up = tall
          let down = tall
          let left = wide
          let right = wide
          for (const o of others) {
            const q = o.r
            const share = o.spread ? 0.5 : 1
            // Only what the reach would actually meet: a box overlapping the reached-out rectangle (another spreading
            // control counted at its own full reach, since it reaches toward this one as this one reaches toward it).
            const qy = o.spread ? Math.max(0, 44 - q.height) : 0
            const qx = o.spread ? Math.max(0, 44 - q.width) : 0
            if (q.right + qx <= r.left - left || q.left - qx >= r.right + right || q.bottom + qy <= r.top - up || q.top - qy >= r.bottom + down) continue
            // Itself, or a control inside or around it. Asked last: nearly every other control is out of reach above.
            if (o.el === el || el.contains(o.el) || o.el.contains(el)) continue
            const sameColumn = q.right > r.left && q.left < r.right
            const sameLine = q.bottom > r.top && q.top < r.bottom
            const above = q.top + q.bottom < r.top + r.bottom
            const before = q.left + q.right < r.left + r.right
            // In the same column, or diagonal: give way vertically (where the shortfall is). On the same line: sideways.
            if (sameColumn || !sameLine) {
              if (above) up = Math.min(up, Math.max(0, r.top - q.bottom) * share)
              else down = Math.min(down, Math.max(0, q.top - r.bottom) * share)
            } else if (before) left = Math.min(left, Math.max(0, r.left - q.right) * share)
            else right = Math.min(right, Math.max(0, q.left - r.right) * share)
          }
          const share = (need: number, a: number, b: number) => {
            const x = Math.min(a, Math.max(need / 2, need - b))
            return [x, Math.min(b, need - x)]
          }
          ;[up, down] = share(tall, up, down)
          ;[left, right] = share(wide, left, right)
          // Written only when it moved: a write restyles the control even when it says the same thing.
          const reach = [up, down, left, right].map(Math.floor)
          const was = written.get(el)
          if (was && was.every((x, i) => x === reach[i])) continue
          written.set(el, reach)
          writes.push({ el, reach })
        }
        for (const { el, reach } of writes) HIT_SIDES.forEach((side, i) => el.style.setProperty(side, `${reach[i]}px`))
      })
    }
    // Its first call, as it starts watching, comes with the first paint: the targets are measured in the frame after.
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    // Rows that re-render, and a widget body that scrolls without the box resizing, move the neighbours too.
    const mo = new MutationObserver(measure)
    mo.observe(box, { childList: true, subtree: true })
    box.addEventListener('scroll', measure, { capture: true, passive: true })
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      mo.disconnect()
      box.removeEventListener('scroll', measure, { capture: true })
    }
  }, [phone]) // eslint-disable-line react-hooks/exhaustive-deps
}

// Server render has no layout; the effect only matters in the browser.
export const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** Width of a chart's container, measured before it first paints and kept current as it resizes. */
export const useWidth = <T extends HTMLElement = HTMLDivElement>(initial: number) => {
  const ref = useRef<T | null>(null)
  const [w, setW] = useState(initial)
  useIsoLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => el.clientWidth && setW(el.clientWidth))
    ro.observe(el)
    if (el.clientWidth) setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}
