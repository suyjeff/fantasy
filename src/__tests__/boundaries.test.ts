import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// The app's parts, and which may import which (see CLAUDE.md, "Layout"):
//   src/features/<name>  a page and what only it uses: its views, sheets, hooks and lib/. It imports src/shared,
//                        src/engine, src/data and its own files; another feature's files only as listed in SHARED_FROM.
//   src/shared, src/engine, src/data
//                        used by two or more features: the design system, the shell, the store, hooks and utilities;
//                        the model; the league's data. They import no feature and nothing of the app.
//   src/yours            what a user says of players and trades. Laid over the model where the page shows it, so
//                        src/shared and the features read it and src/engine and src/data never do: the model is ours
//                        alone to set.
//   src/App.tsx, src/main.tsx, src/app
//                        the app: wires the features together, and may import anything.
// Tests (__tests__) may import anything.
//
// A feature's file another feature may import, with the features that do and why. These are single files, not an
// index that re-exports a feature's parts: an index would tie each importer to every module behind it, folding the
// lazily loaded ones (TradeCard, PowerView, AsgmSettings) into the importer's chunk.
const SHARED_FROM: Record<string, { by: string[]; why: string }> = {
  'features/assistant/AsgmButtons.tsx': { by: ['matchups', 'me', 'players', 'playoffs', 'startsit', 'trades', 'waivers'], why: 'the Ask GM buttons a page or sheet carries' },
  'features/assistant/AsgmProvider.tsx': { by: ['palette', 'settings', 'startsit', 'trades'], why: 'what a page tells Assistant GM it shows, and opening it (useAsgm, useAsgmContext)' },
  'features/assistant/AsgmSettings.tsx': { by: ['settings'], why: "Settings' Assistant GM category is the assistant's own panel" },
  'features/assistant/lib/types.ts': { by: ['startsit'], why: 'the context type a take hands Assistant GM (AsgmContext)' },
  'features/assistant/lib/league.ts': { by: ['startsit'], why: "Start/Sit's GM take reads the league as the assistant does" },
  'features/assistant/lib/judge.ts': { by: ['startsit'], why: "Start/Sit's GM take is the assistant's own judgement of the call" },
  'features/assistant/lib/resolve.ts': { by: ['startsit'], why: "Start/Sit's GM take names players as the assistant does" },
  'features/startsit/lib/startSit.ts': { by: ['assistant'], why: "the range Assistant GM quotes for a player is Start/Sit's" },
  'features/trades/TradeDock.tsx': { by: ['assistant', 'palette', 'players'], why: "the trade builder's dock (useTradeDock): anything can start a trade" },
  'features/trades/TradeCard.tsx': { by: ['share'], why: "a shared trade draws the card's sides and leverage (useTradeSides, useLeverages)" },
  'features/trades/useTradeSearch.ts': { by: ['dashboard'], why: "the Dashboard's trade widget runs the Trades page's search" },
  'features/share/TradeShareButton.tsx': { by: ['trades'], why: 'the share button on a trade; the share sheet stays its own chunk' },
  'features/share/RevealShare.tsx': { by: ['power'], why: "the Power Rank's share button" },
  'features/share/shareKit.ts': { by: ['playoffs'], why: 'the round recap card saves through it' },
  'features/share/shareCards.ts': { by: ['playoffs'], why: "the round recap card draws with the share cards' canvas helpers" },
  'features/power/PowerView.tsx': { by: ['model'], why: 'the power components (COMPONENTS) Method shows the weights of' },
  'features/playoffs/PlayoffBanner.tsx': { by: ['dashboard'], why: "the Dashboard's playoff head" },
}

const SRC = resolve(__dirname, '..')
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return name === '__tests__' ? [] : files(p)
    return /\.(tsx?|mts)$/.test(name) ? [p] : []
  })

/** The code, without its comments (which name imports in prose). */
const code = (file: string) => readFileSync(file, 'utf8').replace(/(^|\s)\/\*[\s\S]*?\*\//g, '$1').replace(/^\s*\/\/.*$/gm, '')
const IMPORT = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g
const EXTS = ['', '.ts', '.tsx', '.mts', '/index.ts', '/index.tsx']
/** The file an import names, relative to src/ (null for a package or a file outside src/). */
const target = (from: string, spec: string): string | null => {
  const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(from), spec) : null
  if (!base) return null
  const hit = EXTS.map((e) => base + e).find((p) => existsSync(p) && statSync(p).isFile())
  if (!hit) throw new Error(`${relative(SRC, from)}: cannot resolve ${spec}`)
  const rel = relative(SRC, hit)
  return rel.startsWith('..') ? null : rel
}

/** feature:<name>, shared, engine, data, yours or app. */
const part = (rel: string) => {
  const m = /^features\/([^/]+)\//.exec(rel)
  if (m) return `feature:${m[1]}`
  const top = rel.split('/')[0]
  return ['shared', 'engine', 'data', 'yours'].includes(top) ? top : 'app'
}

const violations = () => {
  const out: string[] = []
  for (const file of files(SRC)) {
    const from = relative(SRC, file)
    const p = part(from)
    if (p === 'app') continue
    for (const m of code(file).matchAll(IMPORT)) {
      const to = target(file, m[1] ?? m[2] ?? m[3])
      if (!to) continue
      const q = part(to)
      if (q === p) continue
      if (q === 'yours' && (p === 'engine' || p === 'data')) out.push(`${from} reads the user's own ratings (${to})`)
      else if (q === 'app') out.push(`${from} imports the app (${to})`)
      else if (q.startsWith('feature:')) {
        const feature = p.startsWith('feature:') ? p.slice('feature:'.length) : null
        if (!feature || !SHARED_FROM[to]?.by.includes(feature)) out.push(`${from} imports ${to}`)
      }
    }
  }
  return out
}

describe('feature boundaries', () => {
  it('keeps each feature to its own files, shared, engine and data, but for the listed exceptions', () => {
    expect(violations()).toEqual([])
  })

  it("keeps users' ratings out of the model and the league's data", () => {
    const readers = files(SRC).filter((f) => [...code(f).matchAll(IMPORT)].some((m) => target(f, m[1] ?? m[2] ?? m[3])?.startsWith('yours/')))
    expect(readers.length).toBeGreaterThan(0)
    expect(readers.map((f) => part(relative(SRC, f))).filter((p) => p === 'engine' || p === 'data')).toEqual([])
  })

  it('lists only exceptions that are still used', () => {
    const used = new Set<string>()
    for (const file of files(join(SRC, 'features')))
      for (const m of code(file).matchAll(IMPORT)) {
        const to = target(file, m[1] ?? m[2] ?? m[3])
        const from = part(relative(SRC, file))
        if (to && SHARED_FROM[to] && part(to) !== from) used.add(`${to} ${from.slice('feature:'.length)}`)
      }
    const listed = Object.entries(SHARED_FROM).flatMap(([to, { by }]) => by.map((f) => `${to} ${f}`))
    expect(listed.filter((x) => !used.has(x))).toEqual([])
  })
})
