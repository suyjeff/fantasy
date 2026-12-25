# CeeEmCee

A fantasy football terminal for Sleeper and ESPN leagues: power rankings, playoff odds, trades, waivers and the live
slate, served at https://ff.sujeff.com. Moved out of [jeffsite](https://github.com/suyjeff/jeffsite) with its history.

- `index.html`, `src/`, `styles/`: the app (Vite, React 19, Tailwind 4), built to `out/` as a static site
  (`vite.config.mts`). Tailwind's theme is in `styles/globals.css`; the app's own CSS in `styles/fantasy.css`. In `src/`:
  - `features/<name>/`: one page each (dashboard, matchups, playoffs, trades, waivers, players, teams, me, startsit,
    model, power, assistant, settings, onboarding, share, palette), with its views, sheets, hooks and `lib/`.
  - `shared/`: what two or more features use: `ds/` (the design system's primitives), `shell/`, `store/` (the page's
    state), `ui/`, `hooks/` and `lib/`.
  - `engine/`: the model, its forecast and simulations, and the trade, waiver and lineup logic.
  - `data/`: the league's data: Sleeper and ESPN, the snapshots and the caches.
  - `yours/`: a user's own ratings (player reads, trade grades), kept out of the model.
  - `App.tsx`, `main.tsx` and `app/`: the page, wiring the features together.
- `public/sw.js`: the service worker; `scripts/sw-manifest.mjs` writes its file list after the build.
- `workers/grades/`: the Cloudflare Worker behind collected trade grades and Power Rank link previews (see its README).
- `tests/accuracy/`: a weekly check of scoring against Sleeper's live API.

```bash
npm install
npm run dev      # http://localhost:3040
npm test
npm run build    # out/
npm run preview  # out/ on http://localhost:3041
```

Pushes to `main` deploy to GitHub Pages and Cloudflare Pages (`.github/workflows/deploy.yml`, `scripts/cf-pages.sh`);
ff.sujeff.com's CNAME picks which one serves the site. A pull request from this repo gets a preview at
`pr-N.ff-sujeff.pages.dev`. The worker deploys on its own when `workers/grades/` changes.
