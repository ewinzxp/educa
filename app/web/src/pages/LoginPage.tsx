import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { DEMO_IDENTITIES } from '@/constants/demo'
import { ROLE_DEFS, SCOPE_META } from '@/constants/roles'
import { Badge, Button, Field, Input } from '@/components/ui/primitives'

/**
 * 登录 = 选身份。这里不做认证，只把 userId 写进 X-User-Id。
 * 之所以把 6 个身份摆在同一屏，是因为这一屏本身就是授权模型的说明书：
 * 同样一个系统，六种人看到六种界面。
 */
export function LoginPage() {
  const { signIn, me } = useAuth()
  const navigate = useNavigate()
  const [custom, setCustom] = useState('')
  const [error, setError] = useState<string | null>(null)

  const go = (userId: number) => {
    signIn(userId)
    navigate('/')
  }

  const submitCustom = () => {
    if (!/^\d+$/.test(custom.trim())) {
      setError('用户 ID 必须是数字，例如 70003')
      return
    }
    setError(null)
    go(Number(custom.trim()))
  }

  return (
    <div className="grid min-h-[100dvh] grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      {/* 左：说明。右：身份列表。刻意不对称，避免居中卡片的模板感 */}
      <section className="flex flex-col justify-between border-b border-rule px-6 py-8 lg:border-b-0 lg:border-r lg:px-12 lg:py-14">
        <div>
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center border border-yellow/50 text-xs text-yellow">
              星
            </span>
            <div className="leading-tight">
              <div className="text-sm text-chalk">星辰教育</div>
              <div className="text-2xs tracking-[0.14em] text-chalk-faint">权限治理 RBAC</div>
            </div>
          </div>

          <h1 className="mt-12 max-w-[22ch] text-[34px] leading-[1.25] tracking-[-0.02em] text-chalk">
            有身份，
            <br />
            不等于有权限。
          </h1>
          <p className="mt-4 max-w-[46ch] text-sm leading-relaxed text-chalk-dim">
            这个系统里每个请求都带一个 <code className="text-yellow">X-User-Id</code>。
            授权判定发生在业务逻辑之前：先看角色集合里有没有这个权限点（没有 → 403），
            再看资源在不在数据范围内（不在 → 404，不告诉你它存在）。
          </p>

          <div className="mt-8 max-w-[46ch] border-t border-rule pt-5">
            <div className="text-2xs uppercase tracking-[0.14em] text-chalk-faint">当前身份</div>
            {me ? (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-chalk">{me.nickname}</span>
                <Badge tone="info">{me.roleNames.join(' / ') || '无角色'}</Badge>
                <Badge tone="plain">{SCOPE_META[me.scopeType].label}</Badge>
                <span className="tabular text-xs text-chalk-faint">
                  {me.permissions.length} 个权限点
                </span>
              </div>
            ) : (
              <p className="mt-2 text-sm text-chalk-faint">未选择。右侧任选一个身份进入。</p>
            )}
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-2xs text-chalk-faint sm:grid-cols-4">
            {(['self', 'campus', 'institution', 'all'] as const).map((s) => (
              <div key={s}>
                <div className="text-chalk-dim">{SCOPE_META[s].label}</div>
                <div className="mt-0.5 leading-snug">{SCOPE_META[s].hint}</div>
              </div>
            ))}
          </div>
          <p className="text-2xs text-chalk-faint">
            数据范围是第二维：功能权限回答「能不能」，范围回答「对谁」，二者取交集。
          </p>
        </div>
      </section>

      <section className="px-6 py-8 lg:px-12 lg:py-14">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm text-chalk">以哪个身份进入</h2>
          <span className="text-2xs text-chalk-faint">
            {DEMO_IDENTITIES.length} 个种子账号 ·{' '}
            {new Set(DEMO_IDENTITIES.map((d) => d.role).filter((r) => r !== '—')).size} 种角色
          </span>
        </div>

        <ul className="mt-4 divide-y divide-[rgba(232,235,227,0.07)] border-y border-rule">
          {DEMO_IDENTITIES.map((id, idx) => {
            const role = ROLE_DEFS.find((r) => r.code === id.role)
            return (
              <li key={id.userId}>
                <button
                  type="button"
                  onClick={() => go(id.userId)}
                  className="group flex w-full items-center gap-4 py-3.5 text-left transition-colors duration-150 hover:bg-white/[0.025]"
                  style={{
                    animation: `rise 340ms cubic-bezier(0.16,1,0.3,1) ${idx * 40}ms both`,
                  }}
                >
                  <span className="tabular w-14 shrink-0 text-2xs text-chalk-faint">
                    #{id.userId}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-chalk">{id.name}</span>
                    <span className="mt-0.5 block truncate text-2xs text-chalk-faint">
                      {id.note}
                    </span>
                  </span>
                  <span className="hidden shrink-0 items-center gap-2 sm:flex">
                    <Badge tone={id.tone === 'plain' ? 'plain' : id.tone}>{id.role}</Badge>
                    <span className="tabular w-11 text-right text-2xs text-chalk-dim">
                      {role ? `${role.permissions.length} 点` : '0 点'}
                    </span>
                  </span>
                  <span className="shrink-0 text-chalk-faint transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-yellow">
                    →
                  </span>
                </button>
              </li>
            )
          })}
        </ul>

        <div className="mt-6 max-w-[380px]">
          <Field
            label="或用任意用户 ID 登录"
            htmlFor="custom-id"
            hint="直接注入请求头，可验证越权与范围拦截"
            error={error}
          >
            <div className="flex gap-2">
              <Input
                id="custom-id"
                inputMode="numeric"
                placeholder="70010"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitCustom()
                }}
              />
              <Button onClick={submitCustom} className="shrink-0">
                进入
              </Button>
            </div>
          </Field>
        </div>

        <p className="mt-6 max-w-[52ch] text-2xs leading-relaxed text-chalk-faint">
          提示：用 70004（客服）进入后点左侧「用户」，会看到真实的 403 呈现；
          用 70008（学员）也一样。这不是被隐藏的菜单——隐藏演示不了授权。
        </p>
      </section>
    </div>
  )
}
