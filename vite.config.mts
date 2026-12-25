/// <reference types="vitest/config" />
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { configDefaults } from 'vitest/config'

// The app: one page (index.html, src/main.tsx), hash-routed, built to out/ as static files that GitHub Pages serves at
// the root of ff.sujeff.com. The code, styles and faces go to out/assets under names made from their contents;
// public/ is copied as it is (sw.js, the icons, and the data snapshots the deploy writes to public/data). After the
// build, scripts/sw-manifest.mjs writes the service worker's file list and the page's version.

/**
 * The build's id from the commit it is built from (GitHub Actions' GITHUB_SHA, else the checkout's HEAD), written into
 * the page (meta ff-build) for error reports and the service worker. Building the same commit again (a scheduled data
 * rebuild) gives the same page and files, so the worker sees no new version.
 */
const commitBuildId = (): string => {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 12)
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().slice(0, 12) || 'local'
  } catch {
    return 'local'
  }
}

/**
 * The faces the first screen draws in (latin only: body text in IBM Plex Sans 400, the mono labels and figures in
 * Chivo Mono 400 and 500), preloaded so they start with the stylesheet rather than once the page has been laid out.
 * Each href is the built file its @font-face asks for (a preload that differs, by a hash, downloads the face twice).
 */
const FIRST_FACES = [/^ibm-plex-sans-latin-400-normal-/, /^chivo-mono-latin-400-normal-/, /^chivo-mono-latin-500-normal-/]

const CHARSET = '<meta charset="utf-8" />'
/** A dynamic import of a chunk as the build writes it: import(`./X.js`). */
const DYNAMIC_IMPORT = /\bimport\((`|")(\.\/[^`"]+\.js)\1\)/g

/** index.html's build-time lines, after its charset: the build id, and the first faces' preloads (built files only). */
const page = (): Plugin => ({
  name: 'ff-page',
  enforce: 'post',
  transformIndexHtml: {
    order: 'post',
    handler(html, ctx) {
      if (!html.includes(CHARSET)) throw new Error(`ff-page: index.html has no ${CHARSET}`)
      const lines = [`<meta name="ff-build" content="${ctx.bundle ? commitBuildId() : 'dev'}" />`]
      const files = Object.keys(ctx.bundle ?? {})
      for (const face of FIRST_FACES) {
        const file = files.find((f) => f.startsWith('assets/') && f.endsWith('.woff2') && face.test(f.slice('assets/'.length)))
        if (file) lines.push(`<link rel="preload" href="/${file}" as="font" type="font/woff2" crossorigin="anonymous" />`)
        else if (ctx.bundle) throw new Error(`ff-page: no built face for ${face}`)
      }
      return html.replace(CHARSET, () => [CHARSET, ...lines].join('\n    '))
    },
  },
  generateBundle: {
    order: 'post',
    handler(_options, bundle) {
      // The chunks' import map is written into the page (build.chunkImportMap); its file is not served.
      delete bundle['importmap.json']
      // Every chunk's dynamic imports go through src/shared/lib/chunkRetry, which imports a chunk that failed once from a new
      // address. Before that module has run, a plain import() of the same chunk.
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        chunk.code = chunk.code.replace(DYNAMIC_IMPORT, (_, q: string, spec: string) => `(globalThis.__ffImport??(s=>import(s)))(${q}${spec}${q},import.meta.url)`)
      }
    },
  },
})

export default defineConfig({
  // Tailwind's own optimizer targets newer browsers than build.target (Firefox 128, where :has() works), so it may merge or
  // reorder a :has() rule with others, and Firefox before 121 drops the whole rule. Vite's CSS minifier does that pass
  // instead, for build.target (build.cssTarget follows it), prefixes included.
  plugins: [react(), tailwindcss({ optimize: false }), page()],
  // `@/` is src/ (tsconfig.json paths), for imports from one part of the app into another.
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    outDir: 'out',
    emptyOutDir: true,
    // The browsers the static export served (Next.js 16's defaults); newer syntax is lowered for them.
    target: ['chrome111', 'edge111', 'firefox111', 'safari16.4'],
    // Chunks import each other by name through an import map in the page, so a change to one view changes that view's
    // file and the page, not every chunk that imports the one that imports it.
    chunkImportMap: true,
    // Every font file stays a file of its own, as the faces' preloads and the service worker's shell expect.
    assetsInlineLimit: 0,
    reportCompressedSize: false,
    // The entry (React and the dashboard) is one file on purpose; every other page is its own chunk.
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'app', tags: ['$initial'] }] },
      },
    },
  },
  // The model's Web Worker (src/engine/engine.worker.ts): a module worker, its code split like the page's.
  worker: { format: 'es' },
  server: { port: 3040, strictPort: true },
  // Not the dev server's port: a production build's service worker registered here must never serve the dev server.
  preview: { port: 3041, strictPort: true },
  test: {
    // A test that needs a page says so on its first line (// @vitest-environment jsdom): making one takes longer than
    // most tests do.
    environment: 'node',
    // The grades worker has its own install and runs on Cloudflare; its pure logic is tested from src/**/__tests__.
    // The live accuracy suite reads Sleeper's API on its own schedule: npm run test:accuracy.
    exclude: [...configDefaults.exclude, 'workers/**', 'tests/accuracy/**', 'research/**', 'scripts/golden/**'],
  },
})
