import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { PageHead, Section } from '@/components/layout/PageHead'
import {
  Badge,
  Button,
  ErrorState,
  Field,
  Input,
  Select,
  Skeleton,
  Switch,
} from '@/components/ui/primitives'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { ApiError } from '@/api/client'
import { getRole, listRoles, updateRole, updateRolePermissions } from '@/api/api'
import { GROUPS, GROUP_META, PERMISSIONS, PERMISSION_BY_NO } from '@/constants/permissions'
import { SCOPES, SCOPE_META, scopeLabel, scopeRank } from '@/constants/roles'
import { cn } from '@/lib/cn'
import { useAsync } from '@/lib/useAsync'
import type { ScopeType } from '@/types'

export function RoleDetailPage() {
  const { roleId } = useParams()
  const id = Number(roleId)
  const { has, me } = useAuth()
  const toast = useToast()

  const roleQ = useAsync(() => getRole(id), [id])
  const allQ = useAsync(() => listRoles({ pageSize: 100 }), [id])

  const role = roleQ.data
  const [draft, setDraft] = useState<Set<string>>(new Set())
  const [draftOf, setDraftOf] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [edit, setEdit] = useState({
    roleName: '',
    scopeType: 'self' as ScopeType,
    maxScopeType: 'self' as ScopeType,
    enabled: true,
  })

  /**
   * 在渲染期同步 draft，而不是放进 useEffect。
   * 放 effect 里的话，数据到达后会先提交一帧 draft 为空的界面：
   * 比例显示「0/54 权限点」，差集算成「+0 / −32」，保存按钮一帧内处于可点状态。
   * 渲染期 setState 会让 React 在提交前重跑一次渲染，这一帧不会进 DOM。
   * 只在 roleId 变化时同步，避免自己保存后的 reload 覆盖尚未提交的勾选。
   */
  if (role && draftOf !== role.roleId) {
    setDraftOf(role.roleId)
    setDraft(new Set(role.permissions))
  }

  const isOwnRole = Boolean(role && me?.roleCodes.includes(role.roleCode))
  const isAdminRole = role?.roleCode === 'platform_admin'
  const canEdit = has('P051') && !isAdminRole && !isOwnRole

  const dirty = useMemo(() => {
    if (!role) return { added: [] as string[], removed: [] as string[] }
    const base = new Set(role.permissions)
    const added = [...draft].filter((n) => !base.has(n)).sort()
    const removed = [...base].filter((n) => !draft.has(n)).sort()
    return { added, removed }
  }, [draft, role])

  const toggle = (no: string) => {
    if (!canEdit) return
    setDraft((prev) => {
      const next = new Set(prev)
      if (next.has(no)) next.delete(no)
      else next.add(no)
      return next
    })
  }

  const setGroup = (group: string, on: boolean) => {
    if (!canEdit) return
    setDraft((prev) => {
      const next = new Set(prev)
      for (const p of PERMISSIONS.filter((x) => x.group === group)) {
        if (on) next.add(p.no)
        else next.delete(p.no)
      }
      return next
    })
  }

  const save = async () => {
    if (!role) return
    setSaving(true)
    setErr(null)
    try {
      const codes = [...draft].sort().map((n) => PERMISSION_BY_NO[n].code)
      const res = await updateRolePermissions(role.roleId, codes)
      toast.push(`已保存：新增 ${res.added.length}，移除 ${res.removed.length}，共 ${res.total}`, 'ok')
      roleQ.reload()
      allQ.reload()
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN_ERROR', String(e)))
    } finally {
      setSaving(false)
    }
  }

  const submitEdit = async () => {
    if (!role) return
    setSaving(true)
    setErr(null)
    try {
      await updateRole(role.roleId, {
        roleName: edit.roleName.trim(),
        scopeType: edit.scopeType,
        maxScopeType: edit.maxScopeType,
        enabled: edit.enabled,
      })
      toast.push('角色信息已更新', 'ok')
      setEditOpen(false)
      roleQ.reload()
      allQ.reload()
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, 'UNKNOWN_ERROR', String(e)))
    } finally {
      setSaving(false)
    }
  }

  if (roleQ.loading) return <Skeleton rows={8} />
  if (roleQ.error) return <ErrorState error={roleQ.error} onRetry={roleQ.reload} />
  if (!role) return null

  const roles = allQ.data?.list ?? []

  return (
    <div className="animate-rise">
      <PageHead
        crumb="角色详情"
        title={role.roleName}
        lede={role.description || '这个角色没有写说明。'}
        meta={
          <>
            <code className="text-2xs text-chalk-faint">{role.roleCode}</code>
            {role.builtin ? <Badge tone="plain">内置</Badge> : <Badge tone="warn">自定义</Badge>}
            <Badge tone="info">默认 {scopeLabel(role.scopeType)}</Badge>
            <Badge tone="info">上限 {scopeLabel(role.maxScopeType)}</Badge>
            <span className="tabular text-2xs text-chalk-faint">
              {draft.size}/54 权限点 · {role.grantCount} 人持有
            </span>
          </>
        }
        actions={
          <>
            <Link to="/roles">
              <Button variant="quiet">返回列表</Button>
            </Link>
            {has('P053') ? (
              <Button
                onClick={() => {
                  setEdit({
                    roleName: role.roleName,
                    scopeType: role.scopeType,
                    maxScopeType: role.maxScopeType,
                    enabled: role.enabled,
                  })
                  setErr(null)
                  setEditOpen(true)
                }}
              >
                编辑角色
              </Button>
            ) : null}
          </>
        }
      />

      {!canEdit ? (
        <div className="mb-4 border border-yellow/30 bg-yellow/[0.04] px-3 py-2 text-xs text-yellow/90">
          {isAdminRole
            ? '平台超管的权限集不可通过接口改写——否则任一超管都能给自己加权限，等于没有边界。'
            : isOwnRole
              ? '这是你自己所属的角色。修改它会构成变相自我提权，服务端以 SELF_GRANT_FORBIDDEN 拒绝。'
              : '当前身份缺少 P051 system:role:update_permissions，矩阵为只读。'}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Section
          title="权限点配置"
          hint="按域分组勾选。保存时全量覆盖：未勾选的一律解除，幂等可重复执行。"
          actions={
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="quiet"
                disabled={!canEdit || (dirty.added.length === 0 && dirty.removed.length === 0)}
                onClick={() => setDraft(new Set(role.permissions))}
              >
                重置
              </Button>
              <Button
                size="sm"
                variant="primary"
                loading={saving}
                disabled={!canEdit || (dirty.added.length === 0 && dirty.removed.length === 0)}
                onClick={save}
              >
                保存
                {dirty.added.length + dirty.removed.length > 0
                  ? `（+${dirty.added.length} / −${dirty.removed.length}）`
                  : ''}
              </Button>
            </div>
          }
        >
          {err ? (
            <div className="mb-3 border border-seal/40 bg-seal/[0.05] px-3 py-2" role="alert">
              <div className="flex items-center gap-2">
                <Badge tone="danger">{err.status || 'ERR'}</Badge>
                <code className="text-2xs text-seal">{err.code}</code>
                <span className="text-xs text-chalk-dim">{err.message}</span>
              </div>
            </div>
          ) : null}

          <div className="flex flex-col divide-y divide-[rgba(232,235,227,0.07)] border-y border-rule">
            {GROUPS.map((g) => {
              const list = PERMISSIONS.filter((p) => p.group === g)
              const held = list.filter((p) => draft.has(p.no)).length
              const full = held === list.length
              return (
                <div key={g} className="py-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="w-6 text-2xs text-chalk-faint">{g}</span>
                    <span className="text-xs text-chalk">{GROUP_META[g].label}</span>
                    <span className="tabular text-2xs text-chalk-faint">
                      {held}/{list.length} · {GROUP_META[g].range}
                    </span>
                    <span className="hidden text-2xs text-chalk-faint sm:inline">
                      {GROUP_META[g].note}
                    </span>
                    <span className="grow" />
                    <Button
                      size="sm"
                      variant="quiet"
                      disabled={!canEdit}
                      onClick={() => setGroup(g, !full)}
                    >
                      {full ? '全不选' : '全选'}
                    </Button>
                  </div>
                  <ul className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
                    {list.map((p) => {
                      const on = draft.has(p.no)
                      return (
                        <li key={p.no}>
                          <button
                            type="button"
                            onClick={() => toggle(p.no)}
                            aria-pressed={on}
                            aria-disabled={!canEdit}
                            className={cn(
                              'group flex w-full items-center gap-2 rounded-sm px-1.5 py-1 text-left transition-colors duration-150',
                              canEdit ? 'hover:bg-white/[0.035]' : 'cursor-default',
                              !canEdit && 'opacity-80',
                            )}
                          >
                            <span
                              className={cn(
                                'grid h-3.5 w-3.5 shrink-0 place-items-center rounded-[1px] border text-[9px] transition-all duration-150',
                                on
                                  ? 'border-yellow bg-yellow text-board'
                                  : 'border-rule text-transparent',
                                canEdit && 'group-hover:scale-110',
                              )}
                            >
                              {on ? '✓' : ''}
                            </span>
                            <span className="tabular w-9 shrink-0 text-2xs text-chalk-faint">
                              {p.no}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-xs text-chalk-dim">
                              {p.name}
                            </span>
                            <code className="hidden shrink-0 text-[10px] text-chalk-faint lg:inline">
                              {p.code}
                            </code>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )
            })}
          </div>
        </Section>

        <Section
          title="全局对照"
          hint="8 个角色 × 54 个权限点。当前角色高亮，实心点表示持有。"
        >
          <div className="overflow-x-auto border border-rule">
            <table className="mx">
              <thead>
                <tr>
                  <th className="role">角色</th>
                  {GROUPS.map((g) => (
                    <th key={g} className="grp" colSpan={GROUP_META[g].count}>
                      {g}
                    </th>
                  ))}
                </tr>
                <tr>
                  <th className="role" />
                  {PERMISSIONS.map((p) => (
                    <th key={p.no} className="code" title={`${p.no} ${p.code} ${p.name}`}>
                      <span>{p.no.slice(1)}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {roles.map((r) => (
                  <tr key={r.roleId} className={r.roleId === role.roleId ? 'bg-yellow/[0.05]' : ''}>
                    <th>
                      <Link
                        to={`/roles/${r.roleId}`}
                        className={cn(
                          'flex items-center gap-1.5 py-1.5 text-xs',
                          r.roleId === role.roleId ? 'text-yellow' : 'text-chalk-dim hover:text-chalk',
                        )}
                      >
                        <span className="truncate">{r.roleName}</span>
                        <span className="tabular ml-auto text-[10px] text-chalk-faint">
                          {r.permissions.length}
                        </span>
                      </Link>
                    </th>
                    {PERMISSIONS.map((p) => {
                      const on = r.permissions.includes(p.no)
                      return (
                        <td key={p.no}>
                          <i
                            className={cn('mx-cell', on && 'on')}
                            title={`${r.roleName} · ${p.no} ${p.code}${on ? '' : '（未授予）'}`}
                          />
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-chalk-faint">
            <span className="flex items-center gap-1.5">
              <i className="mx-cell on" /> 已授予
            </span>
            <span className="flex items-center gap-1.5">
              <i className="mx-cell" /> 未授予
            </span>
            <span>列头数字为权限点编号后三位</span>
          </div>
        </Section>
      </div>

      <Modal
        open={editOpen}
        title={`编辑 ${role.roleName}`}
        description="内置角色可改名与调范围，不可改编码、不可删除。平台超管角色不可停用。"
        onClose={() => setEditOpen(false)}
        footer={
          <>
            <Button variant="quiet" onClick={() => setEditOpen(false)}>
              取消
            </Button>
            <Button variant="primary" loading={saving} onClick={submitEdit}>
              保存
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="角色名称" htmlFor="edit-name" required>
            <Input
              id="edit-name"
              value={edit.roleName}
              onChange={(e) => setEdit({ ...edit, roleName: e.target.value })}
            />
          </Field>
          <Field label="默认数据范围" htmlFor="edit-scope">
            <Select
              id="edit-scope"
              value={edit.scopeType}
              onChange={(e) => {
                const next = e.target.value as ScopeType
                setEdit({
                  ...edit,
                  scopeType: next,
                  maxScopeType: scopeRank(edit.maxScopeType) < scopeRank(next) ? next : edit.maxScopeType,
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
          <Field label="最宽可授予范围" htmlFor="edit-max">
            <Select
              id="edit-max"
              value={edit.maxScopeType}
              onChange={(e) => setEdit({ ...edit, maxScopeType: e.target.value as ScopeType })}
            >
              {SCOPES.filter((s) => scopeRank(s) >= scopeRank(edit.scopeType)).map((s) => (
                <option key={s} value={s}>
                  {SCOPE_META[s].label}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex items-center justify-between border-t border-rule pt-3">
            <div>
              <div className="text-xs text-chalk-dim">启用该角色</div>
              <p className="text-2xs text-chalk-faint">停用后立即视为无该角色，不追溯历史操作。</p>
            </div>
            <Switch
              checked={edit.enabled}
              label="启用该角色"
              disabled={isAdminRole}
              onChange={(v) => setEdit({ ...edit, enabled: v })}
            />
          </div>
          {err ? (
            <div className="border border-seal/40 bg-seal/[0.05] px-3 py-2">
              <code className="text-2xs text-seal">{err.code}</code>
              <span className="ml-2 text-xs text-chalk-dim">{err.message}</span>
            </div>
          ) : null}
        </div>
      </Modal>
    </div>
  )
}
