// After `next build`: writes this build's file list into out/sw.js (public/sw.js's BUILD line), so the service worker
// knows what to cache and every deploy changes its bytes, which is how a browser learns there is a new version.
//
//   shell  what the first screen needs, cached at install: the entry chunks and stylesheet the page links, and the
//          Latin faces of every font (the page itself is cached by the worker, checked against `build`)
//   warm   the rest of the app's code (views, sheets, the engine's worker), cached once the page is idle
//   build  Next's build id, which the page carries too: a page already on this build is never told to reload
//   version  a digest of every listed file and the page, naming this version's caches
//
// Only the app counts: the page and /_next/static. The data snapshots published under /data/ are left out, so a
// rebuild that changes only them (the same commit, so the same build id: next.config.mjs) is the same version.
//
// Run by `npm run build`. Usage: node scripts/sw-manifest.mjs [out dir]
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const OUT = process.argv[2] || 'out'
const html = readFileSync(join(OUT, 'index.html'), 'utf8')
const build = html.match(/"buildId":"([^"]+)"/)?.[1]
if (!build) throw new Error(`sw-manifest: no buildId in ${OUT}/index.html`)

const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]))
const url = (file) => '/' + relative(OUT, file).split(sep).join('/')
const files = walk(join(OUT, '_next', 'static')).map(url)

// What the page links: its scripts (not the legacy browsers' polyfills, which nothing with a service worker loads) and
// its stylesheets.
const linked = [...html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="(\/_next\/static\/[^"]+)"[^>]*>/g)]
  .filter(([tag]) => !/\bnoModule\b/i.test(tag))
  .map(([, u]) => u)
const fonts = files.filter((u) => /\/media\/[a-z0-9-]+-latin-\d+-normal\.[0-9a-f]+\.woff2$/.test(u))
const shell = [...new Set([...linked, ...fonts])].sort()
const missing = shell.filter((u) => !files.includes(u))
if (missing.length) throw new Error(`sw-manifest: linked but not built: ${missing.join(', ')}`)
const warm = files.filter((u) => /\.(js|css)$/.test(u) && !shell.includes(u) && !/\/polyfills-/.test(u)).sort()

const hash = createHash('sha256').update(html)
for (const u of [...shell, ...warm]) hash.update(u).update(readFileSync(join(OUT, u)))
const version = hash.digest('hex').slice(0, 12)

const swPath = join(OUT, 'sw.js')
const sw = readFileSync(swPath, 'utf8')
const line = /^const BUILD = .*\/\/ @build$/m
if (!line.test(sw)) throw new Error('sw-manifest: no BUILD line in sw.js')
writeFileSync(swPath, sw.replace(line, () => `const BUILD = ${JSON.stringify({ version, build, shell, warm })} // @build`))
console.log(`sw-manifest: version ${version}, build ${build}, ${shell.length} shell + ${warm.length} warm files`)
