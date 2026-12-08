import type { ApiEnvelope } from '@/types'
import { API_BASE } from './mode'

/**
 * 传输层。三件事：
 *   1. 统一响应包解包（成功 code=0，失败 code 为字符串——PRD 6.1 的已知不一致在此吸收）
 *   2. 身份头注入（X-User-Id / X-Institution-Id / X-Request-Id）
 *   3. 失败一律抛 ApiError，页面据 code 决定呈现，不做字符串匹配
 */

const IDENTITY_KEY = 'edu.rbac.identity'

export interface Identity {
  userId: number
  institutionId?: number
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }

  /** 权限类拒绝：前端应呈现 403 语义而不是通用错误 */
  get isForbidden(): boolean {
    return this.status === 403
  }

  /** 数据范围类拒绝：表现为 404（D-05） */
  get isScopeDenied(): boolean {
    return this.status === 404
  }
}

let memoryIdentity: Identity | null = null

export function getIdentity(): Identity | null {
  if (memoryIdentity) return memoryIdentity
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

let reqSeq = 0

function requestId(): string {
  reqSeq += 1
  return `req_web_${Date.now().toString(36)}_${reqSeq}`
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  query?: Record<string, string | number | boolean | undefined | null>
  body?: unknown
  /** 显式指定身份，用于测试或「以某身份预览」 */
  identity?: Identity | null
}

const API_PREFIX = API_BASE

function buildQuery(query?: RequestOptions['query']): string {
  if (!query) return ''
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue
    sp.set(k, String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const identity = options.identity === undefined ? getIdentity() : options.identity
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Request-Id': requestId(),
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (identity) {
    headers['X-User-Id'] = String(identity.userId)
    if (identity.institutionId) headers['X-Institution-Id'] = String(identity.institutionId)
  }

  let res: Response
  try {
    res = await fetch(`${API_PREFIX}${path}${buildQuery(options.query)}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '网络不可达，请检查后端或 Mock 是否启动')
  }

  let payload: ApiEnvelope<T> | null = null
  try {
    payload = (await res.json()) as ApiEnvelope<T>
  } catch {
    payload = null
  }

  if (!res.ok || !payload || payload.code !== 0) {
    const code = typeof payload?.code === 'string' ? payload.code : `HTTP_${res.status}`
    const message = payload?.message ?? `请求失败（HTTP ${res.status}）`
    throw new ApiError(res.status, code, message)
  }

  return payload.data
}
