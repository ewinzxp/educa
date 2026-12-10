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
import { canMaintainKb } from '@/ops/access'
import type { MePermissions, PermissionNo } from '@/types'

/**
 * 后台入口权限：持有任意一项即视为「后台用户」。
 *
 * 这四项分别对应 用户 / 角色 / 权限点目录 / 鉴权审计 的读权限。学员只有
 * self 类权限（P004–P035），一项都不命中，因此走学员端。用「有后台入口」
 * 而不是「角色是不是 student」来判断：将来新增角色不必改这里。
 */
const ADMIN_ENTRY: PermissionNo[] = ['P047', 'P050', 'P052', 'P054']

/**
 * 作业域入口：持有任意一项即视为「有一张要处理的队列」。
 *
 * 对应 范围内工单查看（P036）/ 范围内退款查看（P040）/ 咨询分配改派（P044）。
 * 这三项恰好是客服工作台三个队列的来源，所以拿它判断「该不该进工作台」，
 * 而不是判断「角色是不是客服」——教务只持 P036，照样能进工单队列，那时
 * 工作台只显示工单，退款与待接入两栏自动消失。
 *
 * 注意**不含 P045**（范围内学员档案查看）：讲师只持这一项，他没有队列可处理，
 * 把他放进工作台只会看到三个空面板。所以他仍然落在学员端。
 */
const CASE_WORKER_ENTRY: PermissionNo[] = ['P036', 'P040', 'P044']

interface AuthValue {
  me: MePermissions | null
  loading: boolean
  error: ApiError | null
  /** 权限点是否命中（含 anonymous 标记的公开权限点） */
  has: (no: PermissionNo) => boolean
  hasAny: (nos: PermissionNo[]) => boolean
  isAnonymousOnly: (no: PermissionNo) => boolean
  /** 该身份是否该进后台；false 则进学员端客服 */
  isAdmin: boolean
  /** 该身份是否有客服作业队列（工单 / 退款 / 待接入），true 则进客服工作台 */
  isCaseWorker: boolean
  /** 该身份能否进运营控制台（运营 / 机构管理者 / 平台超管）。判据见 `ops/access.ts` */
  canOps: boolean
  /**
   * 是否是运营岗位——决定登录后落在哪。
   *
   * 与 `canOps` 分开是因为两者语义不同：机构管理者**能进**运营台（知识库是机构资产），
   * 但他的落地页是权限后台，不该被送到运营台去改 FAQ。
   */
  isOpsStaff: boolean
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

  const isAdmin = useMemo(() => ADMIN_ENTRY.some((no) => has(no)), [has])

  const isCaseWorker = useMemo(() => CASE_WORKER_ENTRY.some((no) => has(no)), [has])

  const roleCodes = me?.roleCodes ?? []
  const canOps = useMemo(() => canMaintainKb(roleCodes), [roleCodes])
  const isOpsStaff = useMemo(() => roleCodes.includes('operations'), [roleCodes])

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
    () => ({
      me,
      loading,
      error,
      has,
      hasAny,
      isAnonymousOnly,
      isAdmin,
      isCaseWorker,
      canOps,
      isOpsStaff,
      signIn,
      signOut,
      reload,
    }),
    [
      me,
      loading,
      error,
      has,
      hasAny,
      isAnonymousOnly,
      isAdmin,
      isCaseWorker,
      canOps,
      isOpsStaff,
      signIn,
      signOut,
      reload,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
