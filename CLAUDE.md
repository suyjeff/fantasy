# Fantasy

Vite + React 19 + Tailwind 4: one hash-routed page (`index.html`, `src/main.tsx`, `src/App.tsx`), built as a static site. `npm run dev` (http://localhost:3040), `npm run check` (every check at once), `npm test`, `npx tsc --noEmit`. `npm run build` writes `out/`, then `scripts/sw-manifest.mjs` writes the service worker's file list and the page's version. Build-time settings are `VITE_*` variables (`import.meta.env`). Pushes to `main` deploy to ff.sujeff.com.

## Layout

`src/features/<name>/` holds a page and what only it uses (views, sheets, hooks, its own `lib/`). What two or more features use is in `src/shared/` (`ds/` primitives, `shell/`, `store/`, `ui/`, `hooks/`, `lib/`), `src/engine/` (the model, forecast, simulations, trade and lineup logic) and `src/data/` (Sleeper, ESPN, snapshots, caches, and `host.ts`: the site address, digest and storage the platform provides, which the iPhone app replaces). What users rate themselves (player reads, trade grades) is in `src/yours/`: it never goes into the model, only over its numbers for that user, and marked. Engine and data never import it. `src/native/` is what the iPhone app runs: one function a screen, each returning plain JSON (`types.ts`), over engine, data, `src/yours/` and `src/shared/lib/`; nothing imports it, and a change to any of those needs `npm run native:build` (the committed `engine.js`, ios/CLAUDE.md); `npm run native:fixtures` writes its answers to `ios/Fixtures/`. `src/App.tsx`, `src/main.tsx` and `src/app/` wire the features together. A feature imports shared, engine and data, and another feature only through the few files `src/__tests__/boundaries.test.ts` lists (with why); shared, engine and data import no feature. Imports across those parts use the `@/` alias (src/); within one, relative paths.

Tests live in a `__tests__` folder beside the code they test; fixtures shared between tests in `src/__tests__/`. They run without a page: one that needs `document` or `window` starts with `// @vitest-environment jsdom`.

Shared state lives in one store (`src/shared/store/appStore.ts`, on `src/shared/store/store.ts`: `useSyncExternalStore` with selectors), read by slice: `useFantasy('data', 'analysis')` re-renders when those change, not on a player read or a sheet. Server data stays in `src/data/sleeper.ts`'s caches and the live week's store (`src/shared/hooks/useLiveWeek.ts`). A return visit opens on the league saved whole (`src/data/savedLeague.ts`), only while the cache still holds every response it was made from: read responses in a load through its `CacheScope`, or a saved league can go stale unnoticed. Season simulations and trade searches run in the engine's worker (`askEngine` in `src/engine/engineClient.ts`), with the page's own run as the fallback.

## UI work

Any change to what the app looks like or how it moves goes through the design skills. They come from the `interfaces` and `emil` plugins on my claude.ai account, not this repo (on my Mac the same skills have no prefix), so if they aren't available, say so instead of adding copies here. Prefix each name with its plugin, as in `interfaces:better-interface`.

- From `interfaces`: `better-interface` (with `better-layout`, `better-ui`, `better-writing`, `better-typography`, `better-colors`, `better-accessibility`, `better-motion`): the default pass for building or reviewing UI. `interface-review` for a diff, `viewport-audit` for every width, `break` for worst-case data.
- From `emil`: `emil-design-eng` for component and motion decisions. `animate`, `choreograph`, `review-animations`, `remove-animations` and `animation-performance` for motion specifically.
- Also from `emil`: `break-ui` for worst-case data, `mobile-native` for phone feel, `gestures` for sheets and drags.

The house style wins where a skill disagrees with it: dense, technical, square corners, 1px hairlines, IBM Plex Sans with mono labels, `ff-` colour tokens, one accent, little motion and all of it under `motion-safe`. Sheet shapes and control heights are in the brief's constraints below (phone quick-look sheets fit the device through `src/shared/ds/deviceFit.tsx`; every full-screen phone panel is square).

Tailwind is configured in CSS (no `tailwind.config.js`): `styles/globals.css` holds the `@theme` (the `ff-*` colours, `h-ctl-*`, the type scale, radii, fonts, motion) and the `hover:`/`xl:`/`2xl:` variants; the token values are in `styles/fantasy.css` and `src/shared/lib/themes.ts`. A `.ff` rule and a utility share a layer, so they meet on specificity, then order. Conflicting classes on one element resolve by Tailwind's order, not yours (`hidden` loses to `inline-flex`; `h-10` beats `h-8`): put the state in a variant (`max-sm:hidden`). Icons live in `src/shared/ds/icons.tsx`; chevrons are always `ChevronIcon`, never text glyphs, except the "›" separator inside text labels (`Settings › Appearance`).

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

They replay a recorded league from `.audit/` (gitignored; see the header of har.cjs), or the anonymized fixture without it, against the app on `PORT`: 3040 (`npm run dev`, the default) or 3041 (`npm run preview`, a production build in out/). Preview keeps its own port so the production build's service worker never answers for the dev server.

### Checks
- While working: `npm run check -- types changed` (types, and only the tests the branch's changes reach).
- Once per round, before pushing: `npm run check`: types, lint (oxlint.config.mts; primitives in src/shared/ds, listed in its INDEX.md), tests and build side by side, then heights.cjs (390, 1280) and fixedbottom.cjs on that build, in about a minute and a half. Don't run its parts one after another.
- Any change to the model: the golden check (scripts/golden, see its README). Record on the untouched tree, change, run.
- By hand when the change can affect them: cls.cjs (load paths, lazy chunks), no horizontal overflow at 320, and out/ byte-identical when built twice from one commit (build config).
- Don't repeat locally what CI is already running on the same commit, and don't sleep in a loop for it: subscribe to the PR and carry on.
- A browser script waits with `install` and `settle` from scripts/audits/settle.cjs, never a fixed `waitForTimeout`.
- CI (.github/workflows/checks.yml) runs the same on every PR, plus sw.cjs (offline, data), against the anonymized fixture (scripts/audits/fixture, from anonymize-har.cjs; never commit .audit/). A push with no PR runs nothing (Run workflow does).
