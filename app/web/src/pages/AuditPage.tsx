import { useState } from 'react'
import { useAuth } from '@/auth/AuthContext'
import { PageHead } from '@/components/layout/PageHead'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  Select,
  Skeleton,
} from '@/components/ui/primitives'
import { listAuditLogs } from '@/api/api'
import { PERMISSION_BY_NO } from '@/constants/permissions'
import { dateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'
import { DENY_LABEL } from '@/constants/labels'

export function AuditPage() {
  const { has } = useAuth()
  const [result, setResult] = useState<'allow' | 'deny' | ''>('')
  const [userId, setUserId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  // 后端只支持「用户 / 结果 / 时间区间」三类筛选，没有 denyType 与关键词参数。
  // 日期选择器给的是 `YYYY-MM-DD`，补成 `YYYY-MM-DD HH:mm:ss` 才能闭区间比较。
  const dayStart = from ? `${from} 00:00:00` : undefined
  const dayEnd = to ? `${to} 23:59:59` : undefined

  const query = useAsync(
    () =>
      listAuditLogs({
        pageNo,
        pageSize,
        result,
        from: dayStart,
        to: dayEnd,
        userId: userId && /^\d+$/.test(userId) ? Number(userId) : undefined,
      }),
    [pageNo, pageSize, result, from, to, userId],
  )

  return (
    <div className="animate-rise">
      <PageHead
        crumb="鉴权审计"
        title="鉴权审计"
        lede="每一次拒绝都留痕，可以回答「谁在何时、访问哪个端点、因为缺哪个权限点被拒」。管理域的成功调用也记录。"
        meta={
          <>
            <Badge tone="plain">P054 system:audit_log:read</Badge>
            <span className="text-2xs text-chalk-faint">只追加，不可修改</span>
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select
          aria-label="按结果筛选"
          className="h-8 w-[120px] py-0"
          value={result}
          onChange={(e) => {
            setResult(e.target.value as 'allow' | 'deny' | '')
            setPageNo(1)
          }}
        >
          <option value="">全部结果</option>
          <option value="deny">拒绝</option>
          <option value="allow">放行</option>
        </Select>
        <Input
          aria-label="按用户 ID 筛选"
          placeholder="用户 ID"
          inputMode="numeric"
          value={userId}
          onChange={(e) => {
            setUserId(e.target.value)
            setPageNo(1)
          }}
          className="h-8 w-[104px] py-0"
        />
        <Input
          aria-label="起始日期"
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value)
            setPageNo(1)
          }}
          className="h-8 w-[148px] py-0"
        />
        <span className="text-2xs text-chalk-faint">至</span>
        <Input
          aria-label="结束日期"
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value)
            setPageNo(1)
          }}
          className="h-8 w-[148px] py-0"
        />
        {result || userId || from || to ? (
          <Button
            size="sm"
            variant="quiet"
            onClick={() => {
              setResult('')
              setUserId('')
              setFrom('')
              setTo('')
              setPageNo(1)
            }}
          >
            清除
          </Button>
        ) : null}
        <span className="grow" />
        {query.data ? (
          <span className="tabular text-2xs text-chalk-faint">共 {query.data.total} 条</span>
        ) : null}
      </div>

      {query.loading && !query.data ? (
        <Skeleton rows={8} />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={query.reload} />
      ) : query.data && query.data.list.length > 0 ? (
        <>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th className="w-[132px]">时间</th>
                  <th className="w-[120px]">账号</th>
                  <th className="w-[38%]">端点</th>
                  <th className="w-[150px]">所需权限点</th>
                  <th className="w-[64px]">结果</th>
                  <th className="w-[130px]">拒绝类型</th>
                  <th>详情</th>
                </tr>
              </thead>
              <tbody>
                {query.data.list.map((a) => {
                  const p = a.requiredPermission ? PERMISSION_BY_NO[a.requiredPermission] : null
                  return (
                    <tr key={a.id}>
                      <td className="tabular whitespace-nowrap text-2xs text-chalk-faint">
                        {dateTime(a.createdAt)}
                      </td>
                      <td className="text-xs">
                        <span className="text-chalk-dim">{a.userName ?? '匿名'}</span>
                        <span className="tabular ml-1 text-chalk-faint">
                          {a.userId ? `#${a.userId}` : ''}
                        </span>
                      </td>
                      <td className="text-xs">
                        <span className="tabular text-chalk-faint">{a.httpMethod}</span>{' '}
                        <span className="text-chalk-dim">{a.pathTemplate}</span>
                      </td>
                      <td className="text-xs">
                        {p ? (
                          <>
                            <span className="tabular text-chalk-dim">{p.no}</span>
                            <code className="ml-1.5 text-2xs text-chalk-faint">{p.code}</code>
                          </>
                        ) : (
                          <span className="text-chalk-faint">—（仅需身份）</span>
                        )}
                      </td>
                      <td>
                        {a.result === 'deny' ? (
                          <Badge tone="danger">拒绝</Badge>
                        ) : (
                          <Badge tone="ok">放行</Badge>
                        )}
                      </td>
                      <td className="text-2xs">
                        {a.denyType ? (
                          <span className="text-yellow/90">{DENY_LABEL[a.denyType]}</span>
                        ) : (
                          <span className="text-chalk-faint">—</span>
                        )}
                      </td>
                      <td className="text-2xs leading-relaxed text-chalk-faint">
                        {a.detail ?? '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            pageNo={query.data.pageNo}
            pageSize={query.data.pageSize}
            total={query.data.total}
            onChange={(n) => {
              setPageNo(n.pageNo)
              setPageSize(n.pageSize)
            }}
          />
        </>
      ) : (
        <EmptyState
          title="没有符合条件的审计记录"
          hint={
            has('P054')
              ? '换个筛选条件。若无任何记录，说明这段时间内没有请求触发判定。'
              : '需要 P054。'
          }
        />
      )}
    </div>
  )
}
