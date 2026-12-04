# 004 — Settle the GM card's ring by opacity, not box-shadow

- **Status**: DONE
- **Commit**: 8d5d9d5
- **Severity**: LOW
- **Category**: Performance
- **Estimated scope**: 1 file (`styles/fantasy.css`), ~20 lines

## Problem

A fresh GM card's accent ring fades out over 1.1s by animating `box-shadow`, which repaints the card each frame:

```css
/* styles/fantasy.css:2563-2582 — current */
.ff .asgm-card.is-fresh {
  animation:
    asgm-card-in var(--ff-dur-travel) var(--ff-ease-out) var(--d, 0ms) both,
    asgm-card-settle calc(var(--asgm-count) + 300ms) var(--ff-ease-out) var(--d, 0ms) both;
}
@keyframes asgm-card-settle {
  from { box-shadow: inset 0 0 0 1px rgb(var(--ff-accent) / 0.7); }
  to { box-shadow: inset 0 0 0 1px rgb(var(--ff-accent) / 0); }
}
```

## Target

Draw the ring once on a pseudo-element and fade that element's `opacity` (compositor-only):

```css
/* target */
.ff .asgm-card.is-fresh {
  animation: asgm-card-in var(--ff-dur-travel) var(--ff-ease-out) var(--d, 0ms) both;
}
.ff .asgm-card.is-fresh::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  box-shadow: inset 0 0 0 1px rgb(var(--ff-accent) / 0.7);
  opacity: 0;
  animation: asgm-card-settle calc(var(--asgm-count) + 300ms) var(--ff-ease-out) var(--d, 0ms) both;
}
@keyframes asgm-card-settle {
  from { opacity: 1; }
  to { opacity: 0; }
}
```

The card is already `position: relative` (`CardFrame`, `components/assistant/AsgmCards.tsx:55`: `className="asgm-card relative ..."`).
Check no other rule already uses `.asgm-card::after` (`grep -n "asgm-card.*::after" styles/fantasy.css`); if one does, STOP.

Reduced motion: the reduce block (`styles/fantasy.css`, `.ff :is(.asgm-card.is-fresh, .asgm-step.is-fresh) { animation: ff-fade-in ... }`)
replaces the card's animation. Add `.ff .asgm-card.is-fresh::after { display: none; }` to that block so no ring shows.

## Repo conventions to follow

- Same file, same block ("Assistant GM"). Tokens: `--asgm-count` (800ms), `--ff-ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`).
- The corners (`.asgm-corner`) use the same timing; leave them alone.

## Steps

1. Edit `.ff .asgm-card.is-fresh` to drop the second animation.
2. Add the `::after` rule.
3. Replace `@keyframes asgm-card-settle` with the opacity version.
4. Add the reduced-motion `display: none` line.

## Boundaries

- CSS only. Do NOT change durations, the 0.7 alpha, or the corners.
- If the rules no longer match (drift since 8d5d9d5), STOP and report.

## Verification

- **Mechanical**: `npm test` passes.
- **Feel check**: ask the GM something that returns a card.
  - The accent ring appears with the card and fades out over ~1.1s, the same as before.
  - DevTools → Rendering → Paint flashing: the card does not repaint every frame during the fade.
  - Reduced motion: card fades in, no ring.
- **Done when**: the ring's fade looks unchanged and paint flashing is quiet.
