import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { getIdentity, setIdentity as persistIdentity } from '@/api/client'
import { sessionUserOf, type RoleId, type SessionUser } from './identity'

/**
 * 身份上下文 —— 只有三种角色（需求 2.1 / 2.2 / 2.3）。
 *
 * 初版这里靠后端 `/me/permissions` 取 54 个权限点，再用 P047/P050/P052/P054
 * 之类的编号推导「是不是管理员」「是不是客服」。那套已整体删除：权限点不是需求
 * 概念，而且让登录依赖一个只有治理后台才用得上的端点。
 *
 * 现在身份 = 登录时选的账号（见 constants/demo.ts 的 PORTALS），角色从账号目录
 * 直接派生，登录不请求任何接口。signIn 只写本地身份，落点由 App.tsx 按 role 分流。
 */
interface AuthValue {
  me: SessionUser | null
  /** 恒为 false：本地派生身份没有异步加载，保留字段只为守卫组件的形状兼容 */
  loading: boolean
  /** 当前角色，未选身份为 null */
  role: RoleId | null
  isStudent: boolean
  isService: boolean
  isOps: boolean
  signIn: (userId: number) => void
  signOut: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用')
  return ctx
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [identity, setIdentityState] = useState(getIdentity())

  const me = useMemo(() => (identity ? sessionUserOf(identity.userId) : null), [identity])
  const role = me?.role ?? null

  const signIn = useCallback((userId: number) => {
    persistIdentity({ userId })
    setIdentityState({ userId })
  }, [])

  const signOut = useCallback(() => {
    persistIdentity(null)
    setIdentityState(null)
  }, [])

  const value = useMemo<AuthValue>(
    () => ({
      me,
      loading: false,
      role,
      isStudent: role === 'student',
      isService: role === 'service',
      isOps: role === 'operations',
      signIn,
      signOut,
    }),
    [me, role, signIn, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
