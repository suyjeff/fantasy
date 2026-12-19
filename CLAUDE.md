# Fantasy

Vite + React 19 + Tailwind: one hash-routed page (`index.html`, `src/main.tsx`, `src/App.tsx`), built as a static site. `npm run dev` (http://localhost:3040), `npm test`, `npx tsc --noEmit`. `npm run build` writes `out/` (hashed code, styles and faces under `/assets/`; `public/` copied as is), then `scripts/sw-manifest.mjs` writes the service worker's file list and the page's version. Build-time settings are `VITE_*` variables (`import.meta.env`). Pushes to `main` deploy to ff.sujeff.com.

## UI work

Any change to what the app looks like or how it moves goes through the design skills in `.claude/skills/`:

- `better-interface` (with `better-layout`, `better-ui`, `better-writing`, `better-typography`, `better-colors`, `better-accessibility`, `better-motion`): the default pass for building or reviewing UI. `interface-review` for a diff, `viewport-audit` for every width, `break` for worst-case data.
- `make-interfaces-feel-better`: an extra polish pass.
- `emil-design-eng`: component and motion decisions. `animate`, `choreograph`, `review-animations`, `remove-animations` and `animation-performance` for motion specifically.
- `break-ui` for worst-case data, `mobile-native` for phone feel, `gestures` for sheets and drags.

The house style wins where a skill disagrees with it: dense, technical, square corners (except phone quick-look sheets, which fit the device via `SwipeSheet fit="device"` and `components/ds/deviceFit.tsx`; full-screen phone panels such as Settings, Assistant GM, the trade builder and the power reveal stay `fit="square"`), 1px hairlines, IBM Plex Sans with mono labels, `ff-` colour tokens (`styles/fantasy.css`, `lib/themes.ts`), one accent, little motion and all of it under `motion-safe`. Icons live in `components/ds/icons.tsx`; chevrons are always `ChevronIcon`, never text glyphs. Breadcrumb separators inside text labels (command palette: `Settings › Appearance`) stay as the "›" character.

Check UI changes in a browser at 320, 390, 768 and 1280px, in a light and a dark theme, before calling them done.

## Agent briefs and verification for this repo

### Every brief must carry these constraints
- House style: dense, technical, square; Plex Sans, with Chivo Mono for data labels; dot grids; terse copy. Cut over-explanatory labels rather than adding them.
- Players are he/his (team defenses neutral via lib/pronoun.ts); managers are never gendered.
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
- scripts/audits/sw.cjs: the service worker on production builds (offline, deploy, data; takeover when asked for)

They replay a recorded league from `.audit/league.har` with its identity in `.audit/league.json` (both gitignored; see the header of har.cjs), or the anonymized fixture when `.audit/` is absent, against the app on `PORT` (default 3040, `npm run dev`); for a production build, `npm run preview` serves out/ on 3041 (`PORT=3041`). Preview has its own port so the production build's service worker never answers for the dev server (which also unregisters any it finds).

### Checks, once per round before merge
- npx tsc --noEmit -p . and npx vitest run
- npm run lint: outtrue's design-system rules (oxlint.config.mts; primitives in components/ds, listed in its INDEX.md)
- npm run build (out/ must be byte-identical when built twice from one commit)
- The four audits above, plus no horizontal overflow at 320
- CI runs the same on every PR (.github/workflows/checks.yml, job "checks"): tsc, lint, tests, build, then heights.cjs (390, 1280), fixedbottom.cjs and sw.cjs (offline, data) on out/ against the anonymized fixture (scripts/audits/fixture, from anonymize-har.cjs; never commit .audit/)
