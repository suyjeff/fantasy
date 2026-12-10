# Fantasy

Next.js (static export) + Tailwind. `npm run dev`, `npm test`, `npx tsc --noEmit`. Pushes to `main` deploy to ff.sujeff.com.

## UI work

Any change to what the app looks like or how it moves goes through the design skills in `.claude/skills/`:

- `better-interface` (with `better-layout`, `better-ui`, `better-writing`, `better-typography`, `better-colors`, `better-accessibility`, `better-motion`): the default pass for building or reviewing UI. `interface-review` for a diff, `viewport-audit` for every width, `break` for worst-case data.
- `make-interfaces-feel-better`: an extra polish pass.
- `emil-design-eng`: component and motion decisions. `animate`, `choreograph`, `review-animations`, `remove-animations` and `animation-performance` for motion specifically.
- `break-ui` for worst-case data, `mobile-native` for phone feel, `gestures` for sheets and drags.

The house style wins where a skill disagrees with it: dense, technical, square corners (except phone quick-look sheets, which fit the device via `SwipeSheet fit="device"` and `components/deviceFit.tsx`; full-screen phone panels such as Settings, Assistant GM, the trade builder and the power reveal stay `fit="square"`), 1px hairlines, IBM Plex Sans with mono labels, `ff-` colour tokens (`styles/fantasy.css`, `lib/themes.ts`), one accent, little motion and all of it under `motion-safe`. Icons live in `components/icons.tsx`; chevrons are always `ChevronIcon`, never text glyphs. Breadcrumb separators inside text labels (command palette: `Settings › Appearance`) stay as the "›" character.

Check UI changes in a browser at 320, 390, 768 and 1280px, in a light and a dark theme, before calling them done.
