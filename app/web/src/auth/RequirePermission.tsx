import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'
import { PERMISSION_BY_NO } from '@/constants/permissions'
import { scopeLabel } from '@/constants/roles'
import { Badge, Button, ErrorState, Skeleton } from '@/components/ui/primitives'
import type { PermissionNo } from '@/types'

/**
 * 页面级守卫。缺权限时不跳转、不弹窗，而是就地渲染 403——
 * 这样 URL 保留、刷新后语义不变，也便于截图与测试断言。
 */
export function RequirePermission({
  perm,
  children,
}: {
  perm: PermissionNo | PermissionNo[]
  children: ReactNode
}) {
  const { me, loading, error, has, reload } = useAuth()
  const location = useLocation()
  const need = Array.isArray(perm) ? perm : [perm]
  const allowed = need.some((n) => has(n))

  if (loading) {
    return (
      <div className="animate-fade">
        <Skeleton rows={5} />
      </div>
    )
  }

  if (error && error.status !== 403) {
    return <ErrorState error={error} onRetry={reload} />
  }

  if (!me) {
    return <ForbiddenPanel required={need} reason="FORBIDDEN_PERMISSION" />
  }

  if (!allowed) {
    return (
      <ForbiddenPanel
        required={need}
        reason={me.roleCodes.length === 0 ? 'NO_ROLE_ASSIGNED' : 'FORBIDDEN_PERMISSION'}
        from={location.pathname}
      />
    )
  }

  return <>{children}</>
}

const REASON_TEXT: Record<string, string> = {
  NO_ROLE_ASSIGNED: '这个账号没有任何生效角色，所以系统无法判定它能做什么。授予任意角色后即可进入。',
  FORBIDDEN_PERMISSION: '当前身份缺少该页面所需的权限点。这是功能权限层面的拒绝，与数据范围无关。',
}

export function ForbiddenPanel({
  required,
  reason,
  from,
}: {
  required: PermissionNo[]
  reason: 'NO_ROLE_ASSIGNED' | 'FORBIDDEN_PERMISSION'
  from?: string
}) {
  const { me } = useAuth()
  const primary = required[0]

  return (
    <section className="animate-rise" role="alert" aria-labelledby="forbidden-title">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
        <span className="tabular text-[72px] leading-none tracking-[-0.04em] text-rule">
          403
        </span>
        <div>
          <h1 id="forbidden-title" className="text-xl text-chalk">
            这一步没有通过授权判定
          </h1>
          <p className="mt-1 max-w-[58ch] text-sm text-chalk-dim">{REASON_TEXT[reason]}</p>
        </div>
      </div>

      <div className="mt-7 grid gap-x-10 gap-y-5 border-t border-rule pt-6 sm:grid-cols-2">
        <div>
          <h2 className="text-2xs uppercase tracking-[0.14em] text-chalk-faint">所需权限点</h2>
          <ul className="mt-2 flex flex-col gap-1.5">
            {required.map((n) => {
              const p = PERMISSION_BY_NO[n]
              return (
                <li key={n} className="flex flex-wrap items-center gap-2 text-sm">
                  <code className="tabular text-yellow">{n}</code>
                  <code className="text-xs text-chalk-dim">{p?.code ?? '未知权限点'}</code>
                  <span className="text-xs text-chalk-faint">{p?.name}</span>
                </li>
              )
            })}
          </ul>
        </div>

        <div>
          <h2 className="text-2xs uppercase tracking-[0.14em] text-chalk-faint">当前身份</h2>
          <dl className="mt-2 flex flex-col gap-1.5 text-sm">
            <div className="flex gap-2">
              <dt className="w-[76px] shrink-0 text-chalk-faint">账号</dt>
              <dd className="text-chalk">
                {me ? `${me.nickname}（#${me.userId}）` : '未登录'}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-[76px] shrink-0 text-chalk-faint">角色</dt>
              <dd className="flex flex-wrap gap-1">
                {me && me.roleNames.length > 0 ? (
                  me.roleNames.map((r) => (
                    <Badge key={r} tone="info">
                      {r}
                    </Badge>
                  ))
                ) : (
                  <span className="text-seal">无任何角色</span>
                )}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-[76px] shrink-0 text-chalk-faint">数据范围</dt>
              <dd className="text-chalk">{me ? scopeLabel(me.scopeType) : '—'}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-[76px] shrink-0 text-chalk-faint">机构</dt>
              <dd className="text-chalk">{me?.institutionName ?? '—'}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-[76px] shrink-0 text-chalk-faint">错误码</dt>
              <dd>
                <code className="text-xs text-seal">{reason}</code>
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="mt-7 flex flex-wrap items-center gap-2 border-t border-rule pt-5">
        <Link to="/login">
          <Button variant="primary" size="md">
            换一个有权限的身份
          </Button>
        </Link>
        <Link to={from ?? '/'}>
          <Button size="md">返回原页面</Button>
        </Link>
        <Link to="/me">
          <Button variant="quiet" size="md">
            查看我的权限（{primary} 是否在内）
          </Button>
        </Link>
      </div>
    </section>
  )
}
