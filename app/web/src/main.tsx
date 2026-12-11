import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './index.css'

/**
 * 纯前端演示：身份来自本地账号目录，业务数据来自内存种子与 RUNTIME 单例，
 * 不请求任何接口。初版这里会在 mock 模式启动 MSW 拦截 RBAC 管理端点，
 * 那套端点与权限体系已整体删除，引导逻辑随之收窄到只是挂载应用。
 */
const el = document.getElementById('root')
if (!el) throw new Error('#root 不存在')

createRoot(el).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
