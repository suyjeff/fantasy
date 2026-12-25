# CeeEmCee for iPhone: the port plan

Written 25 December 2026, week 16. For a TestFlight build shared with the league, built with Xcode 27 for iOS 27 and later.

1. [The plan in one page](#1-the-plan-in-one-page)
2. [Evidence](#2-evidence): measured, read, assumed
3. [What the app becomes](#3-what-the-app-becomes): navigation and a verdict on every feature
4. [Engine](#4-engine)
5. [Data and backend](#5-data-and-backend)
6. [App architecture](#6-app-architecture)
7. [Visual design](#7-visual-design)
8. [Design system](#8-design-system): a verdict on every primitive
9. [Trays](#9-trays): sheets, borrowed from Family
10. [Motion](#10-motion): rules, tokens, the transition map
11. [Haptics and sound](#11-haptics-and-sound)
12. [Screens](#12-screens)
13. [Outside the app](#13-outside-the-app): widgets, notifications, Live Activity, links
14. [Assistant GM](#14-assistant-gm)
15. [Accessibility](#15-accessibility)
16. [Phases and exit tests](#16-phases-and-exit-tests)
17. [What would change the plan](#17-what-would-change-the-plan)
18. [Sources](#18-sources) and [the prompt this answers](#19-the-prompt-this-answers)

## 1. The plan in one page

**Engine.** Keep the TypeScript loader and engine and run them in JavaScriptCore inside the app. Port one thing to Swift: the season simulation, which is most of the build time without a JIT and which compiled code reproduces exactly. The web and phone apps then share one model, so a refit reaches both.

**Interface.** All of it is new, in SwiftUI. None of the 36,000 lines of web views is translated.

**Shape.** Four tabs plus search: Week, Team, Trades, League. The Dashboard goes away; its job is split between the Week tab and Home Screen widgets. The Assistant is a button on every screen. Settings sits behind your avatar.

**Look.** iOS 27's Liquid Glass for the bar, tabs, sheets and buttons, left to the system so each person's glass setting applies. Dense, opaque, hairline-ruled content underneath. Allo for words and a friendlier monospace for figures, MonoLisa if its licence checks out. Nothing is set below 11pt, uppercase labels become title case, and the eleven editor themes go.

**Movement.** Family's trays become how players, teams, matchups and games open: one sheet that changes height and keeps what the two views share. The weekly reveal gets the biggest animation. Tabs and live scores get none, which your own removal log already argued for.

**Order.** Engine on a real phone first, then one complete path (your matchup, a player, back) at final quality, then the rest by how often people need it. Trades and the Assistant come late.

**Where it gets built.** Claude Code Desktop on your Mac, which runs and taps through the app in its own simulator pane. Speed, haptics and smoothness still need a real phone ([section 6](#building-it-with-claude)).

**One dated item.** Live NFL data stops on 4 January for fantasy and 10 January altogether, and doesn't return until August. The recorded league the repo tests against is a finished week. Record a live Sunday now (phase 0), or every live screen gets built blind until next season.

## 2. Evidence

### Measured

Scripts are in [`spike/`](spike/) and run on the anonymized fixture league (12 teams, week 13, 7,661 players). The machine is a 2.8 GHz Xeon container, so the ratios carry over to a phone and the milliseconds don't. Bun supplies JavaScriptCore. The no-JIT column is the one that matters, because an iOS app can't JIT its own JavaScript.

| Work, in ms | V8 | JSC with JIT | JSC, no JIT |
| --- | --- | --- | --- |
| Load a league from recorded replies, parsing included | 1,124 | 864 | 2,105 |
| Full build | 122–220 | 86–150 | 310–597 |
| Rebuild after a setting changes | 22–28 | 21–25 | 221–227 |
| Trade search, whole league | 376 | 398 | 818 |
| Season odds, week 13 (4,000 seasons, 12 games left) | 18–34 | 18–23 | 220–287 |
| Season odds, week 1 (84 games left) | 50–61 | 30–48 | 673–1,008 |
| Games that move your odds, week 13 | 196 | 113 | 645 |
| Games that move your odds, week 1 | 883 | 683 | 5,553 |

- **Same answers.** The complete build, written out with numbers cut to 12 significant digits, hashes the same on all three (`5769121eceaf`). An earlier uncut comparison covered 74,550 numbers. 465 differed, the worst by 1.4 parts in 10¹⁴.
- **Small needs.** The loader and engine run in a context given only `fetch`, `setTimeout` and `performance`. They're 266 KB unminified, 84 KB gzipped. React comes along through three files that keep a hook beside plain functions: `useLeagueData.ts`, `sharedGrades.ts` and `useEngine.ts`.
- **The kernel ports exactly.** I wrote the simulation's inner loop in C as a stand-in for Swift, since there's no Swift compiler here. Every tally matched the JavaScript, in both the week 13 and week 1 cases. It took 4.6 ms and 23 ms where no-JIT JavaScript took 220 and 673 in the same script. The C covers divisions and byes. It leaves out median games and locked results, which the fixture doesn't use.
- **Type.** Of 1,105 sized text classes in the web views, 337 (30%) are under 11px and 962 (87%) are 13px or smaller.
- **Length at 390px.** Dashboard 6,486px, Trades 3,587, Players 2,929, Start or sit 1,966, Playoffs 1,572. Page tabs clip at the screen edge on Gameday, Playoffs and Trades.
- **Payload.** A cold load reads 33.7 MB of uncompressed text: Sleeper's player list is 11.5, weekly projections 9.4, weekly stats 5.8, betting lines 3.1.
- **Workarounds iOS makes unnecessary.** 2,175 lines: `deviceFit`, `SwipeSheet`, `haptics`, `HapticSwitch`, `scrollLock`, `sw.js` and `sw.ts`.
- **Family's spring.** I tracked the tray's top edge frame by frame in the essay's 60fps recordings. Eight moves across two recordings fit a spring of 0.25–0.31s with a bounce of 0.05–0.15, to within 1.5%. Overshoot never passed 0.2%. CeeEmCee's sheet spring (stiffness 400, damping 42) works out to 0.31s with no bounce, so the two apps already nearly agree.

### Read

- Apple's Human Interface Guidelines and API reference, linked in [section 18](#18-sources). Minimum iOS versions below come from the reference pages.
- WWDC 2026 transcripts, mainly [What's new in SwiftUI](https://developer.apple.com/videos/play/wwdc2026/269/), [Modernize your UIKit app](https://developer.apple.com/videos/play/wwdc2026/278/) and [Design intuitive search experiences](https://developer.apple.com/videos/play/wwdc2026/292/).
- [Family Values](https://benji.org/family-values) in full, with its recordings, and the [Family UI archive](https://familyui.com/).
- The repo: source, tests, 50 commits, `plans/REMOVED.md`, `plans/OPPORTUNITIES.md`, `plans/MOBILE.md`, `research/RESULTS.md`.

### Assumed

These would change the plan if wrong, and each has a phase that tests it.

| Assumption | Tested in |
| --- | --- |
| A phone your league actually uses runs the no-JIT build fast enough | Phase 0 |
| An in-app JavaScriptCore has no JIT. Apple documents that frameworks [may fall back to an interpreter](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.cs.allow-jit) without the entitlement, and iOS apps can't have it. I haven't seen it stated outright for iOS | Phase 0 |
| `Intl` time zones, used by the reveal gate, behave the same in the phone's JavaScriptCore | Phase 0 |
| Everyone updates to iOS 27. You've said they all have phones that run iOS 26, and [iOS 27 kept the same list](https://appleinsider.com/articles/26/06/08/ios-27-keeps-iphone-11-and-newer-compatibility), iPhone 11 and newer | Phase 0, by asking |
| Animating a sheet between custom heights is smooth enough to feel like Family's trays | Phase 2 |
| MonoLisa's licence covers a private TestFlight app at a price you accept | Phase 0, by emailing them |
| No Swift has been compiled yet. You have the Mac and Xcode for it | Phase 0 |

## 3. What the app becomes

### Navigation

The web app has thirteen sections in four groups behind a swipe-in drawer. Apple's tab bar guidance is to use tabs only for navigation, keep them few and never hide them. Four tabs and a search tab cover everything:

| Tab | Question it answers | Holds |
| --- | --- | --- |
| **Week** | How's my week going, and what should I do? | Your matchup, moves to make, other matchups, NFL games |
| **Team** | Is my lineup right? | Lineup with start/sit, Waivers, Roster and news |
| **Trades** | Is there a deal? | Ideas, Targets, the builder |
| **League** | Where does everyone stand? | Power Rank, Standings, Playoffs |
| **Search** | Where's that player? | Player rankings, then any player, team or screen |

- **Search is a standard tab.** Apple now names [two styles](https://developer.apple.com/design/human-interface-guidelines/search-fields): a standard tab that opens a landing page, and a separate button that raises the keyboard at once. Rankings are for browsing, so this is the first. If the [search role](https://developer.apple.com/documentation/swiftui/tabrole/search) insists on the button, use an ordinary tab with a search field. It replaces the Players page and the command palette.
- Each tab holds at most three segments, so nothing clips. Everything else is pushed or opens in a tray.
- The Assistant is pinned to the trailing edge of every navigation bar with [`topBarPinnedTrailing`](https://developer.apple.com/documentation/swiftui/toolbaritemplacement/topbarpinnedtrailing) (iOS 27), so it never slides into a menu. Rare actions go in a [`ToolbarOverflowMenu`](https://developer.apple.com/documentation/swiftui/toolbaroverflowmenu) (iOS 27). Your avatar leads on each tab's root, for league switching and Settings.
- iOS 27 also has a [prominent tab role](https://developer.apple.com/documentation/swiftui/tabrole/prominent) that keeps one tab visible while the bar is minimized. The Assistant looks like a fit and isn't one: tabs are for navigation, and it should open over the screen you're asking about.
- The [bottom accessory](https://developer.apple.com/documentation/swiftui/view/tabviewbottomaccessory(content:)) (iOS 26) carries one thing at a time. A minimized trade draft takes priority, then your live score during games. With neither, it's absent. This is where the trade dock and the live strip go.
- The tab bar [minimizes on scroll down](https://developer.apple.com/documentation/swiftui/view/tabbarminimizebehavior(_:)) (iOS 26), with the accessory moving inline beside it. On the long lists in Search and Power Rank, the [navigation bar minimizes](https://developer.apple.com/documentation/swiftui/view/toolbarminimizationbehavior(_:for:)) too (iOS 27).

### Feature verdicts

| Feature | Verdict | Reason |
| --- | --- | --- |
| Dashboard | **Replace** | 6,486px of rearrangeable widgets on a phone. The Week tab answers what it was opened for, and Home Screen widgets are iOS's version of arranging your own |
| Gameday: your week | **Morph** | Becomes the Week tab, ordered by what part of the week it is |
| Gameday: lineups, matchups, games | **Morph** | Rows on Week that open the matchup or game tray |
| Gameday: every player | **Drop** | Search and the game tray cover it |
| My team: overview, lineup, roster, news | **Morph** | The Team tab. News moves into rows and the player tray |
| Start or sit | **Morph** | Opens from the lineup slot in question. The standalone page made you pick the slot again |
| Start or sit: combos | **Keep, later** | Useful and rare. A push from Lineup |
| Waivers: moves, free agents, streamers | **Keep** | One list with a filter |
| FAAB bid | **Keep** | In the waiver tray |
| Trades: suggested, targets | **Keep** | The Ideas and Targets segments |
| Trades: league needs | **Morph** | A filter on Targets |
| Trades: compare | **Morph** | A tray over two or three selected deals |
| Trade builder | **Morph** | Full-screen task that minimizes to the accessory |
| Teams: Power Rank, standings | **Keep** | League tab |
| Teams: schedule | **Morph** | Moves to the team tray, where the question comes up |
| Weekly reveal | **Keep, and grow** | Rare, shared and anticipated: the one place for staged motion |
| Playoffs: the race | **Keep** | League tab's third segment |
| Playoffs: what if | **Morph** | A mode on the race, so the odds you're changing stay on screen |
| Playoffs: bracket | **Keep** | Pushed, list form first, drawn form when there's width |
| Playoffs: simulate | **Keep, later** | A pushed toy |
| Playoffs: every seed | **Morph** | Inside the team tray |
| Players | **Morph** | Search tab's landing list |
| Command palette | **Replace** | Search, App Shortcuts and Spotlight |
| Assistant GM | **Keep, late** | Works over everything else, so it needs everything else first |
| Tuning (model settings) | **Keep, moved** | Settings › Forecast. A set-once screen shouldn't hold a tab |
| Your read (adjusting a player) | **Keep** | In the player tray. The control most personal to this app |
| Share cards | **Morph** | `ImageRenderer` into the system share sheet, with the same `/s/` and `/t/` links |
| Tour | **Drop** | One line of teaching on first use of a feature, where the feature is |
| Onboarding | **Morph** | Username, league, done. ESPN's private leagues become possible with a web sign-in, later |
| Themes and density | **Drop** | See [section 7](#7-visual-design) |
| Feedback | **Replace** | TestFlight's own screenshot feedback |
| Desktop layouts, sidebar, PWA install, service worker, update note | **Drop** | The web app keeps them |

The app stays read-only, because Sleeper's API is. "Set lineup" and "Claim" show what to do and open Sleeper.

## 4. Engine

### Decision

Three ways to get the model onto a phone:

| Option | For | Against |
| --- | --- | --- |
| Rewrite in Swift | Fast, native types | 13,008 lines of engine and 4,652 of data layer to translate, then two models to keep in agreement every time the research refits one |
| **TypeScript in JavaScriptCore, simulation in Swift** | One model, identical answers, the slow part fast | A bridge to maintain |
| Hidden web view | Has a JIT | A second process iOS can kill, asynchronous messages, no widget use |

The second wins on the measurements. In week 13 the simulation is 220–287 ms of a 310–597 ms build. In week 1 it alone is 673–1,008 ms, so early-season builds would feel worst, just as everyone installs the app. The kernel cuts those to about 5 and 23 ms on this machine.

### The Swift kernel

Port from `src/engine/forecast.ts`: `mix32`, `phiInv`, `phi`, `simNormal`, `lockedScores`, `seedOrder`, `playSeason`, `simulateCounts`. From `seasonBank.ts`: the bank draw, `bankSteps`, `leverSteps` and `reachSteps`. That's roughly 750 lines of TypeScript.

`compile` stays in JavaScript. It calls the model's `mean` function, handles clinching and returns plain numbers. The boundary is those numbers in and integer tallies out, passed as typed arrays.

On the web side, `simulateCounts` and the bank steps check for a host implementation and use it when there is one:

```ts
export const simulateCounts = (input) => host?.simulate ? host.simulate(compile(input)) : simulateHere(input)
```

The stream is seeded and keyed by what each draw is for, so the same input must give the same tallies. The parity test is therefore equality on integers. If Swift's `log` ever rounds one draw differently and a season flips, the test says which one, and we decide on a tolerance then.

### The bridge

- `ios/Engine` is a Swift package. Its `Engine` actor owns one `JSVirtualMachine` and one `JSContext` on a dedicated thread. Apple's rule is that threads sharing a virtual machine wait for each other, so all calls go through the actor.
- The build is about 2.4 MB of JSON and never crosses whole. A new `src/native/` exports about 25 functions, each returning what one screen shows: `week()`, `matchup(id)`, `player(id)`, `lineup()`, `ideas(filter)`, `deal(give, get)`, `power()`, `race(picks)`, and so on.
- Each has a matching `Codable` struct. A Vitest run writes every slice for the fixture league to `ios/Fixtures/`, and a Swift test decodes them all, so a renamed field fails CI instead of blanking a screen.
- Long jobs keep their generator steps. The host runs a slice, yields, and drops the job if the screen has gone.
- Trade search is the next candidate if 818 ms no-JIT turns out slow on a phone. Moving it to a second virtual machine frees the UI's queries first, at the price of a second copy of the league in memory.
- `exceptionHandler` reports to the worker's existing `/report`, with the same limits as the web app.

### Changes in the web repo

1. Move the hooks out of `useLeagueData.ts`, `sharedGrades.ts` and `useEngine.ts` into their own files.
2. Add `src/native/`, listed in `boundaries.test.ts` as importing engine and data only.
3. Add the `host` check above.
4. Add a second Vite config that writes `ios/Engine/Resources/engine.js`.

All four are safe to ship to the web app before any Swift exists.

## 5. Data and backend

### Loading

The TypeScript loader runs as is, with `fetch` supplied by Swift. One Swift client sits underneath and owns what the browser used to: caching, conditional requests, a limit on simultaneous calls, and one place that knows each provider's rules.

| Source | On the phone |
| --- | --- |
| Sleeper league data | Direct from the phone. Its docs ask for under 1,000 calls a minute |
| Sleeper players, finished weeks, projections | From the snapshots at `ff.sujeff.com/data/`, which `scripts/snapshot/build.mts` already trims and hashes. Its docs ask for the player list at most once a day |
| ESPN scoreboard, news, logos | Direct, as now |
| FantasyPros consensus, betting lines | As the web app loads them |

Trimming first matters more here than on a laptop: 21 of the 33.7 MB are the player list and projections. The aim is for a warm launch to fetch the league's own few hundred KB and nothing else.

### Launch

1. Draw the last saved Week from disk, marked with its age.
2. Start JavaScriptCore, load what changed, build.
3. Replace numbers in place.

A launch never waits on the network to show something, except the first.

### Live week

`useLiveWeek` polls every 25–30 seconds with a 30-second gap. That moves to a Swift `LiveWeek` object that polls only while the app is in front and a game is on, then hands new points to the engine for win odds. In the background it stops.

### Storage

| What | Where |
| --- | --- |
| Replies, saved slices, the last build | Files in the App Group, so widgets can read them |
| Preferences | `UserDefaults` in the App Group |
| Your reads, trade drafts, Assistant chats | JSON files, one per kind |
| Assistant API keys | Keychain |

[SwiftData](https://developer.apple.com/documentation/swiftdata) is left out. Nearly everything stored is a cache replaced whole, and there's nothing to query.

### Worker

`workers/grades` needs one change to work at all: it answers 403 to any request without an allowed `Origin`, and a native client sends none. Accept an app header alongside the origin list. Neither is real authentication, and the existing per-IP limits still do the work. If abuse ever shows up, [App Attest](https://developer.apple.com/documentation/devicecheck/establishing-your-app-s-integrity) is the proper answer.

Everything else is reused: grades, shared priors, share pages, trade links, the Assistant relay, error reports. A push service comes only with phase 7.

### Terms

Sleeper describes its API as free for noncommercial use. ESPN and FantasyPros are stricter about reuse. A private TestFlight for one league is low risk in practice and doesn't make those terms go away. Keeping every source behind the one client means any of them can be switched off without touching a screen. A public release would need that question answered first.

## 6. App architecture

```
ios/
  App/            entry point, tabs, routing, one folder per tab
  Packages/
    Engine/       JavaScriptCore host, Swift kernel, slice types
    Data/         HTTP client, cache, live week, storage
    Design/       tokens, primitives, trays, motion, feedback
  Widgets/        widgets and, later, the Live Activity
  Fixtures/       slices written by the web repo's tests
```

It lives in this repo, so an engine change and the slices it affects are one commit.

- **State.** `@Observable` models (iOS 17), one per tab plus `League`, `LiveWeek` and `TradeDraft`. Views read slices and never touch JavaScript.
- **Routing.** One `Route` enum covers trays, pushes and links. A tap, a widget, a notification and a shared URL all resolve to the same value.
- **Concurrency.** Swift 6 mode. The engine actor is the only shared mutable thing.
- **Dependencies.** None from third parties. Swift Charts, SwiftUI and JavaScriptCore cover it.
- **Width.** iPhone apps are [fully resizable](https://developer.apple.com/videos/play/wwdc2026/278/) in iOS 27: in iPhone Mirroring on a Mac, on an iPad and on the folding iPhone. Layout reads the width it's given, never the device or orientation.
- **CI.** Add a macOS job with Xcode 27 beside the current checks: package tests, slice decoding, kernel parity, UI tests on the fixture league.
- **Mock data.** `-fixture` launches on the recorded league and `-replay` plays a recorded Sunday, the counterparts of `?asgm=mock` and `har.cjs`.

### Building it with Claude

Claude Code Desktop has an [iOS Simulator pane](https://code.claude.com/docs/en/desktop-ios-simulator), in public beta. Claude builds and launches the app, taps through it and reads the screen while you watch, and you can tap in the pane too. It needs Claude Desktop 1.24012.0 or later, macOS 15 or later, and Xcode with the iOS platform installed. It only works in a **local** session, so Swift work moves out of cloud sessions like the one that wrote this. The web repo changes in section 4 can still happen in the cloud.

You still need Xcode, since the pane drives Apple's simulator. Use Xcode 27, or 27.1 to try the folding iPhone.

| Question | Simulator pane | Real iPhone |
| --- | --- | --- |
| Does it look right, in every size, theme and text size? | Yes | Final check |
| Does the flow work, and what does VoiceOver get? | Yes, plus the UI tests | Final check |
| How fast is the engine? | **No.** It runs on the Mac's processor, and may get a JIT the phone won't | Yes |
| Does it hitch? | No | Yes |
| How do the haptics feel? | No | Yes |

Claude [can't control a physical phone](https://code.claude.com/docs/en/desktop-ios-simulator). For those rows the app writes its timings to a file and you run it from Xcode, whose [Device Hub](https://developer.apple.com/documentation/xcode/device-hub) manages phones and simulators together.

## 7. Visual design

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

| Today | On iPhone | Why |
| --- | --- | --- |
| Square everything | Bars and meters with small rounded ends, concentric containers | Sheets and bars curve with the device, and a square panel inside one looks like a mistake. Square ends would also argue with Allo's rounded strokes. [`ConcentricRectangle`](https://developer.apple.com/documentation/swiftui/concentricrectangle) (iOS 26) derives the inner radius |
| A bordered box round every panel | Full-width sections split by hairlines | At 390px the frames, padding and gutters use about 26px a side for no information |
| Plex Sans for words | [Allo](https://github.com/joshpuckett/allo), roundness 50 | Friendlier, and drawn for interfaces. It grew out of Inter, so it sits easily beside the SF that iOS keeps for tabs, menus and alerts |
| Chivo Mono for figures and labels | A friendlier mono, for figures in rows, tables and charts | Columns line up, and a digit can change without shifting its neighbours |
| UPPERCASE MONO LABELS | Title-case section headers in Allo | Apple's [iOS 26 guidance](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass) moved headers to title case. Position tags stay uppercase |
| 8–13px text | 11pt floor, 17pt rows | See the type table |
| Aqua gloss button | `.glassProminent` in the accent | The Aqua button was already the app's one glossy control, and iOS now has one. One per screen |
| Eleven editor themes, two densities | Light, dark, increased contrast, four accents | Glass picks up the colours beneath it, so each theme multiplies what must be checked. Dynamic Type replaces density |
| Dot grids everywhere | Dot grid in the reveal, empty states and the icon | On scrolling content it fights the scroll edge blur |
| Custom 1px icons | SF Symbols, regular weight, plus three custom symbols | Tabs and toolbars expect symbols and animate them. Custom: Monke, the crown, the trade swap |

### Type

![The Week screen in Allo with Maple Mono, JetBrains Mono and Allo's own figures, and Allo at three roundnesses](type.png)

MonoLisa and Dank Mono are commercial, so I couldn't render them here. The two monos shown are free stand-ins.

| Role | Face | Text style | Size |
| --- | --- | --- | --- |
| Hero score | Allo Display, tabular digits | `largeTitle` | 44 |
| Screen title | Allo Display | `largeTitle`, collapsing | 34 → 17 |
| Tray title | Allo semibold | `title3` | 20 |
| Row name | Allo | `body` | 17 |
| Row figure | Mono | `body` | 17 |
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

**Choose MonoLisa, and start on Maple Mono.** Dank Mono loses on terms and on having no weight between regular and bold. Maple Mono is rounded like Allo, close in spirit to Dank Mono, and free. All five monos I measured are 0.6 em wide, so `124.8` takes 51pt at row size in any of them and swapping shouldn't move the layout. I couldn't measure MonoLisa.

This repo is public, so a commercial font can't be committed to it. MonoLisa's files stay in a gitignored folder on your Mac and in a CI secret, and a build without them falls back to Maple Mono. Everything I know about both commercial licences comes from search excerpts, because neither site is reachable from here. Email MonoLisa before paying.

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

The Zinc tokens become an asset catalog with light, dark and increased-contrast values: accent `#1C68CC` / `#5298F0`, up `#0A7A3A` / `#2EC470`, down `#C82E2E` / `#F46666`, warning `#966000` / `#E8AC3C`. Backgrounds use the system's grouped colours so bars blend correctly. Accent marks what can be tapped and what is yours. Green and red only ever mean better and worse, always with a sign or a word.

## 8. Design system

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
| Panel, GridFill | **Morph** | `Section` with a hairline and no frame |
| Empty | **Replace** | `ContentUnavailableView`, with the dot grid |
| PageHeader | **Replace** | Navigation bar |
| FadeStrip | **Replace** | The system's automatic scroll edge |
| Swap | **Drop** | Tens of times a day, so the content just changes |
| Disclosure | **Replace** | `DisclosureGroup`, or a tray when the body is long |
| ShowMore | **Morph** | A row that pushes the full list |
| Table | **Morph** | `FigureTable`: two figures, a column menu, every column when there's width. The main custom build |
| Sheet, SwipeSheet | **Morph** | `Tray`, on system sheets |
| Muted, Num, Label, N, Sentences, KV | **Morph** | Text styles, `Figure` and `LabeledContent` |
| Pts (projected, live, final, banked) | **Keep** | The distinction is the product. Same four marks, larger |
| Stat, StatGrid, Figure, Vs | **Keep** | Two across, hairline between |
| DeltaChip, StatBadge | **Keep** | Signed, coloured, never colour alone |
| OddsWord, OddsMeter | **Keep** | |
| Chip, Badge, PosTag | **Keep** PosTag, **merge** the others | One `Tag` |
| Meter, WinBar, CenterMeter | **Keep** | Drawn in SwiftUI with small rounded ends |
| Sparkline, WeekBars | **Morph** | Swift Charts (iOS 16), with scrubbing |
| ScoredVs | **Keep** | |
| Reasons | **Keep** | |
| Callout | **Morph** | A tinted row |
| Footnote | **Morph** | Section footer, two lines, tap for the rest |
| Img, Avatar, PlayerAvatar | **Keep** | `AsyncImage`, which can [cache through our own session](https://developer.apple.com/documentation/swiftui/view/asyncimageurlsession(_:)) in iOS 27. Initials when there's no picture |
| icons | **Replace** | SF Symbols and three custom |
| cx, control, deviceFit, scrollLock | **Drop** | Web only |
| hooks | **Drop** | Web only |
| format | **Keep in JavaScript** | Slices arrive with display strings, so "87%" and ">99%" can't disagree between apps |
| tone | **Keep** | An enum |
| sheetFeel | **Drop** | iOS owns the drag |
| `feedback`, `haptics`, `sound` | **Morph** | [Section 11](#11-haptics-and-sound) |

New: `Tray`, `MorphLabel`, `FigureTable`, `Scrubber`, `LiveAccessory`. Player rows everywhere take swipe actions, "Trade for him" and "Compare", which iOS 27 allows [outside a `List`](https://developer.apple.com/documentation/swiftui/view/swipeactionscontainer()).

## 9. Trays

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

**Building it.** One `.sheet` with its own stack inside, using [`presentationDetents(_:selection:)`](https://developer.apple.com/documentation/swiftui/view/presentationdetents(_:selection:)) and [`.height(_:)`](https://developer.apple.com/documentation/swiftui/presentationdetent/height(_:)) (iOS 16). Content reports its height and the selection moves to match. Keeping one sheet also follows Apple's advice to show one at a time. iOS 26 insets partial sheets and matches their corners to the screen, which is what `deviceFit.tsx` spends 617 lines approximating.

**Where I'd stop copying.** The system owns the sheet's spring and drag, and people know both from every other app. If detent changes stutter, the fallback is a custom presentation controller using the measured spring. It costs the free glass, keyboard handling and accessibility, so phase 2 decides on evidence.

**Walkthrough.** On Week, tap Jahmyr Gibbs. A Look tray rises with his photo, this week's points and a one-line read. Tap his team: the tray grows, his photo shrinks into the roster row it belongs to, and close becomes back. Tap "Trade for him" from his tray: the photo travels into the builder's "You get" side as the cover comes up.

## 10. Motion

### How often decides how much

Family's essay describes adding more delight as a feature is used less. `plans/REMOVED.md` reached the same rule by deleting: the phone tab fade went because people switch tabs a hundred times a day.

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

Haptic names are from [section 11](#11-haptics-and-sound). In the Reduce Motion column, "cut" means the end state appears at once.

| # | Trigger | What persists, what moves | Spring | If interrupted | Haptic | Reduce Motion |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Switch tab | Nothing moves | none | – | none | same |
| 2 | Switch segment | Nothing moves | none | – | tick | same |
| 3 | Scroll | Tab bar shrinks, accessory joins it | system | system | none | system |
| 4 | Row → player tray | Sheet rises from the bottom | system | drag at any point | none | cross-fade |
| 5 | Tray → next tray | Shared avatar and name travel, height changes, the rest crossfades | system height, `move` | reverses from where it is | none | fade |
| 6 | Tray back | 5, reversed | same | same | none | fade |
| 7 | Close ↔ back icon | Symbol replaces symbol | symbol effect | restarts | none | cut |
| 8 | Matchup row → matchup | Both scores and avatars stay. The row [zooms](https://developer.apple.com/documentation/swiftui/navigationtransition/zoom(sourceid:in:)) into the page (iOS 18) | system | drag back mid-way | none | fade |
| 9 | Live score changes | Digits change in place, no roll. The scoring player's row takes a tint that fades | `fade` | latest value wins | none | no tint |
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
| 21 | Weekly reveal | Section 12 | `stage` | tap skips, hold pauses | tick per rank, success at yours | three stills |
| 22 | Reveal closes | Your card travels to your row in Power Rank | `move` | tap finishes it | none | fade |
| 23 | Open the Assistant | The sheet grows out of its toolbar button | system | drag | none | system |
| 24 | Send a message | The text leaves the field and becomes the bubble | `move` | – | tap | appears |
| 25 | Assistant working | One line of status. Only the changing word moves | `fade` | – | none | cut |
| 26 | Copy or share | The label becomes "Copied" and returns, shared letters staying put | `move` | restarts | success | cut |
| 27 | Pull to refresh | System control, then the age resets | system | system | system | system |
| 28 | Switch league | Everything fades, then the new league. No false continuity | `fade` | latest wins | none | same |

Two mechanisms do most of this. [`matchedGeometryEffect`](https://developer.apple.com/documentation/swiftui/view/matchedgeometryeffect(id:in:properties:anchor:issource:)) (iOS 14) joins two views that swap in one transaction. I don't expect it to cross from a page into a sheet or cover, which matters for 13, 16 and 22. Those keep both ends in one hierarchy, as an overlay on the tab view, and phase 2 tests that on 13. `MorphLabel` handles 14, 25 and 26 with a [`TextRenderer`](https://developer.apple.com/documentation/swiftui/textrenderer) (iOS 17) that matches letters between the two strings.

### Left out of Family on purpose

- Direction-aware tab changes, which land in the 100-a-day group.
- The floating button's icon change on tab switch, since there's no floating button.
- Rolling digits on every number. You removed that for live scores, where the change arrives without your asking and the roll delays reading it.

## 11. Haptics and sound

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

## 12. Screens

### Week

The page's order depends on the week, computed from the schedule and settled scores, never from guesses about the user:

| Phase | First | Then |
| --- | --- | --- |
| Tuesday, after the gate | Reveal card, last result | Waiver moves, next matchup |
| Until kickoff | Next matchup, decisions to make | Injuries, the league's matchups |
| Games on | Live score, odds, players left | Your players in game order, other matchups |
| All settled | Final and what decided it | Playoff effect, next opponent |

The matchup header holds both scores at 44pt, a win bar, and "4 left · 3 left" for players still to play. Below it, slots face each other in pairs, as on the web.

### Team

**Lineup** lists slots with projections. A slot with a better option on the bench shows the gain as a tappable figure, which opens start/sit for that slot. **Waivers** is ranked moves with the suggested bid. **Roster** is everyone with trend, bye and news.

### Trades

The builder's two sides stack on a phone and sit side by side when there's width. On a folding iPhone, [`ArrangementView`](https://developer.apple.com/documentation/swiftui/arrangementview) (iOS 27.1) can split them at the hinge, worth adding only if someone in the league buys one.

**Ideas** are cards: who goes, who comes, your gain, and "Would they?" in a word. **Targets** is players by what they'd add for you.

The **builder** is two lists and a fixed glass bar at the bottom with the gain and the verdict, always in view while you edit. Swiping down minimizes it to the accessory. Only the close button discards, with undo.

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

Photo, name, slot and opponent. One large figure: live points, or the projection. A one-line read. By-week bars you can scrub. "Your read" as seven stops, with the projection changing as you move. "Trade for him" or "Start him", whichever applies. News last.

## 13. Outside the app

| Surface | Phase | Content | Limits, from Apple's docs |
| --- | --- | --- | --- |
| Small and medium widget | 3 | Matchup, odds, players left, "as of 3:42" | [40–70 refreshes a day](https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date) typically, so it can't be live. It says its age |
| Lock Screen widget | 3 | Score and odds | Same |
| Tuesday notification | 3 | "Week 13 Power Rank is in" | Scheduled on the phone with [`UNCalendarNotificationTrigger`](https://developer.apple.com/documentation/usernotifications/uncalendarnotificationtrigger), needs no server. Uses the engine's own gate, so a late game moves it |
| Lineup warning | 3 | "Two starters are out", an hour before kickoff | Best effort. Background refresh runs when iOS chooses, so don't promise it |
| Universal links | 3 | `/t/` and `/s/` open in the app | Needs an association file on both hosts |
| Siri and Shortcuts | 5 | "Who should I start?" | App Intents, iOS 16 |
| Live Activity | 7 | Score, odds, last scoring play | [Eight hours at most](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities) |

**The Live Activity needs a server.** Polling stops when the app leaves the screen, so something else must watch the games and push. That means a scheduled worker, an APNs key and a table of devices, matchups and tokens. A Sunday from 1 PM to the end of the night game is about ten and a half hours, past the limit, so it would need two activities or one per window. It's the largest piece of new backend and the easiest to leave out.

## 14. Assistant GM

The loop, its 18 tools, the validator and the prompts stay in JavaScript, because the tools read the analysis directly and the evaluation scripts already cover them. Swift supplies streaming `fetch`, keeps keys in the Keychain and draws the chat.

- It opens knowing where you were: a player, a deal, a matchup.
- Answers arrive as the same rows and figures the app uses, so a player in an answer opens his tray.
- "Ask GM" buttons go. The toolbar button has the context already.

iOS 27's Foundation Models adds a [`LanguageModel` protocol](https://developer.apple.com/documentation/foundationmodels/languagemodel) that lets one session type drive different models with tools. Every phone we support has it, and replacing a working, tested loop still buys nothing yet. The [on-device model](https://developer.apple.com/documentation/foundationmodels/systemlanguagemodel) (iOS 26) may be worth trying for one-line summaries on Week, judged with the existing validator. It needs Apple Intelligence, so [iPhone 15 Pro or later](https://www.macrumors.com/2026/09/09/which-iphones-support-every-iOS-27-feature/), and nothing can depend on it.

## 15. Accessibility

- Every screen works at the largest accessibility type size. Paired slots stack, tables become one figure per row.
- A row is one VoiceOver element that reads as a sentence: "Jahmyr Gibbs, running back, 25 projected, plays at Atlanta."
- Charts carry an [`accessibilityChartDescriptor`](https://developer.apple.com/documentation/swiftui/view/accessibilitychartdescriptor(_:)) (iOS 15).
- Reduce Motion follows the last column of the map. Reduce Transparency, Increase Contrast and the glass slider come from the system for standard bars, and custom glass gets an opaque version.
- Bold Text steps both faces up a weight.
- Up and down always have a sign, and wins and losses a letter.
- Targets are 44pt.

## 16. Phases and exit tests

Each phase ends with a test neither of us judges by eye. The order is by risk, then by how often a feature is used. All of it fits in an offseason only if the live recording happens now.

### Phase 0: prove it on a phone

- **Record live football before 4 January.** [`record-live.yml`](../../.github/workflows/record-live.yml) does it on GitHub: every NFL reply from Sleeper and ESPN while games are on, saved to a draft release only you can see. Nothing in it names a league. Sleeper keeps each week's lineups, and live points are the recorded stats in your scoring, which reproduced all 2,238 player scores in the fixture league.
- Build a one-screen app: load your league, run the engine, print the timings, run the C kernel in place of the Swift one.
- Do this in a local Claude Code Desktop session. Use the simulator pane to get it running, then a phone for every number.
- Ask the league who's on what phone, and to update to iOS 27.
- Email MonoLisa about a private TestFlight app.

**Exit.** On the slowest phone in the league, 20 runs each, 95th percentile: full build under 400 ms with the kernel, trade search under 1.5 s, peak memory under 250 MB. The build hash at 12 digits equals the web app's.

### Phase 1: engine package

The four web repo changes, the Swift kernel, the slices, the host, the macOS CI job.

**Exit.** Swift tallies equal JavaScript's for the fixture, a week 1 schedule, a league with median games, one with locked results and one ESPN league. All slices decode. Web checks pass unchanged.

### Phase 2: one path, finished

Week, matchup, player tray and the live accessory, with tokens, trays, haptics and motion at final quality. One test page holds every type choice: three roundnesses, MonoLisa's trial and Maple Mono, the hero score in Allo and in mono. You pick once, on your phone.

**Exit.**
- Scrolling, opening and tray changes stay at or under 10 ms of hitch per second, Apple's line for good, using [`XCTHitchMetric`](https://developer.apple.com/documentation/xctest/xcthitchmetric) (iOS 26) on the slowest phone.
- [`performAccessibilityAudit`](https://developer.apple.com/documentation/xcuiautomation/xcuiapplication/performaccessibilityaudit(for:_:)) (iOS 17) finds nothing, in light and dark, at default and largest type, with glass at its clearest and most tinted.
- Dragged from the narrowest iPhone to the widest window in Device Hub's resize mode, nothing clips or overlaps.
- A replayed Sunday ends with every displayed score equal to Sleeper's.
- Three people from the league, without help, find their score, their opponent's players left, and one player's projection. All nine attempts succeed.

### Phase 3: TestFlight

Team, onboarding, Settings, widgets, the Tuesday notification, links. First build to the league.

Internal testing takes up to 100 people with App Store Connect roles and has no review. External takes 10,000 and reviews the first build. A 12-person league could go either way, and external avoids giving everyone a role on your account. Builds expire after 90 days and a season runs about 17 weeks, so plan one mid-season build.

**Exit.** Half the league installs it and opens it in two different weeks. No crash in the last seven days that affects more than one person.

### Phase 4: League

Power Rank, Standings, Playoffs, what-if, the reveal.

**Exit.** Every rank, seed and percentage equals the web app's for the same league and moment. The reveal can be skipped at any frame without a wrong end state, checked by a UI test that taps at 20 points.

### Phase 5: Trades

Ideas, Targets, builder, compare, share, App Intents.

**Exit.** For 50 deals on the fixture, gain and verdict equal the web app's. A person from the league builds a named two-for-one unaided. Minimize, switch tabs, restore: the draft is intact, including after the app is killed.

### Phase 6: Assistant

**Exit.** The existing evaluation questions score no worse than on the web with the same model.

### Phase 7: Live Activity, if wanted

**Exit.** Over one Sunday, 95% of score changes reach the Lock Screen within two minutes.

### Calendar

| When | What |
| --- | --- |
| Now to 4 January | The recording, and the phone timings if you can |
| Offseason | Phases 1 to 5, on replay |
| August preseason | Live data returns. Phase 3's build, live |
| Week 1, September | No new features on Sundays |
| Mid-season | The 90-day rebuild |

## 17. What would change the plan

| If | Then |
| --- | --- |
| The build on a league phone takes over 400 ms with the kernel | Profile, and port the next largest step the same way. Over a second, host the engine in a hidden web view |
| Swift tallies can't be made equal | Use the C kernel, already proven, through the package |
| Detent changes hitch | Custom presentation for Look trays only |
| Someone won't update to iOS 27 | They keep the web app. Supporting 26 means testing two versions of glass |
| MonoLisa's terms or price don't work | Ship Maple Mono |
| Most of the league is on Android | Stop, and put the effort into the web app |
| People still open the web app on Sundays after phase 3 | Find out what's missing before building Trades |
| You'd want it public | Settle data rights and logos first. TestFlight's review isn't a preview of App Review |
| Sleeper changes an undocumented endpoint | The snapshots and the single client contain it. Weekly stats, projections, schedule and lines are all undocumented |

## 18. Sources

**Family.** [Family Values](https://benji.org/family-values), Benji Taylor. [Family UI archive](https://familyui.com/).

**Apple, guidelines.** [Materials](https://developer.apple.com/design/human-interface-guidelines/materials), [Motion](https://developer.apple.com/design/human-interface-guidelines/motion), [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars), [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [Typography](https://developer.apple.com/design/human-interface-guidelines/typography), [Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls), [Playing haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics), [Widgets](https://developer.apple.com/design/human-interface-guidelines/widgets), [Live Activities](https://developer.apple.com/design/human-interface-guidelines/live-activities), [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass).

**APIs and the iOS that introduced them**

| iOS | APIs this plan uses |
| --- | --- |
| 7 | [`JSContext`](https://developer.apple.com/documentation/javascriptcore/jscontext), [`JSVirtualMachine`](https://developer.apple.com/documentation/javascriptcore/jsvirtualmachine) |
| 10–14 | `UNCalendarNotificationTrigger` (10), [`BGAppRefreshTask`](https://developer.apple.com/documentation/backgroundtasks/bgapprefreshtask) (13), [WidgetKit](https://developer.apple.com/documentation/widgetkit), `matchedGeometryEffect`, `fullScreenCover`, `Font.custom(_:size:relativeTo:)` (14) |
| 15–16 | `accessibilityChartDescriptor` (15), `presentationDetents`, [Swift Charts](https://developer.apple.com/documentation/charts), [App Intents](https://developer.apple.com/documentation/appintents), [`ImageRenderer`](https://developer.apple.com/documentation/swiftui/imagerenderer) (16), [ActivityKit](https://developer.apple.com/documentation/activitykit) (16.1) |
| 17 | [Observation](https://developer.apple.com/documentation/observation), [`Spring`](https://developer.apple.com/documentation/swiftui/spring), [`KeyframeAnimator`](https://developer.apple.com/documentation/swiftui/keyframeanimator), `TextRenderer`, `sensoryFeedback`, `numericText(value:)`, [`ContentUnavailableView`](https://developer.apple.com/documentation/swiftui/contentunavailableview), [symbol effects](https://developer.apple.com/documentation/swiftui/contenttransition/symboleffect), `performAccessibilityAudit` |
| 18 | [Zoom transition](https://developer.apple.com/documentation/swiftui/navigationtransition/zoom(sourceid:in:)), [`matchedTransitionSource`](https://developer.apple.com/documentation/swiftui/view/matchedtransitionsource(id:in:)), the search tab role |
| 26 | [`glassEffect`](https://developer.apple.com/documentation/swiftui/view/glasseffect(_:in:)), [`GlassEffectContainer`](https://developer.apple.com/documentation/swiftui/glasseffectcontainer), [`glassProminent`](https://developer.apple.com/documentation/swiftui/primitivebuttonstyle/glassprominent), `tabViewBottomAccessory`, `tabBarMinimizeBehavior`, `safeAreaBar`, `ConcentricRectangle`, `SystemLanguageModel`, `XCTHitchMetric` |
| 27 | `topBarPinnedTrailing`, `ToolbarOverflowMenu`, `visibilityPriority`, `toolbarMinimizationBehavior`, `concentricCornerRadii`, `crossFade`, `swipeActionsContainer()`, `asyncImageURLSession` |
| 27.1, optional | `ArrangementView` |

The individual `sensoryFeedback` values are named from memory. The TestFlight limits, Sleeper's terms, both font licences and the MacRumors and AppleInsider reports come from search excerpts, since I couldn't open those pages here.

**Type.** [Allo](https://github.com/joshpuckett/allo), measured from its npm package `allo-font` 1.2.5. [MonoLisa](https://www.monolisa.dev/), [Dank Mono](https://philpl.gumroad.com/l/dank-mono). Maple Mono, JetBrains Mono, Commit Mono, Geist Mono and Chivo Mono, measured from Fontsource.

**Claude Code.** [iOS Simulator pane](https://code.claude.com/docs/en/desktop-ios-simulator).

## 19. The prompt this answers

You asked for four things before the rewrite.

1. **What a top professional would do that you didn't ask for.** Test whether the engine runs on iOS before designing around it. Decide what to leave out. Specify motion as a table someone could build from. Say in advance what would stop the project.
2. **The rawest material.** The source, its history and what was removed from it. The app running at phone size with recorded data. Family's own recordings. Apple's reference pages.
3. **Methods and tools.** A JavaScriptCore spike with the JIT off, compared with V8. A count of browser APIs and type sizes in use. Verdicts for every feature and primitive. Frame-by-frame measurement of the recordings. Then a thin vertical slice.
4. **What would show it's right, other than either of us.** Matching output from two JavaScript engines and a compiled kernel. Apple's documented minimum versions. Later, Sleeper's own scores, hitch rates, accessibility audits and league members doing set tasks.

The rewritten prompt:

> Study CeeEmCee from its raw material: the source, git history, removal log, tests, recorded league, and the app running at phone size. Cover its architecture, construction, UI components, aesthetics and conventions. Study how Family was built from Benji Taylor's essay, the UI archive and whatever else you need, and extract the mechanisms behind its movement, views and flow. Study Liquid Glass and iOS conventions from Apple's own documentation.
>
> Then write a comprehensive, thorough plan to port CeeEmCee to a native Swift app for TestFlight, from the backend and model through the design system, visual design, interactions and motion. No current aesthetic is locked. The dense technical language matters to me, but morph it wherever Liquid Glass and iOS conventions do the job better, and say what changes and why.
>
> Before choosing an architecture, run the real engine in JavaScriptCore with and without JIT, compare its output to V8, and let the numbers decide. Give every feature and design-system primitive a verdict (keep, morph, replace, drop) with a reason. Specify motion as a transition map: trigger, what persists, spring, interruption, haptic, reduced-motion version. Cite Apple's documentation and minimum iOS version for each API the plan depends on. Order the work so the riskiest assumption is tested first, give each phase an exit test that neither of us judges by opinion, and state what would change the plan. Separate what you measured, what you read, and what you're assuming.
