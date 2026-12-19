import { execSync } from 'node:child_process'

/**
 * The build's id from the commit it is built from (GitHub Actions' GITHUB_SHA, else the checkout's HEAD), so building
 * the same commit again (a scheduled data rebuild) gives the same page and chunks, and the service worker (public/sw.js,
 * scripts/sw-manifest.mjs) sees no new version. Without git, Next's own random id.
 */
const commitBuildId = () => {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 12)
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().slice(0, 12) || null
  } catch {
    return null
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
    // A static site: GitHub Pages serves out/ at the root of ff.sujeff.com.
    output: 'export',
    generateBuildId: commitBuildId,
}

export default nextConfig
