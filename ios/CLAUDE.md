# The iPhone app

`plans/ios/PLAN.md` is the plan. Section 17 lists the tasks in order, each with its files, what it needs and the test that finishes it. One task is one pull request, whose title starts with its number ("1.1 Split the loader from its hook").

## Seeing the app from a cloud thread

A cloud thread has no Mac, so `.github/workflows/ios.yml` builds and tests on GitHub's, on every push to a pull request that touches `ios/` or what goes into the engine's bundle (`src/engine`, `src/data`, `src/yours`, `src/native`). Subscribe to the pull request and carry on: it wakes you. Then read what happened:

    git fetch origin ios-results/pr-<N>
    git show FETCH_HEAD:result.txt          # passed or not, and for which commit
    git show FETCH_HEAD:build.txt           # errors, warnings and tests first, then the end of the log
    git show FETCH_HEAD:week-dark.png > /tmp/week-dark.png

Check that `result.txt` names the commit you pushed. Look at every picture your change could affect before calling it done. The whole log is at `gh api repos/suyjeff/fantasy/actions/jobs/<id>/logs` once the job ends.

A run is one job on one Mac, about two hours, and a new push cancels the one before it. The pictures come at its end. So push finished steps, and work on something else meanwhile.

- While you fix something, name the tests it touches on a line of the last commit's message, and the run takes only those: `Mac-Tests: WeekTests LeagueTests/testSeason`, the word `Packages` for the packages' own, and `Phone` for the builds for a real one. `versions.txt` in the results says when a run was one of these. The tests named share one 40-minute limit, which League, Week, Team and Trades together go over: the one cut off is reported as failed, with no error in the log. Marking the pull request ready runs all of them, which a merge needs.
- A UI test publishes a picture by keeping an attachment (`keep` in `UITests/Pictures.swift`). Keep one for every screen and state you change, light and dark. Launch with `-appearance dark` for dark and `-contrast high` for Increase Contrast: the test tool's own switches do nothing on GitHub's simulator, or don't exist.
- Compile and test plain Swift packages here first, with Swift for Linux. Only code that imports SwiftUI, JavaScriptCore or another Apple framework has to wait for the Mac.
- `App/`, `Widgets/`, `WidgetViews/` (in both the app and its widgets) and `UITests/` are synchronized folders: a new file joins the build without touching `project.pbxproj`.
- The workflow names its Xcode version, because the runner's default was unreliable in the simulator. If runs start hanging after GitHub updates its machines, try the other versions side by side before touching the tests.
- The simulator's speed says nothing about a phone's. Timings, hitches and haptics wait for Jeff's iPhone.

## The engine's bundle

`Packages/Engine/Sources/Engine/Resources/engine.js` is `src/native` built into one script that puts one object, `engine`, on `globalThis`. `src/native/index.ts` lists its functions and `src/native/types.ts` what each screen's slice holds. It needs only `fetch`, `setTimeout`, `clearTimeout`, `performance` and the host it is given (`src/data/host.ts`).

The built file is committed, so the app builds from Xcode with no Node. After any change to `src/native`, `src/engine`, `src/data`, `src/yours` or `src/shared/lib`, or to Vite's version, build it again and commit it with the change; `npm test` fails, here and in CI, while it is stale.

    npm run native:build                        # engine.js again
    npm run native:fixtures                     # ios/Fixtures again, when what a screen says changed: look over the diff
    npm run native:times                        # milliseconds in JavaScriptCore with no JIT, as on a phone (needs Bun)
    npm run native:stalls                       # how long the engine can't answer a tap while it loads, builds and saves (needs Bun)

- Don't merge `engine.js` by hand: take either side and build it again.
- A screen should answer in under 50 ms in `native:times`. What takes longer is a job (`src/native/jobs.ts`), stepped a few milliseconds at a time.

## The JavaScript host

`Packages/Engine/Sources/Engine` runs engine.js in JavaScriptCore on a thread of its own, behind the `JSEngine` actor: `load`, `build`, then `ask(.week)` or any other screen, and `run(.trades)` for a job, which gives a step each time its screens have more to show and stops when nobody is waiting for it. It only runs on Apple's platforms: on Linux the target is `EngineHost.swift` alone, for `Packages/Data` to build against.

- `Bridge/bridge.js` is everything around engine.js that can be JavaScript: `fetch`, timers, promises, the host object and the kernel. `Machine.swift` has the Swift functions it calls, which take and give only strings, numbers and typed arrays. Add to the first before the second.
- `Script.swift` uses JavaScriptCore's C functions, not `JSContext`. A value kept in Swift's memory for longer than a call has to be protected, because the garbage collector only sees the stack.
- `EngineHost` is what the app gives it: `fetch`, the two key stores, `files` for its caches, and `report` for what goes wrong where nobody is waiting.
- `EngineTests` opens the golden leagues from `Tests/Golden/Recordings` in the simulator and compares every screen with `ios/Fixtures`. All but asgm11, which has no recorded replies.

      npm run native:recordings                   # the recordings again, when scripts/golden/recordings.ts, live13.ts, plays13.ts or everyScreen.ts changed

## The network and the files

`Packages/Data` is plain Swift, so it builds and tests here. `Client` is the one way out: at most thirty-two requests at once to a server, one already on its way shared, and one place for what each provider asks (`Source.swift`).

    cd ios/Packages/Data && swift test

- How long a reply keeps is decided once, by the engine's cache (`src/data/sleeper.ts`), which keeps its replies in `EngineHost.files` on the phone (`src/data/fileCache.ts`). `Client` never calls one fresh or stale. It only keeps the raw body beside its ETag, so what is due again comes back as a 304.
- What a launch opens on is written by the engine too: `save` puts the league (`src/data/savedLeague.ts`) and its build (`src/engine/engineCache.ts`) in the same files, as JSON that keeps the links, sets and minus zeros it would drop (`src/data/plain.ts`). `load` opens on them only while the cache still holds every reply they were made from, and `EngineHost` gives them engine.js's own digest for a version. `saved.test.ts` compares every screen of a restored build with `ios/Fixtures`.
- `League` (`Sources/LeagueModel`) is what screens watch: `open` draws Week from `SavedSlices` at once, marked with its age, then loads, builds, refreshes and replaces it. The rest ask again when `round` moves. Its age (`week.at`) moves only with a refresh that read everything, or that says how old what it missed is (`RefreshSlice.unread`), and is what the engine says it read (`at`); the scores' is `scored`, which only stats or matchups move. Pulling a page down reads whatever its age (`refresh(pulled:)`). `settings` can still be the last league's while another opens: anything about this league's number, season or team goes by `own`. A failure nobody is told of gets a line from `AppLog`. Its tests have a stand-in for the engine, so they run here.
- A screen opens on an answer it already has. `League.answers` keeps what each place said last, by `Asked`'s `about` and `again`, so `again` has to hold everything the question turns on; a count that only asks once more goes in `after`. In front, the league asks for the other tabs' pages once it is up (`lookAhead`) and then searches for trades; before that a tab has the last visit's (`recall`). `Opens` asks as the finger lands (`Shared/Ahead.swift`): give a new tray a line there when its question is only its route. Test leagues opened in a state of their own don't look ahead.
- In front, `save(quick: true)` puts off the kind of save that would load the league again and hold up every tap for a second; it is made as the app is left.
- `LiveWeek` (beside `League`, which runs it while `inFront`) reads the scores. The engine says when and from which addresses (`PollSlice`): change that in `src/native/index.ts`, never here. `GameDayTests` plays a made-up Sunday through it (`gameDay` in `live13.ts`), a round a minute on a clock of its own.
- `.plays` (scores and big plays for the field) has only what `League.readPlays()` has read: ESPN's summary of each begun game, half a megabyte, so ask for it from the screen that shows it. Call it on `league.rounds`, never on `league.round`, which it moves. The words are read in `src/data/plays.ts`, whose test has a real game against its box score; `live13`'s plays are made up (`plays13.ts`).
- The tests that need the engine wait for the Mac. `RestoredTests` opens a league twice, the second time with no network. `LaunchTests` counts what a first launch and one an hour later ask for, over the recorded week 13 league and the site's `/data/` (`Recordings/site.json.deflate`).

## What the screens are told

`Packages/Engine/Sources/Slices` is `src/native/types.ts` in Swift, written by hand: a struct for every type, an enum for every set of words, and one `Screen` for each screen with what it is asked and what it answers. When a type changes there, change it here too; `swift test` decodes every file in `ios/Fixtures` and fails on a field that is new, gone or renamed.

- A field that can be null is `@Nullable`, never a plain optional: a plain one would take a renamed field for an empty one. In an argument it's the other way round, and a plain optional left nil is left out.
- Times aren't always whole milliseconds: `Timestamp`, not `Int`.

## The season kernel

`Packages/Engine/Sources/Kernel` plays the seasons `src/engine/seasonBank.ts` would, over the flat numbers `src/engine/kernelHost.ts` describes, and must return the same counts. Swift for Linux is at `/opt/swift` in the cloud environment, when it's installed.

    cd ios/Packages/Engine && swift test                             # every count against the TypeScript's
    KERNEL_TIMES=1 swift test -c release --filter Times              # milliseconds, for PLAN.md's compiled table
    node plans/ios/spike/run.mjs build && node plans/ios/spike/run.mjs fixtures      # write its fixtures again

The fixtures are the golden leagues' 76 runs, and written twice they are the same bytes. `kernelHost.test.ts` fails when the engine plays a season differently from them: change the Swift too, then write them again.

## The design system

`Packages/Design` holds the tokens, fonts and shells. `Sources/DesignCore` is its plain Swift (themes, tones, the type table, what VoiceOver says, layout arithmetic) and builds here; `Sources/Design` is the SwiftUI over it and waits for the Mac.

    cd ios/Packages/Design && swift test        # words, layout, and every ink's contrast in every theme, look and NFL team's colour
    python3 ios/scripts/falls.py                # the teams' fall in Playoff Scenarios again (needs pymunk; its header says how to try others)
    ios/scripts/fonts.sh                        # cut the fonts again; the same bytes unless something in it changed

- One shell a job, whatever is in it: `Panel` (a card), `ListRow` (every row), `Pair` (two things against each other: a matchup, a trade, start or sit), `Banner` (one insight), `StatCells` (figures side by side), `Comparison` (measures of two to four, the best of each on a fill; `Facing` and `FactBar` are its bars by themselves), `Switch` and `ValueSlider` (drawn in glass over the system's own), `Pill` and its kin (`TeamPill`, `MoneyPill`, `SlotPill`), `Segments`, `WeekMenu` (the weeks so far on glass over the page, to go back to one), `OptionMenu`, `PlayField` (an illustrated football field with a dot a play, its icon for what the play was; plainer on a card), `PullPage` (a page that is pulled down to be read again, in place of `.refreshable`: `PullArt` is its three drawings, `-pull ball` shows only that one), `Signpost` (a plain card that leads somewhere, in `App/Shared/Rows.swift`), `LoadingTile` (what is being read, as an icon that turns into the next one, with nothing under it), `IconImage(…).centered()` (an icon alone in a shape, moved until it looks centered: `Icon.lean`), `CrestPicture.shape` (a team picture's outline, to stroke for a border that follows its corners), `GamesBadge` (a run of games as a ring of wins and losses round an icon), `CheckMark` (whether something in a list is picked). Look for one before writing a view, and a new one goes on a gallery page (`App/Gallery`). `-gallery 4` opens the fourth, and `UITests/GalleryTests.swift` audits and pictures them all.
- Type is four sizes in two weights (`TypeRole`), each with one job: 32 for the one thing a screen is about, 24 for the number a card is about, 17 for titles, names, sentences and a row's figure, 14 for second lines, units, statuses and names where two share a row. Nothing sets another; text is shrunk only where it has to stay on one line, never below 0.8.
- Use a role (`.textRole(.body)`), an ink (`.foregroundStyle(Ink.detail)`), a tone (`.toned(.pos)`), a motion token (`.motion(.settle, value:)`) and a `Feel`, never a size, colour, spring, haptic or sound of your own.
- Glass is for a screen's one main action (`main`), what floats, and navigation. Every other button is flat, wherever it is.
- Words that change where they stand `.morphs(words)`, as figures do; a fade is for what comes and goes.
- `Feel` is what an action feels and sounds like, one name for both: `.feels(.tick, value)`, or `Feel.success.play()`. The names and the sounds are the web app's. Only a touch has one: data arriving is silent.
- A status is a `Pill` that says it in words, with an icon where the colour means something. Whose a player is, is his team's own picture and name (`TeamPill`). An injury is a letter on his picture. A lineup's slot is in its position's colour (`PositionColor`), always with its letters.
- An ink is worked out where it is drawn, from the `Theme` (`.themed(_)`), light or dark, contrast, and what it is on: `.ground(.hero, in: shape)` fills a shape and has everything inside written to be read on it. The accent and the hero are only for what is chosen, what is yours and a screen's one main button: every other button, link and menu is in the words' ink. A theme gives a page, a panel, an accent and a hero; `Palette` moves the rest until it reads. The team against yours is on `.rival`, each theme's second colour, so the two halves of your matchup are a pair in every theme. `.themed(.team("WAS"))` puts a sheet in a team's colour. `-theme Mauve` opens the app in one.
- A figure is in MonoLisa and a score in Allo. MonoLisa is bought, and the repo is public: its files are gitignored, and `ios/scripts/monolisa.py` makes them and the `MONOLISA` secret the Mac's workflow unpacks. Without them figures are in Allo.
- Icons are `Icon` (`Label("Close", icon: .close)`, `IconImage(.clock)`), never an SF Symbol: MingCute's rounded set and a few of our own, written into the asset catalog by `ios/scripts/icons.mjs`. The tab bar has icons alone, the open tab's filled, so each needs its spoken name. An NFL team is its home jersey (`Jersey`, drawn; the colours are in `TeamColor`), with the week for its number among weeks ahead, and edged in white like a sticker. It never stands in for the letters or a score, which are beside it. Its logo (`TeamDisc`, from ESPN's CDN) stands for its defense, which is always written "PHI D/ST" (`PlayerRef.full`, `.brief`).
- Two sides that face mirror each other: `Pair` hands the second `trails`, and `Outward` starts a row at the outer edge. Every card on a page has the same inset (`Card.inset`), `Banner` too.
- Cards and space set things apart, and a card holds no boxes of its own: `StatCells` are boxed only on a hero, or `nested`: the ways a thing can go, green, red, or yellow where next to nothing changes. An arrow down opens a menu there, and one to the right a page or a sheet (`Pill(arrow:)`). Whatever is split into sides or joined boxes reads from its own outer edges: the first is left-aligned, the last right-aligned, one between them centered, and at the accessibility sizes, where they stack, all are left-aligned (`Pair`'s `trails`, `Joined.edge`). Fill such a box with `.background { shape.fill(…) }`: a see-through color given as `.background(_, in:)` with uneven corners squares off the team pictures on it. Where rows need more, there is a `SoftLine`, and a `WavyLine` between games. No dots between words. A label that says the obvious is left out. A rate is "pts/wk" to the eye and "points a week" to VoiceOver (`Spoken.sentence` swaps it). Labels say what the thing is. A projection is lighter, with no word for it. What is compared is furthest right.

## On a real iPhone

`ios/scripts/phone.sh` on Jeff's Mac builds the app as the Timings configuration and puts it on the iPhone that is plugged in. A free Apple Account is enough: its copy opens for 7 days. Where Apple's profile has no App Group in it, the script builds without one, and only the widgets stay empty. It has an identifier of its own, from the project's `APP_ID`, which the widgets, the tests and the App Group follow. `Mac-Tests: LaunchTests Phone` checks that both phone builds compile.

## The speed test

`-timings` opens it (`App/Timings`), and so does the Timings scheme, which is the one to run on a phone: it is built as a release is, where a Debug build's kernel is many times slower. In the app it is Speed Test, in Settings. It runs each job 20 times (`-runs N` for another number) on the week 1 and superflex leagues, against the budgets in task 2.4, and shares a file.

- The test leagues (`TestLeagues` in `Packages/Data`) are in Debug and Timings builds only: `TEST_LEAGUES` is the condition, and the build phase "Copy the test leagues" copies their recordings by it. Nothing outside `#if TEST_LEAGUES` can import them.

## Screens

`Screens` in `Packages/Data` is what a screen decides that isn't drawing, and is tested here: `Route` (every place in the app), `Trail` (a tab and the trays over it), a tray's height, and Week's order and words. `App/` draws it.

- A control drawn by hand takes `.buttonStyle(.row)` or `.tile` (`Press.swift`), so it answers as the finger lands; `.plain` is only for what sits on the system's glass. A failed `Asked` offers Try Again itself. An error is said with `error.said(or:)`: its own words only where they were written for people. Facts joined by commas go through `Wrap`, so a short one never splits.
- Nothing slow on the main thread: pictures are read, cut to a row's size and decoded off it (`Pictures.swift`), and sounds start off it (`Feel.swift`). A long list asks for its next rows twenty before the end (`SearchScreen`). `Asked` draws again only when the answer differs, so what it is given is `Equatable`.
- Player pictures come from ESPN, cut out of their backgrounds, and from Sleeper's CDN for whoever ESPN doesn't have, in the test leagues too: nothing else is read there, and one that fails leaves his initials. This cloud environment can't reach either, but GitHub's Mac can.
- To open something, wrap it in `Opens(route, said:)`. There is one sheet, `Tray`, and it shows the last route of the trail. A new tray is a case in `Route` and one in `Tray`.
- A button that opens a route is `open <path>` to a test. A tray's leading button is `route <path>`, from the trail, and its title `shows <path>`, from what the engine answered: the test compares the two.
- `Slices` and `Design` both have a `Tone` and a `ScoreKind`. In `App/` the plain names are Design's (`App/Shared/Names.swift`).
- `-fixture wk5` opens a test league with no network and its own clock: `live13` (Sunday), `wk13`, `superflex9`, `playoffs15`, `results13` or `preseason`. Add `-state saved`, `loading`, `failed` or `trouble` to hold it there; `saved` needs one plain launch first. `-user <name> -league <id>` opens a real one.
- `-recorded` is the app as it is on a recorded network (`Recorded` in `TestLeagues`), with its files apart from yours; `-clean` starts it from nothing. `UITests/SetupTests.swift` sets it up as each kind of manager. An ESPN league for it is `scripts/golden/espn.ts`, whose shapes are as our tests have them, not captured from ESPN.
- What the app keeps is in `Home` (`Packages/Data`): files, and `UserDefaults`. Erase Everything empties both, so anything kept elsewhere, such as a key in the Keychain (8.1), has to go in `Home.startOver` too.
- The app keeps several leagues (`SavedLeagues`) and has one open, with its season, horizon and weight. Setup adds more, and the menu on Week and Settings switch between them. A switch starts every tab again (`.id(place)` in `RootView`), so nothing of the last league's stays on one. An ESPN league is opened by its bare number, and once read it is called `espn:44`. `-fixture` keeps none.
- A choice of league, season, horizon or playoff weight is a new `LoadArg` (`SettingsWords`), which `AppModel` remembers and opens. Settings has to work with a league that didn't open.
- The live score over the tab bar (`App/Week/LiveAccessory.swift`) is up while Week's phase is `live` and draws the same matchup Week does. It is never on Week, which has the matchup at its top. A trade draft takes its place.
- Search (`App/Search`) opens on the rankings. What it finds is the web palette's, through the same `src/engine/finder.ts`: `palette.test.tsx` types into the palette and compares. A new screen gets its place in `SearchWords.route`.
- A tab's pages are `TabPart`, switched by the `Segments` over them (`PartedTab`) and kept by the trail, so `.part(.waivers)` opens one from anywhere.
- Who can take a slot (`LineupRow.against`) and whether a claim is one of your moves (`WaiverSlice.move`) are the engine's to say. `TeamWords.weigh` puts whoever has the slot first, and `startsit/…` keeps that order.
- League (`App/League`) has the ranking, the standings with everyone's odds, and the bracket, which is `.part(.playoffs)`.
- A trade's route is the engine's own key for it (`TradeArg.key`, as `ideaKey` in `src/engine/trades.ts`). The ideas come from a job, asked for again each time it has more (`IdeasPart`). Leaving the tab stops it.
- The trade being built is `AppModel.deal`, saved as a `Draft` that belongs to one league and team. The builder (`App/Trades/Builder`) changes it only through the engine's `editDeal`. A test league starts without one unless `-draft` is passed.
- Playoff Scenarios (`App/League/Playoffs`; the engine calls it what if) is a page the standings push, with the system's back button and swipe. It opens with what it is for, and the odds stay at the top while the games go by. It has a layout of its own for a game: each way it can go is a row, and only the figure at its end has a colour: a wash behind the row fought with the teams' pictures. It lives in `AppModel.whatIf`: nil shows the standings as they are. The reveal (`App/Reveal`) is a full screen cover, `AppModel.reveal`, and its beats are `RevealStage` in `Screens`.
- Your read (`App/Player`) is the one thing a tray writes. Its figure is the engine's (`PlayerSlice.yours`), never worked out in Swift: `session.test.ts` holds it to the web's, and `testYourRead` the phone's to the fixture.
- Week's title, held, opens a `WeekMenu` of the weeks played that the same finger slides down (`holds`); a tap opens it too, and one of them takes the page's place (`PastWeekPage`, the engine's `pastWeek`). A matchup of then is `matchup/a/b/12`.
- A pulled page has its VoiceOver "Refresh" on the tab's title (`TabHead`), since one on the page goes to every row.
- What stays at the top of a page is a `.safeAreaBar` (or a pinned header, for the odds in Playoff Scenarios), so the system's soft edge is the only blur under it. Don't add a background or a mask.
- `UITests/WeekTests.swift` reads every figure on Week against `ios/Fixtures`. A new figure on Week goes in its `figures`.

## Rules

- The repo and its Actions logs are public. Only the anonymized league (`scripts/audits/fixture`) goes in fixtures, tests and pictures. No keys, no paid fonts.
- No third-party packages.
- `App/PrivacyInfo.xcprivacy` and the widgets' own name each API that Apple wants a reason for (`UserDefaults`, a file's dates, the time since the phone started). Before you use another from [its list](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api), or send anything of a person's to a server of ours, add it there: App Store Connect refuses an upload that leaves one out.
- iOS 27 is the minimum. Look up any API from the last two years in Apple's reference before using it, and check the iOS version it says.
- A status has to be of use to somebody setting a lineup, short, and in the color of what it means. It never says how something was worked out. Odds are never "100%". Words the website shares (`src/engine`, `src/data`) change there, for both.
- The model lives in TypeScript. If a number looks wrong on the phone, fix it in `src/engine`, never in Swift.
