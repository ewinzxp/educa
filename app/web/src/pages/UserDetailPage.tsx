import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { PageHead, Section } from '@/components/layout/PageHead'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  KeyValue,
  Select,
  Skeleton,
} from '@/components/ui/primitives'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { ApiError } from '@/api/client'
import { getUser, grantRole, listRoles, revokeRole, updateUserStatus } from '@/api/api'
import { SCOPE_META, scopeLabel, scopeRank } from '@/constants/roles'
import { ORG_TREE } from '@/constants/org'
import { dateTime, relative } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'
import type { ScopeType, UserRoleGrant } from '@/types'

export function UserDetailPage() {
  const { userId } = useParams()
  const id = Number(userId)
  const { has, me } = useAuth()
  const toast = useToast()

  const detailQ = useAsync(() => getUser(id), [id])
  const rolesQ = useAsync(() => listRoles({ pageSize: 100 }), [], { skip: !has('P050') })

  const [grantOpen, setGrantOpen] = useState(false)
  const [revokeTarget, setRevokeTarget] = useState<UserRoleGrant | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  const [form, setForm] = useState({ roleCode: '', scopeType: 'self' as ScopeType, scopeId: '0' })

  const isSelf = me?.userId === id
  const target = detailQ.data

  /** 角色权限并集大小。角色定义不可用（缺 P050）时返回 null，不猜测。 */
  const unionCount = (() => {
    if (!target || !rolesQ.data) return null
    const set = new Set<string>()
    rolesQ.data.list
      .filter((r) => target.roleCodes.includes(r.roleCode))
      .forEach((r) => r.permissions.forEach((p) => set.add(p)))
    return set.size
  })()

  const selectedRole = useMemo(
    () => rolesQ.data?.list.find((r) => r.roleCode === form.roleCode),
    [rolesQ.data, form.roleCode],
  )

  const scopeOptions = useMemo(() => {
    const max = selectedRole?.maxScopeType ?? 'self'
    return (['self', 'campus', 'institution', 'all'] as ScopeType[]).filter(
      (s) => scopeRank(s) <= scopeRank(max),
    )
  }, [selectedRole])

  const scopeNodes = useMemo(() => {
    if (form.scopeType === 'institution') {
      return ORG_TREE.map((i) => ({ id: i.institutionId, name: i.name }))
    }
    if (form.scopeType === 'campus') {
      return ORG_TREE.flatMap((i) => i.campuses.map((c) => ({ id: c.campusId, name: `${i.name} · ${c.name}` })))
    }
    return []
  }, [form.scopeType])

  const openGrant = () => {
    setErr(null)
    setForm({ roleCode: '', scopeType: 'self', scopeId: '0' })
    setGrantOpen(true)
  }

  const submitGrant = async () => {
    if (!form.roleCode) {
      setErr(new ApiError(422, 'VALIDATION_ERROR', '请选择角色'))
      return
    }
    setBusy(true)
    setErr(null)
    try {
      await grantRole(id, {
        roleCode: form.roleCode,
        scopeType: form.scopeType,
        scopeId: form.scopeType === 'self' || form.scopeType === 'all' ? 0 : Number(form.scopeId),
      })
      toast.push('角色已授予', 'ok')
      setGrantOpen(false)
      detailQ.reload()
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN_ERROR', String(e)))
    } finally {
      setBusy(false)
    }
  }

  const doRevoke = async () => {
    if (!revokeTarget) return
    setBusy(true)
    setErr(null)
    try {
      await revokeRole(id, revokeTarget.grantId)
      toast.push('已撤销，记录保留为历史授予', 'ok')
      setRevokeTarget(null)
      detailQ.reload()
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN_ERROR', String(e)))
    } finally {
      setBusy(false)
    }
  }

  const toggleStatus = async () => {
    if (!target) return
    setBusy(true)
    try {
      await updateUserStatus(id, target.status === 'active' ? 'disabled' : 'active')
      toast.push(target.status === 'active' ? '账号已停用' : '账号已启用', 'ok')
      detailQ.reload()
    } catch (e) {
      toast.push(e instanceof ApiError ? `${e.code}：${e.message}` : '操作失败', 'danger')
    } finally {
      setBusy(false)
    }
  }

  if (detailQ.loading) return <Skeleton rows={8} />
  if (detailQ.error) return <ErrorState error={detailQ.error} onRetry={detailQ.reload} />
  if (!target) return <EmptyState title="用户不存在" />

  return (
    <div className="animate-rise">
      <PageHead
        crumb="用户详情"
        title={target.nickname}
        lede={
          isSelf
            ? '这是你自己的账号。角色授予按钮被禁用——自我授予会被服务端以 SELF_GRANT_FORBIDDEN 拒绝。'
            : '角色授予携带生效范围；撤销写时间戳而不删行，历史可追溯。'
        }
        meta={
          <>
            <span className="tabular text-2xs text-chalk-faint">#{target.userId}</span>
            {target.status === 'active' ? (
              <Badge tone="ok">启用</Badge>
            ) : (
              <Badge tone="danger">停用</Badge>
            )}
            {isSelf ? <Badge tone="warn">这是你</Badge> : null}
          </>
        }
        actions={
          <>
            <Link to="/users">
              <Button variant="quiet">返回列表</Button>
            </Link>
            {has('P048') ? (
              <Button
                variant={target.status === 'active' ? 'danger' : 'default'}
                loading={busy}
                onClick={toggleStatus}
              >
                {target.status === 'active' ? '停用账号' : '启用账号'}
              </Button>
            ) : null}
            {has('P049') ? (
              <Button variant="primary" disabled={isSelf} onClick={openGrant}>
                授予角色
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <Section title="账号信息">
          <div className="border-t border-rule pt-4">
            <KeyValue
              items={[
                { k: '昵称', v: target.nickname },
                { k: '用户 ID', v: <span className="tabular">#{target.userId}</span> },
                { k: '手机号', v: <span className="tabular">{target.phone ?? '—'}</span> },
                { k: '邮箱', v: target.email ?? '—' },
                { k: '机构', v: target.institutionName },
                { k: '校区', v: target.campusName ?? '—' },
                { k: '数据范围', v: scopeLabel(target.scopeType) },
                { k: '最近登录', v: relative(target.lastLoginAt) },
                { k: '创建时间', v: dateTime(target.createdAt) },
                { k: '启用状态', v: target.status === 'active' ? '启用' : '停用' },
              ]}
            />
          </div>
          <div className="mt-4 border border-rule-faint bg-board-deep/40 px-3 py-2.5">
            <div className="text-2xs uppercase tracking-[0.12em] text-chalk-faint">权限并集</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="tabular text-lg text-chalk">{unionCount ?? '—'}</span>
              <span className="text-2xs text-chalk-faint">
                个权限点（多角色取并集；为 0 时任何需权限的端点都返回 NO_ROLE_ASSIGNED）
              </span>
            </div>
          </div>
        </Section>

        <Section
          title="生效中的授予"
          hint="一条授予 = 角色 + 生效范围。范围不允许超过角色的 max_scope_type。"
          actions={<span className="tabular text-2xs text-chalk-faint">{target.activeGrants.length} 条</span>}
        >
          {target.activeGrants.length === 0 ? (
            <EmptyState
              title="没有任何生效角色"
              hint="这个账号目前只能访问匿名端点。授予任意角色后导航才会解锁。"
            />
          ) : (
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>角色</th>
                    <th>生效范围</th>
                    <th>节点</th>
                    <th>授予人</th>
                    <th>授予时间</th>
                    <th className="w-[60px]" />
                  </tr>
                </thead>
                <tbody>
                  {target.activeGrants.map((g) => (
                    <tr key={g.grantId}>
                      <td>
                        <span className="text-sm text-chalk">{g.roleName}</span>
                        <code className="ml-2 text-2xs text-chalk-faint">{g.roleCode}</code>
                      </td>
                      <td>
                        <Badge tone="warn">{scopeLabel(g.scopeType)}</Badge>
                      </td>
                      <td className="text-xs text-chalk-dim">{g.scopeName}</td>
                      <td className="text-xs text-chalk-faint">{g.grantedByName ?? '系统'}</td>
                      <td className="tabular text-2xs text-chalk-faint">{dateTime(g.grantedAt)}</td>
                      <td className="text-right">
                        {has('P049') ? (
                          <Button
                            size="sm"
                            variant="quiet"
                            disabled={isSelf}
                            onClick={() => {
                              setErr(null)
                              setRevokeTarget(g)
                            }}
                          >
                            撤销
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-6">
            <Section title="历史授予" hint="撤销只写时间戳，不删行——所以这里始终能看到它曾经存在">
              {target.grantHistory.length === 0 ? (
                <p className="text-xs text-chalk-faint">没有已撤销的授予。</p>
              ) : (
                <div className="table-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>角色</th>
                        <th>范围</th>
                        <th>授予</th>
                        <th>撤销</th>
                        <th>原因</th>
                      </tr>
                    </thead>
                    <tbody>
                      {target.grantHistory.map((g) => (
                        <tr key={g.grantId} className="opacity-70">
                          <td className="text-sm text-chalk-dim">{g.roleName}</td>
                          <td className="text-xs text-chalk-faint">{scopeLabel(g.scopeType)}</td>
                          <td className="tabular text-2xs text-chalk-faint">{dateTime(g.grantedAt)}</td>
                          <td className="tabular text-2xs text-chalk-faint">{dateTime(g.revokedAt)}</td>
                          <td className="text-xs text-chalk-faint">{g.revokeReason ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Section>
          </div>
        </Section>
      </div>

      <Modal
        open={grantOpen}
        title={`为 ${target.nickname} 授予角色`}
        description="可授予的范围上限由角色的 max_scope_type 决定；超出上限会被服务端以 ROLE_SCOPE_INVALID 拒绝。"
        onClose={() => setGrantOpen(false)}
        footer={
          <>
            <Button variant="quiet" onClick={() => setGrantOpen(false)}>
              取消
            </Button>
            <Button variant="primary" loading={busy} onClick={submitGrant}>
              授予
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="角色" htmlFor="grant-role" required>
            <Select
              id="grant-role"
              value={form.roleCode}
              onChange={(e) => {
                const r = rolesQ.data?.list.find((x) => x.roleCode === e.target.value)
                setForm({
                  ...form,
                  roleCode: e.target.value,
                  scopeType: r ? r.scopeType : 'self',
                  scopeId: '0',
                })
              }}
            >
              <option value="">选择角色</option>
              {rolesQ.data?.list.map((r) => (
                <option key={r.roleCode} value={r.roleCode} disabled={!r.enabled}>
                  {r.roleName}（{r.roleCode}）{r.enabled ? '' : ' · 已停用'}
                </option>
              ))}
            </Select>
          </Field>

          {selectedRole ? (
            <p className="text-2xs leading-relaxed text-chalk-faint">
              默认范围 {scopeLabel(selectedRole.scopeType)}，最宽可授予 {scopeLabel(selectedRole.maxScopeType)}。
              当前持有 {selectedRole.permissions.length} 个权限点。
            </p>
          ) : null}

          <Field label="生效范围" htmlFor="grant-scope" required>
            <Select
              id="grant-scope"
              value={form.scopeType}
              onChange={(e) => setForm({ ...form, scopeType: e.target.value as ScopeType, scopeId: '0' })}
            >
              {scopeOptions.map((s) => (
                <option key={s} value={s}>
                  {SCOPE_META[s].label}
                </option>
              ))}
            </Select>
          </Field>

          {scopeNodes.length > 0 ? (
            <Field
              label={form.scopeType === 'campus' ? '校区节点' : '机构节点'}
              htmlFor="grant-node"
              required
              hint="节点必须落在你可管理的范围内"
            >
              <Select
                id="grant-node"
                value={form.scopeId}
                onChange={(e) => setForm({ ...form, scopeId: e.target.value })}
              >
                <option value="0">选择节点</option>
                {scopeNodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}

          {err ? (
            <div className="border border-seal/40 bg-seal/[0.05] px-3 py-2" role="alert">
              <div className="flex items-center gap-2">
                <Badge tone="danger">{err.status || 'ERR'}</Badge>
                <code className="text-2xs text-seal">{err.code}</code>
              </div>
              <p className="mt-1 text-xs text-chalk-dim">{err.message}</p>
            </div>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={revokeTarget !== null}
        title="撤销这条授予？"
        description="撤销是写时间戳：记录保留在历史授予里，随时可查是谁在何时撤销的。"
        width="sm"
        onClose={() => setRevokeTarget(null)}
        footer={
          <>
            <Button variant="quiet" onClick={() => setRevokeTarget(null)}>
              取消
            </Button>
            <Button variant="danger" loading={busy} onClick={doRevoke}>
              确认撤销
            </Button>
          </>
        }
      >
        {revokeTarget ? (
          <div className="flex flex-col gap-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-chalk-faint">角色</span>
              <span className="text-chalk">
                {revokeTarget.roleName}（{revokeTarget.roleCode}）
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-chalk-faint">范围</span>
              <span className="text-chalk">
                {scopeLabel(revokeTarget.scopeType)} · {revokeTarget.scopeName}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-chalk-faint">授予时间</span>
              <span className="tabular text-chalk-dim">{dateTime(revokeTarget.grantedAt)}</span>
            </div>
            {revokeTarget.roleCode === 'platform_admin' ? (
              <p className="mt-2 border border-seal/40 px-3 py-2 text-xs text-seal">
                平台上只剩一名超管时，这一步会被 409 LAST_ADMIN_PROTECTED 拒绝。
              </p>
            ) : null}
          </div>
        ) : null}
        {err ? <p className="mt-3 text-xs text-seal">{err.code}：{err.message}</p> : null}
      </Modal>
    </div>
  )
}
