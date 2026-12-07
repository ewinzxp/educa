import { useState } from 'react'
import { useAuth } from '@/auth/AuthContext'
import { PageHead } from '@/components/layout/PageHead'
import { Badge, Button, ErrorState, Input, Pagination, Skeleton } from '@/components/ui/primitives'
import { listPermissions } from '@/api/api'
import { DOMAIN_LABEL, GROUPS, GROUP_META } from '@/constants/permissions'
import { cn } from '@/lib/cn'
import { useAsync, useDebounced } from '@/lib/useAsync'
import type { PermissionGroup } from '@/types'

const FLAG_LABEL: Record<string, string> = {
  anonymous: '匿名',
  self: '归属',
  scope: '范围',
  admin: '管理',
}

export function PermissionsPage() {
  const { has } = useAuth()
  const [group, setGroup] = useState<PermissionGroup | ''>('')
  const [keyword, setKeyword] = useState('')
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState(50)

  const kw = useDebounced(keyword)
  const query = useAsync(
    () => listPermissions({ group, keyword: kw, pageNo, pageSize }),
    [group, kw, pageNo, pageSize],
  )

  const groups = query.data?.groups ?? []

  return (
    <div className="animate-rise">
      <PageHead
        crumb="权限点目录"
        title="权限点"
        lede="54 个权限点是授权的原子单位。编号一旦发布不复用、不重排；编码格式为 域:资源:动作。"
        meta={
          <>
            <Badge tone="plain">P052 system:permission:read</Badge>
            <span className="text-2xs text-chalk-faint">P001–P054</span>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-3 border-y border-rule py-3 lg:grid-cols-4">
        {GROUPS.map((g) => {
          const count = groups.find((x) => x.key === g)?.count ?? GROUP_META[g].count
          const active = group === g
          return (
            <button
              key={g}
              type="button"
              onClick={() => {
                setGroup(active ? '' : g)
                setPageNo(1)
              }}
              className={cn(
                'flex flex-col gap-0.5 border-l-2 pl-2.5 text-left transition-colors duration-150',
                active ? 'border-yellow' : 'border-rule hover:border-chalk-faint',
              )}
            >
              <span className={cn('text-2xs', active ? 'text-yellow' : 'text-chalk-faint')}>
                {g} · {GROUP_META[g].label}
              </span>
              <span className="tabular text-lg leading-none text-chalk">{count}</span>
              <span className="text-2xs text-chalk-faint">{GROUP_META[g].range}</span>
            </button>
          )
        })}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          aria-label="搜索权限点"
          placeholder="搜索编号、编码或中文名"
          value={keyword}
          onChange={(e) => {
            setKeyword(e.target.value)
            setPageNo(1)
          }}
          className="h-8 w-[268px] py-0"
        />
        {group ? (
          <Button
            size="sm"
            variant="quiet"
            onClick={() => {
              setGroup('')
              setPageNo(1)
            }}
          >
            清除分组筛选
          </Button>
        ) : null}
        <span className="grow" />
        {query.data ? (
          <span className="tabular text-2xs text-chalk-faint">
            显示 {query.data.filtered} / {query.data.total}
          </span>
        ) : null}
      </div>

      {query.loading && !query.data ? (
        <Skeleton rows={8} />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={query.reload} />
      ) : query.data ? (
        <>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th className="w-[70px]">编号</th>
                  <th className="w-[34%]">编码</th>
                  <th>名称</th>
                  <th className="w-[80px]">域</th>
                  <th className="w-[150px]">标记位</th>
                  <th className="w-[90px]">分组</th>
                </tr>
              </thead>
              <tbody>
                {query.data.list.map((p) => {
                  const mine = has(p.no)
                  return (
                    <tr key={p.no}>
                      <td className="tabular text-xs">
                        <span className={mine ? 'text-yellow' : 'text-chalk-faint'}>{p.no}</span>
                      </td>
                      <td>
                        <code className="text-xs text-chalk-dim">{p.code}</code>
                      </td>
                      <td className="text-sm text-chalk">
                        {p.name}
                        {mine ? (
                          <span className="ml-2 text-[9px] text-jade" title="当前身份持有">
                            ●
                          </span>
                        ) : null}
                      </td>
                      <td className="text-2xs text-chalk-faint">
                        {DOMAIN_LABEL[p.domain] ?? p.domain}
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(p.flags)
                            .filter(([, v]) => v)
                            .map(([k]) => (
                              <Badge
                                key={k}
                                tone={k === 'admin' ? 'warn' : k === 'anonymous' ? 'ok' : 'info'}
                              >
                                {FLAG_LABEL[k] ?? k}
                              </Badge>
                            ))}
                          {Object.values(p.flags).every((v) => !v) ? (
                            <span className="text-2xs text-chalk-faint">—</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="text-2xs text-chalk-faint">{p.group}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            pageNo={query.data.pageNo}
            pageSize={query.data.pageSize}
            total={query.data.filtered}
            onChange={(n) => {
              setPageNo(n.pageNo)
              setPageSize(n.pageSize)
            }}
          />
          <p className="mt-4 max-w-[86ch] text-2xs leading-relaxed text-chalk-faint">
            标记位说明：<b className="text-chalk-dim">匿名</b> 表示可无身份调用（仅 P001–P003）；
            <b className="text-chalk-dim"> 归属</b> 表示必须叠加 user_id = 当前用户；
            <b className="text-chalk-dim"> 范围</b> 表示受数据范围约束；
            <b className="text-chalk-dim"> 管理</b> 表示管理域端点，成功调用也要落审计。
          </p>
        </>
      ) : null}
    </div>
  )
}
