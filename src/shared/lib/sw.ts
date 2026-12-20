// The page's side of the service worker (public/sw.js): registers it in production, once the page has loaded and gone
// idle, and says when a new version is waiting. Nothing reloads by itself: the page offers a Reload (UpdateNote), and
// only that press lets the new version take over (skipWaiting), then reloads onto it.
//
// Never in development, and never on a page opened with ?asgm=mock (every test and audit opens it so): there any
// worker an earlier visit registered is removed, so development and tests always see the network; ?sw=1 keeps it on
// under ?asgm=mock for a test of the worker itself.

import { whenIdle } from './idle'

/** Checks for a new version at most this often while the page is open and in view. */
const CHECK_MS = 30 * 60 * 1000
/** A Reload whose worker never takes over reloads anyway after this long. */
const TAKEOVER_MS = 3000

const testing = () => {
  const q = new URLSearchParams(window.location.search)
  return q.get('asgm') === 'mock' && q.get('sw') !== '1'
}

/**
 * The version a worker serves (public/sw.js answers 'version'), or null if it does not say in time. The version is a
 * digest of the app's code (scripts/sw-manifest.mjs), so it moves with any change to it, the build id or not.
 */
const versionOf = (w: ServiceWorker) =>
  new Promise<string | null>((resolve) => {
    const ch = new MessageChannel()
    const t = setTimeout(() => resolve(null), 1500)
    ch.port1.onmessage = (e: MessageEvent<{ version?: string }>) => {
      clearTimeout(t)
      resolve(e.data?.version ?? null)
    }
    w.postMessage({ type: 'version' }, [ch.port2])
  })

/**
 * Registers the worker and calls `onUpdate` with a reload once a version other than this page's is ready: one waiting
 * to take over, or one another tab has already moved to. Returns a cleanup.
 */
export const startServiceWorker = (onUpdate: (reload: () => void) => void): (() => void) => {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return () => {}
  const sw = navigator.serviceWorker
  // Development, or a test: no worker, and none left from before (a production build served on this origin earlier
  // would otherwise keep answering for the page).
  if (!import.meta.env.PROD || testing()) {
    void sw.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister()), () => {})
    return () => {}
  }
  // This page's version, written into it with the worker's file list.
  const page = document.querySelector<HTMLMetaElement>('meta[name="ff-version"]')?.content ?? null
  let stopped = false
  let asked = false
  let reg: ServiceWorkerRegistration | null = null

  const reloadNow = () => window.location.reload()
  /** The Reload: the waiting version takes over and the page reloads on controllerchange (or after TAKEOVER_MS). */
  const apply = () => {
    const waiting = reg?.waiting
    if (!waiting) return reloadNow()
    asked = true
    waiting.postMessage({ type: 'skip' })
    setTimeout(reloadNow, TAKEOVER_MS)
  }
  /** Offer the Reload if `w` serves another version than this page. One that does not say is let be: the next check asks again. */
  const consider = async (w: ServiceWorker | null | undefined, reload: () => void) => {
    if (!w || stopped || !page) return
    const v = await versionOf(w)
    if (!stopped && v !== null && v !== page) onUpdate(reload)
  }
  const watch = (r: ServiceWorkerRegistration) => {
    // Only an update: the first install on a visit has nothing to replace.
    const follow = (w: ServiceWorker | null) =>
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && sw.controller) void consider(w, apply)
      })
    if (r.waiting && sw.controller) void consider(r.waiting, apply)
    // One already installing when registration resolved (its updatefound has been and gone).
    follow(r.installing)
    r.addEventListener('updatefound', () => follow(r.installing))
  }
  const onController = () => {
    if (asked) return reloadNow()
    // Another tab took the new version: this page runs the old code (its chunks stay cached), until it reloads.
    void consider(sw.controller, reloadNow)
  }
  let last = Date.now()
  let timer: ReturnType<typeof setInterval> | undefined
  const check = () => {
    if (document.visibilityState !== 'visible' || Date.now() - last < CHECK_MS) return
    last = Date.now()
    void reg?.update().catch(() => {})
  }

  const cancelIdle = { current: () => {} }
  const register = () => {
    cancelIdle.current = whenIdle(async () => {
      try {
        reg = await sw.register('/sw.js', { scope: '/' })
        if (stopped) return
        watch(reg)
        sw.addEventListener('controllerchange', onController)
        document.addEventListener('visibilitychange', check)
        timer = setInterval(check, CHECK_MS)
        // Once idle: the rest of this version's code into the cache, unless the connection asks to save data.
        const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
        if (!saveData) {
          const ready = await sw.ready
          ready.active?.postMessage({ type: 'idle' })
        }
      } catch {
        // No worker (a private window, a blocked script): the page works as it did without one.
      }
    }, 5000)
  }
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })

  return () => {
    stopped = true
    cancelIdle.current()
    window.removeEventListener('load', register)
    sw.removeEventListener('controllerchange', onController)
    document.removeEventListener('visibilitychange', check)
    clearInterval(timer)
  }
}
