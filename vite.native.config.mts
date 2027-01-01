import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))

// The iPhone's bundle: src/native as one script that JavaScriptCore runs, putting one object, `engine`, on globalThis
// (ios/CLAUDE.md). The built file is committed, so the app builds from Xcode with no Node, and holds nothing of the commit
// or the machine it was built on: src/native/__tests__/bundle.test.ts builds it again and fails where the two differ.
export default defineConfig({
  root: at('.'),
  publicDir: false,
  // No .env file or VITE_* variable of the shell's reaches it, or the file would depend on who built it. The phone sends
  // its grades nowhere (src/yours/grades.ts), so it needs no grades address.
  envPrefix: 'FF_NATIVE_',
  mode: 'production',
  // JavaScriptCore has none of these: what the page does with them is cut out.
  define: { indexedDB: 'undefined', window: 'undefined', document: 'undefined' },
  resolve: { alias: { '@': at('./src') } },
  build: {
    outDir: at('./ios/Packages/Engine/Sources/Engine/Resources'),
    // assistant.js will be built beside it.
    emptyOutDir: false,
    target: 'es2022',
    minify: true,
    reportCompressedSize: false,
    lib: { entry: at('./src/native/index.ts'), name: 'engine', formats: ['iife'], fileName: () => 'engine.js' },
    rolldownOptions: { output: { exports: 'default' } },
  },
})
