import fs from 'fs'
import path from 'path'
import { Head, Html, Main, NextScript } from 'next/document'

/**
 * The faces the first screen draws in (latin only: body text in IBM Plex Sans 400, the mono labels and figures in Chivo
 * Mono 400 and 500), preloaded so they start with the stylesheet rather than once the page has been laid out. The hrefs
 * are read from the built stylesheet, so each is exactly the file its @font-face asks for (a preload that differs, by
 * a hash, downloads the face twice). Nothing in development, where the styles are not built files.
 */
const FIRST_FACES = [/ibm-plex-sans-latin-400-normal\.[0-9a-f]+\.woff2/, /chivo-mono-latin-400-normal\.[0-9a-f]+\.woff2/, /chivo-mono-latin-500-normal\.[0-9a-f]+\.woff2/]
let faces: string[] | null = null
const fontPreloads = (): string[] => {
  if (process.env.NODE_ENV !== 'production') return []
  if (faces) return faces
  try {
    const dir = path.join(process.cwd(), '.next/static/css')
    const css = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.css'))
      .map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))
      .join('\n')
    faces = FIRST_FACES.map((re) => css.match(new RegExp(`/_next/static/media/${re.source}`))?.[0]).filter((x): x is string => !!x)
  } catch {
    faces = []
  }
  return faces
}

/** The document shell: declares the page language so screen readers pronounce it right (WCAG 3.1.1). */
const Document = () => (
  <Html lang="en">
    <Head>
      {fontPreloads().map((href) => (
        <link key={href} rel="preload" href={href} as="font" type="font/woff2" crossOrigin="anonymous" />
      ))}
      {/* The league's first request (fetch, no credentials: the anonymous pool) and its pictures (plain images, which
          use the credentialed pool, so that preconnect carries no crossorigin) start their connections with the page. */}
      <link rel="preconnect" href="https://api.sleeper.app" crossOrigin="anonymous" />
      <link rel="preconnect" href="https://sleepercdn.com" />
    </Head>
    {/* Grayscale smoothing everywhere, portaled sheets included. */}
    <body className="antialiased">
      <Main />
      <NextScript />
    </body>
  </Html>
)

export default Document
