# 003 — Count GM card figures without re-rendering React every frame

- **Status**: TODO
- **Commit**: 8d5d9d5
- **Severity**: MEDIUM
- **Category**: Performance
- **Estimated scope**: 1 file (`components/assistant/AsgmCards.tsx`), ~40 lines

## Problem

When a GM answer lands, each card's figures count from their old value to the new one over 800ms. The count calls
React `setState` on every animation frame:

```tsx
// components/assistant/AsgmCards.tsx:23-39 — current
export const useTicker = (to: number, from: number, on = true, ms = COUNT_MS) => {
  const [v, setV] = useState(on && !reducedMotion() ? from : to)
  useEffect(() => {
    if (!on || reducedMotion() || from === to) return setV(to)
    let raf = 0
    const t0 = performance.now()
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms)
      setV(from + (to - from) * (1 - (1 - k) ** 3))
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to, from, on, ms])
  return v
}
```

Used by `LineupCard` (line 108: `const total = useTicker(...)`, rendered as `{fmt(total)}`) and by every `OddsRow`
(line 204: `const v = useTicker(...)`, rendered as `{pct(v)}`). An odds card with 10 rows re-renders 10 rows ~48
times each, at the same moment the answer text is streaming into the thread and the card's entrance (blur + rise)
is compositing. On a mid-range phone this is where frames drop.

## Target

A tiny component that renders the final text once and writes each frame's text straight into its DOM node:

```tsx
/** A figure that counts from `from` to `to` once, when it first shows. Writes the DOM directly, so React renders it once. */
const Tick = ({ to, from, on, format, ms = COUNT_MS }: { to: number; from: number; on: boolean; format: (n: number) => string; ms?: number }) => {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !on || reducedMotion() || from === to) return
    let raf = 0
    const t0 = performance.now()
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms)
      el.textContent = format(from + (to - from) * (1 - (1 - k) ** 3))
      if (k < 1) raf = requestAnimationFrame(step)
    }
    el.textContent = format(from)
    raf = requestAnimationFrame(step)
    return () => { cancelAnimationFrame(raf); el.textContent = format(to) }
  }, [to, from, on, ms]) // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref}>{format(to)}</span>
}
```

Same 800ms (`COUNT_MS`), same cubic ease-out `1 - (1 - k) ** 3`, same reduced-motion behaviour (the final figure, no count).

Note the first paint: the span is rendered with the final value, and the effect immediately writes `format(from)`
before the browser paints (effects from a commit flush before the next frame in practice, but to be certain, use
`useLayoutEffect` instead of `useEffect` for the first write). Use `useLayoutEffect` for the whole hook body.

## Repo conventions to follow

- `reducedMotion()` from `components/ui.tsx:586`; `fmt` and `pct` are already imported in this file.
- Component-per-concern in the same file (`Corners`, `CardFrame`, `OddsRow`).

## Steps

1. In `components/assistant/AsgmCards.tsx`, add `useLayoutEffect` and `useRef` to the React import.
2. Add the `Tick` component (using `useLayoutEffect`) below `useTicker`.
3. In `LineupCard`, delete `const total = useTicker(...)` and replace `{fmt(total)}` with `<Tick to={card.total.after} from={card.total.before} on={fresh} format={fmt} />`, keeping the outer `<span className="num ...">`.
4. In `OddsRow`, delete `const v = useTicker(after, before ?? 0, fresh)` and replace `{pct(v)}` with `<Tick to={after} from={before ?? 0} on={fresh} format={pct} />`.
5. If `useTicker` has no other callers (`grep -rn useTicker components`), delete it. It is exported, so check first.

## Boundaries

- Do NOT change the odds bar fill (`asgm-fill`, CSS transition) or card CSS.
- Do NOT change `COUNT_MS`.
- Screen readers: the `sr-only` "from / to" text stays as it is.
- If the code no longer matches (drift since 8d5d9d5), STOP and report.

## Verification

- **Mechanical**: `npx tsc --noEmit` exits 0; `npm test` passes.
- **Feel check**: ask the GM for playoff odds or a lineup fix.
  - Figures still count up over ~0.8s, settling softly on the final value.
  - React DevTools "Highlight updates": the odds rows do not flash on every frame while counting.
  - Reload the conversation: restored cards show final figures with no count.
  - Reduced motion: figures are simply there.
- **Done when**: the count looks identical and React Profiler shows one render per row, not ~48.
