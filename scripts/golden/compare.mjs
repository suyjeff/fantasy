// What moved between the baseline and the last run, by output: node scripts/golden/compare.mjs [base] [out]
// Each changed output is named by its path with ids and indexes as *, how many of its values changed, and the largest
// change in a number ("shape" when a list or a key came or went, "text" for a word).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

const here = fileURLToPath(new URL('.', import.meta.url))
export const read = (dir, name) => JSON.parse(gunzipSync(readFileSync(join(dir, `${name}.json.gz`))).toString())
const id = (k) => (/^(\d+|[A-Z]{2,3})$/.test(k) ? '*' : k)

/** Every changed leaf, grouped by path pattern: { path: { n, max, kind } }. */
export const diff = (a, b, path = '', out = {}) => {
  if (a === b) return out
  const note = (kind, d = 0) => {
    const o = (out[path] ??= { n: 0, max: 0, kinds: new Set() })
    o.n++
    o.max = Math.max(o.max, d)
    o.kinds.add(kind)
    return out
  }
  if (typeof a === 'number' && typeof b === 'number') return note('number', Math.abs(a - b))
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return note(typeof a === typeof b ? 'text' : 'shape')
  if (Array.isArray(a) !== Array.isArray(b)) return note('shape')
  if (Array.isArray(a) && a.length !== b.length) note('shape')
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const at = path ? `${path}.${id(k)}` : k
    if (!(k in a) || !(k in b)) {
      if (Array.isArray(a)) continue
      const o = (out[at] ??= { n: 0, max: 0, kinds: new Set() })
      o.n++
      o.kinds.add('shape')
    } else diff(a[k], b[k], at, out)
  }
  return out
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [base = join(here, 'base'), out = join(here, 'out')] = process.argv.slice(2)
  let moved = 0
  for (const f of readdirSync(base).filter((x) => x.endsWith('.json.gz'))) {
    const name = f.replace('.json.gz', '')
    if (!existsSync(join(out, f))) continue
    const d = diff(read(base, name), read(out, name))
    const rows = Object.entries(d)
    if (!rows.length) {
      console.log(`${name}: identical`)
      continue
    }
    moved++
    console.log(`${name}: ${rows.length} outputs moved`)
    for (const [p, o] of rows.sort((x, y) => y[1].max - x[1].max)) console.log(`  ${p}  ×${o.n}  ${[...o.kinds].join('+')}${o.max ? `  max ${+o.max.toPrecision(3)}` : ''}`)
  }
  process.exitCode = moved ? 1 : 0
}
