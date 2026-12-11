import { render } from '@testing-library/react'
import { App } from '@/App'
import { setIdentity } from '@/api/client'

/**
 * 以指定身份渲染整个应用并停在某个路由。
 * 不 mock 任何组件——测试走的是真实的 AuthProvider 与真实路由守卫；
 * 身份来自本地账号目录，业务数据来自 RUNTIME 内存单例，都不依赖网络。
 */
export function renderAt(path: string, userId?: number | null) {
  if (userId !== undefined) {
    setIdentity(userId === null ? null : { userId })
  }
  window.history.pushState({}, '', path)
  return render(<App />)
}
