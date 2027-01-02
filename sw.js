// The app's service worker: the app opens at once, and offline, from what it cached, and a tab left open across a
// deploy can still load the code it was built with. Registered in production only (src/shared/lib/sw.ts).
//
//   Pages         network first; past NAV_TIMEOUT_MS (or offline, or a server error) the shell this version cached.
//   /assets/      cache first: the chunks, styles and fonts there are named by their contents, so a copy never goes
//                 stale. Each version has its own cache, and a version's cache outlives it by KEEP_DAYS, so an open tab
//                 built on it still finds its own chunks after a deploy has taken them off the server.
//   /_next/static the same, for the versions built with Next.js before the move to Vite (their code lived there): a
//                 tab still running one, once this worker has taken over from its own, finds its chunks in that
//                 version's cache, which tidy() drops on the usual terms. Nothing is fetched there any more, so the
//                 rule can go once those caches are gone (KEEP_DAYS after the first Vite version took over).
//   Anything on another origin (Sleeper, the grades worker, the assistant's providers), and the data snapshots
//   published with the site under /data/, is never touched here: the league's data has its own cache in IndexedDB
//   (src/data/idbCache).
//
// BUILD below is written by scripts/sw-manifest.mjs after `vite build`: this version's id (a digest of the page and
// every file of the app's code, which the page also carries, in its ff-version meta), the build it belongs to (the
// commit), the shell to cache at install (the page, its entry chunks, its stylesheet, its fonts) and the rest of its
// code, cached once the page is idle. Any change to the app's code changes it, and so changes this file, which is what
// tells a browser there is a new version; a rebuild that changes only /data/ does not.

const BUILD = {"version":"21a0e9206911","build":"a1a248e02ba3","shell":["/assets/chivo-mono-latin-400-normal-DZ3T-ph7.woff2","/assets/chivo-mono-latin-500-normal-yaIk6wkS.woff2","/assets/chivo-mono-latin-600-normal-RpBPN2_R.woff2","/assets/ibm-plex-mono-latin-400-normal-DMJ8VG8y.woff2","/assets/ibm-plex-mono-latin-500-normal-DSY6xOcd.woff2","/assets/ibm-plex-sans-latin-400-normal-CDDApCn2.woff2","/assets/ibm-plex-sans-latin-500-normal-6ng42L7E.woff2","/assets/ibm-plex-sans-latin-600-normal-CuJfVYMP.woff2","/assets/index-BaswbBSE.js","/assets/index-i3L_8LWf.css"],"warm":["/assets/AsgmChat-qyoOAG0-.js","/assets/AsgmPage-BjSFqZRy.js","/assets/AsgmSettings-BHqk3Rjj.js","/assets/CommandPalette-CfUBmpBI.js","/assets/InsightMark-JtjNYvN6.js","/assets/MeView-D3NEyQUS.js","/assets/ModelView-Cg1Kb2rO.js","/assets/Onboarding-cFVM14Y4.js","/assets/PlayerFilter-CurpYMpY.js","/assets/PlayersView-DmeXVkkZ.js","/assets/PlayoffsView-Dwi-HPYC.js","/assets/PowerReveal-CGbgCU9m.js","/assets/PowerView-DBvefN24.js","/assets/RosterTable-FQniU2_v.js","/assets/ScoutReport-Dq_Xq1px.js","/assets/Settings-biaizvbR.js","/assets/SharedTradeOpener-9gf-Uekv.js","/assets/SheetHost-BS5Nvc4L.js","/assets/SlateView-DegHkeWc.js","/assets/StartSitView-C78THM-e.js","/assets/TeamsView-DGJ7bOOx.js","/assets/ThemePicker-Bk5zIHru.js","/assets/Tour-DjSZjesJ.js","/assets/TourDiagrams-D6-W8cXT.js","/assets/TradeCard-BFGZL0H6.js","/assets/TradeDockOpen-BcPPR4-Y.js","/assets/TradeShare-D0nP_j6G.js","/assets/TradesView-DXvMm9Vu.js","/assets/WaiversView-l6wFFS7m.js","/assets/YourGain-CitNHXWc.js","/assets/charts-V7-XYscU.js","/assets/dist-CERzGjRc.js","/assets/engine.worker-BtwxeWBt.js","/assets/lib-BPzI3hP8.js","/assets/mock-CAr4noSv.js","/assets/powerTable-CVPVUr7Z.js","/assets/providers-CqJYFpC_.js","/assets/scaffold-DRhx7a8l.js","/assets/scout-C3DiAfEJ.js","/assets/shareKit-uxpjFyR8.js","/assets/startSit-BhT1RWRf.js","/assets/tradeShare-biHhV5MI.js","/assets/useOneGame-2ULNFCLv.js"]} // @build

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

/** Files named by their contents: this version's (/assets/) and those of the versions built with Next.js. */
const HASHED = /^\/(assets|_next\/static)\//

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
      if (!html.includes(`<meta name="ff-version" content="${BUILD.version}"`)) throw new Error('sw: page is from another version')
      await noteInstalled()
      await (await caches.open(SHELL)).put('/', page)
      await (await caches.open(STATIC)).addAll(BUILD.shell)
    })(),
  )
})

const readMeta = async (key) => {
  const res = await (await caches.open(META)).match(key)
  return res ? res.json() : {}
}
const writeMeta = async (key, value) => (await caches.open(META)).put(key, new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } }))
/** Replaced versions, by when they were replaced (ms). */
const readRetired = () => readMeta('/retired')
const writeRetired = (retired) => writeMeta('/retired', retired)
/** Versions by when they began to install (ms): which of two is the older. */
const noteInstalled = async () => {
  const installed = await readMeta('/installed')
  installed[BUILD.version] = Date.now()
  await writeMeta('/installed', installed)
}

/**
 * Drops the code of versions replaced more than KEEP_DAYS ago or past the KEEP_VERSIONS latest. `replace`: this
 * version has just taken over, so every version here that began to install before it (or before installs were noted)
 * is one it replaced: noted as of now, its page dropped. A newer version, installing or waiting to take over, is never
 * touched, and without `replace` only versions already noted are dropped.
 */
const tidy = async (replace) => {
  const names = (await caches.keys()).filter(isOurs)
  const retired = await readRetired()
  const installed = await readMeta('/installed')
  const now = Date.now()
  const mine = installed[BUILD.version] ?? now
  const older = (v) => v !== BUILD.version && !(installed[v] >= mine)
  if (replace) for (const v of new Set(names.map(versionOf))) if (older(v) && !retired[v]) retired[v] = now
  delete retired[BUILD.version]
  const order = Object.keys(retired).sort((a, b) => retired[b] - retired[a])
  const drop = new Set(order.filter((v, i) => i >= KEEP_VERSIONS || now - retired[v] > KEEP_DAYS * 864e5))
  const gone = (n) => drop.has(versionOf(n)) || (replace && n.startsWith('ff-shell-') && older(versionOf(n)))
  await Promise.all(names.filter(gone).map((n) => caches.delete(n)))
  for (const v of drop) {
    delete retired[v]
    delete installed[v]
  }
  await writeRetired(retired)
  await writeMeta('/installed', installed)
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
  if (HASHED.test(url.pathname)) return event.respondWith(cacheFirst(event))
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
  // The page's Reload: this waiting version takes over, and the page reloads onto it (src/shared/lib/sw.ts).
  if (msg.type === 'skip') self.skipWaiting()
  // Which version this worker serves, so a page already on it is not told to reload.
  else if (msg.type === 'version') event.ports[0]?.postMessage({ build: BUILD.build, version: BUILD.version })
  // The page is idle: cache the rest of the code and tidy replaced versions.
  else if (msg.type === 'idle') event.waitUntil(Promise.all([warm(), tidy(false)]).catch(() => {}))
})
