# 006 — Keep the trade builder's tab count visible while it changes

- **Status**: TODO
- **Commit**: 8d5d9d5
- **Severity**: LOW
- **Category**: Interruptibility
- **Estimated scope**: 2 files, ~15 lines

## Problem

In the trade builder, a shrunk team tab shows how many of its players are in the deal. The badge is keyed by the
count, so each add remounts it and replays `tb-pop`, which starts at `opacity: 0`:

```tsx
// components/TradeBuilder.tsx:469-473 — current
{picked > 0 && crowd && !on && (
  <span key={picked} aria-hidden className="tb-pop num absolute -bottom-1.5 -right-2 ...">
    {picked}
  </span>
)}
```

```css
/* styles/fantasy.css (Trade builder block) — current */
@keyframes tb-pop {
  from { opacity: 0; transform: scale(0.9); }
}
.ff .tb-pop { animation: tb-pop var(--ff-dur-reveal) var(--ff-ease-out); }
```

Add three players quickly and the number blinks out and back each time. A count that is changing should stay
readable; only its first appearance should fade in.

## Target

- First appearance (0 → 1): unchanged, `tb-pop` (fade + scale from 0.9, 160ms, `--ff-ease-out`).
- Later changes (1 → 2, 2 → 3…): a scale-only bump from 0.9, no opacity, same 160ms and curve.

```css
/* target, add next to tb-pop */
@keyframes tb-bump {
  from { transform: scale(0.9); }
}
.ff .tb-bump { animation: tb-bump var(--ff-dur-reveal) var(--ff-ease-out); }
```

```tsx
// target
{picked > 0 && crowd && !on && (
  <span key={picked} aria-hidden className={cx(picked === 1 ? 'tb-pop' : 'tb-bump', 'num absolute -bottom-1.5 -right-2 ...')}>
    {picked}
  </span>
)}
```

Reduced motion: add `.tb-bump` to the trade builder's reduce block as `animation: none` (the number simply changes).

## Repo conventions to follow

- Keyframes for one-off runs on a new node (the block comment at `styles/fantasy.css` "Content swapped in place").
- `cx` is already imported in `TradeBuilder.tsx`.
- Reduce block: `@media (prefers-reduced-motion: reduce) { .ff :is(.tb-slide-next, .tb-slide-prev) { animation: none; } ... }` at the end of the Trade builder section.

## Steps

1. Add `@keyframes tb-bump` and `.ff .tb-bump` right after `.ff .tb-pop` in `styles/fantasy.css`.
2. In the trade builder reduce block, extend the first selector to `.ff :is(.tb-slide-next, .tb-slide-prev, .tb-bump)`.
3. In `components/TradeBuilder.tsx:470`, swap the fixed `tb-pop` class for the conditional shown above, keeping every other class exactly.

## Boundaries

- Do NOT change the avatar stack's `tb-pop` (`components/TradeBuilder.tsx:987`).
- Do NOT remove `key={picked}`.
- If the code no longer matches (drift since 8d5d9d5), STOP and report.

## Verification

- **Mechanical**: `npx tsc --noEmit` exits 0; `npm test` passes.
- **Feel check**: open the trade builder with 3+ teams on a narrow screen (so tabs shrink), add players from one team quickly.
  - The badge fades in on the first player, then gives a small bump on each later one without disappearing.
  - At 10% playback, the number is never transparent after the first add.
  - Reduced motion: the first badge fades in; later counts change with no motion.
- **Done when**: rapid adds never blank the count.
