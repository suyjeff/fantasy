// After `next build`: writes this build's file list into out/sw.js (public/sw.js's BUILD line), so the service worker
// knows what to cache and any change to the app changes its bytes, which is how a browser learns there is a new
// version; and writes the version into the pages, as <meta name="ff-version">, so a page knows which it is.
//
//   shell    what the first screen needs, cached at install: the entry chunks and stylesheet the page links, and the
//            Latin faces of every font (the page itself is cached by the worker, checked against `version`)
//   warm     the rest of the app's code (views, sheets, the engine's worker), cached once the page is idle
//   build    Next's build id (the commit: next.config.mjs)
//   version  a digest of the page and every file of the app's code: what the worker's caches are named by, and what
//            a page compares to tell whether a waiting worker is newer (the same commit built with other settings
//            has the same build id but new code)
//
// Only the app counts: the page and /_next/static. The data snapshots published under /data/ are left out, so a
// rebuild that changes only them is the same version, and no page is told to reload.
//
// Run by `npm run build`. Usage: node scripts/sw-manifest.mjs [out dir]
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const OUT = process.argv[2] || 'out'
const META = /<meta name="ff-version" content="[^"]*"\/>/
// The page as Next wrote it (a second run reads past the version the first wrote in).
const html = readFileSync(join(OUT, 'index.html'), 'utf8').replace(META, '')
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
for (const page of ['index.html', '404.html']) {
  const file = join(OUT, page)
  const text = readFileSync(file, 'utf8').replace(META, '')
  if (!text.includes('<head>')) throw new Error(`sw-manifest: no <head> in ${page}`)
  writeFileSync(file, text.replace('<head>', `<head><meta name="ff-version" content="${version}"/>`))
}
console.log(`sw-manifest: version ${version}, build ${build}, ${shell.length} shell + ${warm.length} warm files`)
