# CeeEmCee for iPhone: the implementation plan

Final version, 25 December 2026, checked against `main` at `6dc8b6a`. It replaces the plan written earlier the same day, before six pull requests changed the engine under it. For a TestFlight build shared with the league, built with Xcode 27 for iOS 27 and later.

1. [The plan in one page](#1-the-plan-in-one-page)
2. [What this version corrects](#2-what-this-version-corrects): each pull request, each mistake, each decision closed
3. [Evidence](#3-evidence): measured, read, assumed
4. [What the app becomes](#4-what-the-app-becomes): navigation and a verdict on every feature
5. [Engine](#5-engine)
6. [Data and backend](#6-data-and-backend)
7. [App architecture](#7-app-architecture)
8. [Visual design](#8-visual-design)
9. [Design system](#9-design-system): a verdict on every primitive
10. [Trays](#10-trays): sheets, borrowed from Family
11. [Motion](#11-motion): rules, tokens, the transition map
12. [Haptics and sound](#12-haptics-and-sound)
13. [Screens](#13-screens)
14. [Outside the app](#14-outside-the-app): widgets, notifications, links
15. [Assistant GM](#15-assistant-gm)
16. [Accessibility](#16-accessibility)
17. [The work, in order](#17-the-work-in-order): 39 tasks, each with files, needs and a test
18. [What would change the plan](#18-what-would-change-the-plan)
19. [Sources](#19-sources) and [the prompt this answers](#20-the-prompt-this-answers)

## 1. The plan in one page

**Engine.** Keep the TypeScript loader and engine and run them in JavaScriptCore inside the app. Port the season simulation to Swift, all of it: the odds in the build, what each game is worth, round odds, the games that move your odds, and your own path. Without a JIT, a fresh open costs 0.4 to 3.9 seconds of computing on my machine depending on the week, and nearly all of it is simulation. With compiled code doing that part it comes to 70 to 150 ms. A compiled version already gives exactly the same answers on every kind of league the repo tests.

**Data.** The loader needs a small change first. In JavaScriptCore it silently ignores the trimmed files on `ff.sujeff.com/data/` and downloads everything from Sleeper: 4.6 MB on a first launch in place of 1.9.

**Interface.** All new, in SwiftUI. None of the 34,000 lines of web views is translated.

**Shape.** Four tabs plus search: Week, Team, Trades, League. The Dashboard's job is split between Week and Home Screen widgets. The Assistant is a button on every screen, and Settings sits behind your avatar.

**Look.** iOS 27's Liquid Glass for the bar, tabs, sheets and buttons, left to the system so each person's glass setting applies. Soft, rounded, opaque cards underneath, with no lines between them. Allo for words and scores, MonoLisa for figures. Nothing is set below 11pt, uppercase labels become title case, and five themes take the place of the eleven for editors.

**Movement.** Family's trays become how players, teams, matchups and games open: one sheet that changes height and keeps what the two views share. The weekly reveal gets the biggest animation. Tabs and live scores get none.

**Order.** Web repo changes first, which can start now and help the web app too. Then, in the simulator and on your own phone, the engine and one complete path at final quality. After that, a build for the league, and the rest by how often people need it.

**Dates that matter.** The last regular-season games are on 10 January, and they're being recorded. The next season starts in early September, about when iOS 28 should arrive, so the app has to be tested on that beta over the summer.

## 2. What this version corrects

### What each pull request changed

| Pull request | What it did | What it changes here |
| --- | --- | --- |
| [#76](https://github.com/suyjeff/fantasy/pull/76) Beat Sleeper's projections | "Projected" is now our corrected number, with Sleeper's kept beside it | Slices carry both. The player tray shows ours and names Sleeper's when they differ |
| [#75](https://github.com/suyjeff/fantasy/pull/75) Ratings and settings out of the model | Your reads and trade grades sit over the model's numbers and never go in. Tuning became the read-only Method page | "Your read" shows two figures instead of changing one. Changing a read no longer rebuilds anything. `src/yours/` joins what the phone bundles. The kernel's code moved again |
| [#74](https://github.com/suyjeff/fantasy/pull/74) Injury odds, ranges, lineups | The build now depends on the clock: kickoffs and final injury reports change it | The phone rebuilds at those times too. One more input to the saved build's key |
| [#73](https://github.com/suyjeff/fantasy/pull/73) Dead code | Removed the plans this one cited, and much of what it named | Citations point to git history. Counts redone |
| [#71](https://github.com/suyjeff/fantasy/pull/71) Faster return visits | Opens on the league saved whole, and asks for "what each game is worth" and round odds on every open | The phone copies the first. The second is the biggest cost the old plan missed |
| [#70](https://github.com/suyjeff/fantasy/pull/70) Recorder | Records live games on GitHub | The one dated item is running. I replayed a real game from it |
| [#67](https://github.com/suyjeff/fantasy/pull/67), [#68](https://github.com/suyjeff/fantasy/pull/68) Units and alignment | A repeated unit is said once, in the column header | Same rule for `FigureTable` |
| [#65](https://github.com/suyjeff/fantasy/pull/65), [#66](https://github.com/suyjeff/fantasy/pull/66) Feedback form, Settings | Feedback reaches you by email | TestFlight's own feedback replaces it |
| [#69](https://github.com/suyjeff/fantasy/pull/69) Faster checks | CI runs its parts side by side | The Swift job joins as one more part |

Nothing else is open except this plan.

### Mistakes in the last version

**Would have broken the build or the app**

1. It said the loader runs as is on the phone. `src/data/snapshots.ts` gives up when there's no `window`, uses addresses relative to the site, and needs `crypto.subtle`. All three fail in JavaScriptCore without an error, so the app would have fetched 4.1 MB where 1.4 would do.
2. It listed `fetch`, `setTimeout` and `performance` as everything the code needs. That's true for loading, building and the first question. Trade search and what-if also need `AbortController`, the saved build needs `crypto` and `TextEncoder`, and the Assistant needs a streaming reader and `TextDecoder`.
3. It named simulation functions that no longer exist (`simulateCounts`, `playSeason`, `createBuilder`) and put the Swift hook on one of them. Everything now runs through `src/engine/seasonBank.ts`.
4. It missed the largest cost on the phone. What each game is worth, plus round odds, takes 1.0 to 3.2 seconds without a JIT and runs on every open.
5. It said `src/native/` would import only the engine and data. The logic behind start/sit, live scores, the reveal, playoffs, trade pricing and your reads sits in hooks, features and `src/yours/`, and has to be pulled out first.
6. It said a saved build is plain JSON. One field, `core.currency.attached`, is a `Set` and comes back empty.
7. It never said who sets up signing, bundle identifiers or a paid developer account, and TestFlight waits for those.
8. It left out what App Store Connect asks for: a privacy manifest with reasons for `UserDefaults`, the encryption declaration, and test information for outside testers.

**Would have made a test impossible**

9. Phase 2 ended with league members using the app, but TestFlight arrived in phase 3.
10. Phase 3 ended with people opening it "in two different weeks", in the offseason.
11. The parity test covered one league in detail. The repo's golden check has seven, and those are now the test.

**Stale or wrong facts**

12. Median games and picked winners were unproven in compiled code. They're proven now, with divisions, byes and two-week rounds.
13. "Your read" moved the projection. Since #75 it doesn't.
14. Model settings had a home and M.O.N.K.E. and Method didn't. Trade grades, past champions, the season switcher, the scouting report, betting lines, ESPN leagues, Assistant settings and Start over had no verdict either.
15. ESPN leagues were called a later possibility. Public ones already work.
16. The Tuesday notification "moves" if a game runs late. A scheduled notification only moves when the app or a background refresh runs, so the text can't promise more than that.
17. Live scores were designed as if they only go up. In today's game, stat corrections took points away 33 times.
18. Colours, line counts and type counts were out of date.
19. iOS 27.2 is out. Since 27.1, plain `UIView`s start with no margins, which matters wherever a UIKit view is embedded.

**Missed entirely**

20. iOS 28 should arrive around kickoff.
21. In a league that renews, a phone holding last season's league id falls back to the first league in your list. With two or more leagues that can be the wrong one. The web app has this too.
22. arm64 compilers may merge a multiply and an add into one instruction, which rounds differently from JavaScript. C needs that switched off. Swift doesn't do it unless asked.
23. In the simulator pane, screenshots go to Anthropic, and the docs say not to sign in to real accounts. The simulator runs on the anonymized league.

### Decisions closed

| Question | Decision | Why |
| --- | --- | --- |
| Which mono? | **MonoLisa** | Bought by Jeff on Dec 27. The repo is public, so its files stay out of it and the build unpacks them from a secret. Without them figures are in Allo |
| Internal or external testers? | **Neither until stage 5, then external** | You can work in the simulator and run it on your own phone from Xcode for free. Making eleven friends App Store Connect users would give them roles on your account |
| Lowest iOS | **27.0** | Eight APIs in the design start there |
| Live Activity | **Out**, with a condition for returning | It needs a server that watches games, an Apple push key and a new kind of failure. Reconsider if half the league opens the app on three Sundays in a row |
| Swift or C for the kernel | **Swift**, with the C version as its test and its fallback | One language in the app, and there's a proven answer to compare with |
| Trade search in Swift? | **No** | 0.6 to 1.5 seconds, runs in steps, and the page shows ideas as they arrive. Task 2.4 decides if that's wrong |
| Where the code lives | **This repo, in `ios/`** | A change to the engine and to what the phone reads is one pull request, and GitHub's Macs are free because the repo is public |
| Trade grades | **Kept, inside the trade tray** | They change your own odds, and the web app already sends them |

## 3. Evidence

### Measured

Run it again with [`spike/run.mjs`](spike/run.mjs), whose header lists the commands. The leagues are the golden check's: one anonymized league moved to different weeks and rules. Times are milliseconds on a cloud container, medians, with nothing else running. Ratios carry over to a phone and milliseconds don't. Bun supplies JavaScriptCore.

**What an open costs without a JIT**

| League | Games left | Build | of which simulation | Games' worth and round odds | Games that move your odds | Trade search |
| --- | --- | --- | --- | --- | --- | --- |
| Week 5 | 60 | 618 | 566 | 2,749 | 2,673 | 1,503 |
| Week 11 | 20 | 278 | 230 | 1,013 | 237 | 739 |
| Week 13 | 12 | 246 | 176 | 1,302 | 538 | 677 |
| Week 15, playoffs | 0 | 213 | 113 | 170 | 41 | 608 |
| Week 1 | 84 | 789 | 695 | 3,160 | 3,613 | 1,071 |
| Week 9, superflex, median games | 36 | 616 | 598 | 3,142 | 4,948 | 823 |
| Week 13, no projections | none | 124 | none | none | none | 870 |

For scale, V8 does the week 1 build in 94 ms and its games' worth in 304.

**The same simulation, compiled**

| League | Odds in the build | Games' worth and round odds | Games that move your odds |
| --- | --- | --- | --- |
| Week 5 | 12 | 44 | 60 |
| Week 11 | 5 | 17 | 6 |
| Week 13 | 4 | 20 | 11 |
| Week 15 | 3 | 3 | 0.4 |
| Week 1 | 13 | 44 | 72 |
| Week 9, superflex, median games | 12 | 79 | 95 |

- **The answers are exact.** [`kernel.c`](spike/kernel.c) played 76 runs over the six leagues that have a forecast: each season as it stands, every game this week won and lost, a trade's changed rosters, and picked winners. Every count matched the TypeScript: wins, seeds, byes, finals, titles, each round, each game's effect on you, your record, and who you'd meet. Built four ways, with and without fused arithmetic, it gave the same counts.
- **The two JavaScript engines agree.** Over 723,633 numbers in the seven leagues' full output, JavaScriptCore gives identical results with and without its JIT. V8 differs in 2,543, the worst by 1.4 parts in 10¹⁴.
- **It runs in a bare context.** Loading, building and answering the first question need `fetch`, `setTimeout` and `performance`, in 224 KB of code (71 KB gzipped).
- **A real game replays correctly.** From today's recording I ran 385 half-minute updates of Packers at Bears through the live week, up to late in the third quarter. All 4,620 team scores matched a separate sum of the raw stats, and all 8,349 player totals matched the half-PPR figure Sleeper publishes. The largest single move in anyone's win odds was 11.5 points.
- **Live updates are light.** Without a JIT, one takes about 3 ms to read and 2 ms to apply. Together the three replies are about 34 KB compressed, so four hours of a Sunday is about 16 MB. In 300 of 384 updates nothing had changed.
- **First download.** Sleeper's own files are 4.1 MB compressed. The site's trimmed ones, made with the app's own cuts, are 1.4 MB. The league itself and everything else add 0.5 MB.
- **Saved size.** The finished build is 0.3 to 1.1 MB of JSON and the league up to 3.1 MB. Both parse in about 25 ms with a JIT off.
- **Memory.** The process grows by about 150 MB while it loads and builds, starting from 35.
- **Type.** Of 1,059 sized text classes in the web views, 326 (31%) are under 11px and 919 (87%) are 13px or smaller.
- **Web-only workarounds.** 1,801 lines: `deviceFit`, `SwipeSheet`, `haptics`, `HapticSwitch`, `scrollLock`, `sw.js` and `sw.ts`.
- **Family's spring.** Tracked frame by frame in the essay's 60fps recordings, eight moves fit a spring of 0.25 to 0.31s with a bounce of 0.05 to 0.15, within 1.5%. CeeEmCee's sheet spring works out to 0.31s with no bounce.

### Read

- Every Apple page linked here, opened again today. Each API's minimum iOS below is from its own page.
- An Apple engineer [on the developer forums](https://developer.apple.com/forums/thread/858626): an ordinary iOS app can't use a JIT. That was an assumption before.
- [iOS 27.2's release notes](https://developer.apple.com/documentation/ios-ipados-release-notes/ios-ipados-27_2-release-notes), [TestFlight's rules](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/) and [the simulator pane's](https://code.claude.com/docs/en/desktop-ios-simulator).
- The WWDC 2026 talks on [SwiftUI](https://developer.apple.com/videos/play/wwdc2026/269/), [UIKit](https://developer.apple.com/videos/play/wwdc2026/278/) and [search](https://developer.apple.com/videos/play/wwdc2026/292/), and [Family Values](https://benji.org/family-values) with its recordings, from the first version.
- The repo at today's `main`, the pull requests above, and `plans/REMOVED.md` as it stood before #73 (`git show 00cbe43^:plans/REMOVED.md`).

### Assumed

| Assumption | Settled by |
| --- | --- |
| Your phone, and the slowest in the league, run this at a similar speed to my container, or better | Tasks 2.4 and 5.7 |
| Swift's `log` and `exp` round as C's and JavaScript's do. On Linux they do | Task 2.3, on Apple's |
| Time zones in the phone's JavaScriptCore behave as they do here, which the reveal's 6 AM Tuesday depends on | Task 2.2 |
| Everyone can update to iOS 27, which [runs on iPhone 11 and later](https://appleinsider.com/articles/26/06/08/ios-27-keeps-iphone-11-and-newer-compatibility) | Asking, task 5.6 |
| A sheet that changes height is smooth enough to feel like Family's trays | Task 4.4 |
| You'll buy a paid Apple developer account ($99 a year) when it's time to send the app to the league. Nothing before that needs one | Task 5.6 |
| iOS 28 arrives in mid-September 2027 and the season starts on 9 September. Neither is announced | Task 5.7 |
| TestFlight's reviewer accepts an app that shows Sleeper and ESPN data | Task 5.7 |

## 4. What the app becomes

### Navigation

The web app has twelve sections in four groups behind a swipe-in drawer. Apple's tab bar guidance is to use tabs only for navigation, keep them few and never hide them. Four tabs and a search tab cover everything:

| Tab | Question it answers | Holds |
| --- | --- | --- |
| **Week** | How's my week going, and what should I do? | Your matchup, moves to make, other matchups, NFL games |
| **Team** | Is my lineup right? | Lineup with start/sit, Waivers, Roster and news |
| **Trades** | Is there a deal? | Ideas, Targets, the builder |
| **League** | Where does everyone stand? | Power Rank, Standings, Playoffs |
| **Search** | Where's that player? | Player rankings, then any player, team or screen |

- **Search is a standard tab.** Apple names [two styles](https://developer.apple.com/design/human-interface-guidelines/search-fields): a standard tab that opens a landing page, and a separate button that raises the keyboard at once. Rankings are for browsing, so this is the first. If the [search role](https://developer.apple.com/documentation/swiftui/tabrole/search) insists on the button, use an ordinary tab with a search field.
- Each tab holds at most three segments, so nothing clips. Everything else is pushed or opens in a tray.
- The Assistant is pinned to the trailing edge of every navigation bar with [`topBarPinnedTrailing`](https://developer.apple.com/documentation/swiftui/toolbaritemplacement/topbarpinnedtrailing) (iOS 27), so it never slides into a menu. Rare actions go in a [`ToolbarOverflowMenu`](https://developer.apple.com/documentation/swiftui/toolbaroverflowmenu) (iOS 27). Your avatar leads on each tab's root, for league and season switching and Settings.
- The [bottom accessory](https://developer.apple.com/documentation/swiftui/view/tabviewbottomaccessory(content:)) (iOS 26) carries one thing at a time. A minimized trade draft takes priority, then your live score during games. With neither, it's absent.
- The tab bar [minimizes on scroll down](https://developer.apple.com/documentation/swiftui/view/tabbarminimizebehavior(_:)) (iOS 26), with the accessory moving inline beside it. On the long lists in Search and Power Rank, the [navigation bar minimizes](https://developer.apple.com/documentation/swiftui/view/toolbarminimizationbehavior(_:for:)) too (iOS 27).

### Feature verdicts

The last column is the task that builds it ([section 17](#17-the-work-in-order)).

| Feature | Verdict | Where it goes, and why | Task |
| --- | --- | --- | --- |
| Dashboard | **Replace** | A long column of rearrangeable widgets on a phone. Week answers what it was opened for, and Home Screen widgets are iOS's version of arranging your own | 4.2, 5.4 |
| Gameday: your week | **Morph** | The Week tab, ordered by what part of the week it is | 4.2 |
| Gameday: lineups, matchups, games | **Morph** | Rows on Week that open the matchup or game tray | 4.2 |
| Gameday: every manager | **Drop** | The matchups list and team trays hold the same scores | |
| My team: overview, lineup, roster, news | **Morph** | The Team tab. News moves into rows and the player tray | 5.1 |
| Start or sit | **Morph** | Opens from the lineup slot in question, so you don't pick the slot again | 5.1 |
| Start or sit: combos | **Keep, later** | A push from Lineup | 7.4 |
| Waivers: moves, free agents, streamers | **Keep** | One list with a filter | 5.1 |
| FAAB bid | **Keep** | In the waiver tray | 5.1 |
| Trades: suggested, targets | **Keep** | The Ideas and Targets segments | 7.1 |
| Trades: league needs | **Morph** | A filter on Targets | 7.1 |
| Trades: compare | **Morph** | A tray over two or three deals | 7.3 |
| Trade builder | **Morph** | Full-screen task that minimizes to the accessory | 7.2 |
| Trade grades (yes, maybe, no way) | **Keep** | In the trade tray. They move your own odds, marked as yours | 7.2 |
| Teams: Power Rank, standings | **Keep** | League tab | 6.1 |
| Teams: schedule, scouting report | **Morph** | The team tray, where the question comes up | 6.1 |
| Weekly reveal | **Keep, and grow** | Rare, shared and anticipated: the one place for staged motion | 6.3 |
| Playoffs: the race | **Keep** | League tab's third segment | 6.2 |
| Playoffs: what if | **Morph** | A mode on the race, so the odds you're changing stay on screen | 6.2 |
| Playoffs: bracket | **Keep** | Pushed, list form first, drawn form when there's width | 6.2 |
| Playoffs: your path, every seed | **Morph** | Your team's tray | 6.2 |
| Playoffs: simulate | **Keep, later** | A pushed toy | 7.4 |
| Playoffs: past champions | **Keep** | A row at the foot of the race | 6.2 |
| Round recap | **Keep** | Same machinery as the reveal, without the staging | 6.3 |
| Players | **Morph** | Search tab's landing list | 5.2 |
| Betting lines in the player sheet | **Keep** | One line in the player tray | 4.3 |
| Your read on a player | **Keep** | In the player tray. The control most personal to this app | 4.3 |
| Command palette | **Replace** | Search, App Shortcuts and Spotlight | 5.2, 8.2 |
| Assistant GM | **Keep, late** | It works over everything else, so everything else comes first | 8.1 |
| Assistant settings: key, model, history | **Keep** | Settings, with keys in the Keychain | 8.1 |
| M.O.N.K.E. and Method | **Morph** | One pushed page from Settings, "How it works". The reason for one number opens from that number | 7.4 |
| Horizon and playoff weight | **Keep** | Settings › Forecast | 5.3 |
| Share cards | **Morph** | `ImageRenderer` into the system share sheet, with the same `/s/` and `/t/` links | 6.3, 7.3 |
| Season switcher | **Keep** | In the league menu | 5.3 |
| Onboarding | **Morph** | Sleeper username or a public ESPN league, then your team. Private ESPN leagues stay out | 5.3 |
| Tour | **Drop** | One line of teaching on first use of a feature, where the feature is | |
| Themes and density | **Drop** | See [section 8](#8-visual-design) | |
| Start over, Clear cache | **Keep** | Settings | 5.3 |
| Feedback form | **Replace** | TestFlight's own screenshot feedback | |
| Desktop layouts, sidebar, PWA, service worker | **Drop** | The web app keeps them | |

The app stays read-only, because Sleeper's API is. "Set lineup" and "Claim" show what to do and open Sleeper.

## 5. Engine

### Decision

| Option | For | Against |
| --- | --- | --- |
| Rewrite in Swift | Fast, native types | 11,600 lines of engine and 4,500 of data layer to translate, then two models to keep in agreement. The model changed three times today |
| **TypeScript in JavaScriptCore, simulation in Swift** | One model, identical answers, the slow part fast | A bridge to maintain |
| Hidden web view | Has a JIT | A second process iOS can kill, asynchronous messages, no widget use |

The second wins on the measurements in [section 3](#measured).

### The Swift kernel

Port `src/engine/seasonBank.ts` (466 lines) and what it takes from its neighbours: `mix32`, `phiInv`, `simNormal`, `lockedScores` and `seedOrder` from `forecast.ts`, and `phi` from `src/shared/lib/num.ts`. [`kernel.c`](spike/kernel.c) is the same thing in 271 lines, and shows the shape.

| Stays in TypeScript | Goes to Swift |
| --- | --- |
| `compile` (schedule to numbers, clinching), `finishSim`, `stakesOf`, `pathsSteps`' choices | Drawing the seasons, playing them, counting: `drawSteps`, `bankSteps`, `leverSteps`, `reachSteps`, `simSteps` |

Numbers go in as typed arrays and counts come out as integers. The bank of drawn seasons (up to 7 MB) stays on the Swift side behind a handle, so what-if and a trade's effect replay it without drawing again.

On the web side those five functions ask for a host first:

```ts
export function* bankSteps(b: Bank, input: SimInput, me: number | null = null, slice = 120) {
  if (kernel) return kernel.play(b.handle, flatten(input), me)
  ...
}
```

Every draw is keyed by what it's for, so the same input must give the same counts, and the parity test is equality on integers. Don't use fused multiply-add anywhere in the kernel. [`Span`](https://developer.apple.com/documentation/swift/span) keeps the inner loops free of copies and bounds-check cost without unsafe pointers.

### The bridge

- `ios/Packages/Engine` owns one `JSVirtualMachine` and one `JSContext` on a dedicated thread, behind an actor. Threads that share a virtual machine wait for each other, so every call goes through it.
- The host gives the context what a browser would: `fetch` with a streaming body, timers, `performance`, `AbortController`, `TextEncoder` and `TextDecoder`, `crypto.subtle.digest`, and a key-value store.
- `src/native/` exports one function per screen, about 25, each returning only what that screen shows. The full build stays in JavaScript.
- Each function has a matching `Codable` struct. A Vitest run writes every slice for the seven golden leagues to `ios/Fixtures/`, and a Swift test decodes them all, so a renamed field fails CI instead of blanking a screen.
- Long jobs keep their steps. The host runs one, yields, and drops the job if the screen has gone.
- `exceptionHandler` reports to the worker's existing `/report`, with the same limits as the web app.

## 6. Data and backend

### Loading

A single Swift client owns what the browser used to: caching, conditional requests, a limit on simultaneous calls, and one place that knows each provider's rules.

| Source | On the phone |
| --- | --- |
| Sleeper league data | Direct. Its docs ask for under 1,000 calls a minute |
| Sleeper players, stats, projections | The site's trimmed files at `ff.sujeff.com/data/`, once task 1.2 lets the loader use them. Sleeper is the fallback, as on the web |
| ESPN scoreboard, news, logos | Direct |
| Expert consensus, betting lines | As the web app loads them |

### Launch

1. Draw Week from the last saved slices, marked with their age.
2. Start JavaScriptCore, read the saved league and build, and check them against what they were made from.
3. Fetch what's due. Build again only if the league, the model's settings, the engine's version or the clock's inputs changed.
4. Replace numbers in place.

The web app has worked this way since #71, and the same rule applies: a saved build is used only while the cache still holds every reply it was made from. "The clock's inputs" are the teams that have kicked off and the final injury reports, so a phone left open rebuilds at each kickoff window.

### Live week

The rules for polling, for when a game counts as live and for when a week is settled stay in TypeScript, moved out of the hooks. A Swift `LiveWeek` runs the timer while the app is in front and a game is on, and hands replies to the engine. In the background it stops.

Points can fall. A corrected score changes in place like any other, with no tint and no haptic.

### Storage

| What | Where |
| --- | --- |
| Replies, saved league, saved build, last slices | Files in the App Group, so widgets can read the slices |
| Preferences | `UserDefaults` in the App Group, declared in the privacy manifest |
| Your reads, trade grades, trade drafts, Assistant chats | JSON files, one per kind |
| Assistant API keys | Keychain |

[SwiftData](https://developer.apple.com/documentation/swiftdata) is left out. Nearly everything stored is a cache replaced whole, and there's nothing to query.

### Worker

`workers/grades` answers 403 to any request without an allowed `Origin`, and a native client sends none. Accept an app header alongside the origin list. Neither is real authentication, and the existing per-IP limits still do the work. If abuse ever shows up, [App Attest](https://developer.apple.com/documentation/devicecheck/establishing-your-app-s-integrity) is the proper answer.

### Terms

Sleeper describes its API as free for noncommercial use. ESPN is stricter about reuse. A private TestFlight for one league is low risk in practice and doesn't make those terms go away. Keeping every source behind the one client means any of them can be switched off without touching a screen. A public release would need that question answered first.

## 7. App architecture

```
ios/
  CeeEmCee.xcodeproj
  App/            entry point, tabs, routing, one folder per tab
  Packages/
    Engine/       JavaScriptCore host, Swift kernel, slice types, engine.js
    Data/         HTTP client, cache, live week, storage
    Design/       tokens, fonts, primitives, trays, motion, feedback
  Widgets/
  Fixtures/       slices written by the web repo's tests
  UITests/
```

- **State.** `@Observable` models (iOS 17), one per tab plus `League`, `LiveWeek` and `TradeDraft`. Views read slices and never touch JavaScript.
- **Routing.** One `Route` enum covers trays, pushes and links. A tap, a widget, a notification and a shared URL all resolve to the same value.
- **Concurrency.** Swift 6 mode. The engine actor is the only shared mutable thing.
- **Dependencies.** None from third parties.
- **Width.** iPhone apps are [fully resizable](https://developer.apple.com/videos/play/wwdc2026/278/) in iOS 27: in iPhone Mirroring on a Mac, on an iPad and on the folding iPhone Duo. Layout reads the width it's given, never the device or orientation.
- **CI.** `ios.yml` runs on GitHub's Mac when `ios/` changes. Task 3.6 adds the engine's folders.
- **Mock data.** `-fixture <league>` launches on any golden league, and `-replay` plays a recorded game day. These are the counterparts of `?asgm=mock` and `har.cjs`.

### Building it from the cloud

The work runs in Claude Code cloud threads, so your laptop can be shut. Those threads are Linux machines, and Apple's simulator only runs on a Mac, so each does its half:

| Where | What it does |
| --- | --- |
| **The cloud thread** | Writes all the code. Runs the web repo's checks. Compiles and tests plain Swift (the kernel, slice types, the network client) with [Swift for Linux](https://www.swift.org/install/linux/ubuntu/24_04/) |
| **GitHub's Mac** | [`ios.yml`](../../.github/workflows/ios.yml) builds the app with Xcode 27 on every push to a pull request, runs the UI tests in the simulator, and puts the pictures and the build log on the branch `ios-results/pr-N`, where the thread reads them |
| **Your iPhone** | Speed, smoothness and haptics. Needs your Mac and a cable once per check, or TestFlight after task 5.6 |

- **Free, because the repo is public.** [Standard runners cost nothing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) there. In a private repo a Mac is about 6 cents a minute after the monthly allowance.
- **Public also means visible.** Pictures and logs are open to anyone, so only the anonymized league runs there. Never a real league, a key or a paid font.
- **A round trip takes minutes.** Each push should carry a finished step. UI tests keep a picture of every screen a change touches, light and dark, since that's all the thread can see.
- **The Xcode project rarely changes.** `App/` and `UITests/` are synchronized folders, so a new Swift file needs no edit to the project file.
- **On your Mac, when it's open.** Claude Code Desktop's [simulator pane](https://code.claude.com/docs/en/desktop-ios-simulator) lets you tap through the app beside the chat. It needs a local session. Its screenshots go to Anthropic, and the docs say not to sign in to real accounts there, so run it with `-fixture`.

## 8. Visual design

### Three layers

| Layer | Material | Rule |
| --- | --- | --- |
| **Content** | Opaque, hairlines, dense | Glass never appears here. Apple's [materials guidance](https://developer.apple.com/design/human-interface-guidelines/materials) keeps it out of the content layer |
| **Controls** | Liquid Glass | Mostly free from standard bars, tabs, sheets and toolbars. Custom glass is limited to the reveal's controls and the builder's verdict bar |
| **Moment** | Full screen, black | The weekly reveal and the champion |

The contrast between the first two is the new identity: exact figures, a friendly voice, and controls that float above both.

### Liquid Glass in iOS 27

The material changed this year, and a build against the iOS 27 SDK [takes the new look without code changes](https://developer.apple.com/videos/play/wwdc2026/269/). What that asks of this app:

| What's new | What we do |
| --- | --- |
| People set the strength of glass with a [system slider](https://developer.apple.com/videos/play/wwdc2026/269/), [from ultra clear to fully tinted](https://www.macrumors.com/2026/06/10/how-liquid-glass-is-changing-in-ios-27/) | Nothing may depend on seeing through glass, or on not. Every screen is checked at both ends. I found no API that reads the setting |
| Glass spreads busy content behind it more, with [a darker edge and brighter highlights](https://www.macrumors.com/2026/06/10/how-liquid-glass-is-changing-in-ios-27/) | Dense rows can scroll under bars. No borders, shadows or tints of our own on glass |
| The automatic scroll edge has [its own look](https://developer.apple.com/videos/play/wwdc2026/278/), no longer soft or hard. Apple says to revisit any override | Never set the style. Column headers that stick go in a [`safeAreaBar`](https://developer.apple.com/documentation/swiftui/view/safeareabar(edge:alignment:spacing:content:)), so they join the system's effect |
| Opting out [is ignored](https://developer.apple.com/documentation/bundleresources/information-property-list/uidesignrequirescompatibility) for iOS 27 builds | Nothing to decide |
| Bars collapse extra items into an overflow menu by themselves | Set what stays with [`visibilityPriority`](https://developer.apple.com/documentation/swiftui/toolbarcontent/visibilitypriority(_:)) |
| Menus [use icons sparingly](https://developer.apple.com/design/human-interface-guidelines/menus) and can offer Ask Siri | Column and filter menus are text only |
| Views can read [their container's concentric radii](https://developer.apple.com/documentation/swiftui/geometryproxy/concentriccornerradii) | Trade cards and the reveal card match whatever holds them |
| Sheets can [cross-fade in](https://developer.apple.com/documentation/swiftui/navigationtransition/crossfade) | The Reduce Motion version of trays |

Custom glass is two pieces on two screens, both `.interactive()`, each in its own `GlassEffectContainer`. If the next iOS changes the material again, those two are all we'd have to revisit.

### What changes

> Jeff went through every component on Dec 27, and the design was drawn again from his notes. Where this section and the next differ from what is built, `ios/CLAUDE.md` ("The design system") is right: cards with 36pt corners, five themes, MonoLisa, and one shell for each job (`Panel`, `ListRow`, `Pair`, `Banner`, `StatCells`, `Pill`).

| Today | On iPhone | Why |
| --- | --- | --- |
| Square everything | Bars and meters with small rounded ends, concentric containers | Sheets and bars curve with the device, and a square panel inside one looks like a mistake. Square ends would also argue with Allo's rounded strokes. [`ConcentricRectangle`](https://developer.apple.com/documentation/swiftui/concentricrectangle) (iOS 26) derives the inner radius |
| A bordered box round every panel | Full-width sections split by hairlines | At 390px the frames, padding and gutters use about 26px a side for no information |
| Plex Sans for words | [Allo](https://github.com/joshpuckett/allo), roundness 50 | Friendlier, and drawn for interfaces. It grew out of Inter, so it sits easily beside the SF that iOS keeps for tabs, menus and alerts |
| Chivo Mono for figures and labels | Maple Mono, for figures in rows, tables and charts | Columns line up, and a digit can change without shifting its neighbours |
| UPPERCASE MONO LABELS | Title-case section headers in Allo | Apple's [iOS 26 guidance](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass) moved headers to title case. Position tags stay uppercase |
| 8–13px text | 11pt floor, 17pt rows | See the type table |
| Aqua gloss button | `.glassProminent` in the accent | The Aqua button was already the app's one glossy control, and iOS now has one. One per screen |
| Eleven editor themes, two densities | Light, dark, increased contrast, four accents | Glass picks up the colours beneath it, so each theme multiplies what must be checked. Dynamic Type replaces density |
| Dot grids everywhere | Dot grid in the reveal, empty states and the icon | On scrolling content it fights the scroll edge blur |
| Custom 1px icons | MingCute, a rounded set, drawn as images | Jeff asked for rounder, more playful icons (26 December). One set everywhere, filled for the open tab |

### Type

![The Week screen in Allo with Maple Mono, JetBrains Mono and Allo's own figures, and Allo at three roundnesses](type.png)

MonoLisa and Dank Mono are commercial, so I couldn't render them here. The two monos shown are free stand-ins.

| Role | Face | Text style | Size |
| --- | --- | --- | --- |
| Hero score | Allo Display, tabular digits | `largeTitle` | 44 |
| Screen title | Allo Display | `largeTitle`, collapsing | 34 → 17 |
| Tray title | Allo semibold | `title3` | 20 |
| Row name | Allo medium | `body` | 17 |
| Sentence | Allo | `body` | 16 |
| Row figure | Mono | `body` | 17 |
| Chip | Allo | `subheadline` | 15 |
| Row detail | Allo, figures in mono | `footnote` | 13 |
| Section header | Allo semibold | `headline` | 17 |
| Chart axis, tag | Mono, Allo | `caption2` | 11 |
| Tabs, menus, alerts, keyboard | SF, as iOS draws them | system | system |

**The hero score is in Allo.** At 44pt a monospaced decimal point takes a full digit's width and splits the score: compare `104.2` across the three columns. Allo has tabular digits, so [`monospacedDigit()`](https://developer.apple.com/documentation/swiftui/font/monospaceddigit()) (iOS 13) still keeps a changing score steady.

**Which mono**

| | MonoLisa | Dank Mono | Maple Mono |
| --- | --- | --- | --- |
| Allowed inside an iOS app | [Its licence](https://www.monolisa.dev/license) describes embedding in mobile apps. [Personal use](https://www.monolisa.dev/faq) seems not to cover a product, so expect the commercial plan | I found no app terms. [Secondhand reports](https://github.com/SveltePress/sveltepress/issues/482) say it can't be redistributed | Yes, Open Font License |
| Weights | Chosen by weight | [Regular, Italic, Bold](https://philpl.gumroad.com/l/dank-mono) | Eight |
| Price seen | [$149, or from $49 a weight](https://www.monolisa.dev/buy). The page doesn't make clear which applies | £25 | Free |
| In a public repo | No | No | Yes |

**Use Maple Mono.** It's rounded like Allo, close in spirit to Dank Mono, free, and can sit in this public repo. Dank Mono is out on terms and on having no weight between regular and bold. MonoLisa is the one paid option worth having. If you want it, email them about a private TestFlight app first, keep the files in a gitignored folder and a CI secret, and change one token. The five monos I measured are all 0.6 em wide, so `124.8` takes 51pt at row size in any of them and a swap shouldn't move the layout. I couldn't measure MonoLisa, and what I know of both commercial licences comes from search excerpts.

**Making it behave like a system font**

- Allo varies in weight, optical size and roundness. SwiftUI has no simple way to set the last two and keep Dynamic Type, so the build cuts fixed fonts: Text and Display, each in regular, medium, semibold and bold. I cut three as a test, 165 KB each. The Open Font License allows this, and Allo's licence reserves no name.
- [`custom(_:size:relativeTo:)`](https://developer.apple.com/documentation/swiftui/font/custom(_:size:relativeto:)) (iOS 14) scales each with Dynamic Type.
- iOS won't thicken a custom font when someone turns on Bold Text, and Apple [asks apps to do it](https://developer.apple.com/design/human-interface-guidelines/typography). The type tokens read [`legibilityWeight`](https://developer.apple.com/documentation/swiftui/environmentvalues/legibilityweight) (iOS 13) and step up one weight, which is why the mono needs a middle weight.
- Navigation titles take Allo through the bar's title attributes only. Setting a bar background would remove the glass.
- Roundness is one number in the build. 0 to 100 is a subtle range at 17pt, so settle it on your phone.

### Keeping it dense

Bigger text costs rows, and the density has to come back some other way:

- **Fewer columns, better chosen.** A phone table shows a name and at most two figures. A menu in the header swaps the second one (rating, lineup, efficiency, record). Sideways scrolling goes away.
- **Two-line rows.** Name and figure, then detail and comparison. One row holds what took three columns.
- **Marks beside numbers.** A 40pt sparkline or range bar carries what "last 8, high, low" used three figures for.
- **Width.** Power Rank and the bracket show every column when there's room: turned sideways, mirrored on a Mac, or on a folding iPhone.

A test for this: the first screen of Week must show your score, your opponent's, win odds, players left and your next decision, at default type size, on the smallest phone in the league.

### Colour

A warm grey page (`#ECEAE5` / `#111014`) with white cards on it, a violet accent (`#5B2BE0` / `#BFA8FF`), and one deep violet card (`#3B1C9C`, the same in light and dark) at the top of a screen for what the screen is about. Soft tints mark an insight (violet) and something urgent (amber). The values are in the asset catalog for light, dark and both with Increase Contrast, and `ContrastTests` holds every pair to 4.5:1, or 7:1 when contrast is increased. Accent marks what can be tapped and what is yours. Green and red only ever mean better and worse, always with a sign or a word.

## 9. Design system

Every primitive in `src/shared/ds/INDEX.md`:

| Primitive | Verdict | On iPhone |
| --- | --- | --- |
| Button (six looks) | **Replace** | Three: `.glassProminent`, `.glass` on the control layer, `.bordered` in content |
| IconButton | **Replace** | Toolbar items, or `Button` with a `Label` |
| TextButton | **Replace** | `.plain` in the accent colour |
| Fab | **Drop** | "Build a trade" becomes a toolbar item on Trades. A floating button would sit on the tab bar |
| Segmented | **Replace** | System `Picker`, up to three on a tab root, five at most |
| RichSegmented | **Morph** | A menu with subtitles |
| Dropdown, Select | **Replace** | `Menu`, which now grows out of its button |
| Slider | **Replace** | System `Slider` with steps. "Your read" keeps its seven stops |
| Tabs, TabSection | **Replace** | `TabView` and segments |
| RowCover | **Drop** | Rows are buttons |
| HapticSwitch | **Drop** | `sensoryFeedback` |
| Panel, GridFill | **Morph** | `Panel`: a rounded card on the page, set apart by space and never by lines. `HeroPanel` is the deep one a screen opens with |
| Empty | **Replace** | `ContentUnavailableView`, with the dot grid |
| PageHeader | **Replace** | Navigation bar |
| FadeStrip | **Replace** | The system's automatic scroll edge |
| Swap | **Drop** | Tens of times a day, so the content just changes |
| Disclosure | **Replace** | `DisclosureGroup`, or a tray when the body is long |
| ShowMore | **Drop** | Lists are whole, and made as they are scrolled |
| Table | **Morph** | `FigureTable`: two figures, a column menu, every column when there's width, units once in the header. The main custom build |
| Sheet, SwipeSheet | **Morph** | `Tray`, on system sheets |
| Muted, Num, Label, N, Sentences, KV | **Morph** | Text styles, `Figure` and `LabeledContent` |
| Pts and the week score parts (projected, live, final, banked) | **Keep** | The distinction is the product. Same four marks, larger |
| Stat, StatGrid, Figure, Vs | **Keep** | Two across, each in a box of its own |
| DeltaChip, StatBadge | **Merge** | `Tag` and toned figures |
| OddsWord, OddsMeter | **Keep** the word | The meter said it twice |
| Chip, Badge, PosTag | **Keep** PosTag, **merge** the others | One `Tag` |
| Meter, WinBar, CenterMeter | **Keep** the first two | Drawn in SwiftUI with small rounded ends |
| Sparkline, WeekBars | **Morph** | Swift Charts (iOS 16), with scrubbing |
| ScoredVs | **Keep** | |
| Reasons | **Keep** | |
| Callout | **Morph** | `InsightCard` on the page, `Callout` among a section's own words: the same tint |
| Footnote | **Morph** | Section footer, two lines, tap for the rest |
| Img, Avatar, PlayerAvatar | **Keep** | `AsyncImage`, which can [cache through our own session](https://developer.apple.com/documentation/swiftui/view/asyncimageurlsession(_:)) in iOS 27. Initials when there's no picture |
| icons | **Replace** | `Icon` in DesignCore: MingCute's rounded set |
| cx, control, deviceFit, scrollLock | **Drop** | Web only |
| hooks | **Drop** | Web only |
| format (`src/shared/lib/format` too) | **Keep in JavaScript** | Slices arrive with display strings, so "87%" and ">99%" can't disagree between apps |
| tone | **Keep** | An enum |
| sheetFeel | **Drop** | iOS owns the drag |
| `feedback`, `haptics`, `sound` | **Morph** | [Section 12](#12-haptics-and-sound) |

New: `Tray`, `FigureTable`, `LiveAccessory`, and what every screen is made of:

- `ListRow`: a picture, a name over a line about it, figures at the end with nothing right of them. Every list uses it. An injury is a badge on the face's corner.
- `Faceoff`: two sides mirrored round what is between them, for a matchup, an NFL game and a What If pick.
- `ActionRow`: what can be done with a trade, as equal boxes with an icon over a word.
- `MenuChip` and `FilterRow`: a page's filters in one line of soft chips.

`-gallery` opens a page for each group of them. Player rows everywhere take swipe actions, "Trade for him" and "Compare", which iOS 27 allows [outside a `List`](https://developer.apple.com/documentation/swiftui/view/swipeactionscontainer()).

## 10. Trays

Family's tray is the idea most worth taking, and CeeEmCee already has its skeleton: one `SheetHost` holding a stack of player, team, matchup and game, which swaps content in place with a back button.

**Rules taken from Family**

1. Something you tapped opens it.
2. One subject or one decision per tray.
3. A title, and one control at the leading edge: close on the first, back on the rest. The icon changes between them.
4. Each tray in a sequence is visibly a different height, so you feel the step.
5. What two trays share stays put or travels. It's never drawn twice.

**Three sizes of thing**

| Kind | Presentation | Used for |
| --- | --- | --- |
| **Look** | Sheet at its content's height, up to medium | Player, game, a waiver bid, why a number is what it is |
| **Read** | Medium and large, scrolls | Team, matchup, compare, the Assistant |
| **Do** | Full screen cover | Trade builder, reveal, sign-in |

**Building it.** One `.sheet` with its own stack inside, using [`presentationDetents(_:selection:)`](https://developer.apple.com/documentation/swiftui/view/presentationdetents(_:selection:)) and [`.height(_:)`](https://developer.apple.com/documentation/swiftui/presentationdetent/height(_:)) (iOS 16). Content reports its height and the selection moves to match. Keeping one sheet also follows Apple's advice to show one at a time. iOS 26 insets partial sheets and matches their corners to the screen, which is what `deviceFit.tsx` spends 463 lines approximating.

**Where I'd stop copying.** The system owns the sheet's spring and drag, and people know both from every other app. If detent changes stutter, the fallback is a custom presentation controller using the measured spring. It costs the free glass, keyboard handling and accessibility, so task 4.4 decides on evidence.

**Walkthrough.** On Week, tap Jahmyr Gibbs. A Look tray rises with his photo, this week's points and a one-line read. Tap his team: the tray grows, his photo shrinks into the roster row it belongs to, and close becomes back. Tap "Trade for him" from his tray: the photo travels into the builder's "You get" side as the cover comes up.

## 11. Motion

### How often decides how much

Family's essay describes adding more delight as a feature is used less. The web app's removal log reached the same rule by deleting: the phone tab fade went because people switch tabs a hundred times a day.

| Seen | Budget | Examples |
| --- | --- | --- |
| 100+ a day | None | Tabs, segments, live score ticks, scrolling |
| Tens a day | The system's own | Trays, pushes, menus |
| A few a week | One shared element, under 0.35s | Trade edits, lineup swaps, what-if picks |
| Weekly | Staged, skippable | The Power Rank reveal |
| Once a season | Whatever it takes | The champion |

### Tokens

| Name | SwiftUI | For |
| --- | --- | --- |
| `move` | `.spring(duration: 0.3, bounce: 0.1)` | Anything changing place or size. Family's measured range |
| `settle` | `.spring(duration: 0.3, bounce: 0)` | Bars, meters and reordered rows, where overshoot would misstate a value |
| `fade` | `.easeOut(duration: 0.12)` | Content with no counterpart in the next view. The web app's `quick` |
| `stage` | `KeyframeAnimator` (iOS 17) | The reveal |

Springs keep their velocity when interrupted, so a second tap mid-move redirects it. Nothing blocks input while it runs except the reveal, where a tap skips ahead.

### Transition map

Haptic names are from [section 12](#12-haptics-and-sound). In the Reduce Motion column, "cut" means the end state appears at once.

| # | Trigger | What persists, what moves | Spring | If interrupted | Haptic | Reduce Motion |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Switch tab | Nothing moves | none | – | none | same |
| 2 | Switch segment | Nothing moves | none | – | tick | same |
| 3 | Scroll | Tab bar shrinks, accessory joins it | system | system | none | system |
| 4 | Row → player tray | Sheet rises from the bottom | system | drag at any point | none | cross-fade |
| 5 | Tray → next tray | Shared avatar and name travel, height changes, the rest crossfades | system height, `move` | reverses from where it is | none | fade |
| 6 | Tray back | 5, reversed | same | same | none | fade |
| 7 | Close ↔ back icon | One fades into the other | content transition | restarts | none | cut |
| 8 | Matchup row → matchup | Both scores and avatars stay. The row [zooms](https://developer.apple.com/documentation/swiftui/navigationtransition/zoom(sourceid:in:)) into the page (iOS 18) | system | drag back mid-way | none | fade |
| 9 | Live score changes | Digits change in place, no roll. The scoring player's row takes a tint that fades. A correction downward gets no tint | `fade` | latest value wins | none | no tint |
| 10 | Win odds change | The bar's edge moves to its new place | `settle` | retargets | none | cut |
| 11 | Lineup swap | The two players trade rows, projected total rolls | `move` | retargets | toggle | crossfade |
| 12 | Start/sit slot opens | The slot's row becomes the tray's first option | `move` | reverses | none | fade |
| 13 | Add player to deal | His avatar travels from the list to his side of the deal | `move` | lands wherever the deal now is | toggle | appears |
| 14 | Deal changes | The gain rolls ([`numericText`](https://developer.apple.com/documentation/swiftui/contenttransition/numerictext(value:)), iOS 17). Only the changed word of the verdict moves: "Possible" → "Likely" | `move` | latest value wins | none | cut |
| 15 | Can't afford the bid | The figure shakes sideways, 3 cycles | `move` | restarts | error | colour only |
| 16 | Minimize builder | The cover shrinks into the accessory. Partner and gain persist | `move` | drag back up | none | fade |
| 17 | Accessory → builder | 16, reversed | `move` | same | none | fade |
| 18 | Pick a winner in what-if | The loser dims, your odds roll, the race reorders | `settle` | each pick retargets | toggle | cut |
| 19 | Change the ranking metric | Rows slide to their new places, names persist | `settle` | retargets | tick | cut |
| 20 | Scrub a chart | The marker follows the finger, the header figure and its arrow change with it | none | – | tick per week | same |
| 21 | Weekly reveal | [Section 13](#the-reveal) | `stage` | tap skips, hold pauses | tick per rank, success at yours | three stills |
| 22 | Reveal closes | Your card travels to your row in Power Rank | `move` | tap finishes it | none | fade |
| 23 | Open the Assistant | The sheet grows out of its toolbar button | system | drag | none | system |
| 24 | Send a message | The text leaves the field and becomes the bubble | `move` | – | tap | appears |
| 25 | Assistant working | One line of status. Only the changing word moves | `fade` | – | none | cut |
| 26 | Copy or share | The label becomes "Copied" and returns, shared letters staying put | `move` | restarts | success | cut |
| 27 | Pull to refresh | System control, then the age resets | system | system | system | system |
| 28 | Switch league | Everything fades, then the new league. No false continuity | `fade` | latest wins | none | same |

Two mechanisms do most of this. [`matchedGeometryEffect`](https://developer.apple.com/documentation/swiftui/view/matchedgeometryeffect(id:in:properties:anchor:issource:)) (iOS 14) joins two views that swap in one transaction. I don't expect it to cross from a page into a sheet or cover, which matters for 13, 16 and 22. Those keep both ends in one hierarchy, as an overlay on the tab view, and task 4.4 tests that on 13. `MorphLabel` handles 14, 25 and 26 with a [`TextRenderer`](https://developer.apple.com/documentation/swiftui/textrenderer) (iOS 17) that matches letters between the two strings.

### Left out of Family on purpose

- Direction-aware tab changes, which land in the 100-a-day group.
- The floating button's icon change on tab switch, since there's no floating button.
- Rolling digits on every number. You removed that for live scores, where the change arrives without your asking and the roll delays reading it.

## 12. Haptics and sound

On the web an iPhone can only play one system tick, and only under a real tap. The nine-name vocabulary finally gets its range through [`sensoryFeedback`](https://developer.apple.com/documentation/swiftui/view/sensoryfeedback(_:trigger:)) (iOS 17):

| Name | Feedback | Played for |
| --- | --- | --- |
| tick | `.selection` | Segments, chart weeks, "your read" stops |
| toggle | `.impact(weight: .light)` | A player in or out of a deal or lineup |
| tap | `.impact(weight: .medium)` | Sending, saving |
| lift, drop | `.impact(flexibility: .soft)`, `.rigid` | Dragging a player between slots |
| warn | `.warning` | Something discarded, with undo |
| success | `.success` | Copied, your rank revealed |
| error | `.error` | A bid over budget, a failed request you asked for |
| column | **Drop** | No sideways tables |

The rule carries over: feedback answers a touch. Data arriving is silent.

**Sound.** Drop `cuelume` and all interface sounds except the reveal's, which are recorded once from the web app and bundled. They play in the ambient audio category, so the silent switch and your music win.

## 13. Screens

### Week

The page's order depends on the week, computed from the schedule and settled scores, never from guesses about the user:

| Phase | First | Then |
| --- | --- | --- |
| Tuesday, after 6 AM Eastern | Reveal card, last result | Waiver moves, next matchup |
| Until kickoff | Next matchup, decisions to make | Injuries, the league's matchups |
| Games on | Live score, odds, players left | Your players in game order, other matchups |
| All settled | Final and what decided it | Playoff effect, next opponent |
| Offseason | The champion, final standings | Last season, still browsable |

The matchup header holds both scores at 44pt, a win bar, and "4 left · 3 left" for players still to play. Below it, slots face each other in pairs, as on the web.

### Team

**Lineup** lists slots with projections. A slot with a better option on the bench shows the gain as a tappable figure, which opens start/sit for that slot. **Waivers** is ranked moves with the suggested bid. **Roster** is everyone with trend, bye and news.

### Trades

**Ideas** are cards: who goes, who comes, your gain, and "Would they?" in a word. They appear as the search finds them. **Targets** is players by what they'd add for you.

The **builder** is two lists and a fixed glass bar at the bottom with the gain and the verdict, always in view while you edit. The sides stack on a phone and sit side by side when there's width. Swiping down minimizes it to the accessory. Only the close button discards, with undo. If you've adjusted a player in the deal, a second line gives your gain with your reads.

### League

**Power Rank** opens on the ranking with a column menu. **Standings** draws the playoff line. **Playoffs** shows the race as odds bars. "What if" turns the remaining games into pickers and pins your odds at the top.

### The reveal

Two acts today: Monke for 2.0 seconds, then the ranking for about 5.8. On iPhone:

1. The card on Week shows a lock and a countdown until Tuesday 6 AM Eastern.
2. Tap: the card fills the screen and goes black. The dot grid ripples from your finger.
3. Monke appears, larger, with the sound if the phone isn't silenced.
4. Ranks climb from twelfth. Each lands with a tick, and the pace slows toward the top three.
5. Yours stops the count, with a stronger tap and last week's rank beside it.
6. First place gets the crown.
7. Swipe up for the recap. Closing sends your card to your row in the League tab.

Once seen, it opens at the end state with a replay button.

### Player tray

Photo, name, slot and opponent. One large figure: live points, or our projection, with Sleeper's beneath when the two differ by a point or more. A one-line read. By-week bars you can scrub. "Your read" as seven stops: the model's figure stays put and yours appears beside it, marked. "Trade for him" or "Start him", whichever applies. News last.

## 14. Outside the app

| Surface | Content | Limits, from Apple's docs |
| --- | --- | --- |
| Small and medium widget | Matchup, odds, players left, "as of 3:42" | [40 to 70 refreshes a day](https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date) typically, so it can't be live. It says its age |
| Lock Screen widget | Score and odds | Same |
| Tuesday notification | "Week 13 Power Rank is in" | Scheduled on the phone with [`UNCalendarNotificationTrigger`](https://developer.apple.com/documentation/usernotifications/uncalendarnotificationtrigger). It's set again each time the app opens, so a rescheduled game moves it only if you've opened the app since |
| Lineup warning | "Two starters are out", an hour before kickoff | Best effort. Background refresh runs when iOS chooses |
| Universal links | `/t/` and `/s/` open in the app | Task 5.5 |
| Siri and Shortcuts | "Who should I start?" | App Intents, iOS 16 |

A widget reads the slices the app last saved and does no modelling of its own. It redraws while the app is open for free, since those reloads don't count against the budget.

**Live Activity: out of this plan.** Polling stops when the app leaves the screen, so a server would have to watch the games and push. If it comes back, the cheaper design is one [broadcast channel](https://developer.apple.com/documentation/activitykit/starting-and-updating-live-activities-with-activitykit-push-notifications) (iOS 18) per matchup, so the server never keeps a list of devices. One activity lasts [eight hours at most](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities), shorter than a Sunday from 1 PM to the end of the night game.

## 15. Assistant GM

The loop, its 18 tools, the validator and the prompts stay in JavaScript, because the tools read the analysis directly and the evaluation scripts already cover them. They're a second bundle, loaded the first time the Assistant opens. Swift supplies the streaming `fetch`, keeps keys in the Keychain and draws the chat.

- It opens knowing where you were: a player, a deal, a matchup.
- Answers arrive as the same rows and figures the app uses, so a player in an answer opens his tray.
- "Ask GM" buttons go. The toolbar button has the context already.

iOS 27's [`LanguageModel` protocol](https://developer.apple.com/documentation/foundationmodels/languagemodel) lets one session type drive different models with tools. Replacing a working, tested loop with it buys nothing yet. The [on-device model](https://developer.apple.com/documentation/foundationmodels/systemlanguagemodel) needs [iPhone 15 Pro or later](https://www.macrumors.com/2026/09/09/which-iphones-support-every-iOS-27-feature/), so nothing can depend on it.

## 16. Accessibility

- Every screen works at the largest accessibility type size. Paired slots stack, tables become one figure per row.
- A row is one VoiceOver element that reads as a sentence: "Jahmyr Gibbs, running back, 25 projected, plays at Atlanta."
- Charts carry an [`accessibilityChartDescriptor`](https://developer.apple.com/documentation/swiftui/view/accessibilitychartdescriptor(_:)) (iOS 15).
- Reduce Motion follows the last column of the map. Reduce Transparency, Increase Contrast and the glass slider come from the system for standard bars, and custom glass gets an opaque version.
- Bold Text steps both faces up a weight.
- Up and down always have a sign, and wins and losses a letter.
- Targets are 44pt.

## 17. The work, in order

Each task is one pull request with a test that passes or fails without anyone's opinion. A task can start when everything in "Needs" is merged. Stage 1 changes only the web repo, and ships to the web app as it lands. Everything runs in the cloud except the checks that name your phone ([how](#building-it-from-the-cloud)).

"Golden" is `npx vitest run --config scripts/golden/vitest.config.mts`: record on the untouched tree, change, run. Any difference fails.

### Stage 1: make the web repo ready

| Task | Files | Needs | Proven by |
| --- | --- | --- | --- |
| **1.1 Split the loader from its hook** | `src/data/useLeagueData.ts` keeps the hook. Loading, patching and types move to `src/data/loadLeague.ts`. `src/engine/useEngine.ts` keeps only React | none | Golden unchanged. A new test walks the imports from `loadLeague.ts` and `engine.ts` and fails on `react`, `engineClient` or `savedLeague` |
| **1.2 One place for what the platform provides** | New `src/data/host.ts`: site address, digest, key-value storage. Used by `src/data/snapshots.ts`, `src/engine/engineCache.ts`, `src/shared/lib/storage.ts` | none | Load the fixture league in a bare context with a host and a stub manifest: no request for players, stats or projections goes to Sleeper. Today all of them do |
| **1.3 Let a host play the seasons** | `src/engine/seasonBank.ts`: `drawSteps`, `bankSteps`, `leverSteps`, `reachSteps`, `simSteps` | none | Golden unchanged with no host, and again with a test host that runs the TypeScript behind the same flattened numbers |
| **1.4 Pull screen logic out of hooks and features** | Live week: `useSlate.ts`, `useLiveWeek.ts`, `useStatLines.ts`, `useBroadcasts.ts`. Reveal: `useReveal.ts`, `revealOdds.ts`. Playoffs: `usePlayoffs.ts`, `features/playoffs/lib/`. Trades: `dealRead.ts`, `features/trades/lib/`. Start/sit: `features/startsit/lib/startSit.ts`. Pure functions go to `src/engine/`, or `src/yours/` where they use your reads or grades | 1.1 | Existing tests pass, moved with their code. `boundaries.test.ts` passes. The replay through the moved live-week code gives 0 wrong scores |
| **1.5 One function per screen** | New `src/native/`, added to `boundaries.test.ts`: it may import engine, data, yours and `shared/lib`, and nothing imports it. A test writes its output for all seven golden leagues to `ios/Fixtures/` | 1.4 | Writing twice gives the same bytes. CI fails if the committed files are stale |
| **1.6 The phone's bundle** | New `vite.native.config.mts` writing `engine.js` and `assistant.js` to `ios/Packages/Engine/Sources/Engine/Resources/` | 1.2, 1.3, 1.5 | Two builds of one commit are identical. `engine.js` stays under 400 KB. It answers every function in a bare context |
| **1.7 Let the app talk to the worker** | `workers/grades/src/common.ts` and its callers | none | `src/__tests__/gradesWorker.test.ts`: the app header passes, a request with neither header nor origin still gets 403, and the limits still apply |
| **1.8 Follow a league into its next season** | `src/data/useLeagueData.ts`, where `chosen` falls back to the first league. Match `previous_league_id` first | 1.1 | A test with two leagues that both renewed: each saved id leads to its own renewal |

### Stage 2: prove it on a phone

| Task | Files | Needs | Proven by |
| --- | --- | --- | --- |
| **2.1 An empty app** | `ios/CeeEmCee.xcodeproj`, `ios/App/`, `ios/UITests/`, `.github/workflows/ios.yml` | none | Done in this pull request for the simulator: a test opens every tab, light and dark. Still to do, with your Mac: run it on your iPhone from Xcode, signed with your free Apple Account |
| **2.2 The JavaScript host** | `ios/Packages/Engine/` | 1.6, 2.1 | In the simulator, then on your phone, each golden league's slices match `ios/Fixtures/` to 12 digits. The reveal's unlock time matches for all 18 weeks, either side of the November clock change |
| **2.3 The Swift kernel** | `ios/Packages/Engine/Sources/Kernel/`, tests fed by `run.mjs kernel` | 1.3 | All 76 runs give the TypeScript's exact counts, under Linux, in the simulator and on a phone. Under Linux they do, at the C version's speed or a little better. The simulator and the phone are still to do |
| **2.4 Timings on your phone** | A hidden screen that runs each job 20 times and exports a file | 2.2, 2.3 | At the 95th percentile, on the week 1 and superflex leagues: build plus games' worth under 500 ms, first trade ideas under 1 s and the whole search under 3 s, one live update under 50 ms, peak memory under 300 MB |

**2.4 is the gate.** Nothing in stage 4 starts until it passes or [section 18](#18-what-would-change-the-plan) says what to do instead. It's the one job the simulator can't do, since that runs on the Mac's processor.

Everything through stage 4 is built and tested without a paid account. Until 5.6, "the slowest phone" in a test means yours. A [free account](https://developer.apple.com/support/compare-memberships/) covers your own phone, with a reinstall every 7 days. Apple's page doesn't say whether it allows an App Group or associated domains, so if Xcode refuses either, 3.3 keeps its files in the app's own folder and the phone tests in 5.4 and 5.5 wait for 5.6. Task 5.7 runs those tests again on the league's slowest.

### Stage 3: foundations

| Task | Files | Needs | Proven by |
| --- | --- | --- | --- |
| **3.1 Swift types for every slice** | `ios/Packages/Engine/Sources/Slices/` | 1.5 | Every file in `ios/Fixtures/` decodes. Deleting any required field from one makes the test fail |
| **3.2 The network client** | `ios/Packages/Data/` | 2.2 | Against the recorded replies: a first launch transfers under 2.5 MB compressed, a second one an hour later asks only for the league's own data, and never more than 6 requests at once |
| **3.3 Launch from what's saved** | `ios/Packages/Data/`, `src/native/session.ts`, and `src/data/plain.ts` for the `Set` that JSON drops | 3.1, 3.2 | A restored build gives the same slices as a fresh one, for all seven leagues. Change one roster, setting, kickoff or engine version and it rebuilds. With no network, Week appears in under 1 s on the slowest phone |
| **3.4 Live week** | `ios/Packages/Data/Sources/LeagueModel/LiveWeek.swift` | 1.4, 3.1 | A recorded game day played through the app ends with every team and player score equal to a separate sum of the raw stats, corrections included. No requests go out in the background |
| **3.5 Tokens, fonts, primitives** | `ios/Packages/Design/`, `ios/scripts/fonts.sh` | 2.1 | A gallery screen of every primitive in [section 9](#9-design-system) passes [`performAccessibilityAudit`](https://developer.apple.com/documentation/xcuiautomation/xcuiapplication/performaccessibilityaudit(for:_:)) (iOS 17) in light, dark and increased contrast, at default and largest type |
| **3.6 The macOS check** | `.github/workflows/ios.yml`: also run when `src/engine`, `src/data`, `src/yours` or `src/native` change | 2.3, 3.1 | A pull request that breaks one slice or one count goes red |

### Stage 4: one path, finished

| Task | Files | Needs | Proven by |
| --- | --- | --- | --- |
| **4.1 Trays and routes** | `Design/Sources/Trays/`, `App/Route.swift` | 3.5 | UI test: open player, team, matchup, game and come back, 20 taps at random intervals. The route always equals what's on screen |
| **4.2 Week and the matchup** | `App/Week/` | 3.3, 3.4, 4.1 | Every figure on screen, read through accessibility, equals its slice in all seven leagues. On the smallest phone in the league at default type, your score, theirs, odds, players left and the next decision are all visible without scrolling |
| **4.3 The player tray and your read** | `App/Player/` | 4.1 | A read saved on the web and the same read on the phone give the same marked figure. The model's own figure never changes |
| **4.4 Motion, haptics, smoothness** | `Design/Sources/Motion/` | 4.2, 4.3 | [`XCTHitchMetric`](https://developer.apple.com/documentation/xctest/xcthitchmetric) (iOS 26) on the slowest phone: at or under 10 ms of hitch per second while scrolling, opening and changing trays, [Apple's line for good](https://developer.apple.com/documentation/xcode/understanding-hitches-in-your-app). The avatar crosses from the tray into a full-screen cover without a gap in recorded frames |
| **4.5 The live accessory** | `App/LiveAccessory.swift` | 3.4, 4.2 | During a replay it appears at kickoff, matches Week at every update, and leaves when the week settles |

One page in the gallery holds the choices left to taste: three roundnesses of Allo, and the hero score in Allo and in mono. You pick once, on your phone.

### Stage 5: a build for the league

| Task | Files | Needs | Proven by |
| --- | --- | --- | --- |
| **5.1 Team** | `App/Team/`: lineup, start/sit, waivers, bids, news | 4.4 | Best lineup, start/sit verdicts, waiver order and bids equal the web app's in all seven leagues |
| **5.2 Search** | `App/Search/` | 4.1 | Every player, team and screen the web palette finds is found by the same words |
| **5.3 Onboarding, leagues, Settings** | `App/Onboarding/`, `App/Settings/` | 1.8, 3.3 | UI tests from a clean install to Week with a Sleeper user, a user with two leagues, a user with none, and a public ESPN league. Start over leaves nothing on disk or in the Keychain |
| **5.4 Widgets and notifications** | `ios/Widgets/` | 3.3 | Widget snapshots equal the saved slice. The Tuesday notification's time equals the reveal's for all 18 weeks |
| **5.5 Links** | `public/.well-known/apple-app-site-association` and a content type in `public/_headers`. The same file from `workers/grades/src/index.ts`. Associated domains in the app | 1.7, 4.1 | On a phone, `/t/` and `/s/` links and `?trade=` and `?reveal=` addresses open the right tray, and every other `ff.sujeff.com` address stays in the browser. Both files answer 200 over https with no redirect |
| **5.6 The paid account and what App Store Connect asks for** | You: a paid developer account, and which iPhone each person in the league has. Then bundle identifiers, the App Group, an app record, `PrivacyInfo.xcprivacy` with a reason for `UserDefaults`, `ITSAppUsesNonExemptEncryption`, test information, a feedback address | 5.3 | An upload is accepted with no missing-declaration email, and installs on your phone from TestFlight |
| **5.7 Send it to the league** | External group with a public link. Release notes | 5.1 to 5.6 | Apple approves the first build. Then three people, without help, find their score, their opponent's players left and one player's projection: nine out of nine. 2.4's budgets and 4.4's hitch rate hold on the league's slowest phone. No crash affects more than one person in a week |

For 5.5, the app matches only those paths. It asks the worker for a share link with redirects off and reads where it points, so the worker's pages stay as they are.

### Stage 6: League

| Task | Files | Needs | Proven by |
| --- | --- | --- | --- |
| **6.1 Power Rank, Standings, team tray** | `App/League/` | 4.4 | Every rank, record and component equals the web app's in all seven leagues |
| **6.2 Playoffs and what if** | `App/League/Playoffs/` | 6.1, 2.3 | For 200 random sets of picked winners, the odds equal the web app's exactly. A new pick shows its odds in under 100 ms on the slowest phone |
| **6.3 The reveal and round recap** | `App/Reveal/` | 6.1 | A UI test taps at 20 points along the animation and always lands on the right final ranking. Before 6 AM Tuesday no slice contains the new ranking |

### Stage 7: Trades

| Task | Files | Needs | Proven by |
| --- | --- | --- | --- |
| **7.1 Ideas and Targets** | `App/Trades/` | 4.4 | Same ideas, same order, same gains as the web app in all seven leagues |
| **7.2 The builder and trade grades** | `App/Trades/Builder/` | 7.1 | For 50 random deals, gain and verdict equal the web app's. Minimize, switch tabs, kill the app, reopen: the draft is intact |
| **7.3 Compare and share** | `App/Trades/`, `App/Share/` | 7.2, 5.5 | A deal shared from the phone opens as the same deal on the web, and the reverse |
| **7.4 The rare pages** | Combos, the playoff simulator, How it works | 5.1, 6.2 | Each equals the web app's numbers for the same input |

### Stage 8: the Assistant and Siri

| Task | Files | Needs | Proven by |
| --- | --- | --- | --- |
| **8.1 Assistant GM** | `App/Assistant/`, `assistant.js` | 1.6, 7.2 | `scripts/asgm-eval.mjs`'s questions score no lower through the phone's host than on the web with the same model. No key appears in any file the app writes |
| **8.2 App Intents and Spotlight** | `App/Intents/` | 5.1, 5.2 | "Who should I start?" returns the lineup's own answer in all seven leagues |

### Calendar

| When | What |
| --- | --- |
| Now to 10 January | The recorder catches weeks 16 to 18. Stage 1 can start. |
| January to June | Stages 2 to 7, on golden leagues and replays. Fixed order, no dates, because I have no measure of how fast this goes |
| June, when Apple shows iOS 28 | Run every test on the beta each month. Keep building with Xcode 27 until the season is over |
| July | First external build, so review has time to say no |
| August preseason | First real live games. Task 3.4's test again, live |
| 1 September | The build people play with. [It expires after 90 days](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/), on 30 November |
| Mid-November | The second build, which lasts through the playoffs |
| Week 3 | **The test of the whole project:** half the league has opened the app in two different weeks |

Stages 6 to 8 can ship after the season starts, but not on a Sunday.

## 18. What would change the plan

| If | Then |
| --- | --- |
| Task 2.4 misses its budget | Profile, and move the next largest step to Swift the same way. Trade search is the likeliest. If build plus games' worth is over a second, host the engine in a hidden web view |
| Swift's counts can't be made equal | Ship `kernel.c` through the package. It's already exact |
| Trays hitch in 4.4 | Custom presentation for player and game trays only |
| The avatar can't cross into a full-screen cover | Fade it, and drop transitions 13, 16 and 22 to their Reduce Motion versions |
| Apple rejects the external build over data rights | Internal testing, which has no review and holds 100 people. Each tester needs a role on your account |
| iOS 28's beta breaks something in August | The web app covers it, and that fix goes ahead of any feature |
| Someone won't update to iOS 27 | They keep the web app |
| Most of the league is on Android after all | Stop, and put the effort into the web app |
| Week 3's test fails | Find out what people still open the web app for before building anything else |
| You'd want it public | Settle data rights and logos first. TestFlight's review isn't a preview of App Review |
| Sleeper changes an undocumented endpoint | The trimmed files and the single client contain it. Weekly stats, projections, schedule and lines are all undocumented |

## 19. Sources

**Family.** [Family Values](https://benji.org/family-values), Benji Taylor. [Family UI archive](https://familyui.com/).

**Apple, guidelines.** [Materials](https://developer.apple.com/design/human-interface-guidelines/materials), [Motion](https://developer.apple.com/design/human-interface-guidelines/motion), [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars), [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [Typography](https://developer.apple.com/design/human-interface-guidelines/typography), [Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls), [Playing haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics), [Widgets](https://developer.apple.com/design/human-interface-guidelines/widgets), [Live Activities](https://developer.apple.com/design/human-interface-guidelines/live-activities), [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass).

**APIs and the iOS that introduced them**

| iOS | APIs this plan uses |
| --- | --- |
| 7 | [`JSContext`](https://developer.apple.com/documentation/javascriptcore/jscontext), [`JSVirtualMachine`](https://developer.apple.com/documentation/javascriptcore/jsvirtualmachine) |
| 10–14 | `UNCalendarNotificationTrigger` (10), Swift's `Span` (12.2), [`BGAppRefreshTask`](https://developer.apple.com/documentation/backgroundtasks/bgapprefreshtask) (13), [WidgetKit](https://developer.apple.com/documentation/widgetkit), `matchedGeometryEffect`, `fullScreenCover`, `Font.custom(_:size:relativeTo:)` (14) |
| 15–16 | `accessibilityChartDescriptor` (15), `presentationDetents`, [Swift Charts](https://developer.apple.com/documentation/charts), [App Intents](https://developer.apple.com/documentation/appintents), [`ImageRenderer`](https://developer.apple.com/documentation/swiftui/imagerenderer) (16), [ActivityKit](https://developer.apple.com/documentation/activitykit) (16.1) |
| 17 | [Observation](https://developer.apple.com/documentation/observation), [`Spring`](https://developer.apple.com/documentation/swiftui/spring), [`KeyframeAnimator`](https://developer.apple.com/documentation/swiftui/keyframeanimator), `TextRenderer`, `sensoryFeedback`, `numericText(value:)`, [`ContentUnavailableView`](https://developer.apple.com/documentation/swiftui/contentunavailableview), [symbol effects](https://developer.apple.com/documentation/swiftui/contenttransition/symboleffect), `performAccessibilityAudit` |
| 18 | [Zoom transition](https://developer.apple.com/documentation/swiftui/navigationtransition/zoom(sourceid:in:)), [`matchedTransitionSource`](https://developer.apple.com/documentation/swiftui/view/matchedtransitionsource(id:in:)), the search tab role |
| 26 | [`glassEffect`](https://developer.apple.com/documentation/swiftui/view/glasseffect(_:in:)), [`GlassEffectContainer`](https://developer.apple.com/documentation/swiftui/glasseffectcontainer), [`glassProminent`](https://developer.apple.com/documentation/swiftui/primitivebuttonstyle/glassprominent), `tabViewBottomAccessory`, `tabBarMinimizeBehavior`, `safeAreaBar`, `ConcentricRectangle`, `SystemLanguageModel`, `XCTHitchMetric` |
| 27 | `topBarPinnedTrailing`, `ToolbarOverflowMenu`, `visibilityPriority`, `toolbarMinimizationBehavior`, `concentricCornerRadii`, `crossFade`, `swipeActionsContainer()`, `asyncImageURLSession` |
| 27.1, optional | `ArrangementView` |

Sleeper's terms, both font licences and the MacRumors and AppleInsider reports come from search excerpts, since I couldn't open those pages here.

**Type.** [Allo](https://github.com/joshpuckett/allo), measured from its npm package `allo-font` 1.2.5. [MonoLisa](https://www.monolisa.dev/), [Dank Mono](https://philpl.gumroad.com/l/dank-mono). Maple Mono, JetBrains Mono, Commit Mono, Geist Mono and Chivo Mono, measured from Fontsource.

**Claude Code.** [iOS Simulator pane](https://code.claude.com/docs/en/desktop-ios-simulator).

## 20. The prompt this answers

You asked for four things before the rewrite.

1. **What a top professional would do that you didn't ask for.** Assume the plan is wrong and try to break it. Run it against today's code, time what a phone will actually do on each open, and find the step that depends on a later one.
2. **The rawest material.** `main` as of today, each pull request's diff, the seven golden leagues, this afternoon's recording of Packers at Bears, and Apple's own reference pages.
3. **Methods and tools.** The golden check's full output on V8 and JavaScriptCore with and without its JIT. A compiled simulation compared count by count. A game replayed update by update. Every Apple link opened, every file and function in the plan looked up.
4. **What would show it's right, other than either of us.** The TypeScript's own counts, Sleeper's own point totals, Apple's version numbers, and later an upload Apple accepts, a hitch rate and league members doing set tasks.

The rewritten prompt:

> Re-derive the iOS plan from today's code, today's recording and Apple's current docs, treating every claim in it as unproven. For each PR merged or open since it was written, say what it changes in the plan. Re-measure the engine without a JIT and prove the compiled simulation on every league shape the golden check has. Replay a real live game through the engine. Then attack the plan: wrong facts, missing features, phases that depend on later ones, App Store and TestFlight requirements nobody listed. Fix what you find, close the open decisions, and write the final implementation plan as ordered tasks, each with its files, what it depends on, and a test that neither of us judges by opinion. List every mistake you corrected, and separate what's measured, read and assumed.
