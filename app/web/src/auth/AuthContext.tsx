import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { ApiError, getIdentity, setIdentity as persistIdentity } from '@/api/client'
import { getMe } from '@/api/api'
import type { MePermissions, PermissionNo } from '@/types'

interface AuthValue {
  me: MePermissions | null
  loading: boolean
  error: ApiError | null
  /** 权限点是否命中（含 anonymous 标记的公开权限点） */
  has: (no: PermissionNo) => boolean
  hasAny: (nos: PermissionNo[]) => boolean
  isAnonymousOnly: (no: PermissionNo) => boolean
  signIn: (userId: number, institutionId?: number) => void
  signOut: () => void
  reload: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用')
  return ctx
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [identity, setIdentityState] = useState(getIdentity())
  const [me, setMe] = useState<MePermissions | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [nonce, setNonce] = useState(0)

  /**
   * loading 必须由「已选身份」与「已加载的 me 是否属于该身份」推导，不能用独立 state。
   * 用 state 会有一帧空窗：signIn 之后、效应把 loading 置 true 之前，RequireAuth 看到
   * me=null 就跳回登录页——登录永远进不去。这是实测出来的竞态。
   */
  const loading = Boolean(identity) && !error && me?.userId !== identity?.userId

  useEffect(() => {
    if (!identity) {
      setMe(null)
      setError(null)
      return
    }
    let alive = true
    setError(null)
    getMe()
      .then((data) => {
        if (!alive) return
        setMe(data)
      })
      .catch((err: unknown) => {
        if (!alive) return
        const apiErr = err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN_ERROR', String(err))
        setError(apiErr)
        setMe(null)
        // 身份失效（401/404）时清空，避免带着坏身份反复请求
        if (apiErr.status === 401 || apiErr.status === 404) {
          persistIdentity(null)
          setIdentityState(null)
        }
      })
    return () => {
      alive = false
    }
  }, [identity, nonce])

  // 菜单与按钮以**编号**（P018）为键，后端同时给出编码与编号，这里取编号建集合。
  const permissionSet = useMemo(() => new Set(me?.permissionNos ?? []), [me])
  const anonymousSet = useMemo(() => new Set(me?.anonymousPermissionNos ?? []), [me])

  const has = useCallback(
    (no: PermissionNo) => permissionSet.has(no) || anonymousSet.has(no),
    [permissionSet, anonymousSet],
  )

  const hasAny = useCallback((nos: PermissionNo[]) => nos.some((n) => has(n)), [has])

  const isAnonymousOnly = useCallback(
    (no: PermissionNo) => anonymousSet.has(no) && !permissionSet.has(no),
    [permissionSet, anonymousSet],
  )

  const signIn = useCallback((userId: number, institutionId?: number) => {
    persistIdentity({ userId, institutionId })
    setIdentityState({ userId, institutionId })
  }, [])

  const signOut = useCallback(() => {
    persistIdentity(null)
    setIdentityState(null)
    setMe(null)
  }, [])

  const reload = useCallback(() => setNonce((n) => n + 1), [])

  const value = useMemo<AuthValue>(
    () => ({ me, loading, error, has, hasAny, isAnonymousOnly, signIn, signOut, reload }),
    [me, loading, error, has, hasAny, isAnonymousOnly, signIn, signOut, reload],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
