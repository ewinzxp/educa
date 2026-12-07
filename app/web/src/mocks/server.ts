import { setupServer } from 'msw/node'
import { handlers } from './handlers'

/** 测试态拦截：与浏览器共用同一套 handlers，避免两套 mock 漂移 */
export const server = setupServer(...handlers)
