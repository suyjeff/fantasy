import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// The live test (research/harness/live.test.ts, run by .github/workflows/live-log.yml): never part of the default suite.
export default defineConfig({
  // `@/` is src/, as in vite.config.mts (Vitest reads no tsconfig paths).
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  test: {
    environment: 'node',
    include: ['research/harness/**/*.test.ts'],
    hookTimeout: 600_000,
    testTimeout: 6 * 3600_000,
  },
})
