# Frame check of the changed motion

From `animation-performance`, after commit d7ba779. Measured on the production build (static export) in headless
Chromium at 1280–1600px with 4× CPU throttling, frame intervals by rAF. Each interaction was run twice: with motion,
and with `prefers-reduced-motion: reduce` as a no-movement baseline.

| Interaction | Driver / properties | With motion (ms per frame) | Baseline |
| --- | --- | --- | --- |
| Team picker opens | CSS transition, grid-template-rows + opacity (layout) | 67 17 17 17 17 **117** 17 17 33 | 17 67 17 17 17 **150** 17 33 |
| Undo strip folds | same | 67 17 17 17 **167** 17 | 83 17 17 17 **167** 17 |
| Sidebar fold | CSS transition + WAAPI transform | 17 33 17 … **100** 17 17 17 … | 17 33 17 … **100** 17 17 … |
| GM dock opens | CSS transition transform | 17 17 17 **117** 17 × 20 | identical |
| GM dock closes | CSS transition transform, then unmount | 17 17 17 **83** 17 × 12, one 33 at unmount | 17 17 17 **67** 17 … |
| Dashboard drop | WAAPI transform on each moved widget | … **100** 17 17 17 **200** 17 × 16, 33 | … **117** 17 17 17 17 **200** 17 … |

**Reading it:** every long frame (bold) appears in the baseline too. It is the React commit of the click itself, not
the animation. Once the commit lands, the motion runs at 17ms per frame, the same as with no motion.

## Findings

**GM dock close, one 33ms frame**: `components/assistant/AsgmHost.tsx` (`leave`)
Cause: the dock unmounts (React commit plus focus return) when the 200ms timer fires.
Before/After: no change proposed. The frame lands after the dock is already off screen.
Verified: measured (desktop Chromium, 4× CPU).

**Team picker and undo strip, layout-tier animation**: `styles/fantasy.css` `.ff-reveal-y`
Cause: `grid-template-rows` re-lays out the builder below for 160ms. It's the house pattern for size reveals
(documented: transform can't move neighbours).
Before/After: no change proposed. Measured clean at 4× CPU on desktop.
Verified: needs a recording on a mid-range phone with the builder sheet open, because CPU throttling doesn't model a weak GPU.

**GM card figures**: `components/assistant/AsgmCards.tsx` `Tick`
Cause addressed: React re-render per frame (plan 003). It still runs on the main thread (rAF) while the answer streams,
but each frame now updates only one text node.
Verified: from code. A live measurement needs a GM answer.

**GM step scan and card ring**: `styles/fantasy.css`
Cause addressed: paint-tier properties (`background-position`, `box-shadow`) moved to `transform` / `opacity` (plans 002, 004).
Verified: from code. Confirm with Paint flashing during a GM run.

No `transition: all` was added, and no `will-change` is needed: nothing showed the 1px hand-off shift.
