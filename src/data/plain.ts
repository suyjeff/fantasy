// A league or a model build as text and back, for a host that keeps files (./host): JSON, and beside it what JSON would lose.
// An object found in two places is written once, and is one object again when read; a Set of plain values comes back as one;
// a minus zero keeps its sign. Anything else JSON can't spell out throws, so what is kept is never less than what was given.

type Key = string | number
type Path = Key[]
type Text = { v: unknown; /** Where an object found again goes, and where it was first. */ links: [Path, Path][]; sets: Path[]; minus: Path[] }

/** Where an object was first found: under `key` in `up`, which the whole value has none of. */
type Place = { up: Place | null; key: Key }
const pathOf = (place: Place): Path => {
  const out: Path = []
  for (let p: Place = place; p.up; p = p.up) out.push(p.key)
  return out.reverse()
}

/** Values looked at between two pauses: about a millisecond without a JIT. */
const STEP = 1000

/** `value` as text, in steps short enough to share a thread. */
export function* plainSteps(value: object): Generator<void, string> {
  const text: Text = { v: null, links: [], sets: [], minus: [] }
  const found = new Map<object, Place>()
  const root = { v: null as unknown }
  const todo: { from: object; to: Record<Key, unknown>; at: Place }[] = []
  /** Copies one value to `to[key]`; an object's own are copied when its turn comes. */
  const put = (v: unknown, to: Record<Key, unknown>, key: Key, up: Place | null) => {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) throw new Error(`plain: ${v}`)
      if (Object.is(v, -0)) text.minus.push(pathOf({ up, key }))
      to[key] = v
      return
    }
    if (v === null || v === undefined || typeof v === 'string' || typeof v === 'boolean') {
      if (v === undefined && Array.isArray(to)) throw new Error('plain: a hole in a list')
      to[key] = v
      return
    }
    if (typeof v !== 'object') throw new Error(`plain: a ${typeof v}`)
    const at: Place = { up, key }
    const first = found.get(v)
    if (first) {
      text.links.push([pathOf(at), pathOf(first)])
      to[key] = null
      return
    }
    found.set(v, at)
    if (v instanceof Set) {
      const items = [...(v as Set<unknown>)]
      if (items.some((x) => typeof x !== 'string' && !Number.isFinite(x))) throw new Error('plain: a Set of more than names')
      text.sets.push(pathOf(at))
      to[key] = items
      return
    }
    const proto = Object.getPrototypeOf(v) as { constructor?: { name?: string } } | null
    // By name, not identity: a test's objects can come from another realm.
    if (!Array.isArray(v) && proto && proto.constructor?.name !== 'Object') throw new Error(`plain: a ${proto.constructor?.name}`)
    const copy = (Array.isArray(v) ? new Array(v.length).fill(null) : {}) as Record<Key, unknown>
    to[key] = copy
    todo.push({ from: v, to: copy, at })
  }
  put(value, root, 'v', null)
  let n = 0
  for (let next = todo.pop(); next; next = todo.pop()) {
    const { from, to, at } = next
    if (Array.isArray(from)) {
      for (let i = 0; i < from.length; i++) put(from[i], to, i, at)
      n += from.length
    } else {
      const keys = Object.keys(from)
      for (const k of keys) put((from as Record<string, unknown>)[k], to, k, at)
      n += keys.length
    }
    if (n >= STEP) {
      n = 0
      yield
    }
  }
  text.v = root.v
  return JSON.stringify(text)
}

/** `value` as text, at once. */
export const plain = (value: object): string => {
  const steps = plainSteps(value)
  for (;;) {
    const r = steps.next()
    if (r.done) return r.value
  }
}

const TURN_MS = 6
/** `value` as text, letting whatever else waits for the thread have a turn every few milliseconds. */
export const plainSoon = async (value: object): Promise<string> => {
  const steps = plainSteps(value)
  let until = performance.now() + TURN_MS
  for (;;) {
    const r = steps.next()
    if (r.done) return r.value
    if (performance.now() < until) continue
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    until = performance.now() + TURN_MS
  }
}

/** What `plain` was given. Throws on text that isn't its. */
export const unplain = (text: string): unknown => {
  const { v, links, sets, minus } = JSON.parse(text) as Text
  const root = { v }
  const at = (path: Path) => path.reduce<unknown>((x, k) => (x as Record<Key, unknown>)[k], root.v)
  const set = (path: Path, value: unknown) => {
    ;(at(path.slice(0, -1)) as Record<Key, unknown>)[path[path.length - 1]] = value
  }
  for (const path of minus) set(path, -0)
  for (const path of sets) set(path, new Set(at(path) as Key[]))
  for (const [to, from] of links) set(to, at(from))
  return root.v
}
