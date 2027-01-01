// What engine.js finds around it on the iPhone: the few globals a browser would give it, its host (src/data/host.ts) and the
// season kernel (src/engine/kernelHost.ts), all over the functions in `native`, which are Swift's (Machine.swift). Those take
// and give only strings, numbers and typed arrays. What is waited for goes by number: Swift answers `replied`, `refused` or
// `fire` with the number it was given, and is told `done` or `failed` with the one it gave.
//
// Evaluated before engine.js; gives Swift a function that takes `native` and returns what Swift calls.
(native) => {
  let count = 0
  const requests = new Map()
  const timers = new Map()

  globalThis.fetch = (url, init) =>
    new Promise((resolve, reject) => {
      const id = ++count
      requests.set(id, { resolve, reject })
      native.fetch(id, String(url), JSON.stringify(init?.headers ?? {}))
    })
  const response = (status, headers, text) => ({
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    headers: { get: (name) => headers[String(name).toLowerCase()] ?? null },
    text: async () => text,
    json: async () => JSON.parse(text),
  })
  const answered = (id) => {
    const r = requests.get(id)
    requests.delete(id)
    return r
  }

  globalThis.setTimeout = (run, ms, ...args) => {
    const id = ++count
    timers.set(id, () => run(...args))
    native.wait(id, Math.max(0, Number(ms) || 0))
    return id
  }
  globalThis.clearTimeout = (id) => {
    if (timers.delete(id)) native.stopWaiting(id)
  }
  globalThis.performance = { now: () => native.now() }

  const store = (area) => ({
    get: (key) => native.get(area, key) ?? null,
    set: (key, value) => native.set(area, key, String(value)),
    remove: (key) => native.remove(area, key),
    keys: () => JSON.parse(native.keys(area)),
  })

  return {
    /** Once engine.js has run: its host and its kernel. */
    open: (site, areas, version) => {
      engine.setHost({
        site: site ?? null,
        version,
        hash: (text) => native.hash(text),
        digest: async (algorithm, text) => native.digest(algorithm, text),
        kept: store('kept'),
        session: { get: () => null, set: () => {}, remove: () => {}, keys: () => [] },
        files: areas && Object.fromEntries(JSON.parse(areas).map((area) => [area, store(area)])),
      })
      engine.setKernel({
        draw: (ints, nums) => native.draw(ints, nums),
        play: (bank, ints, nums, me) => native.play(bank, ints, nums, me),
        levers: (bank, ints, nums, me, sims) => native.levers(bank, ints, nums, me, sims),
        reach: (bank, ints, nums) => native.reach(bank, ints, nums),
        sim: (ints, nums) => native.sim(ints, nums),
        release: (bank) => native.release(bank),
      })
    },
    /** Calls one of engine's functions that answer later; `load` also says what it is on as it goes. */
    call: (id, name, ...args) => {
      if (name === 'load') args.push((message, step) => native.progress(id, String(step ?? '')))
      // Inside a promise, so what it throws at once is caught too.
      new Promise((resolve) => resolve(engine[name](...args))).then(
        (v) => native.done(id, v === undefined ? '' : v),
        (e) => native.failed(id, String(e?.message ?? e), String(e?.stack ?? ''), e?.said === true ? 'said' : ''),
      )
    },
    // A browser's text() drops a byte order mark, and JSON.parse refuses one.
    replied: (id, status, headers, text) => answered(id)?.resolve(response(status, JSON.parse(headers), text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)),
    refused: (id, message) => answered(id)?.reject(new TypeError(message)),
    fire: (id) => {
      const run = timers.get(id)
      timers.delete(id)
      run?.()
    },
  }
}
