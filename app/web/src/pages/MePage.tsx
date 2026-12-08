import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { PageHead, Section } from '@/components/layout/PageHead'
import { PermissionBar } from '@/components/rbac/PermissionBar'
import { Badge, Button, KeyValue, Skeleton } from '@/components/ui/primitives'
import { GROUPS, GROUP_META, PERMISSIONS } from '@/constants/permissions'
import { SCOPE_META, scopeLabel } from '@/constants/roles'
import { ROLE_DEFS } from '@/constants/roles'

/**
 * 「我的权限」不绑权限点——否则查自己的权限也要先有权限，形成死锁。
 * 这一页是前端菜单的依据，也是排障时的第一落点。
 */
export function MePage() {
  const { me, loading, has } = useAuth()

  if (loading) return <Skeleton rows={8} />
  if (!me) {
    return (
      <div className="border border-rule px-6 py-10 text-center">
        <p className="text-sm text-chalk-dim">尚未选择身份。</p>
        <Link to="/login" className="mt-3 inline-block">
          <Button variant="primary">选择身份</Button>
        </Link>
      </div>
    )
  }

  const held = new Set(me.permissionNos)

  return (
    <div className="animate-rise">
      <PageHead
        crumb="我的权限"
        title="我现在的授权面"
        lede="这一页的数据来自 GET /me/permissions，不绑定任何权限点。前端据此决定菜单是否加锁、按钮是否可用。"
        meta={
          <>
            <Badge tone="info">{me.roleNames.join(' / ') || '无角色'}</Badge>
            <Badge tone="plain">{scopeLabel(me.scopeType)}</Badge>
            <span className="tabular text-2xs text-chalk-faint">
              {me.permissions.length}/54 权限点
            </span>
          </>
        }
        actions={
          <Link to="/login">
            <Button variant="primary">切换身份</Button>
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col gap-6">
          <Section title="身份">
            <div className="border-t border-rule pt-4">
              <KeyValue
                items={[
                  { k: '昵称', v: me.nickname },
                  { k: '用户 ID', v: <span className="tabular">#{me.userId}</span> },
                  // 平台超管没有机构上下文（不在任何机构任职），这里兜底成「—」，
                  // 与用户列表/详情页对空值的呈现保持一致
                  { k: '机构', v: me.institutionName ?? '—' },
                  { k: '校区', v: me.campusName ?? '—' },
                  { k: '数据范围', v: scopeLabel(me.scopeType) },
                  { k: '生效角色', v: me.roleCodes.join('、') || '无' },
                ]}
              />
            </div>
            <p className="mt-3 text-2xs leading-relaxed text-chalk-faint">
              {SCOPE_META[me.scopeType].hint}。范围不满足时对外返回 404，
              与「资源不存在」表现一致，避免泄露存在性。
            </p>
          </Section>

          <Section title="权限刻度" hint="54 格对应 54 个权限点">
            <div className="border border-rule bg-board-deep/40 p-4">
              <PermissionBar />
            </div>
          </Section>

          <Section title="角色说明">
            <div className="flex flex-col divide-y divide-[rgba(232,235,227,0.07)] border-y border-rule">
              {(me.roleCodes.length > 0 ? me.roleCodes : []).map((code) => {
                const def = ROLE_DEFS.find((r) => r.code === code)
                return (
                  <div key={code} className="flex items-start gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-chalk">{def?.name ?? code}</span>
                        <code className="text-2xs text-chalk-faint">{code}</code>
                      </div>
                      <p className="mt-0.5 text-2xs leading-snug text-chalk-faint">
                        {def?.description ?? '—'}
                      </p>
                    </div>
                    <span className="tabular shrink-0 text-2xs text-chalk-dim">
                      {def ? `${def.permissions.length} 点` : '—'}
                    </span>
                  </div>
                )
              })}
              {me.roleCodes.length === 0 ? (
                <p className="py-3 text-sm text-seal">
                  没有任何生效角色。此状态下访问任何需权限的端点都返回 NO_ROLE_ASSIGNED。
                </p>
              ) : null}
            </div>
          </Section>
        </div>

        <Section
          title="我持有的权限点"
          hint="按域分组；未持有的灰显，便于对照角色上限"
          actions={
            has('P052') ? (
              <Link to="/permissions" className="text-2xs text-chalk-faint hover:text-yellow">
                完整目录 →
              </Link>
            ) : null
          }
        >
          <div className="flex flex-col divide-y divide-[rgba(232,235,227,0.07)] border-y border-rule">
            {GROUPS.map((g) => {
              const list = PERMISSIONS.filter((p) => p.group === g)
              const own = list.filter((p) => held.has(p.no))
              return (
                <div key={g} className="py-3">
                  <div className="mb-1.5 flex items-baseline gap-2">
                    <span className="w-6 text-2xs text-chalk-faint">{g}</span>
                    <span className="text-xs text-chalk">{GROUP_META[g].label}</span>
                    <span className="tabular text-2xs text-chalk-faint">
                      {own.length}/{list.length}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1 pl-8">
                    {list.map((p) => {
                      const on = held.has(p.no)
                      return (
                        <span
                          key={p.no}
                          title={`${p.no} ${p.code} · ${p.name}`}
                          className={`tabular rounded-[1px] border px-1.5 py-0.5 text-[10px] ${
                            on
                              ? 'border-yellow/40 bg-yellow/[0.1] text-yellow'
                              : 'border-rule-faint text-chalk-faint/60'
                          }`}
                        >
                          {p.no.slice(1)}
                        </span>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
          <p className="mt-3 text-2xs leading-relaxed text-chalk-faint">
            P001–P003 标记 anonymous，对所有人（含未登录）开放，不计入角色合计。
            因此即使这里显示「未授予」，访问公开课程接口也不会被拒。
          </p>
        </Section>
      </div>
    </div>
  )
}
