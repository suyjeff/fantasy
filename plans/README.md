# Motion plans

Written by the `improve-animations` audit at commit 8d5d9d5, after the `remove-animations` pass (same commit).
Each plan is self-contained; hand one to any agent, or run `/improve-animations execute plans/NNN-*.md`.

| # | Plan | Severity | Category | Status |
| --- | --- | --- | --- | --- |
| 001 | [Sidebar fold: page follows a mid-way re-toggle](001-sidebar-fold-interruptible.md) | MEDIUM | Interruptibility | DONE |
| 002 | [GM running-step scan off the paint path](002-gm-step-scan-composited.md) | MEDIUM | Performance | DONE |
| 003 | [GM card figures count without per-frame renders](003-gm-ticker-no-rerender.md) | MEDIUM | Performance | DONE |
| 004 | [GM card ring settles by opacity](004-gm-card-ring-opacity.md) | LOW | Performance | DONE |
| 005 | [Sticky header on the house colour curve](005-stickhead-ease.md) | LOW | Cohesion | DONE |
| 006 | [Trade tab count stays visible while it changes](006-trade-tab-count-bump.md) | LOW | Interruptibility | DONE |

## Order

001, then 003, 002, 004 (all three touch the GM card/log; doing them in a row keeps one feel-check session), then 005 and 006.
No plan depends on another. 002 and 004 both edit the Assistant GM block of `styles/fantasy.css`, in different rules.

## Audited and left alone (documented decisions)

- Layout-animating reveals (`.ff-reveal-x/y`, `.asgm-fold`, `details.ff-details`) and the header padding on fold: each comment explains why transform can't do it.
- The weekly reveal's and tour's staged sequences run past 300ms by design ("one-off staged sequences" in the Motion notes).
- The Aqua throb on the floating button and the GM send gem: one per view, stopped under dialogs and reduced motion.

All six were executed in the same run that wrote them; the four opportunities in [OPPORTUNITIES.md](OPPORTUNITIES.md)
were built with `/animate`.
