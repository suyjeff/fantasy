import React, { useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import { cx } from '@/shared/ds'

// A split-off piece of the app: its own chunk, loaded with dynamic() below, and what it shows when its code does not
// come. A dropped connection gets one more try (retryOnce); a chunk that is gone for good (a tab left open across a
// deploy, whose hashed files have been replaced) cannot load at all, so the fallback says so and offers the one thing
// that helps: loading the page again.

/** A chunk's loader. It keeps what it loaded, so a piece whose code is already in (preloaded in idle time) draws at
 *  once, with no frame of its fallback. */
export type Loader<T> = (() => Promise<T>) & { loaded?: T }

/** A chunk's loader that tries once more, a moment later, before it gives up. In the build the second try fetches the
 *  chunk anew, not the failure the browser remembers for its address (src/shared/lib/chunkRetry). */
export const retryOnce = <T,>(load: () => Promise<T>): Loader<T> => {
  const fn: Loader<T> = () =>
    load()
      .catch(() => new Promise<void>((r) => setTimeout(r, 600)).then(load))
      .then((m) => (fn.loaded = m))
  return fn
}

/** What a loader may bring: a module whose default export is the component, or the component itself. */
type Loaded<P> = { default: ComponentType<P> } | ComponentType<P>
type Loading = (state: { error: Error | null }) => ReactNode

/**
 * A component whose code is `load`'s chunk, fetched the first time it renders (or before, by calling `load` to preload
 * it). Until the code is in it draws `loading` with no error; if the load fails (after retryOnce's second try), `loading`
 * with the error, for good: a chunk that failed twice will not come by itself.
 */
export const dynamic = <P extends object>(load: Loader<Loaded<P>>, { loading }: { loading: Loading }): ComponentType<P> => {
  const pick = (m: Loaded<P>): ComponentType<P> => (typeof m === 'object' && 'default' in m ? m.default : m)
  let state: { C: ComponentType<P> | null; error: Error | null } = { C: null, error: null }
  let started = false
  const subs = new Set<() => void>()
  const set = (next: typeof state) => {
    state = next
    subs.forEach((f) => f())
  }
  const snapshot = () => {
    if (!state.C && load.loaded) state = { C: pick(load.loaded), error: null }
    return state
  }
  const subscribe = (f: () => void) => {
    subs.add(f)
    return () => void subs.delete(f)
  }
  const start = () => {
    if (started) return
    started = true
    load().then(
      (m) => set({ C: pick(m), error: null }),
      (e: unknown) => set({ C: null, error: e instanceof Error ? e : new Error(String(e)) }),
    )
  }
  const Dynamic = (props: P) => {
    const s = useSyncExternalStore(subscribe, snapshot, snapshot)
    if (s.C) return React.createElement(s.C, props)
    if (!s.error) start()
    return <>{loading({ error: s.error })}</>
  }
  return Dynamic
}

/** "Couldn't load. Reload": in the page's flow where the piece sits in it (a page), else over the page's foot. */
export const LoadFailed = ({ inline = false }: { inline?: boolean }) => (
  <div
    role="alert"
    className={cx(
      'flex items-center justify-center',
      inline ? 'py-6' : 'pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+16px)] z-70 px-4',
    )}
  >
    <div className="pointer-events-auto flex h-11 items-center gap-3 border border-ff-line2 bg-ff-panel ps-3 text-12.5 text-ff-text2 shadow-[0_10px_30px_-6px_rgba(0,0,0,0.35)]">
      <span>Couldn&apos;t load.</span>
      <button type="button" onClick={() => window.location.reload()} className="transition-colors h-full border-s border-ff-line px-3 font-medium text-ff-accent hover:bg-ff-raised">
        Reload
      </button>
    </div>
  </div>
)

/**
 * A dynamic() `loading` that shows `pending` while the code loads (nothing, by default: most pieces open over the
 * page) and LoadFailed once it has failed for good.
 */
export const fallback =
  (pending: () => ReactNode = () => null, opts: { inline?: boolean } = {}) =>
  // eslint-disable-next-line react/display-name
  ({ error }: { error?: Error | null }) =>
    error ? <LoadFailed inline={opts.inline} /> : <>{pending()}</>
