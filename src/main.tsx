// The app's entry (index.html loads it): chunk loading first (every split-off chunk loads through it), the styles
// and faces, error reporting, then the page into #root.
import '../lib/chunkRetry'
import '../styles/globals.css'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-sans/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/chivo-mono/400.css'
import '@fontsource/chivo-mono/500.css'
import '@fontsource/chivo-mono/600.css'
import '../styles/fantasy.css'
import { createRoot } from 'react-dom/client'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { installReporting } from '../lib/report'
import App from './App'

installReporting()

// index.html's #root holds the blank canvas the page paints before this runs; the app replaces it.
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
)
