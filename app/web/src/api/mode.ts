/**
 * 运行模式与接口基址。
 *
 * `VITE_API_MODE`：
 *   - `real`（默认）— 不打 Mock，请求经 Vite 代理打到真实后端（默认 127.0.0.1:8001）
 *   - `mock`        — 启动 MSW 拦截 `/api/v1`，无需后端即可跑完整流程
 *
 * 默认取 `real`：本模块的交付目标是前后端联调，开着 Mock 就永远看不到真实的
 * 401/403/422。需要离线演示时显式设 `VITE_API_MODE=mock`。
 */
export type ApiMode = 'mock' | 'real'

const raw = import.meta.env.VITE_API_MODE

export const API_MODE: ApiMode = raw === 'mock' ? 'mock' : 'real'

export const IS_MOCK = API_MODE === 'mock'

/** 接口前缀。留成变量而不是常量字符串，便于将来指向另一个域名的部署。 */
export const API_BASE = import.meta.env.VITE_API_BASE ?? '/api/v1'
