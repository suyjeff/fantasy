import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// The live accuracy suite (tests/accuracy): it reads Sleeper's API, so it runs on its own schedule
// (npm run test:accuracy, .github/workflows/accuracy.yml) and never with the default suite.
export default defineConfig({
  // `@/` is src/, as in vite.config.mts (Vitest reads no tsconfig paths).
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'node',
    include: ['tests/accuracy/**/*.test.ts'],
    testTimeout: 120_000,
    hookTimeout: 180_000,
  },
})
