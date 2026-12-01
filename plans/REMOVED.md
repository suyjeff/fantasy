# Removed and reduced motion

From `remove-animations`, commit 8d5d9d5.

## Removed and reduced

| # | Location | Was | Verdict | Deciding branch |
| --- | --- | --- | --- | --- |
| 1 | `components/ui.tsx` `TabSection`, `styles/fantasy.css` `.ff-page-in` | 120ms fade on every phone page-tab pick | Deleted, with the wrapper that carried it | 100+/day |
| 2 | `styles/fantasy.css` `.ff-rv-banner` hover, `components/RevealBanner.tsx` | 900ms sweep, squares turning, ruler sliding, crown lifting, chevron nudge, crown twinkle on hover of a card that sits in the sidebar | Reduced to the edge colour change; press give kept | Tens/day hover |
| 3 | `styles/fantasy.css` `.asgm-trigger:hover`, `.asgm-ask:hover` | 900ms rotate + scale twinkle of the AI mark on hover of the header button | Deleted; the button's colour hover stays | Tens/day hover |
| 4 | `styles/fantasy.css` `.asgm-log.is-live::before` | 1px scan looping along the work log's top edge | Deleted | No purpose: the running step already ticks and scans 20px below |
| 5 | `styles/fantasy.css` `.asgm-pip.is-running` | Pulsing running pip | Deleted; the pip stays in the accent | Same state shown three times in one strip |
| 6 | `components/PlayoffLab.tsx` | Stagger 50ms per item, ~600ms total on a long story feed | Reduced to 30ms, capped at 8 steps (done by 300ms) | Over the 300ms stagger budget |

## Kept

- Sheet push/back (`.ff-step-push/back`), 200ms. Spatial consistency inside a sheet; occasional.
- Trade builder roster slide (`.tb-slide-*`), 16px/160ms, transform only, instant from the keyboard. Shows which way a swipe went.
- Popovers (`.ff-pop`), 160ms from the trigger edge, instant from the keyboard, no exit.
- `Swap` (`components/ui.tsx`), 120ms opacity on a picker's content. Tens/day, already the reduced form.
- Aqua throb on the floating button and the GM send gem. Documented as a deliberate, one-per-view loop that stops under dialogs and reduced motion. Kept under the "respect documented decisions" rule; it is the one loop on a persistent element, so it's the first thing to reconsider if the app still feels busy.
- Live-score dot breathe. State indication.

Kept but needing work went to `improve-animations` (plans 001–006).
