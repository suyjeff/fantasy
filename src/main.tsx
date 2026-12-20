// The app's entry (index.html loads it): chunk loading first (every split-off chunk loads through it), the styles
// (styles/globals.css: Tailwind, the tokens and styles/fantasy.css) and faces, error reporting, then the page into #root.
import '@/shared/lib/chunkRetry'
import '../styles/globals.css'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-sans/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/chivo-mono/400.css'
import '@fontsource/chivo-mono/500.css'
import '@fontsource/chivo-mono/600.css'
import { createRoot } from 'react-dom/client'
import { ErrorBoundary } from '@/shared/shell/ErrorBoundary'
import { installReporting } from '@/shared/lib/report'
import App from './App'

installReporting()

// index.html's #root holds the blank canvas the page paints before this runs; the app replaces it.
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
)
