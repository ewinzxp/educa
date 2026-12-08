import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { PageHead, Section } from '@/components/layout/PageHead'
import { PermissionBar } from '@/components/rbac/PermissionBar'
import { Badge, Button, EmptyState, Meter, Skeleton } from '@/components/ui/primitives'
import { GROUPS, GROUP_META, PERMISSIONS } from '@/constants/permissions'
import { SCOPE_META, scopeLabel } from '@/constants/roles'
import { listAuditLogs, listRoles, listUsers } from '@/api/api'
import { useAsync } from '@/lib/useAsync'
import { relative } from '@/lib/format'

function Metric({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col gap-1 border-t border-rule pt-3">
      <span className="text-2xs uppercase tracking-[0.14em] text-chalk-faint">{label}</span>
      <span className="tabular text-[26px] leading-none tracking-tight text-chalk">{value}</span>
      {note ? <span className="text-2xs text-chalk-faint">{note}</span> : null}
    </div>
  )
}

export function OverviewPage() {
  const { me, has } = useAuth()

  const rolesQ = useAsync(() => listRoles({ pageSize: 100 }), [], { skip: !has('P050') })
  const usersQ = useAsync(() => listUsers({ pageSize: 1 }), [], { skip: !has('P047') })
  const auditQ = useAsync(() => listAuditLogs({ pageSize: 6, result: 'deny' }), [], {
    skip: !has('P054'),
  })

  const held = new Set(me?.permissionNos ?? [])
  const groupStats = GROUPS.map((g) => {
    const total = GROUP_META[g].count
    const own = PERMISSIONS.filter((p) => p.group === g && held.has(p.no)).length
    return { key: g, total, own, ...GROUP_META[g] }
  })

  return (
    <div className="animate-rise">
      <PageHead
        crumb="概览"
        title={`${me?.nickname ?? '访客'}，这是你当前的授权面`}
        lede="这一页不带任何业务数据，只回答一个问题：你现在能做什么、对谁做。"
        meta={
          <>
            <Badge tone="info">{me?.roleNames.join(' / ') || '无角色'}</Badge>
            <Badge tone="plain">
              数据范围 · {me ? scopeLabel(me.scopeType) : '—'}
            </Badge>
            <span className="tabular text-2xs text-chalk-faint">
              {me?.institutionName ?? '—'}
              {me?.campusName ? ` · ${me.campusName}` : ''}
            </span>
          </>
        }
        actions={
          <>
            <Link to="/me">
              <Button size="md">查看权限明细</Button>
            </Link>
            <Link to="/roles">
              <Button size="md" variant="quiet">
                角色与权限矩阵
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
        <Metric
          label="持有权限点"
          value={me ? String(me.permissions.length) : '0'}
          note={me ? `共 54 个，覆盖 ${groupStats.filter((g) => g.own > 0).length} 个域` : '未登录'}
        />
        <Metric
          label="可治理用户"
          value={usersQ.data ? String(usersQ.data.total) : has('P047') ? '…' : '—'}
          note={has('P047') ? '已按数据范围过滤' : '缺少 system:user:read'}
        />
        <Metric
          label="角色总数"
          value={rolesQ.data ? String(rolesQ.data.total) : has('P050') ? '…' : '8'}
          note={has('P050') ? '含自定义角色' : '缺少 system:role:read，显示常量'}
        />
        <Metric
          label="拒绝次数"
          value={auditQ.data ? String(auditQ.data.total) : has('P054') ? '…' : '—'}
          note={has('P054') ? '近期 deny 记录' : '缺少 system:audit_log:read'}
        />
      </div>

      <div className="mt-8 grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <Section title="授权画像" hint="54 格刻度 = 54 个权限点，按域分组统计命中数">
          <div className="border border-rule bg-board-deep/40 p-4">
            <PermissionBar />
            <div className="mt-4 flex flex-col divide-y divide-[rgba(232,235,227,0.07)]">
              {groupStats.map((g) => (
                <div key={g.key} className="flex items-center gap-3 py-2">
                  <span className="w-6 shrink-0 text-2xs text-chalk-faint">{g.key}</span>
                  <span className="w-24 shrink-0 text-xs text-chalk-dim">{g.label}</span>
                  <div className="min-w-0 flex-1">
                    <Meter value={g.own} max={g.total} />
                  </div>
                  <span className="tabular w-12 shrink-0 text-right text-xs text-chalk-dim">
                    {g.own}/{g.total}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-3 border-t border-rule-faint pt-3 text-2xs leading-relaxed text-chalk-faint">
              P0 三个权限点标记 anonymous，对所有人开放但不计入角色合计；
              P2 十个权限点对应端点属 M5，本期只验证「无权限时 403」。
            </p>
          </div>
        </Section>

        <Section
          title="数据范围"
          hint="功能权限通过后才判范围；不满足时对外表现为 404"
          actions={
            has('P050') ? (
              <Link to="/roles" className="text-2xs text-chalk-faint hover:text-yellow">
                角色列表 →
              </Link>
            ) : null
          }
        >
          <div className="flex flex-col divide-y divide-[rgba(232,235,227,0.07)] border-y border-rule">
            {(['self', 'campus', 'institution', 'all'] as const).map((s) => {
              const active = me?.scopeType === s
              return (
                <div
                  key={s}
                  className={`flex items-center gap-3 py-2.5 ${active ? '' : 'opacity-45'}`}
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${active ? 'bg-yellow' : 'bg-rule'}`}
                  />
                  <span className="w-16 shrink-0 text-sm text-chalk">{SCOPE_META[s].label}</span>
                  <span className="min-w-0 flex-1 text-2xs text-chalk-faint">
                    {SCOPE_META[s].hint}
                  </span>
                  {active ? <Badge tone="warn">当前生效</Badge> : null}
                </div>
              )
            })}
          </div>
          <p className="mt-3 text-2xs leading-relaxed text-chalk-faint">
            多角色取并集后取最宽范围，但不超过各角色 max_scope_type 上限；
            多机构任职且未指定 X-Institution-Id 时取最窄，不默认最宽。
          </p>
        </Section>
      </div>

      <div className="mt-8">
        <Section
          title="最近的拒绝"
          hint="每一次 deny 都落库，可回答「谁在何时因为缺哪个权限点被拒」"
          actions={
            has('P054') ? (
              <Link to="/audit" className="text-2xs text-chalk-faint hover:text-yellow">
                全部审计 →
              </Link>
            ) : null
          }
        >
          {!has('P054') ? (
            <EmptyState
              title="当前身份看不到审计"
              hint="需要 P054 system:audit_log:read。机构管理者持有该权限点，客服与学员不持有。"
              action={
                <Link to="/login">
                  <Button size="sm">切换为机构管理者</Button>
                </Link>
              }
            />
          ) : auditQ.loading ? (
            <Skeleton rows={4} />
          ) : auditQ.data && auditQ.data.list.length > 0 ? (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>账号</th>
                    <th>端点</th>
                    <th>拒绝原因</th>
                    <th>错误码</th>
                  </tr>
                </thead>
                <tbody>
                  {auditQ.data.list.map((a) => (
                    <tr key={a.id}>
                      <td className="tabular whitespace-nowrap text-xs text-chalk-faint">
                        {relative(a.createdAt)}
                      </td>
                      <td className="text-chalk-dim">{a.userName ?? '匿名'}</td>
                      <td className="monoish text-xs text-chalk-dim">
                        <span className="text-chalk-faint">{a.httpMethod}</span> {a.pathTemplate}
                      </td>
                      <td>
                        <Badge tone={a.denyType === 'no_role' ? 'danger' : 'warn'}>
                          {a.denyType ?? '—'}
                        </Badge>
                      </td>
                      <td className="text-2xs text-chalk-faint">{a.detail ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="最近没有拒绝记录" hint="换一个低权限身份再访问管理页即可产生。" />
          )}
        </Section>
      </div>
    </div>
  )
}
