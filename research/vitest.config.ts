import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// The research harness (research/harness): reads the raw pulls in research/data, never runs with the default suite.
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
