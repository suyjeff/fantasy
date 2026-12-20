// How the built app loads a split-off chunk. Every dynamic import in the build's output goes through chunkImport
// (vite.config.mts rewrites `import("./X.js")` to it), so a chunk that failed once is asked for again from the network.
//
// A browser remembers a module whose fetch failed under its URL (Chromium and Safari do), so importing the same
// address again fails at once without a request. After a failure, a chunk is imported from its file under a new
// address instead: its real name (through the page's import map, build.chunkImportMap) with ?retry=N. Only that chunk
// becomes a module of its own: it imports its dependencies by their usual addresses, so they keep their one instance,
// and once a retry has loaded, every later import of the chunk asks for that same address and gets that same module.
// A dependency whose own fetch failed is not retried this way; the fallback's Reload covers that (src/shared/shell/lazyLoad).
//
// Development imports go straight to the dev server and never come here.

type ImportMap = Record<string, string>

/**
 * The address a chunk is imported from on its `n`th try (0: the first): its own `url` the first time, then the file
 * it maps to with ?retry=n, so the browser fetches it anew.
 */
export const retryUrl = (url: string, n: number, imports: ImportMap): string => {
  if (n === 0) return url
  const u = new URL(url)
  const real = new URL(imports[u.pathname] ?? imports[u.href] ?? u.pathname, u)
  real.searchParams.set('retry', String(n))
  return real.href
}

let map: ImportMap | null = null
const importMap = (): ImportMap => {
  if (map) return map
  try {
    const el = typeof document === 'undefined' ? null : document.querySelector('script[type="importmap"]')
    map = (JSON.parse(el?.textContent || '{}') as { imports?: ImportMap }).imports ?? {}
  } catch {
    map = {}
  }
  return map
}

/** Failed tries so far, by the chunk's address. */
const tries = new Map<string, number>()

/** Imports the chunk `spec` names (relative to `base`, the importing chunk's URL), anew after a failure. */
export const chunkImport = (spec: string, base: string): Promise<unknown> => {
  const url = new URL(spec, base).href
  const n = tries.get(url) ?? 0
  return import(/* @vite-ignore */ retryUrl(url, n, importMap())).catch((e: unknown) => {
    tries.set(url, n + 1)
    throw e
  })
}

;(globalThis as typeof globalThis & { __ffImport?: typeof chunkImport }).__ffImport = chunkImport
