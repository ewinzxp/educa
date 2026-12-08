import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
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
import { createUser, listUsers } from '@/api/api'
import { ROLE_DEFS, scopeLabel } from '@/constants/roles'
import { ORG_TREE } from '@/constants/org'
import { useAsync, useDebounced } from '@/lib/useAsync'
import type { UserStatus } from '@/types'

export function UsersPage() {
  const { has, me } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState<UserStatus | ''>('')
  const [roleCode, setRoleCode] = useState('')
  const [institutionId, setInstitutionId] = useState('')

  const kw = useDebounced(keyword)

  const query = useAsync(
    () =>
      listUsers({
        pageNo,
        pageSize,
        keyword: kw,
        status,
        roleCode,
        institutionId: institutionId ? Number(institutionId) : undefined,
      }),
    [pageNo, pageSize, kw, status, roleCode, institutionId],
  )

  const [open, setOpen] = useState(false)
  // 超管没有所属机构（`institutionId` 为 null），默认取机构树的第一个：
  // 后端要求 institutionId 落在可管理范围内，留空会直接 400。
  const defaultInstitutionId = String(me?.institutionId ?? ORG_TREE[0].institutionId)
  const [form, setForm] = useState({
    nickname: '',
    phone: '',
    email: '',
    institutionId: defaultInstitutionId,
    campusId: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<ApiError | null>(null)

  const inst = useMemo(
    () => ORG_TREE.find((i) => i.institutionId === Number(form.institutionId)),
    [form.institutionId],
  )

  const submit = async () => {
    setSubmitting(true)
    setFormError(null)
    try {
      const created = await createUser({
        nickname: form.nickname.trim(),
        phone: form.phone.trim() || undefined,
        email: form.email.trim() || undefined,
        institutionId: Number(form.institutionId),
        campusId: form.campusId ? Number(form.campusId) : null,
      })
      toast.push(`已创建 ${created.nickname}（#${created.userId}），初始角色 student`, 'ok')
      setOpen(false)
      setForm({ nickname: '', phone: '', email: '', institutionId: defaultInstitutionId, campusId: '' })
      query.reload()
    } catch (err) {
      const e = err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN_ERROR', String(err))
      setFormError(e)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="animate-rise">
      <PageHead
        crumb="用户"
        title="用户"
        lede="列表本身受数据范围约束：机构管理者只看得到本机构，客服只看得到本校区，学员只看得到自己。"
        meta={
          <>
            <Badge tone="plain">P047 system:user:read</Badge>
            <span className="text-2xs text-chalk-faint">
              你在{scopeLabel(me?.scopeType ?? 'self')}范围内
            </span>
          </>
        }
        actions={
          has('P046') ? (
            <Button variant="primary" onClick={() => setOpen(true)}>
              新建用户
            </Button>
          ) : (
            <Button disabled title="需要 P046 system:user:create">
              新建用户
            </Button>
          )
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          aria-label="搜索用户"
          placeholder="搜索昵称、手机号或邮箱"
          value={keyword}
          onChange={(e) => {
            setKeyword(e.target.value)
            setPageNo(1)
          }}
          className="h-8 w-[248px] py-0"
        />
        <Select
          aria-label="按状态筛选"
          className="h-8 w-[120px] py-0"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as UserStatus | '')
            setPageNo(1)
          }}
        >
          <option value="">全部状态</option>
          <option value="active">启用</option>
          <option value="disabled">停用</option>
        </Select>
        <Select
          aria-label="按角色筛选"
          className="h-8 w-[140px] py-0"
          value={roleCode}
          onChange={(e) => {
            setRoleCode(e.target.value)
            setPageNo(1)
          }}
        >
          <option value="">全部角色</option>
          {ROLE_DEFS.map((r) => (
            <option key={r.code} value={r.code}>
              {r.name}
            </option>
          ))}
        </Select>
        {me?.scopeType === 'all' ? (
          <Select
            aria-label="按机构筛选"
            className="h-8 w-[140px] py-0"
            value={institutionId}
            onChange={(e) => {
              setInstitutionId(e.target.value)
              setPageNo(1)
            }}
          >
            <option value="">全部机构</option>
            {ORG_TREE.map((i) => (
              <option key={i.institutionId} value={i.institutionId}>
                {i.name}
              </option>
            ))}
          </Select>
        ) : null}
        {(keyword || status || roleCode || institutionId) ? (
          <Button
            variant="quiet"
            size="sm"
            onClick={() => {
              setKeyword('')
              setStatus('')
              setRoleCode('')
              setInstitutionId('')
              setPageNo(1)
            }}
          >
            清除筛选
          </Button>
        ) : null}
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
                  <th className="w-[92px]">ID</th>
                  <th>用户</th>
                  <th>联系方式</th>
                  <th>角色</th>
                  <th>组织</th>
                  <th className="w-[90px]">数据范围</th>
                  <th className="w-[70px]">状态</th>
                  <th className="w-[64px]" />
                </tr>
              </thead>
              <tbody>
                {query.data.list.map((u) => (
                  <tr key={u.userId} className={u.userId === me?.userId ? 'bg-white/[0.02]' : ''}>
                    <td className="tabular text-xs text-chalk-faint">#{u.userId}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-chalk">{u.nickname}</span>
                        {u.userId === me?.userId ? <Badge tone="warn">你</Badge> : null}
                      </div>
                    </td>
                    <td className="text-xs text-chalk-faint">
                      <div className="tabular">{u.phone ?? '—'}</div>
                      <div className="truncate">{u.email ?? '—'}</div>
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {u.roleNames.length > 0 ? (
                          u.roleNames.map((r) => (
                            <Badge key={r} tone="info">
                              {r}
                            </Badge>
                          ))
                        ) : (
                          <Badge tone="danger">无角色</Badge>
                        )}
                      </div>
                    </td>
                    <td className="text-xs text-chalk-dim">
                      {u.institutionName ?? '—'}
                      {u.campusName ? <span className="text-chalk-faint"> · {u.campusName}</span> : null}
                    </td>
                    <td className="text-xs text-chalk-dim">
                      {u.scopeType ? scopeLabel(u.scopeType) : '—'}
                    </td>
                    <td>
                      {u.status === 'active' ? (
                        <Badge tone="ok">启用</Badge>
                      ) : (
                        <Badge tone="danger">停用</Badge>
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <Button
                        size="sm"
                        variant="quiet"
                        onClick={() => navigate(`/users/${u.userId}`)}
                      >
                        详情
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
        <EmptyState
          title="这个范围内没有匹配的用户"
          hint="换关键词或清空筛选。若结果始终为空，可能是数据范围把你挡在了外面——这种情况服务端返回空集而非 403。"
          action={
            <Link to="/login">
              <Button size="sm">切换身份</Button>
            </Link>
          }
        />
      )}

      <Modal
        open={open}
        title="新建用户"
        description="服务端只授予 student 角色；其余角色需在用户详情里另行分配。手机与邮箱至少填一项且全局唯一。"
        onClose={() => setOpen(false)}
        footer={
          <>
            <Button variant="quiet" onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button variant="primary" loading={submitting} onClick={submit}>
              创建
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="昵称" htmlFor="nickname" required className="sm:col-span-2">
            <Input
              id="nickname"
              value={form.nickname}
              onChange={(e) => setForm({ ...form, nickname: e.target.value })}
              placeholder="例如 王小舟"
            />
          </Field>
          <Field label="手机号" htmlFor="phone" hint="与邮箱至少填一项">
            <Input
              id="phone"
              inputMode="numeric"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="13800001234"
            />
          </Field>
          <Field label="邮箱" htmlFor="email" hint="全局唯一">
            <Input
              id="email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="name@edu.example"
            />
          </Field>
          <Field label="机构" htmlFor="institution">
            <Select
              id="institution"
              value={form.institutionId}
              onChange={(e) => setForm({ ...form, institutionId: e.target.value, campusId: '' })}
              disabled={me?.scopeType !== 'all'}
            >
              {ORG_TREE.map((i) => (
                <option key={i.institutionId} value={i.institutionId}>
                  {i.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="校区" htmlFor="campus" hint="可不填">
            <Select
              id="campus"
              value={form.campusId}
              onChange={(e) => setForm({ ...form, campusId: e.target.value })}
            >
              <option value="">不指定</option>
              {inst?.campuses.map((c) => (
                <option key={c.campusId} value={c.campusId}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {formError ? (
          <div className="mt-4 border border-seal/40 bg-seal/[0.05] px-3 py-2" role="alert">
            <div className="flex items-center gap-2">
              <Badge tone="danger">{formError.status || 'ERR'}</Badge>
              <code className="text-2xs text-seal">{formError.code}</code>
            </div>
            <p className="mt-1 text-xs text-chalk-dim">{formError.message}</p>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
