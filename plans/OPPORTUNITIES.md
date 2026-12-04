# Animation opportunities

From `find-animation-opportunities` at commit 31ac291. Proposals only; nothing here is built. Values use the app's
tokens (`styles/fantasy.css`, "Motion"): reveal 160ms, panel 200ms, travel 240ms;
`--ff-ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ff-ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`,
`--ff-ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`.

## Opportunities

| # | Location | Today | Purpose | Frequency | Suggested motion |
| --- | --- | --- | --- | --- | --- |
| 1 | `components/assistant/AsgmHost.tsx:94-100`, `styles/fantasy.css` (`.asgm-dock`, `html[data-asgm-dock] .ff > main`) | The dock slides in (240ms, drawer curve) but closing removes it at once, and the page's `padding-right` snaps both ways, so a centred page jumps sideways by half the dock's width | Spatial consistency | Occasional | Dock leaves the edge it came from: `transform: translateX(100%)`, 200ms (`--ff-dur-panel`), `--ff-ease-drawer`, held mounted until it ends (the `useLeave` pattern in `components/Sheet.tsx`). The page follows as the sidebar fold does (`components/Shell.tsx:390-408`): measure its left edge before and after the attribute flips, WAAPI `translateX(dx) → none` on the dock's own duration and curve. Keyboard (G, Escape): instant via `data-instant`. Reduced motion: dock fades (as on enter), page snaps. |
| 2 | `components/views/DashboardView.tsx:266-276` (`drop`) | Dropping a dragged widget re-flows the dense grid; every widget that moved teleports to its new slot | Spatial consistency | Rare (edit mode) | FLIP on drop: read each `section`'s rect before `setLayout`, then in a layout effect animate each widget whose rect changed, `transform: translate(dx, dy) → none`, 240ms (`--ff-dur-travel`), `--ff-ease-in-out` (on-screen movement). Transform only; skip widgets that moved < 1px; cancel running ones on a new drop. Reduced motion: none. |
| 3 | `components/TradeBuilder.tsx:301-302` (`{open && <div className="ff-fade-in mt-2.5">`) | "Add a third team" opens the team picker with a fade, but its height snaps, so the trade sides under it jump down (and up on "Never mind") | Preventing a jarring change | Occasional | Keep the picker mounted inside the house size reveal: `<div className={cx('ff-reveal-y', open && 'is-open')}><div>…</div></div>` (`styles/fantasy.css` `.ff-reveal-y`: grid rows 0fr → 1fr over 160ms `--ff-ease-out`, content fading 40ms behind; closes as fast; reduced motion snaps the size and keeps the fade). Exemplar: `components/TradeCard.tsx` (`ff-reveal-y`). |
| 4 | `components/TradeDock.tsx:236-242, 289-290` (`UndoNotice`) | The 44px undo strip under the builder's header fades in but its height snaps, and it vanishes at once on Undo or ×, so the builder below jumps 44px each way | Preventing a jarring change | Occasional | Same `.ff-reveal-y` wrapper, open while a notice exists, keeping the last notice's text rendered during the 160ms close so the strip doesn't empty before it folds. Reduced motion: size snaps, fade stays. |

## Rejected

- `components/CommandPalette.tsx` open/close. **Rejected: keyboard-initiated, 100+/day.** It is already instant.
- Live scores ticking on the Gameday slate (`Pts`, refreshes every ~25s). **Rejected: function.** Dozens of figures people are reading; a count on each refresh is decoration. The live dot already says "live".
- `components/views/ShowMore.tsx` rows appearing. **Rejected: function.** Table data; focus already moves to the first new row.
- Press scale on square controls. **Rejected: documented decision** (`styles/fantasy.css` "Press feedback": 1px rules blur under scale; the ink wash answers instantly).
- Phone page tabs. **Rejected: frequency** (removed in the remove-animations pass for the same reason).

## Verdict

The app is already close to right: the motion system covers panels, popovers, reveals and the rare moments (weekly
reveal, tour) with tokens and reduced-motion handling throughout. What's left are four seams where layout jumps or
a surface leaves differently than it came. The highest leverage is #1, the GM dock, because it's the one panel in
the app with no exit and the page jump is the largest movement on screen. Turn any row into a plan with
`/improve-animations plan <row>`, or build it with `/animate`.

**Built:** all four, with `/animate`, in the same run.
