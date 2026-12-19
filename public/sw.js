// The app's service worker: the app opens at once, and offline, from what it cached, and a tab left open across a
// deploy can still load the code it was built with. Registered in production only (lib/sw.ts).
//
//   Pages         network first; past NAV_TIMEOUT_MS (or offline, or a server error) the shell this version cached.
//   /_next/static cache first: every file there is named by its contents, so a copy never goes stale. Each version
//                 has its own cache, and a version's cache outlives it by KEEP_DAYS, so an open tab built on it still
//                 finds its own chunks after a deploy has taken them off the server.
//   Anything on another origin (Sleeper, the grades worker, the assistant's providers), and the data snapshots
//   published with the site under /data/, is never touched here: the league's data has its own cache in IndexedDB
//   (lib/idbCache).
//
// BUILD below is written by scripts/sw-manifest.mjs after `next build`: this version's id, the Next build it belongs
// to, the shell to cache at install (the page, its entry chunks, its stylesheet, its fonts) and the rest of its code,
// cached once the page is idle. Every deploy changes it, and so changes this file, which is what tells a browser there
// is a new version.

const BUILD = { version: 'dev', build: 'dev', shell: [], warm: [] } // @build

const SHELL = `ff-shell-${BUILD.version}`
const STATIC = `ff-static-${BUILD.version}`
const META = 'ff-sw-meta'
const NAV_TIMEOUT_MS = 2500
/** How long a replaced version's code is kept for tabs still running it, and how many replaced versions at most. */
const KEEP_DAYS = 7
const KEEP_VERSIONS = 3
/** Entries a version's static cache holds at most (a version has under a hundred files; this bounds strays). */
const MAX_ENTRIES = 400
const PAGES = new Set(['/', '/index.html'])

const isOurs = (name) => name.startsWith('ff-shell-') || name.startsWith('ff-static-')
const versionOf = (name) => name.replace(/^ff-(shell|static)-/, '')

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // A file the build never wrote its list into would never change, so never update: it does not install.
      if (BUILD.version === 'dev') throw new Error('sw: no build manifest (scripts/sw-manifest.mjs)')
      // The page itself past the HTTP cache (GitHub Pages lets it be ten minutes old), and checked to be this version's:
      // a deploy landing between this file and the page would pair the wrong two, so the install fails and is retried.
      const page = await fetch('/', { cache: 'no-cache' })
      if (!page.ok) throw new Error(`sw: page ${page.status}`)
      const html = await page.clone().text()
      if (!html.includes(`"buildId":"${BUILD.build}"`)) throw new Error('sw: page is from another build')
      await (await caches.open(SHELL)).put('/', page)
      await (await caches.open(STATIC)).addAll(BUILD.shell)
    })(),
  )
})

/** Replaced versions, by when they were replaced (ms), kept in META. */
const readRetired = async () => {
  const res = await (await caches.open(META)).match('/retired')
  return res ? res.json() : {}
}
const writeRetired = async (retired) => (await caches.open(META)).put('/retired', new Response(JSON.stringify(retired), { headers: { 'content-type': 'application/json' } }))

/**
 * Drops the code of versions replaced more than KEEP_DAYS ago or past the KEEP_VERSIONS latest. `replace`: this
 * version has just taken over, so every other version here is one it replaced (noted as of now) and their pages go.
 * Otherwise only versions already noted are dropped, so a newer version still waiting to take over keeps its caches.
 */
const tidy = async (replace) => {
  const names = (await caches.keys()).filter(isOurs)
  const retired = await readRetired()
  const now = Date.now()
  if (replace) for (const v of new Set(names.map(versionOf))) if (v !== BUILD.version && !retired[v]) retired[v] = now
  delete retired[BUILD.version]
  const order = Object.keys(retired).sort((a, b) => retired[b] - retired[a])
  const drop = new Set(order.filter((v, i) => i >= KEEP_VERSIONS || now - retired[v] > KEEP_DAYS * 864e5))
  const gone = (n) => drop.has(versionOf(n)) || (replace && n.startsWith('ff-shell-') && versionOf(n) !== BUILD.version)
  await Promise.all(names.filter(gone).map((n) => caches.delete(n)))
  for (const v of drop) delete retired[v]
  await writeRetired(retired)
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await tidy(true)
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => {})
      // A first visit's page starts using this worker at once, so its later chunks are cached as they load.
      await self.clients.claim()
    })(),
  )
})

/** Keeps a version's static cache to MAX_ENTRIES, oldest out first. */
const trim = async (cache) => {
  const keys = await cache.keys()
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES)).map((k) => cache.delete(k)))
}

const cacheFirst = async (event) => {
  const req = event.request
  // Any version's cache: a tab built on a replaced version finds its chunks in that version's.
  const hit = await caches.match(req, { ignoreVary: true })
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok && res.type === 'basic') {
    const copy = res.clone()
    event.waitUntil(
      caches.open(STATIC).then(async (c) => {
        await c.put(req, copy)
        await trim(c)
      }),
    )
  }
  return res
}

const navigate = async (event, url) => {
  const net = Promise.resolve(event.preloadResponse)
    .catch(() => undefined)
    .then((r) => r || fetch(event.request))
  if (!PAGES.has(url.pathname)) return net
  const late = new Promise((r) => setTimeout(r, NAV_TIMEOUT_MS, null))
  const res = await Promise.race([net.then((r) => (r.status >= 500 ? null : r), () => null), late])
  if (res) return res
  const shell = await caches.match('/', { cacheName: SHELL })
  if (!shell) return net
  // Let the network answer finish in the background rather than cut it off.
  event.waitUntil(net.catch(() => {}))
  return shell
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  // Another origin's request goes out as if there were no worker here.
  if (url.origin !== self.location.origin) return
  if (req.mode === 'navigate') return event.respondWith(navigate(event, url))
  if (url.pathname.startsWith('/_next/static/')) return event.respondWith(cacheFirst(event))
})

/** The rest of this version's code, a few files at a time, so a tab on it can still load any of it after a deploy. */
const warm = async () => {
  const cache = await caches.open(STATIC)
  const todo = []
  for (const u of [...BUILD.shell, ...BUILD.warm]) if (!(await cache.match(u, { ignoreVary: true }))) todo.push(u)
  const next = async () => {
    for (let u = todo.shift(); u; u = todo.shift()) await cache.add(u).catch(() => {})
  }
  await Promise.all([next(), next()])
}

self.addEventListener('message', (event) => {
  const msg = event.data || {}
  // The page's Reload: this waiting version takes over, and the page reloads onto it (lib/sw.ts).
  if (msg.type === 'skip') self.skipWaiting()
  // Which build this version serves, so a page already on it is not told to reload.
  else if (msg.type === 'build') event.ports[0]?.postMessage({ build: BUILD.build, version: BUILD.version })
  // The page is idle: cache the rest of the code and tidy replaced versions.
  else if (msg.type === 'idle') event.waitUntil(Promise.all([warm(), tidy(false)]).catch(() => {}))
})
