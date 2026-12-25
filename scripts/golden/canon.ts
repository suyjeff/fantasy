import { createHash } from 'node:crypto'

/** Any output as canonical JSON: keys sorted, maps, sets and typed arrays spelled out, functions dropped, numbers exact. */
export const canon = (v: unknown): string => {
  const walk = (x: unknown): unknown => {
    if (typeof x === 'function' || x === undefined) return undefined
    if (typeof x === 'number') return Number.isFinite(x) ? (Object.is(x, -0) ? 0 : x) : String(x)
    if (x === null || typeof x !== 'object') return x
    if (x instanceof Set) return { $set: [...x].map(String).sort() }
    if (x instanceof Map) return { $map: [...x].map(([k, y]) => [String(k), walk(y)]).sort((a, b) => ((a[0] as string) < (b[0] as string) ? -1 : 1)) }
    if (x instanceof Date) return x.toISOString()
    if (ArrayBuffer.isView(x)) return Array.from(x as unknown as ArrayLike<number>, walk)
    if (Array.isArray(x)) return x.map((y) => walk(y) ?? null)
    const o = x as Record<string, unknown>
    return Object.fromEntries(Object.keys(o).sort().map((k) => [k, walk(o[k])]))
  }
  return JSON.stringify(walk(v)) ?? 'null'
}
export const hash = (json: string) => createHash('sha256').update(json).digest('hex').slice(0, 16)
