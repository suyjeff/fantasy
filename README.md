# Fantasy

A fantasy football terminal for Sleeper and ESPN leagues: power rankings, playoff odds, trades, waivers and the live
slate, served at https://ff.sujeff.com. Moved out of [jeffsite](https://github.com/suyjeff/jeffsite) with its history.

- `index.html`, `src/`, `components/`, `lib/`, `styles/`: the app (Vite, React 19, Tailwind 4), built to `out/` as a
  static site (`vite.config.mts`). Tailwind's theme is in `styles/globals.css`; the app's own CSS in `styles/fantasy.css`.
- `public/sw.js`: the service worker; `scripts/sw-manifest.mjs` writes its file list after the build.
- `workers/grades/`: the Cloudflare Worker behind shared grades and Power Rank link previews (see its README).
- `tests/accuracy/`: a weekly check of scoring against Sleeper's live API.

```bash
npm install
npm run dev      # http://localhost:3040
npm test
npm run build    # out/
npm run preview  # out/ on http://localhost:3041
```

Pushes to `main` deploy to GitHub Pages (`.github/workflows/deploy.yml`); the worker deploys on its own when
`workers/grades/` changes.
