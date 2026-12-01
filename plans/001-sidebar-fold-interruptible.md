# 001 — Make the page's slide follow the sidebar when the fold is re-toggled mid-way

- **Status**: TODO
- **Commit**: 8d5d9d5
- **Severity**: MEDIUM
- **Category**: Interruptibility
- **Estimated scope**: 1 file (`components/Shell.tsx`), ~15 lines

## Problem

Folding the desktop sidebar moves two things on the same timing: the sidebar itself, by a CSS transition
(`components/Shell.tsx:420`, `motion-safe:transition-transform motion-safe:duration-ff-panel motion-safe:ease-ff-drawer`),
and the page beside it, by a WAAPI animation started in a layout effect:

```tsx
// components/Shell.tsx:390-408 — current
useLayoutEffect(() => {
  if (wasOpen.current === sidebarOpen) return
  wasOpen.current = sidebarOpen
  const el = page.current
  const main = el?.parentElement
  if (phone || !el || !main || reducedMotion()) return
  if (byKeyboard()) { /* ...instant... */ return }
  const max = parseFloat(getComputedStyle(el).maxWidth) || Infinity
  const left = (pad: number) => pad + Math.max(0, (main.clientWidth - pad - max) / 2)
  const dx = left(sidebarOpen ? 0 : 220) - left(sidebarOpen ? 220 : 0)
  el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: motionMs('panel'), easing: motionToken('ease-drawer') })
}, [sidebarOpen, phone])
```

A CSS transition retargets from wherever it is. The WAAPI animation does not: it always starts from the full `dx`.
Click the sidebar toggle, then click it again 100ms later. The sidebar turns around smoothly from mid-way; the page
jumps to the far end of its travel (up to 220px) and slides from there. The two pieces visibly separate.

## Target

The page's new animation starts from where the page is drawn right now, not from the full offset:

1. Keep a ref to the running `Animation`.
2. On a new fold, if one is running, read the page's current drawn offset (`new DOMMatrix(getComputedStyle(el).transform).m41`)
   **before** cancelling it, then cancel it.
3. Start the new animation from `dx + current` to `none`, same duration and curve as today
   (`motionMs('panel')` = 200ms, `motionToken('ease-drawer')` = `cubic-bezier(0.32, 0.72, 0, 1)`).

Read the offset after the layout change has been committed but before cancelling. Inside this `useLayoutEffect`, the
new padding is already applied and the old animation is still running, so `getComputedStyle(el).transform` returns
the animation's current transform. `dx` is still the layout jump (old position minus new position); adding the
drawn offset places the page exactly where it was on screen.

```tsx
// target (sketch, inside the same effect)
const prev = slide.current
const drawn = prev && prev.playState === 'running' ? new DOMMatrix(getComputedStyle(el).transform).m41 : 0
prev?.cancel()
const from = dx + drawn
if (Math.abs(from) < 0.5) return
slide.current = el.animate([{ transform: `translateX(${from}px)` }, { transform: 'none' }], { duration: motionMs('panel'), easing: motionToken('ease-drawer') })
```

Also cancel a running slide in the `byKeyboard()` branch, so a keyboard fold during a pointer fold lands at once.

## Repo conventions to follow

- Motion tokens from script: `motionMs(name)` and `motionToken(name)` in `components/ui.tsx:597-610`. Do not hard-code 200ms or the curve.
- Exemplar of WAAPI with a cleanup handle: `components/PowerRecap.tsx:536-539` (`const a = el.animate(...); a.onfinish = ...; a.oncancel = ...`).
- Refs are declared just above the effect (`const shell = useRef...`, `const page = useRef...`).

## Steps

1. In `components/Shell.tsx`, next to `const wasOpen = useRef(sidebarOpen)` (line ~389), add `const slide = useRef<Animation | null>(null)`.
2. In the `byKeyboard()` branch, add `slide.current?.cancel(); slide.current = null` before `return`.
3. Replace the final `el.animate(...)` line with the target sketch above.
4. Update the comment above the effect (lines ~384-386) with one sentence: a fold asked for mid-way turns the page around from where it is drawn, as the sidebar's own transition does.

## Boundaries

- Do NOT touch the sidebar's own classes (line ~420) or the header's padding transition in `components/ui.tsx:267`.
- Do NOT change durations or curves.
- Do NOT add dependencies.
- If the effect no longer matches the excerpt (drift since 8d5d9d5), STOP and report.

## Verification

- **Mechanical**: `npx tsc --noEmit` exits 0; `npm test` passes.
- **Feel check** (desktop, 1280px, pointer):
  - Click the sidebar toggle, then click it again before it finishes. The page and the sidebar turn around together, no jump.
  - Spam the toggle 5 times quickly. The page never jumps; it always moves from where it is.
  - In DevTools Animations panel at 10% speed, re-toggle mid-way and confirm the page's start keyframe equals its drawn position.
  - Press `[` (keyboard fold) mid pointer-fold: everything lands at once.
  - Toggle `prefers-reduced-motion: reduce`: the fold is instant, as today.
- **Done when**: re-toggling mid-fold produces no visible jump at 10% playback.
