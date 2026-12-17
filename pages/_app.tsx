import "../styles/globals.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/chivo-mono/400.css";
import "@fontsource/chivo-mono/500.css";
import "@fontsource/chivo-mono/600.css";
import "../styles/fantasy.css";
import type { AppProps } from "next/app";
import { useEffect } from "react";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { installReporting } from "../lib/report";

function MyApp({ Component, pageProps }: AppProps) {
  useEffect(installReporting, []);
  return (
    <ErrorBoundary>
      <Component {...pageProps} />
    </ErrorBoundary>
  );
}

export default MyApp;
