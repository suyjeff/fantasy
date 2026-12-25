// When a page is done, instead of a fixed wait: `install` counts, from before the app's first script, everything the app
// has started and not finished, and `settle` waits for that count to reach zero and the page to stay still.
//
// Unfinished: model builds and asks in the engine's worker (src/engine/engine.worker.ts), requests, a view's code on its way,
// IndexedDB reads and writes, a page's loading outline (src/App.tsx, ViewLoading), an answer still being written
// (aria-busy), fonts; and idle callbacks and timers of up to TIMER_MS (an interval's first tick too).
// Still: no DOM change, and no message-port turn (the simulations' and React's own scheduling), for `quiet` ms.
//
// A page that keeps itself moving (a ticking clock) is measured after `max` ms, as a fixed wait would have. Work is
// waited for up to HARD_MS and then fails the audit: a slow machine never passes a half-drawn page.
const TIMER_MS = 1800
const HARD_MS = 30000

const install = (ctx) =>
  ctx.addInitScript((TIMER_MS) => {
    const s = { work: 0, idle: 0, timers: new Set(), last: performance.now() }
    window.__settle = s
    const touch = () => (s.last = performance.now())
    const done = (k) => () => { s[k]--; touch() }
    const once = (f) => { let ran = false; return () => { if (!ran) { ran = true; f() } } }

    const RealWorker = window.Worker
    window.Worker = class extends RealWorker {
      constructor(...a) {
        super(...a)
        this.runs = new Set()
        const clear = () => { s.work -= this.runs.size; this.runs.clear(); touch() }
        this.addEventListener('message', (e) => {
          if (/^(done|error|answer)$/.test(e.data?.type) && this.runs.delete(e.data.id)) { s.work--; touch() }
        })
        this.addEventListener('error', clear)
        this.clearRuns = clear
      }
      postMessage(m, ...rest) {
        if (/^(run|ask)$/.test(m?.type) && !this.runs.has(m.id)) { this.runs.add(m.id); s.work++ }
        // An ask nobody waits for any more is never answered.
        if (m?.type === 'drop' && this.runs.delete(m.id)) { s.work--; touch() }
        return super.postMessage(m, ...rest)
      }
      terminate() { this.clearRuns(); return super.terminate() }
    }

    const realFetch = window.fetch
    window.fetch = (...a) => {
      s.work++
      const p = realFetch(...a)
      p.then(done('work'), done('work'))
      return p
    }

    // Every split-off chunk is imported through this (src/shared/lib/chunkRetry.ts).
    let load = null
    Object.defineProperty(window, '__ffImport', {
      configurable: true,
      get: () => load && ((...a) => {
        s.work++
        const p = load(...a)
        p.then(done('work'), done('work'))
        return p
      }),
      set: (f) => (load = f),
    })

    const open = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (...a) {
      s.work++
      const r = open.apply(this, a)
      const end = once(done('work'))
      for (const e of ['success', 'error', 'blocked']) r.addEventListener(e, end)
      return r
    }
    const tx = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (...a) {
      const t = tx.apply(this, a)
      s.work++
      const end = once(done('work'))
      for (const e of ['complete', 'abort']) t.addEventListener(e, end)
      return t
    }

    const { requestIdleCallback: ric, cancelIdleCallback: cic, setTimeout: st, clearTimeout: ct } = window
    if (ric) {
      const live = new Set()
      window.requestIdleCallback = (f, o) => {
        const h = ric.call(window, (d) => { live.delete(h); s.idle--; touch(); f(d) }, o)
        live.add(h)
        s.idle++
        return h
      }
      window.cancelIdleCallback = (h) => { if (live.delete(h)) s.idle--; cic.call(window, h) }
    }
    window.setTimeout = (f, ms, ...a) => {
      if (typeof f !== 'function' || ms > TIMER_MS) return st.call(window, f, ms, ...a)
      const h = st.call(window, () => { s.timers.delete(h); touch(); f(...a) }, ms)
      s.timers.add(h)
      return h
    }
    window.clearTimeout = (h) => { s.timers.delete(h); ct.call(window, h) }

    const { setInterval: si, clearInterval: ci } = window
    window.setInterval = (f, ms, ...a) => {
      if (typeof f !== 'function' || ms > TIMER_MS) return si.call(window, f, ms, ...a)
      const h = si.call(window, () => { if (s.timers.delete(h)) touch(); f(...a) }, ms)
      s.timers.add(h)
      return h
    }
    window.clearInterval = (h) => { s.timers.delete(h); ci.call(window, h) }

    const post = MessagePort.prototype.postMessage
    MessagePort.prototype.postMessage = function (...a) { touch(); return post.apply(this, a) }
    new MutationObserver(touch).observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
  }, TIMER_MS)

/** Waits until the page is done and still; `max` is the most a page that never stops moving gets. */
const settle = (page, { max = 2000, quiet = 120 } = {}) =>
  page.evaluate(({ max, quiet, HARD_MS }) => new Promise((resolve, reject) => {
    const s = window.__settle
    const t0 = performance.now()
    s.last = Math.max(s.last, t0 - quiet + 50) // what was just done (a click, a scroll) gets a moment to show
    const look = () => {
      const t = performance.now()
      const working = s.work > 0 || document.fonts.status !== 'loaded' || !!document.querySelector('[aria-busy=true], main .ff-page-body > .ff-breathe')
      const moving = s.idle > 0 || s.timers.size > 0 || t - s.last < quiet
      if (!working && (!moving || t - t0 > max)) return resolve(Math.round(t - t0))
      if (t - t0 > HARD_MS) return reject(new Error(`${location.hash} is still loading after ${HARD_MS / 1000}s`))
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  }), { max, quiet, HARD_MS })

/**
 * Runs `tasks` over `jobs` workers at once (JOBS, by default one per core up to four). `worker()` makes a
 * worker, called with a task and its log, then with null to close up; the logs print in the tasks' own order.
 */
const pool = async (tasks, worker, jobs = Number(process.env.JOBS) || Math.min(4, require('os').cpus().length)) => {
  const logs = tasks.map(() => null)
  let next = 0
  let shown = 0
  const lane = async () => {
    const run = worker()
    for (let i; (i = next++) < tasks.length; ) {
      const lines = []
      await run(tasks[i], (line) => lines.push(line))
      logs[i] = lines
      for (; logs[shown]; shown++) for (const l of logs[shown]) console.log(l)
    }
    await run(null)
  }
  await Promise.all(Array.from({ length: Math.min(jobs, tasks.length) }, lane))
}

module.exports = { install, settle, pool }
