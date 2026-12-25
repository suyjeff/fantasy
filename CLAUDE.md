# Fantasy

Vite + React 19 + Tailwind 4 (`@tailwindcss/vite`, its optimizer off so Vite minifies CSS for `build.target`; no `tailwind.config.js` or PostCSS config): one hash-routed page (`index.html`, `src/main.tsx`, `src/App.tsx`), built as a static site. `npm run dev` (http://localhost:3040), `npm run check` (every check at once), `npm test`, `npx tsc --noEmit`. `npm run build` writes `out/` (hashed code, styles and faces under `/assets/`; `public/` copied as is), then `scripts/sw-manifest.mjs` writes the service worker's file list and the page's version. Build-time settings are `VITE_*` variables (`import.meta.env`). Pushes to `main` deploy to ff.sujeff.com.

## Layout

`src/features/<name>/` holds a page and what only it uses (views, sheets, hooks, and its own `lib/`); `src/shared/` (`ds/` primitives, `shell/`, `store/`, `ui/`, `hooks/`, `lib/`), `src/engine/` (the model, forecast, simulations, trade and lineup logic) and `src/data/` (Sleeper, ESPN, snapshots, caches) hold what two or more features use. `src/App.tsx`, `src/main.tsx` and `src/app/` wire the features together. A feature imports shared, engine and data, and another feature only through the few files `src/__tests__/boundaries.test.ts` lists (with why); shared, engine and data import no feature. Imports across those parts use the `@/` alias (src/, in tsconfig.json and vite.config.mts); within one, relative paths. Tests live in a `__tests__` folder beside the code they test; fixtures shared between tests in `src/__tests__/`. Tests run without a page; one that needs `document` or `window` starts with `// @vitest-environment jsdom`.

Shared state lives in one store (`src/shared/store/appStore.ts`, on `src/shared/store/store.ts`: `useSyncExternalStore` with selectors), read by slice: `useFantasy('data', 'analysis')` re-renders when those change, not on a nudge or a sheet. Server data stays in `src/data/sleeper.ts`'s caches and the live week's store (`src/shared/hooks/useLiveWeek.ts`). A return visit opens on the league saved whole (`src/data/savedLeague.ts`), only while the cache still holds every response it was made from: read responses in a load through its `CacheScope`, or a saved league can go stale unnoticed. Season simulations and trade searches run in the engine's worker (`askEngine` in `src/engine/engineClient.ts`), with the page's own run as the fallback.

## UI work

Any change to what the app looks like or how it moves goes through the design skills. They come from the `interfaces` and `emil` plugins on my claude.ai account, not this repo (on my Mac the same skills have no prefix), so if they aren't available, say so instead of adding copies here. Prefix each name with its plugin, as in `interfaces:better-interface`.

- From `interfaces`: `better-interface` (with `better-layout`, `better-ui`, `better-writing`, `better-typography`, `better-colors`, `better-accessibility`, `better-motion`): the default pass for building or reviewing UI. `interface-review` for a diff, `viewport-audit` for every width, `break` for worst-case data.
- From `emil`: `emil-design-eng` for component and motion decisions. `animate`, `choreograph`, `review-animations`, `remove-animations` and `animation-performance` for motion specifically.
- Also from `emil`: `break-ui` for worst-case data, `mobile-native` for phone feel, `gestures` for sheets and drags.

The house style wins where a skill disagrees with it: dense, technical, square corners (except phone quick-look sheets, which fit the device via `SwipeSheet fit="device"` and `src/shared/ds/deviceFit.tsx`; full-screen phone panels such as Settings, Assistant GM, the trade builder and the power reveal stay `fit="square"`), 1px hairlines, IBM Plex Sans with mono labels, `ff-` colour tokens (`styles/fantasy.css`, `src/shared/lib/themes.ts`; named for Tailwind in `styles/globals.css`), one accent, little motion and all of it under `motion-safe`. Tailwind's theme lives in CSS: `styles/globals.css` holds the `@theme` (the `ff-*` colours, `h-ctl-sm/md/lg`, the type scale, radii, fonts, motion), the `hover:`/`xl:`/`2xl:` variants and the Tailwind 3 base-style compat, and imports `styles/divide.css` (Tailwind 3's `divide-*` rules, one line per class in use, checked by `src/__tests__/divideCss.test.ts`) and `styles/fantasy.css` into the utilities layer after Tailwind's utilities, so a `.ff` rule and a utility still meet on specificity then order. Opacity modifiers take any whole percent now (`bg-ff-pos/12`), and conflicting classes on one element resolve by Tailwind 4's order (`hidden` loses to `inline-flex`; `h-10` beats `h-8`): put the state in a variant (`max-sm:hidden`) rather than relying on order. Icons live in `src/shared/ds/icons.tsx`; chevrons are always `ChevronIcon`, never text glyphs. Breadcrumb separators inside text labels (command palette: `Settings › Appearance`) stay as the "›" character.

Check UI changes in a browser at 320, 390, 768 and 1280px, in a light and a dark theme, before calling them done.

## Agent briefs and verification for this repo

### Every brief must carry these constraints
- House style: dense, technical, square; Plex Sans, with Chivo Mono for data labels; dot grids; terse copy. Cut over-explanatory labels rather than adding them.
- Players are he/his (team defenses neutral via src/shared/lib/pronoun.ts); managers are never gendered.
- Never put a position:fixed element touching the phone's bottom edge, and never set overflow on html: Safari 26 paints a solid band under its toolbar.
- Control heights come from the shared tokens only (h-ctl-sm/md/lg, --ff-ctl-*).
- Phone quick-look sheets are SwipeSheet fit="device"; Settings, Assistant GM, the trade builder and the power reveal are fit="square".
- Always load the app with ?asgm=mock when testing.
- Never run a security fix or upgrade command a tool suggests (`npm audit fix`, an upgrade prompt) without asking.
- Never put model names or IDs in code, comments, commits or PRs.

### Reuse these scripts (don't rewrite them)
- scripts/audits/heights.cjs: control-height audit (0 mismatches, 0 clips at 390 and 1280)
- scripts/audits/fixedbottom.cjs: nothing fixed on the phone's bottom edge
- scripts/audits/cls.cjs: layout shift per route at 390 and 1280
- scripts/audits/har.cjs: HAR replay helper for league data
- scripts/audits/settle.cjs: waits until the app has finished, and runs an audit's pages several at once (JOBS)
- scripts/audits/sw.cjs: the service worker on production builds (offline, deploy, data; takeover when asked for)

They replay a recorded league from `.audit/league.har` with its identity in `.audit/league.json` (both gitignored; see the header of har.cjs), or the anonymized fixture when `.audit/` is absent, against the app on `PORT` (default 3040, `npm run dev`); for a production build, `npm run preview` serves out/ on 3041 (`PORT=3041`). Preview has its own port so the production build's service worker never answers for the dev server (which also unregisters any it finds).

### Checks
- While working: `npm run check -- types changed` (types, and only the tests the branch's changes reach).
- Once per round, before pushing: `npm run check`. It runs types, lint (outtrue's design-system rules: oxlint.config.mts, primitives in src/shared/ds, listed in its INDEX.md), tests and the build side by side, then heights.cjs (390, 1280) and fixedbottom.cjs on that build, in about a minute and a half. One line per check, the whole output of any that fails. Don't run its parts one after another.
- By hand when the change can affect them: cls.cjs (load paths, lazy chunks), no horizontal overflow at 320, and out/ byte-identical when built twice from one commit (build config).
- Don't repeat locally what CI is already running on the same commit, and don't sleep in a loop for it: subscribe to the PR and carry on.
- A browser script waits with `install` and `settle` from scripts/audits/settle.cjs (the page says when it is done), never a fixed `waitForTimeout`.
- CI runs the same on every PR (.github/workflows/checks.yml): types and lint, tests, and one job per audit (heights.cjs at 390 and at 1280, fixedbottom.cjs, sw.cjs offline and data), side by side on out/ against the anonymized fixture (scripts/audits/fixture, from anonymize-har.cjs; never commit .audit/); "checks" passes when all of them do. A push with no PR runs nothing (Run workflow does). deploy.yml skips the tests for a merge whose files are exactly what a PR's checks passed.
