import { render } from '@testing-library/react'
import { App } from '@/App'
import { setIdentity } from '@/api/client'

/**
 * 以指定身份渲染整个应用并停在某个路由。
 * 不 mock 任何组件——测试走的是真实的 AuthProvider、真实的路由守卫、
 * 真实的 fetch 与 MSW 拦截，只有服务端是内存实现。
 */
export function renderAt(path: string, userId?: number | null) {
  if (userId !== undefined) {
    setIdentity(userId === null ? null : { userId })
  }
  window.history.pushState({}, '', path)
  return render(<App />)
}

/** 直接打接口，用于断言服务端语义（返回 status 与响应包） */
export async function call(
  path: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; code: number | string; message: string; data: unknown }> {
  const res = await fetch(`/api/v1${path}`, {
    method: init.method ?? 'GET',
    headers: {
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...init.headers,
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const json = (await res.json()) as { code: number | string; message: string; data: unknown }
  return { status: res.status, ...json }
}

export function asUser(userId: number): Record<string, string> {
  return { 'X-User-Id': String(userId) }
}
