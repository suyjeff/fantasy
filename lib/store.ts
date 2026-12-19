import { useRef, useSyncExternalStore } from 'react'

// A small external store: one state object, replaced (never mutated) on each change, and a hook that reads a slice of
// it. A component re-renders only when its slice changes (by `Object.is`, or the equality it passes, such as
// `shallow` for a picked object), not whenever anything in the store does, which a React context cannot do.

export type Store<S> = {
  get: () => S
  /** Merge a patch (or what a function of the state returns) in; nothing is announced unless a field changes. */
  set: (patch: Partial<S> | ((s: S) => Partial<S>)) => void
  subscribe: (listener: () => void) => () => void
}

export const createStore = <S extends object>(initial: S): Store<S> => {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    set: (patch) => {
      const p = typeof patch === 'function' ? patch(state) : patch
      let changed = false
      for (const k in p) if (!Object.is(p[k], state[k])) changed = true
      if (!changed) return
      state = { ...state, ...p }
      listeners.forEach((l) => l())
    },
    subscribe: (l) => {
      listeners.add(l)
      return () => {
        listeners.delete(l)
      }
    },
  }
}

/** Equal when both are the same, or objects with the same keys holding the same values. */
export const shallow = <T>(a: T, b: T): boolean => {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const ka = Object.keys(a)
  if (ka.length !== Object.keys(b).length) return false
  return ka.every((k) => Object.hasOwn(b, k) && Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

/**
 * A slice of the store, re-rendering when it changes. The selector may be written inline: a new one is run against
 * the state, and its result kept as the same object while `equal` says nothing changed.
 */
export const useStore = <S, T>(store: Store<S>, select: (s: S) => T, equal: (a: T, b: T) => boolean = Object.is): T => {
  const memo = useRef<{ s: S; select: (s: S) => T; t: T } | null>(null)
  const get = () => {
    const s = store.get()
    const m = memo.current
    if (m && m.s === s && m.select === select) return m.t
    const t = select(s)
    memo.current = { s, select, t: m && equal(m.t, t) ? m.t : t }
    return memo.current.t
  }
  return useSyncExternalStore(store.subscribe, get, get)
}
