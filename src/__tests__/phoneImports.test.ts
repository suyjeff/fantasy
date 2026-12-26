import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// The loader and the engine also run outside a page (the iPhone app's JavaScriptCore), so nothing they import at run
// time, however far down, may be React, the worker's client or the saved league. The phone's own entry
// opens on a saved league, which there is kept in the host's files (src/data/savedLeague.ts). Types cost nothing: `import type` and
// type-only specifiers are not followed.

const SRC = resolve(__dirname, '..')
const FORBIDDEN = /^react(-dom)?(\/|$)|^engine\/(engineClient|useEngine)\.ts$|^data\/(savedLeague|useLeagueData)\.ts$/

const code = (file: string) => readFileSync(file, 'utf8').replace(/(^|\s)\/\*[\s\S]*?\*\//g, '$1').replace(/^\s*\/\/.*$/gm, '')
/** 1: the names, 2: where from; 3: a dynamic import; 4: an import for its effects. */
const IMPORT = /^(?:import|export)\s+([\w$*\s{},]+?)\s*from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|^import\s+['"]([^'"]+)['"]/gm
const EXTS = ['', '.ts', '.tsx', '.mts', '/index.ts', '/index.tsx']

/** `type X`, `type { X }`, or braces holding nothing but `type X`. */
const typeOnly = (names: string) => {
  if (/^type\s+[\w${*]/.test(names)) return true
  const inner = /^\{([\s\S]*)\}$/.exec(names)
  return !!inner && inner[1].split(',').every((n) => !n.trim() || /^type\s/.test(n.trim()))
}

/** A file in src/ as its path there, a package as its name. */
const target = (from: string, spec: string) => {
  const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(from), spec) : null
  if (!base) return spec
  const hit = EXTS.map((e) => base + e).find((p) => existsSync(p) && statSync(p).isFile())
  if (!hit) throw new Error(`${relative(SRC, from)}: cannot resolve ${spec}`)
  return relative(SRC, hit)
}

/** Everything `entry` reaches at run time, each with the chain of imports that led there. */
const reached = (entry: string) => {
  const seen = new Map([[entry, entry]])
  for (const [rel, chain] of seen) {
    const file = join(SRC, rel)
    if (!/\.(tsx?|mts)$/.test(rel) || !existsSync(file)) continue
    for (const m of code(file).matchAll(IMPORT)) {
      if (m[1] && typeOnly(m[1])) continue
      const to = target(file, m[2] ?? m[3] ?? m[4])
      if (!seen.has(to)) seen.set(to, `${chain} > ${to}`)
    }
  }
  return seen
}
/** What an entry may reach all the same. */
const ALLOWED: Record<string, string[]> = { 'native/index.ts': ['data/savedLeague.ts'] }
const forbidden = (entry: string) => [...reached(entry)].filter(([to]) => FORBIDDEN.test(to) && !ALLOWED[entry]?.includes(to)).map(([, chain]) => chain)

// What the phone's screens call: the loader, the engine, and each screen's own reads.
const ENTRIES = [
  'native/index.ts',
  'data/loadLeague.ts',
  ...[
    'engine', 'availability', 'bracketBoard', 'compareRead', 'contextNotes', 'dealRead', 'elimination', 'finder', 'gameday', 'kickoff', 'leagueRead', 'liveSlate', 'matchupPreview', 'matchupRead', 'moves',
    'myTeam', 'playerList', 'playoffPicks', 'playoffRoad', 'playoffsNow', 'powerTable', 'reveal', 'sheets', 'startSit', 'tradeCompare', 'tradeDock', 'tradeLists', 'waiverRead', 'waiverTargets', 'weekNow',
  ].map((x) => `engine/${x}.ts`),
  ...['grades', 'reads', 'startSitRead', 'tradeRead'].map((x) => `yours/${x}.ts`),
]

describe('what the loader and the engine import', () => {
  it.each(ENTRIES)('%s reaches no React, worker client or saved league', (entry) => {
    expect(forbidden(entry)).toEqual([])
  })

  it('follows the imports it should', () => {
    expect([...reached('data/loadLeague.ts').keys()]).toEqual(expect.arrayContaining(['data/sleeper.ts', 'data/leagueMerge.ts', 'engine/forecast.ts']))
    expect([...reached('data/useLeagueData.ts').keys()]).toEqual(expect.arrayContaining(['react', 'engine/engineClient.ts', 'data/savedLeague.ts']))
  })
})
