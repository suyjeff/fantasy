# 002 — Move the GM's running-step scan off the paint path

- **Status**: DONE
- **Commit**: 8d5d9d5
- **Severity**: MEDIUM
- **Category**: Performance
- **Estimated scope**: 1 file (`styles/fantasy.css`), ~20 lines

## Problem

While Assistant GM works, the running step in its work log carries a sweep of light. It animates
`background-position`, which repaints the row on every frame for the whole run (often 5–30s), while the answer is
also streaming text into the same panel:

```css
/* styles/fantasy.css:2490-2506 — current */
.ff .asgm-step.is-running::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(90deg, transparent, rgb(var(--ff-accent) / 0.08) 45%, rgb(var(--ff-accent) / 0.14) 50%, transparent 58%);
  background-size: 220% 100%;
  animation: asgm-scan 1.3s linear infinite;
}
@keyframes asgm-scan {
  from { background-position: 160% 0; }
  to { background-position: -60% 0; }
}
```

## Target

The same sweep, moved by `transform` so it runs on the compositor. The pseudo-element becomes a band wider than the
row that slides across it; the row already clips it (`overflow-hidden` on the `<li>`, `components/assistant/AsgmChat.tsx:206`).

```css
/* target */
.ff .asgm-step.is-running::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 220%;
  pointer-events: none;
  background: linear-gradient(90deg, transparent, rgb(var(--ff-accent) / 0.08) 45%, rgb(var(--ff-accent) / 0.14) 50%, transparent 58%);
  animation: asgm-scan 1.3s linear infinite;
}
@keyframes asgm-scan {
  from { transform: translateX(-60%); }
  to { transform: translateX(15%); }
}
```

Keep the duration (1.3s) and `linear` (constant motion, per the house rule "linear only for constant motion").
The translate range must be tuned by eye so the bright line crosses the row from right to left exactly as it does
today: the old keyframes moved the background from 160% to -60%, i.e. the highlight travels leftward. If the
direction looks reversed, swap `from` and `to`. Pick values so the highlight enters at the row's right edge and
leaves at its left edge.

## Repo conventions to follow

- Ambient loops live with their component's block in `styles/fantasy.css`; reduced motion hides this one already
  (`styles/fantasy.css:2676`, `.ff .asgm-step.is-running::after { display: none }` inside the reduce block). Keep that.
- Composited exemplar in the same file: `.ff .ff-rv-scan-box` animates `transform: translateY(...)`.

## Steps

1. Replace the `.ff .asgm-step.is-running::after` rule with the target rule.
2. Replace `@keyframes asgm-scan` with the transform version.
3. Feel-tune the two percentages so the sweep's direction, speed and coverage match the old one.

## Boundaries

- CSS only. Do NOT touch `AsgmChat.tsx`.
- Do NOT change the gradient colours or the 1.3s duration.
- If the rule no longer matches (drift since 8d5d9d5), STOP and report.

## Verification

- **Mechanical**: `npm test` passes.
- **Feel check**: ask Assistant GM a question and watch the running step.
  - The sweep crosses the row right to left, once per 1.3s, the same as before.
  - DevTools → Rendering → Paint flashing: the running row no longer flashes green every frame.
  - Performance panel recording of 3s while a step runs: no per-frame "Paint" for the row.
  - Reduced motion: no sweep at all.
- **Done when**: paint flashing shows no repaint on the running step during the sweep.
