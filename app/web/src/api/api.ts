import { request } from './client'
import type {
  Envelope,
  WireAuditLog,
  WireCatalog,
  WireGrant,
  WireMe,
  WirePage,
  WirePermission,
  WireRole,
  WireUser,
} from './wire'
import { PERMISSION_BY_CODE, PERMISSION_BY_NO } from '@/constants/permissions'
import type {
  AuditLog,
  MePermissions,
  Paged,
  Permission,
  PermissionGroup,
  PermissionNo,
  Role,
  ScopeType,
  User,
  UserRoleGrant,
  UserStatus,
} from '@/types'

/* ────────────────────────────────────────────────────────────
 * 转换层：wire → 领域模型
 * 后端字段名与前端字段名的差异只在这一段里出现。
 * ──────────────────────────────────────────────────────────── */

function asScopeType(value: string): ScopeType {
  return value as ScopeType
}

function toGrant(w: WireGrant): UserRoleGrant {
  return {
    grantId: w.grantId,
    roleCode: w.roleCode,
    roleName: w.roleName,
    scopeType: asScopeType(w.scopeType),
    scopeId: w.scopeId,
    scopeName: w.scopeName,
    grantedBy: w.grantedBy,
    grantedByName: w.grantedByName,
    grantedAt: w.grantedAt,
    revokedAt: w.revokedAt,
    revokeReason: w.revokeReason,
    active: w.revokedAt === null,
  }
}

function toStatus(enabled: boolean): UserStatus {
  return enabled ? 'active' : 'disabled'
}

function toUser(w: WireUser): User {
  return {
    userId: w.userId,
    nickname: w.nickname,
    realName: w.realName,
    phone: w.mobile,
    email: w.email,
    gender: w.gender,
    status: toStatus(w.enabled),
    institutionId: w.institutionId,
    institutionName: w.institutionName,
    campusId: w.campusId,
    campusName: w.campusName,
    roleCodes: w.roleCodes ?? [],
    roleNames: w.roleNames ?? [],
    scopeType: w.scopeType ? asScopeType(w.scopeType) : null,
    createdAt: w.createdAt,
  }
}

function toRole(w: WireRole): Role {
  return {
    roleId: w.roleId,
    roleCode: w.roleCode,
    roleName: w.roleName,
    description: w.remark ?? '',
    scopeType: asScopeType(w.scopeType),
    maxScopeType: asScopeType(w.maxScopeType),
    builtin: w.builtin,
    enabled: w.enabled,
    grantCount: w.grantCount,
    permissions: (w.permissions ?? []).map((p) => p.permissionNo),
  }
}

function groupOf(no: PermissionNo): PermissionGroup {
  const n = Number(no.slice(1))
  if (n <= 3) return 'P0'
  if (n <= 35) return 'P1'
  if (n <= 45) return 'P2'
  return 'P3'
}

function toPermission(w: WirePermission): Permission {
  return {
    no: w.permissionNo,
    code: w.permissionCode,
    name: w.permissionName,
    group: PERMISSION_BY_NO[w.permissionNo]?.group ?? groupOf(w.permissionNo),
    domain: w.domain,
    resource: w.resource,
    action: w.action,
    flags: {
      anonymous: w.anonymous,
      self: w.self,
      scope: w.scope,
      admin: w.admin,
    },
  }
}

/** 审计的 `requiredPermission` 是**权限码**，页面按编号索引，这里换回去。 */
function toAuditLog(w: WireAuditLog): AuditLog {
  const mapped = w.requiredPermission ? PERMISSION_BY_CODE[w.requiredPermission] : undefined
  return {
    id: w.auditId,
    userId: w.userId,
    userName: w.userName,
    institutionId: w.institutionId,
    requestId: w.requestId,
    httpMethod: w.httpMethod,
    pathTemplate: w.pathTemplate,
    requiredPermission: mapped ? mapped.no : null,
    result: w.result,
    denyType: (w.denyType as AuditLog['denyType']) ?? null,
    detail: w.detail,
    clientIp: w.clientIp,
    createdAt: w.createdAt,
  }
}

function toMe(w: WireMe): MePermissions {
  return {
    userId: w.userId,
    nickname: w.nickname,
    institutionId: w.institutionId,
    institutionName: w.institutionName,
    campusName: w.campusName,
    institutionContexts: w.institutionContexts,
    roleCodes: w.roleCodes,
    roleNames: w.roleNames,
    scopeType: asScopeType(w.scopeType),
    permissions: w.permissions,
    permissionNos: w.permissionNos,
    anonymousPermissions: w.anonymousPermissions,
    anonymousPermissionNos: w.anonymousPermissionNos,
  }
}

/* ────────────────────────────────────────────────────────────
 * 查询与请求体
 * ──────────────────────────────────────────────────────────── */

export interface RoleQuery {
  pageNo?: number
  pageSize?: number
  keyword?: string
  enabled?: boolean
}

export interface UserQuery {
  pageNo?: number
  pageSize?: number
  keyword?: string
  /** 后端只接受布尔 `enabled`，状态枚举在转换层折成布尔 */
  status?: UserStatus | ''
  roleCode?: string
  institutionId?: number
}

export interface AuditQuery {
  pageNo?: number
  pageSize?: number
  userId?: number
  result?: 'allow' | 'deny' | ''
  /** `YYYY-MM-DD HH:mm:ss`，两端都是闭区间 */
  from?: string
  to?: string
}

export interface PermissionQuery {
  pageNo?: number
  pageSize?: number
  group?: PermissionGroup | ''
  domain?: string
  keyword?: string
}

export interface PermissionsResponse extends Paged<Permission> {
  total: number
  filtered: number
  groups: {
    key: PermissionGroup
    count: number
    permissions: Permission[]
  }[]
}

export interface UserDetail extends User {
  activeGrants: UserRoleGrant[]
  grantHistory: UserRoleGrant[]
}

export interface RolePermissionResult {
  added: PermissionNo[]
  removed: PermissionNo[]
  total: number
}

export interface CreateUserPayload {
  nickname: string
  phone?: string
  email?: string
  institutionId?: number
  campusId?: number | null
}

export interface CreateRolePayload {
  roleCode: string
  roleName: string
  scopeType: ScopeType
  maxScopeType?: ScopeType
  description?: string
}

export interface UpdateRolePayload {
  roleName?: string
  scopeType?: ScopeType
  maxScopeType?: ScopeType
  enabled?: boolean
  description?: string
}

export interface GrantPayload {
  roleCode: string
  scopeType: ScopeType
  scopeId: number
}

/* ────────────────────────────────────────────────────────────
 * 角色
 * ──────────────────────────────────────────────────────────── */

export async function listRoles(q: RoleQuery = {}): Promise<Paged<Role>> {
  const data = await request<WirePage<WireRole>>('/roles', { query: { ...q } })
  return { ...data, list: data.list.map(toRole) }
}

export async function getRole(roleId: number): Promise<Role> {
  return toRole(await request<WireRole>(`/roles/${roleId}`))
}

export async function createRole(payload: CreateRolePayload): Promise<Role> {
  return toRole(
    await request<WireRole>('/roles', {
      method: 'POST',
      body: {
        roleCode: payload.roleCode,
        roleName: payload.roleName,
        scopeType: payload.scopeType,
        maxScopeType: payload.maxScopeType,
        remark: payload.description,
      },
    }),
  )
}

export async function updateRole(roleId: number, payload: UpdateRolePayload): Promise<Role> {
  return toRole(
    await request<WireRole>(`/roles/${roleId}`, {
      method: 'PUT',
      body: {
        roleName: payload.roleName,
        scopeType: payload.scopeType,
        maxScopeType: payload.maxScopeType,
        enabled: payload.enabled,
        remark: payload.description,
      },
    }),
  )
}

export async function updateRolePermissions(
  roleId: number,
  permissionCodes: string[],
): Promise<RolePermissionResult> {
  const data = await request<{ added: string[]; removed: string[]; total: number }>(
    `/roles/${roleId}/permissions`,
    { method: 'PUT', body: { permissionCodes } },
  )
  const toNos = (codes: string[]) =>
    codes
      .map((code) => PERMISSION_BY_CODE[code]?.no)
      .filter((no): no is PermissionNo => Boolean(no))
      .sort()
  return { added: toNos(data.added), removed: toNos(data.removed), total: data.total }
}

/* ────────────────────────────────────────────────────────────
 * 用户
 * ──────────────────────────────────────────────────────────── */

export async function listUsers(q: UserQuery = {}): Promise<Paged<User>> {
  const data = await request<WirePage<WireUser>>('/users', {
    query: {
      pageNo: q.pageNo,
      pageSize: q.pageSize,
      keyword: q.keyword,
      roleCode: q.roleCode,
      institutionId: q.institutionId,
      // 后端只认布尔；空值表示「全部状态」，不能折成 false
      enabled: !q.status ? undefined : q.status === 'active',
    },
  })
  return { ...data, list: data.list.map(toUser) }
}

export async function getUser(userId: number): Promise<UserDetail> {
  const wire = await request<WireUser>(`/users/${userId}`)
  const grants = (wire.roles ?? []).map(toGrant)
  return {
    ...toUser(wire),
    activeGrants: grants.filter((g) => g.active),
    grantHistory: grants.filter((g) => !g.active),
  }
}

export async function createUser(
  payload: CreateUserPayload,
): Promise<User & { initialGrant: UserRoleGrant }> {
  const wire = await request<{
    userId: number
    nickname: string
    roles: { roleCode: string; scopeType: string; scopeId: number }[]
  }>('/users', {
    method: 'POST',
    body: {
      nickname: payload.nickname,
      mobile: payload.phone,
      email: payload.email,
      institutionId: payload.institutionId,
      campusId: payload.campusId,
    },
  })
  const first = wire.roles[0]
  return {
    userId: wire.userId,
    nickname: wire.nickname,
    realName: null,
    phone: payload.phone ?? null,
    email: payload.email ?? null,
    gender: null,
    status: 'active',
    institutionId: payload.institutionId ?? null,
    institutionName: null,
    campusId: payload.campusId ?? null,
    campusName: null,
    roleCodes: wire.roles.map((r) => r.roleCode),
    roleNames: [],
    scopeType: first ? asScopeType(first.scopeType) : null,
    createdAt: '',
    initialGrant: {
      grantId: 0,
      roleCode: first?.roleCode ?? 'student',
      roleName: '学员',
      scopeType: asScopeType(first?.scopeType ?? 'self'),
      scopeId: first?.scopeId ?? 0,
      scopeName: null,
      grantedBy: null,
      grantedByName: null,
      grantedAt: '',
      revokedAt: null,
      revokeReason: null,
      active: true,
    },
  }
}

/**
 * 启停账号。后端只回 `{ userId, enabled }`，不返回整行；
 * 调用方拿到结果后 reload 详情即可，这里不伪造一个缺字段的 User。
 */
export async function updateUserStatus(
  userId: number,
  status: UserStatus,
): Promise<{ userId: number; enabled: boolean }> {
  return request<{ userId: number; enabled: boolean }>(`/users/${userId}/status`, {
    method: 'PATCH',
    body: { enabled: status === 'active' },
  })
}

export async function listUserRoles(userId: number): Promise<{
  active: UserRoleGrant[]
  history: UserRoleGrant[]
}> {
  const data = await request<{ userId: number; active: WireGrant[]; revoked: WireGrant[] }>(
    `/users/${userId}/roles`,
  )
  return { active: data.active.map(toGrant), history: data.revoked.map(toGrant) }
}

export async function grantRole(userId: number, payload: GrantPayload): Promise<UserRoleGrant> {
  const wire = await request<WireGrant>(`/users/${userId}/roles`, {
    method: 'POST',
    body: payload,
  })
  return toGrant(wire)
}

/** 撤销只回 grantId 与撤销时间 */
export async function revokeRole(
  userId: number,
  grantId: number,
): Promise<{ grantId: number; revokedAt: string }> {
  return request<{ grantId: number; revokedAt: string }>(`/users/${userId}/roles/${grantId}`, {
    method: 'DELETE',
  })
}

/* ────────────────────────────────────────────────────────────
 * 权限点目录
 *
 * 后端一次返回全部 54 个（按域分组），没有分页与筛选参数。筛选与分页因此在客户端
 * 完成——数据量固定 54 条，本地过滤比加接口省事，也不会两边各写一套规则。
 * ──────────────────────────────────────────────────────────── */

let catalogCache: Permission[] | null = null

export async function fetchCatalog(force = false): Promise<Permission[]> {
  if (catalogCache && !force) return catalogCache
  const data = await request<WireCatalog>('/permissions')
  catalogCache = data.domains.flatMap((group) => group.permissions.map(toPermission))
  return catalogCache
}

export async function listPermissions(q: PermissionQuery = {}): Promise<PermissionsResponse> {
  const all = await fetchCatalog()
  const keyword = (q.keyword ?? '').trim().toLowerCase()
  const filtered = all.filter((p) => {
    if (q.group && p.group !== q.group) return false
    if (q.domain && p.domain !== q.domain) return false
    if (!keyword) return true
    return (
      p.no.toLowerCase().includes(keyword) ||
      p.code.toLowerCase().includes(keyword) ||
      p.name.toLowerCase().includes(keyword)
    )
  })
  const pageSize = Math.min(Math.max(q.pageSize ?? 50, 1), 100)
  const pageNo = Math.max(q.pageNo ?? 1, 1)
  const start = (pageNo - 1) * pageSize
  const groups = (['P0', 'P1', 'P2', 'P3'] as PermissionGroup[]).map((key) => {
    const bucket = all.filter((p) => p.group === key)
    return { key, count: bucket.length, permissions: bucket }
  })
  return {
    list: filtered.slice(start, start + pageSize),
    pageNo,
    pageSize,
    total: all.length,
    filtered: filtered.length,
    groups,
  }
}

/* ────────────────────────────────────────────────────────────
 * 我的权限 / 审计
 * ──────────────────────────────────────────────────────────── */

export async function getMe(): Promise<MePermissions> {
  return toMe(await request<WireMe>('/me/permissions'))
}

export async function listAuditLogs(q: AuditQuery = {}): Promise<Paged<AuditLog>> {
  const data = await request<WirePage<WireAuditLog>>('/auth-audit-logs', {
    query: {
      pageNo: q.pageNo,
      pageSize: q.pageSize,
      userId: q.userId,
      result: q.result || undefined,
      from: q.from,
      to: q.to,
    },
  })
  return { ...data, list: data.list.map(toAuditLog) }
}

export type { Envelope }
