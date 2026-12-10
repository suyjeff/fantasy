import React, { useLayoutEffect, useState } from 'react'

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
 * Kept here rather than taken as the package: the package is a Base UI drawer animated by Motion (about 66 KB
 * gzipped), which would replace the app's own sheet (a native-scroll swipe, focus, Escape, scroll lock, stacking).
 * Only its shape is needed, which is these few functions.
 */

type Pt = readonly [number, number]
type Cubic = readonly [Pt, Pt, Pt, Pt]
/** A display corner as iphone-geometry measures it: a cubic from the edge (0, R) to the diagonal (D, D). */
type Profile = readonly [R: number, A: number, D: number, B: number]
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
 * The lower corners' shape for a surface whose foot sits `inset` above the bottom of the viewport. Only when that is
 * the bottom of the screen (an iPhone in portrait, run from the home screen, where the page has the whole display)
 * does the display's own corner apply; in a browser tab the toolbar or the screen's edge is elsewhere, and the foot
 * takes the sheet's fitted corner instead, as rounded-drawer does.
 */
export const footShape = (inset: number, atScreenFoot: boolean): Shape => {
  if (!atScreenFoot || typeof window === 'undefined') return SHEET
  const ua = navigator.userAgent
  if (!/\biPhone\b/.test(ua)) return SHEET
  const w = Math.min(screen.width, screen.height)
  const h = Math.max(screen.width, screen.height)
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches
  const portrait = innerHeight > innerWidth
  if (!standalone || !portrait || Math.abs(innerHeight - h) > 1) return SHEET
  const profile = PROFILES[`${w}:${h}:${devicePixelRatio}`]
  return profile ? insetCorner(profile, inset) : SQUARE
}

/**
 * Clips `ref`'s element to its fitted outline while `on`, redrawn as it resizes. Returns the outline, for the
 * hairline drawn along it (FitEdge). The inset is the element's `--ff-rd-inset` (8px).
 */
export const useDeviceFit = (ref: React.RefObject<HTMLElement | null>, on: boolean, atScreenFoot = true) => {
  const [d, setD] = useState('')
  useLayoutEffect(() => {
    const el = ref.current
    if (!on || !el) return
    let last = ''
    const draw = () => {
      const inset = parseFloat(getComputedStyle(el).getPropertyValue('--ff-rd-inset')) || 8
      const path = fitPath(el.offsetWidth, el.offsetHeight, footShape(inset, atScreenFoot))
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
  }, [on, atScreenFoot]) // eslint-disable-line react-hooks/exhaustive-deps
  return d
}

/** The surface's hairline, along its fitted outline (a border would be clipped away at the corners). */
export const FitEdge = ({ d }: { d: string }) =>
  d ? (
    <svg aria-hidden className="ff-rd-edge">
      <path d={d} />
    </svg>
  ) : null
