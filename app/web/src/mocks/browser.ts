import { setupWorker } from 'msw/browser'
import { handlers } from './handlers'

/** 开发态拦截：无需后端即可跑完整 RBAC 流程 */
export const worker = setupWorker(...handlers)
