/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The shared-grades worker's address (workers/grades), set at build time; unset, grades stay in each browser. */
  readonly VITE_FF_GRADES_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
