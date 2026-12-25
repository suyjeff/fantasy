import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// The golden check of the core model (README.md): npx vitest run --config scripts/golden/vitest.config.ts
export default defineConfig({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  resolve: { alias: { '@': fileURLToPath(new URL('../../src', import.meta.url)) } },
  test: { environment: 'node', include: ['scripts/golden/**/*.test.ts'], testTimeout: 600_000 },
})
