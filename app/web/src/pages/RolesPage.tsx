import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { PageHead } from '@/components/layout/PageHead'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Pagination,
  Select,
  Skeleton,
} from '@/components/ui/primitives'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { ApiError } from '@/api/client'
import { createRole, listRoles } from '@/api/api'
import { SCOPES, SCOPE_META, scopeLabel, scopeRank } from '@/constants/roles'
import { useAsync } from '@/lib/useAsync'
import type { ScopeType } from '@/types'

export function RolesPage() {
  const { has } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [keyword, setKeyword] = useState('')

  const query = useAsync(() => listRoles({ pageNo, pageSize, keyword }), [pageNo, pageSize, keyword])

  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  const [form, setForm] = useState({
    roleCode: '',
    roleName: '',
    scopeType: 'self' as ScopeType,
    maxScopeType: 'self' as ScopeType,
    description: '',
  })

  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      const role = await createRole({
        roleCode: form.roleCode.trim(),
        roleName: form.roleName.trim(),
        scopeType: form.scopeType,
        maxScopeType: form.maxScopeType,
        description: form.description.trim(),
      })
      toast.push(`已创建角色 ${role.roleName}，权限集为空，需另行配置`, 'ok')
      setOpen(false)
      setForm({ roleCode: '', roleName: '', scopeType: 'self', maxScopeType: 'self', description: '' })
      query.reload()
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN_ERROR', String(e)))
    } finally {
      setBusy(false)
    }
  }

  const maxOptions = SCOPES.filter((s) => scopeRank(s) >= scopeRank(form.scopeType))

  return (
    <div className="animate-rise">
      <PageHead
        crumb="角色与权限"
        title="角色"
        lede="角色是权限点的集合，也是数据范围的上限。内置角色可改名与调范围，但不可删除、不可改编码。"
        meta={
          <>
            <Badge tone="plain">P050 system:role:read</Badge>
            {has('P053') ? <Badge tone="ok">可创建与修改</Badge> : <Badge tone="warn">只读</Badge>}
          </>
        }
        actions={
          has('P053') ? (
            <Button variant="primary" onClick={() => setOpen(true)}>
              新建角色
            </Button>
          ) : (
            <Button disabled title="需要 P053 system:role:write">
              新建角色
            </Button>
          )
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          aria-label="搜索角色"
          placeholder="搜索角色名称或编码"
          value={keyword}
          onChange={(e) => {
            setKeyword(e.target.value)
            setPageNo(1)
          }}
          className="h-8 w-[248px] py-0"
        />
      </div>

      {query.loading && !query.data ? (
        <Skeleton rows={6} />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={query.reload} />
      ) : query.data && query.data.list.length > 0 ? (
        <>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th className="w-[34%]">角色</th>
                  <th>默认范围</th>
                  <th>最宽可授</th>
                  <th className="right w-[86px]">权限点</th>
                  <th className="right w-[86px]">授权人数</th>
                  <th className="w-[70px]">状态</th>
                  <th className="w-[64px]" />
                </tr>
              </thead>
              <tbody>
                {query.data.list.map((r) => (
                  <tr
                    key={r.roleId}
                    className="cursor-pointer"
                    onClick={() => navigate(`/roles/${r.roleId}`)}
                  >
                    <td>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm text-chalk">{r.roleName}</span>
                        <code className="text-2xs text-chalk-faint">{r.roleCode}</code>
                        {r.builtin ? <Badge tone="plain">内置</Badge> : <Badge tone="warn">自定义</Badge>}
                      </div>
                      <p className="mt-0.5 max-w-[52ch] text-2xs leading-snug text-chalk-faint">
                        {r.description || '—'}
                      </p>
                    </td>
                    <td className="text-xs text-chalk-dim">{scopeLabel(r.scopeType)}</td>
                    <td className="text-xs text-chalk-dim">{scopeLabel(r.maxScopeType)}</td>
                    <td className="tabular right text-sm text-chalk">{r.permissions.length}</td>
                    <td className="tabular right text-sm text-chalk-dim">{r.grantCount}</td>
                    <td>
                      {r.enabled ? <Badge tone="ok">启用</Badge> : <Badge tone="danger">停用</Badge>}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <Button
                        size="sm"
                        variant="quiet"
                        onClick={(e) => {
                          e.stopPropagation()
                          navigate(`/roles/${r.roleId}`)
                        }}
                      >
                        权限
                      </Button>
                    </td>
                  </tr>
                ))}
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
        <EmptyState title="没有匹配的角色" hint="清空关键词再试。" />
      )}

      <Modal
        open={open}
        title="新建角色"
        description="新建角色的权限集为空——这是有意的：先建壳，再逐个勾选权限点。避免「一建就带一堆权限」。"
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button variant="quiet" onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button variant="primary" loading={busy} onClick={submit}>
              创建
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="角色编码"
            htmlFor="role-code"
            required
            hint="小写字母开头，3–32 位；创建后不可改"
            className="sm:col-span-2"
          >
            <Input
              id="role-code"
              value={form.roleCode}
              onChange={(e) => setForm({ ...form, roleCode: e.target.value })}
              placeholder="campus_auditor"
            />
          </Field>
          <Field label="角色名称" htmlFor="role-name" required>
            <Input
              id="role-name"
              value={form.roleName}
              onChange={(e) => setForm({ ...form, roleName: e.target.value })}
              placeholder="校区审核员"
            />
          </Field>
          <Field label="默认数据范围" htmlFor="role-scope" required>
            <Select
              id="role-scope"
              value={form.scopeType}
              onChange={(e) => {
                const next = e.target.value as ScopeType
                setForm({
                  ...form,
                  scopeType: next,
                  maxScopeType: scopeRank(form.maxScopeType) < scopeRank(next) ? next : form.maxScopeType,
                })
              }}
            >
              {SCOPES.map((s) => (
                <option key={s} value={s}>
                  {SCOPE_META[s].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="最宽可授予范围"
            htmlFor="role-max-scope"
            required
            hint="授予时不得超过该上限"
            className="sm:col-span-2"
          >
            <Select
              id="role-max-scope"
              value={form.maxScopeType}
              onChange={(e) => setForm({ ...form, maxScopeType: e.target.value as ScopeType })}
            >
              {maxOptions.map((s) => (
                <option key={s} value={s}>
                  {SCOPE_META[s].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="说明" htmlFor="role-desc" className="sm:col-span-2">
            <Input
              id="role-desc"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="这个角色解决什么问题"
            />
          </Field>
        </div>

        {err ? (
          <div className="mt-4 border border-seal/40 bg-seal/[0.05] px-3 py-2" role="alert">
            <div className="flex items-center gap-2">
              <Badge tone="danger">{err.status || 'ERR'}</Badge>
              <code className="text-2xs text-seal">{err.code}</code>
            </div>
            <p className="mt-1 text-xs text-chalk-dim">{err.message}</p>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
