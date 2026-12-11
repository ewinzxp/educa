/**
 * 本地身份持久化。
 *
 * 初版这里还有一整套 HTTP 传输层（request / ApiError / X-User-Id 注入 / MSW 拦截），
 * 服务的是 RBAC 管理端点（用户 / 角色 / 权限点 / 审计）。权限体系整体删除后，
 * 前端演示不请求任何接口：身份是登录时选的账号，存到本地即可。
 *
 * 保留这一层而不是把 localStorage 读写散到各处，是为了让 AuthContext 与测试
 * 用同一份身份状态：renderAt 写一个 userId，整棵应用就按那个身份渲染。
 */

const IDENTITY_KEY = 'edu.session.identity'

export interface Identity {
  userId: number
}

let memoryIdentity: Identity | null | undefined

export function getIdentity(): Identity | null {
  if (memoryIdentity !== undefined) return memoryIdentity
  try {
    const raw = localStorage.getItem(IDENTITY_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Identity
    return typeof parsed?.userId === 'number' ? parsed : null
  } catch {
    return null
  }
}

export function setIdentity(next: Identity | null): void {
  memoryIdentity = next
  try {
    if (next) localStorage.setItem(IDENTITY_KEY, JSON.stringify(next))
    else localStorage.removeItem(IDENTITY_KEY)
  } catch {
    /* 隐私模式下 localStorage 不可写，退化为内存态 */
  }
}
