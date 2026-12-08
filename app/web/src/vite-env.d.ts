/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `real`（默认）| `mock` */
  readonly VITE_API_MODE?: 'real' | 'mock'
  /** 接口前缀，默认 `/api/v1` */
  readonly VITE_API_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
