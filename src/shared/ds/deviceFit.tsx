import React, { useLayoutEffect, useState, useSyncExternalStore } from 'react'

/*
 * The outline of a sheet that fits the phone it is on: inset from the screen's sides and foot, its top corners the
 * curve of a native iOS sheet, and its bottom corners, where the sheet's foot sits just above the screen's own, the
 * display's corner curve offset inward by that inset, so the gap between the two stays even all the way round.
 *
 * The geometry (the fitted sheet corner, the inward offset of a display corner, the per-model corner profiles and the
 * model lookup) is from rounded-drawer 0.1.0 (drawer-geometry.ts) and iphone-geometry 0.1.0 (iphone-corners.ts,
 * screen-corner-profiles.ts), by SkyWT, https://github.com/Skywt2003/rounded-drawer, used under the MIT License:
 *
 *   MIT License
 *
 *   Copyright (c) 2026 SkyWT
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy
 *   of this software and associated documentation files (the "Software"), to deal
 *   in the Software without restriction, including without limitation the rights
 *   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 *   copies of the Software, and to permit persons to whom the Software is
 *   furnished to do so, subject to the following conditions:
 *
 *   The above copyright notice and this permission notice shall be included in all
 *   copies or substantial portions of the Software.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 *   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 *   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 *   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 *   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 *   SOFTWARE.
 *
 * Where the screen is in a Safari tab (further down: the measured document origin per model, the toolbar's layout
 * inferred from the viewport bounds, and when a sheet may run under the toolbar) is ported from the same packages:
 * iphone-geometry 0.1.0 (detection.ts, safari-layout.ts) and rounded-drawer 0.1.0 (provider.tsx,
 * screen-alignment.ts, and the footer rule in style.css), under the same MIT License, Copyright (c) 2026 SkyWT. The
 * iPhone Duo's layouts are left out.
 *
 * Kept here rather than taken as the package: the package is a Base UI drawer animated by Motion (about 66 KB
 * gzipped), which would replace the app's own sheet (a native-scroll swipe, focus, Escape, scroll lock, stacking).
 * Only its shape and its reading of the screen are needed, which is these few functions.
 */

type Pt = readonly [number, number]
type Cubic = readonly [Pt, Pt, Pt, Pt]
/** A display corner as iphone-geometry measures it: a cubic from the edge (0, R) to the diagonal (D, D). */
export type Profile = readonly [R: number, A: number, D: number, B: number]
type Shape = { extent: number; segments: Cubic[] }

// Per model, keyed by the screen the browser reports (portrait width, height, device pixel ratio). Where two models
// share a screen with different corners (12 mini and 11 Pro), the larger corner, so the sheet is never clipped by the
// display. Models with square displays (SE, 8 and older) have none: their sheets keep square feet.
const PROFILES: Record<string, Profile> = {
  '420:912:3': [77.976, 41.447, 19.028, 8.195], // Air
  '402:874:3': [74.896, 39.583, 18.225, 7.832], // 16 Pro, 17, 17 Pro
  '440:956:3': [75.324, 39.862, 18.326, 7.844], // 16 Pro Max, 17 Pro Max
  '393:852:3': [66.384, 35.319, 16.166, 7.017], // 14 Pro, 15, 15 Pro, 16
  '430:932:3': [66.414, 35.369, 16.166, 7.057], // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  '428:926:3': [64.606, 33.942, 15.616, 6.746], // 12 Pro Max, 13 Pro Max, 14 Plus
  '390:844:3': [57.654, 30.214, 13.878, 5.991], // 12, 13, 14, 16e
  '375:812:3': [53.886, 28.111, 12.882, 5.622], // 12 mini, 13 mini (X, XS, 11 Pro are smaller)
  '414:896:3': [45.436, 25.127, 11.411, 5.054], // XS Max, 11 Pro Max
  '414:896:2': [48.509, 26.622, 12.168, 5.358], // XR, 11
}
// The upper corner of a native iOS sheet, fitted to its measured contour (not a border-radius). Also every corner of
// a sheet whose foot is not at the screen's.
const SHEET: Shape = { extent: 43, segments: [[[0, 43], [0, 13.25], [13.25, 0], [43, 0]]] }
const SQUARE: Shape = { extent: 0, segments: [] }

const axes = (f: (i: 0 | 1) => number): [number, number] => [f(0), f(1)]
const bezier = (P: Cubic, t: number) => {
  const u = 1 - t
  return axes((i) => u * u * u * P[0][i] + 3 * u * u * t * P[1][i] + 3 * u * t * t * P[2][i] + t * t * t * P[3][i])
}
const tangent = (P: Cubic, t: number) => {
  const u = 1 - t
  return axes((i) => 3 * u * u * (P[1][i] - P[0][i]) + 6 * u * t * (P[2][i] - P[1][i]) + 3 * t * t * (P[3][i] - P[2][i]))
}
const accel = (P: Cubic, t: number) => axes((i) => 6 * (1 - t) * (P[2][i] - 2 * P[1][i] + P[0][i]) + 6 * t * (P[3][i] - 2 * P[2][i] + P[1][i]))

// A point on the curve moved `inset` along its inward normal, with the offset curve's own tangent there.
const insetSample = (P: Cubic, t: number, inset: number) => {
  const p = bezier(P, t)
  const v = tangent(P, t)
  const a = accel(P, t)
  const len = Math.hypot(v[0], v[1])
  const n = [-v[1] / len, v[0] / len]
  const ds = (v[0] * a[0] + v[1] * a[1]) / (len * len)
  const dn = [-a[1] / len - n[0] * ds, a[0] / len - n[1] * ds]
  return { p: axes((i) => p[i] + inset * n[i] - inset), v: axes((i) => v[i] + inset * dn[i]) }
}

/** A display corner offset `inset` inward, as short tangent-matched cubics, mirrored about the diagonal. */
const insetCorner = ([R, A, D, B]: Profile, inset: number): Shape => {
  if (!R || R <= inset) return SQUARE
  const P: Cubic = [[0, R], [0, A], [D - B, D + B], [D, D]]
  const half: Cubic[] = []
  const steps = 12
  for (let i = 0; i < steps; i++) {
    const a = insetSample(P, i / steps, inset)
    const b = insetSample(P, (i + 1) / steps, inset)
    // An inset beyond the corner's local curvature would cross itself: square, rather than a knot.
    if ([...a.p, ...b.p].some((x) => x < -0.001) || a.v[0] < -0.001 || a.v[1] > 0.001 || b.v[0] < -0.001 || b.v[1] > 0.001) return SQUARE
    half.push([a.p, axes((j) => a.p[j] + a.v[j] / (3 * steps)), axes((j) => b.p[j] - b.v[j] / (3 * steps)), b.p])
  }
  const flip = ([x, y]: Pt): Pt => [y, x]
  const mirrored = half
    .slice()
    .reverse()
    .map(([p0, p1, p2, p3]): Cubic => [flip(p3), flip(p2), flip(p1), flip(p0)])
  return { extent: R - inset, segments: [...half, ...mirrored] }
}

/** The outline, in the element's own px, for a box `w` by `h`; `foot` is the shape of its two lower corners. */
export const fitPath = (w: number, h: number, foot: Shape) => {
  if (!(w > 0 && h > 0)) return ''
  // Corners too big for a small box shrink together, so they never overlap.
  const k = Math.min(1, w / (SHEET.extent * 2), foot.extent ? w / (foot.extent * 2) : 1, h / (SHEET.extent + foot.extent))
  const num = (x: number) => Number(x.toFixed(2))
  const out: string[] = []
  const corner = (s: Shape, map: (x: number, y: number) => Pt, reverse = false) => {
    const segs = reverse ? s.segments.slice().reverse().map((c) => c.slice().reverse() as unknown as Cubic) : s.segments
    for (const c of segs) out.push('C' + c.slice(1).map((p) => map(p[0] * k, p[1] * k).map(num).join(' ')).join(' '))
  }
  const t = SHEET.extent * k
  const f = foot.extent * k
  out.push(`M${num(t)} 0`, `L${num(w - t)} 0`)
  corner(SHEET, (x, y) => [w - x, y], true)
  out.push(`L${num(w)} ${num(h - f)}`)
  corner(foot, (x, y) => [w - x, h - y])
  out.push(`L${num(f)} ${num(h)}`)
  corner(foot, (x, y) => [x, h - y], true)
  out.push(`L0 ${num(t)}`)
  corner(SHEET, (x, y) => [x, y])
  return out.join(' ') + ' Z'
}

/**
 * The lower corners' shape for a surface whose foot sits `inset` above the bottom of its layer. Only when that is the
 * bottom of the screen does the display's own corner apply: an iPhone in portrait run from the home screen, where the
 * page has the whole display, or a Safari tab whose sheets run under the toolbar to the screen's foot (`fit.aligned`,
 * below). Anywhere else the toolbar or the screen's edge is elsewhere, and the foot takes the sheet's fitted corner
 * instead, as rounded-drawer does.
 */
export const footShape = (inset: number, atScreenFoot: boolean, fit: ScreenFit | null = null): Shape => {
  if (!atScreenFoot || typeof window === 'undefined') return SHEET
  if (fit?.aligned) return fit.profile ? insetCorner(fit.profile, inset) : SQUARE
  if (!isIPhone(navigator.userAgent)) return SHEET
  const h = Math.max(screen.width, screen.height)
  const portrait = innerHeight > innerWidth
  if (!standalone() || !portrait || Math.abs(innerHeight - h) > 1) return SHEET
  const profile = PROFILES[screenKey({ width: screen.width, height: screen.height, dpr: devicePixelRatio })]
  return profile ? insetCorner(profile, inset) : SQUARE
}

/**
 * Clips `ref`'s element to its fitted outline while `on`, redrawn as it resizes. Returns the outline, for the
 * hairline drawn along it (FitEdge). The inset is the element's `--ff-rd-inset` (8px).
 */
export const useDeviceFit = (ref: React.RefObject<HTMLElement | null>, on: boolean, atScreenFoot = true) => {
  const [d, setD] = useState('')
  const screenFit = useScreenFit()
  // Only what the outline reads: the visual viewport's foot changes every frame of the keyboard's travel.
  const aligned = !!screenFit?.aligned
  const profile = screenFit?.profile ?? null
  useLayoutEffect(() => {
    const el = ref.current
    if (!on || !el) return
    let last = ''
    const draw = () => {
      const inset = parseFloat(getComputedStyle(el).getPropertyValue('--ff-rd-inset')) || 8
      const path = fitPath(el.offsetWidth, el.offsetHeight, footShape(inset, atScreenFoot, screenFit))
      if (path === last) return
      last = path
      el.style.clipPath = path ? `path('${path}')` : ''
      setD(path)
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(el)
    // Rotation, or a home-screen app's window settling, changes whether the foot meets the screen's.
    window.addEventListener('resize', draw)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', draw)
      el.style.clipPath = ''
    }
  }, [on, atScreenFoot, aligned, profile]) // eslint-disable-line react-hooks/exhaustive-deps
  return d
}

/** The surface's hairline, along its fitted outline (a border would be clipped away at the corners). */
export const FitEdge = ({ d }: { d: string }) =>
  d ? (
    <svg aria-hidden className="ff-rd-edge">
      <path d={d} />
    </svg>
  ) : null

/*
 * ---------- Where the screen is, in a Safari tab ----------
 * iOS 26 Safari draws the page under a translucent toolbar, down to the screen's foot, but no viewport unit reaches
 * there: even 100lvh stops above it. What does reach it is the document itself. With the document unscrolled, its
 * origin sits a measured distance below the top of the physical screen (per model and toolbar layout), so a layer
 * at the document's origin, as tall as the screen less that distance, ends at the screen's foot. A sheet there can
 * sit its inset above the foot with the display's own corners, as a native sheet does, while its controls stay
 * above the toolbar's top edge (the visual viewport's foot). Sheets only use it where every number is known: an
 * iPhone in portrait, Safari 26 or later, at 1x zoom and not from the home screen, in one of the three toolbar
 * layouts. Everywhere else they keep to the viewport. Ported from iphone-geometry and rounded-drawer (see the notice at
 * the top of this file).
 *
 * The origin and the layout come from the viewport bounds, by geometry that holds on every iPhone measured (the
 * simulators on iOS 26.5: iphone-geometry's safari-screen-offsets.csv, kept in the tests): in Compact and Bottom the
 * large viewport stops 58px above the screen's foot; in Top it spans the screen, and the small one leaves out the
 * origin and the 152px of the two bars. The gap between the viewports tells the layouts apart.
 */

export type ToolbarMode = 'compact' | 'bottom' | 'top' | 'unknown'

/** What the browser reports about its screen and viewports: all `detectScreen` reads, so the inference is pure. */
export type ScreenMetrics = {
  userAgent: string
  /** screen.width, screen.height and devicePixelRatio. */
  width: number
  height: number
  dpr: number
  portrait: boolean
  smallViewportHeight: number
  largeViewportHeight: number
  viewportWidth: number
  scale?: number
  visualViewportHeight?: number
  visualViewportOffsetTop?: number
  standalone: boolean
}

/** Whether sheets run to the screen's foot here, and the numbers they use to (CSS px from the document's origin). */
export type ScreenFit = {
  aligned: boolean
  mode: ToolbarMode
  /** The model's screen, `width:height:dpr`. */
  key: string
  /** The display's corner; null for a model with square corners (or none known). */
  profile: Profile | null
  /** The document's origin below the top of the physical screen. */
  topInset: number | null
  /** The physical screen's foot. */
  screenBottom: number | null
  /** The top edge of whatever covers the page from below (the toolbar, the keyboard): the visual viewport's foot. */
  visibleBottom: number | null
}

const screenKey = (m: Pick<ScreenMetrics, 'width' | 'height' | 'dpr'>) => `${Math.min(m.width, m.height)}:${Math.max(m.width, m.height)}:${m.dpr}`
const isIPhone = (ua: string) => /\biPhone\b/i.test(ua) && !/\biPad\b/i.test(ua)
const standalone = () => (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches

/** Safari, not another browser on its engine. */
export const isSafari = (ua: string) =>
  /\bSafari\//.test(ua) && /\bVersion\//.test(ua) && !/\b(?:CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Chromium|Edg|OPR|DuckDuckGo|GSA|YaBrowser)\//i.test(ua)

/** Mobile Safari's major version. The "iPhone OS" token is frozen from iOS 26, so it is read from Safari's own. */
export const safariVersion = (ua: string) => Number(/\bVersion\/(\d+)[\d.]* Mobile\/\S+ Safari\//.exec(ua)?.[1])

// The toolbar's geometry (iphone-geometry's safari-layout): in Compact and Bottom the large viewport stops this far above
// the screen's foot; the small one a further 40px (Compact) or 94 or 100px (Bottom; the taller one is on the Dynamic
// Island models and the Air) up; in Top the small one leaves out the origin and both bars.
const BELOW_LARGE = 58
const COMPACT_GAP = 40
const BOTTOM_GAPS = [94, 100]
const TOP_BARS = 152
// An origin a status bar could give: the home-button models' 20px to the Air's 68px, with room either side.
const ORIGIN_RANGE = [16, 80] as const

type Layout = { mode: Exclude<ToolbarMode, 'unknown'>; origin: number }
/**
 * The toolbar's layout and the document's origin in it. Null for anything but a 1x portrait Safari 26 tab on an iPhone,
 * bounds that match no layout, or an origin no status bar gives.
 */
export const safariLayout = (m: ScreenMetrics): Layout | null => {
  if (!isIPhone(m.userAgent) || !isSafari(m.userAgent) || !(safariVersion(m.userAgent) >= 26) || !m.portrait || m.standalone || m.scale !== 1) return null
  const w = Math.min(m.width, m.height)
  const h = Math.max(m.width, m.height)
  const { smallViewportHeight: small, largeViewportHeight: large, viewportWidth } = m
  if (!Number.isFinite(viewportWidth) || Math.abs(viewportWidth - w) > 1) return null
  if (!Number.isFinite(small) || !Number.isFinite(large) || small <= 0 || large < small) return null
  const near = (a: number, b: number) => Math.abs(a - b) <= 2
  const gap = large - small
  const found: Layout | null = near(gap, COMPACT_GAP)
    ? { mode: 'compact', origin: h - large - BELOW_LARGE }
    : BOTTOM_GAPS.some((g) => near(gap, g))
      ? { mode: 'bottom', origin: h - large - BELOW_LARGE }
      : near(large, h)
        ? { mode: 'top', origin: h - small - TOP_BARS }
        : null
  if (!found) return null
  const origin = Math.round(found.origin)
  return origin >= ORIGIN_RANGE[0] && origin <= ORIGIN_RANGE[1] ? { mode: found.mode, origin } : null
}

/** The document's origin as it is now. In Top it moves with the upper bar: 16px between its ends, eased between. */
const documentTopInset = (m: ScreenMetrics, { mode, origin }: Layout) => {
  if (mode !== 'top') return origin
  const expanded = Math.max(m.width, m.height) - origin - TOP_BARS
  const visible = m.visualViewportHeight ?? expanded
  const progress = Math.max(0, Math.min(1, (visible - expanded) / 108))
  return origin + 60 - 16 * progress
}

/**
 * The corners for a model's screen: its measured profile; none for a home-button shape (16:9, like the SE's 375:667);
 * else the nearest measured models' by width, the largest corner of those within 8px of the nearest (as the table takes
 * the larger of two models sharing a screen), so the display never clips the sheet's foot.
 */
export const cornerProfile = (key: string): Profile | null => {
  if (PROFILES[key]) return PROFILES[key]
  const [w, h] = key.split(':').map(Number)
  if (!(w > 0 && h > 0) || h / w < 2) return null
  const models = Object.entries(PROFILES).map(([k, p]) => ({ d: Math.abs(Number(k.split(':')[0]) - w), p }))
  const nearest = Math.min(...models.map((m) => m.d))
  return models.filter((m) => m.d <= nearest + 8).sort((a, b) => b.p[0] - a.p[0])[0].p
}

/** Where the screen is, from what the browser reports. Sheets run to its foot only when every number is known. */
export const screenFit = (m: ScreenMetrics): ScreenFit => {
  const key = screenKey(m)
  const layout = safariLayout(m)
  if (!layout) return { aligned: false, mode: 'unknown', key, profile: null, topInset: null, screenBottom: null, visibleBottom: null }
  const topInset = documentTopInset(m, layout)
  const vv = m.visualViewportHeight
  return {
    aligned: true,
    mode: layout.mode,
    key,
    profile: cornerProfile(key),
    topInset,
    screenBottom: Math.max(m.width, m.height) - topInset,
    visibleBottom: vv !== undefined && Number.isFinite(vv) ? vv + (m.visualViewportOffsetTop ?? 0) : m.smallViewportHeight,
  }
}

const SIM_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'

/**
 * What Safari 26 would report on a model in a toolbar layout, for testing in another browser: `rd=402:874:3:bottom:62`
 * in the address (screen, layout: compact, bottom or top, and the document's origin), with the browser's viewport at
 * that layout's large viewport (here 402 by 754).
 */
export const simulatedMetrics = (spec: string): ScreenMetrics | null => {
  const m = /^(\d{3}):(\d{3}):([123]):(compact|bottom|top):(\d{2})$/.exec(spec)
  if (!m) return null
  const [w, h, dpr, origin] = [m[1], m[2], m[3], m[5]].map(Number)
  const mode = m[4]
  const large = mode === 'top' ? h : h - origin - BELOW_LARGE
  // The taller Bottom toolbar comes with the tall status bars (59px and up).
  const small = mode === 'top' ? h - origin - TOP_BARS : large - (mode === 'compact' ? COMPACT_GAP : origin >= 59 ? 100 : 94)
  return { userAgent: SIM_UA, width: w, height: h, dpr, portrait: true, smallViewportHeight: small, largeViewportHeight: large, viewportWidth: w, scale: 1, visualViewportHeight: small, visualViewportOffsetTop: 0, standalone: false }
}

/** Reads the browser. */
const measureScreen = (): ScreenMetrics => {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:absolute;top:0;left:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none'
  const small = document.createElement('div')
  const large = document.createElement('div')
  small.style.cssText = 'all:initial;display:block;height:100svh'
  large.style.cssText = 'all:initial;display:block;height:100lvh'
  probe.append(small, large)
  document.documentElement.append(probe)
  const smallViewportHeight = parseFloat(getComputedStyle(small).height)
  const largeViewportHeight = parseFloat(getComputedStyle(large).height)
  probe.remove()
  const vv = window.visualViewport
  return {
    userAgent: navigator.userAgent,
    width: screen.width,
    height: screen.height,
    dpr: devicePixelRatio,
    portrait: screen.width < screen.height && matchMedia('(orientation: portrait)').matches,
    smallViewportHeight,
    largeViewportHeight,
    viewportWidth: innerWidth,
    scale: vv?.scale,
    visualViewportHeight: vv?.height,
    visualViewportOffsetTop: vv?.offsetTop,
    standalone: (navigator as Navigator & { standalone?: boolean }).standalone === true || !matchMedia('(display-mode: browser)').matches,
  }
}

// One reading for the page, kept current on resize, rotation and the visual viewport's changes (the toolbar
// collapsing, the keyboard). It is written to the root as --ff-rd-screen-bottom and --ff-rd-visible-bottom (the
// viewport's foot, 100dvh, where sheets do not run to the screen's) for the sheets' CSS. The visual viewport's foot
// moves every frame while the keyboard slides, so it goes only to the CSS variable: it is no change to the reading
// that re-renders anything (read the variable, or screenFitNow() at the moment it is needed).
let current: ScreenFit | null = null
let simulated: ScreenMetrics | null | undefined
let started = false
const listeners = new Set<() => void>()

export const sameFit = (a: ScreenFit | null, b: ScreenFit) =>
  !!a && a.aligned === b.aligned && a.mode === b.mode && a.key === b.key && a.topInset === b.topInset && a.screenBottom === b.screenBottom && a.profile === b.profile

const publish = (fit: ScreenFit) => {
  const root = document.documentElement
  root.toggleAttribute('data-ff-rd-aligned', fit.aligned)
  if (fit.aligned) {
    root.style.setProperty('--ff-rd-screen-bottom', `${fit.screenBottom}px`)
    root.style.setProperty('--ff-rd-visible-bottom', `${fit.visibleBottom}px`)
  } else {
    root.style.removeProperty('--ff-rd-screen-bottom')
    root.style.removeProperty('--ff-rd-visible-bottom')
  }
}

const refresh = () => {
  if (simulated === undefined) {
    // The test override, only with `rd=` in the address (simulatedMetrics).
    const spec = new URLSearchParams(location.search).get('rd')
    simulated = spec ? simulatedMetrics(spec) : null
  }
  const next = screenFit(simulated ?? measureScreen())
  if (current && sameFit(current, next)) {
    // Only the visual viewport's foot moved: the variable, and the kept reading in place, with no one told.
    if (current.visibleBottom !== next.visibleBottom) {
      current.visibleBottom = next.visibleBottom
      if (next.aligned) document.documentElement.style.setProperty('--ff-rd-visible-bottom', `${next.visibleBottom}px`)
    }
    return
  }
  current = next
  publish(next)
  listeners.forEach((l) => l())
}

const start = () => {
  if (started || typeof window === 'undefined') return
  started = true
  refresh()
  let raf = 0
  const soon = () => {
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(refresh)
  }
  window.addEventListener('resize', soon)
  window.addEventListener('pageshow', soon)
  window.addEventListener('orientationchange', soon)
  screen.orientation?.addEventListener?.('change', soon)
  window.visualViewport?.addEventListener('resize', soon)
  window.visualViewport?.addEventListener('scroll', soon)
}

/** The current reading (null on the server). */
export const screenFitNow = (): ScreenFit | null => {
  start()
  return current
}

/** How far the screen runs below the layout viewport where sheets run to its foot, in px (else 0). */
export const belowViewport = () => {
  const fit = screenFitNow()
  return fit?.aligned && fit.screenBottom != null ? Math.max(0, fit.screenBottom - window.innerHeight) : 0
}

const subscribe = (l: () => void) => {
  start()
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** The current reading, re-rendering as it changes (null on the server and in the first hydrating render). */
export const useScreenFit = () => useSyncExternalStore(subscribe, screenFitNow, () => null)
