# Mobile pass

Commits 9163a85 and 79c6e0c, following the Build for Mobile workflow (pick-ui-library → gestures → mobile-native →
animation-performance), then make-interfaces-feel-better and code-review.

## 1. Library

No change. Every phone sheet (detail sheets, nav drawer, trade builder, GM, settings, share, weekly reveal) runs on
`components/SwipeSheet.tsx`, which drags by native scrolling (React Aria's Sheet technique): compositor tracking,
platform momentum and flick, scroll chaining from content, a backdrop derived from the same scroll position.
`useModal` covers focus trap, Escape and focus return; `scrollLock.ts` the page. Base UI's Drawer is the pick for a
new one; moving seven working sheets to it would churn without improving the gesture. Flagged, not changed: hand-built
toasts (Sonner), command palette (cmdk), GM figure ticker (NumberFlow). Dashboard reorder is HTML5 drag, which touch
can't do, but layout editing is desktop-only.

## 2. Gestures

| Surface | Verdict |
| --- | --- |
| `SwipeSheet` bottom and left | Passes: 1:1 tracking, velocity-aware snap, catchable mid-dismiss, linked backdrop, dismisses the way it entered. No half-height snap added: the sheets size to their content. |
| Trade builder roster swipe | **Rebuilt.** Was a distance-only `touchend` check (56px, flicks ignored) followed by a keyframe the finger never touched. Now a native horizontal scroll-snap strip on phones: tracks the finger, flicks carry, rubber-bands at the ends, catchable. The tab follows on landing, never mid-swipe or while a finger rests. |
| Chart scrub (`TradeCompare`), horizontal tables | Pass: `touch-pan-y` / own axis; taps never start a sheet drag. |

Checked with real touch events in an emulated phone: a swipe, a 120px flick, a slow nudge past the end (springs
back), tab taps, row taps (toggle, strip stays), vertical scroll through the strip.

## 3. Mobile-native

Already in place: `viewport-fit=cover` + `interactive-widget`, theme-color per scheme and synced to the chosen theme,
`hoverOnlyWhenSupported` (one ungated `:hover` rule, a reset), tap highlight off, `touch-action: manipulation`,
`user-select` off on controls under coarse pointers, 16px fields under coarse pointers, pull-to-refresh off,
safe areas on every bar and bottom sheet, text-size-adjust (Tailwind preflight).

Fixed:
- Nav drawer: pads to the safe area top, bottom and left (brand row was under the status bar, account row under the home indicator; verified with emulated insets).
- Search fields: `type="search"`, return key Search, no autocorrect/autocapitalise on names.
- Return-key labels: palette Go, API key and FAAB Done, GM composer Send.
- Onboarding team list `44vh` → `44svh`.

## 4. Performance

Production build, Pixel 7 viewport, 4× CPU throttle, raw touch events, frame intervals by rAF.

| Gesture | Frames | Long frames |
| --- | --- | --- |
| Team sheet drag + release | 54 at 16.7ms | none; backdrop matched the sheet on all 56 frames |
| Nav drawer drag + release | 54 at 16.7ms | none |
| Roster strip swipe | 16.7ms while the finger moves | 33–50ms once it lands (the tab change re-render, after motion) |
| Roster tab tap | 16.7ms through the scroll | 67ms commit at the tap; one 115ms major GC (trace), not this code |
| Sheet open | 16.7ms once moving | 217ms first frame: rendering the sheet's content before it starts |

Needs a real phone:
- The backdrop follows the sheet from a scroll listener (main thread). It matched exactly here; if a device recording shows it trailing while the page is busy, move it to a scroll-driven animation (`animation-timeline`) with the listener as fallback.
- Tap-to-sheet latency is the content render (217ms at 4×). Not a dropped frame, but felt as a delay on a slow phone.
- Safe areas, keyboard return labels, and the strip's feel under a real thumb.

## 5. Review

`make-interfaces-feel-better` (full): one finding, fixed: the players search was 32px tall on phones (the free-agent
search is 40px). `code-review` found seven; all fixed:

- Roster strip slid sideways on every open: it now starts on the shown roster (instant), sliding only for a tab tap.
- Roster strip was as tall as the longest roster: it now takes the shown roster's height.
- Touch tablets (≥768px) had lost the roster swipe: the strip renders for any coarse pointer.
- A roster swiped into view ignored taps until the debounce: the landing is taken from `scrollsnapchange` after a touch.
  Found while verifying: that event also fires for programmatic scrolls and could name the roster being left, so it
  is only trusted after a finger.
- GM dock reopened during its 200ms exit closed anyway: the conversation now closes at once and the host keeps the
  dock for its exit, so a reopen turns it around.
- GM card figure could stick on a stale value when a count was cut short: the cleanup writes the current figure.
- Search fields had `rounded-sm` against the square-corner house style.
