/**
 * 领域类型 —— 逐条对齐 PROJECT_PRD_V3 第 5 章与 6.3 节、权限数据模型-plan 的五张表。
 * 后端就绪后，本文件即为前后端契约的单一来源，不应另起一套字段名。
 */

/** 权限点编号，形如 P001 */
export type PermissionNo = string

/** 四档数据范围（PRD 5.7） */
export type ScopeType = 'self' | 'campus' | 'institution' | 'all'

/** 权限点标记位（PRD 5.4） */
export interface PermissionFlags {
  /** 可匿名调用 */
  anonymous: boolean
  /** 强制归属过滤 user_id = 当前用户 */
  self: boolean
  /** 受数据范围约束 */
  scope: boolean
  /** 管理域，需审计 */
  admin: boolean
}

export type PermissionGroup = 'P0' | 'P1' | 'P2' | 'P3'

export interface Permission {
  no: PermissionNo
  code: string
  name: string
  group: PermissionGroup
  domain: string
  resource: string
  action: string
  flags: PermissionFlags
}

export interface RoleDef {
  code: string
  name: string
  description: string
  /** 默认数据范围 */
  scopeType: ScopeType
  /** 可被授予的最宽范围（PRD 附录 D.2） */
  maxScopeType: ScopeType
  builtin: boolean
  permissions: PermissionNo[]
}

/** 服务端返回的角色（含授权人数） */
export interface Role {
  roleId: number
  roleCode: string
  roleName: string
  description: string
  scopeType: ScopeType
  maxScopeType: ScopeType
  builtin: boolean
  enabled: boolean
  /** 有效授予去重人数 */
  grantCount: number
  permissions: PermissionNo[]
  createdAt: string
}

export type UserStatus = 'active' | 'disabled'

export interface User {
  userId: number
  nickname: string
  phone: string | null
  email: string | null
  status: UserStatus
  institutionId: number
  institutionName: string
  campusId: number | null
  campusName: string | null
  roleCodes: string[]
  roleNames: string[]
  /** 该用户当前生效的最宽数据范围 */
  scopeType: ScopeType
  lastLoginAt: string | null
  createdAt: string
}

/** sys_user_role —— 撤销写时间戳不删行（D2），未撤销用哨兵值 */
export const REVOKE_SENTINEL = '9999-12-31 23:59:59'

export interface UserRoleGrant {
  grantId: number
  userId: number
  roleCode: string
  roleName: string
  scopeType: ScopeType
  scopeId: number
  scopeName: string
  grantedBy: number | null
  grantedByName: string | null
  grantedAt: string
  revokedAt: string | null
  revokeReason: string | null
  /** 撤销时间等于哨兵值即生效中 */
  active: boolean
}

export type AuditResult = 'allow' | 'deny'

export type DenyType = 'no_role' | 'missing_permission' | 'scope_denied' | 'invalid_context'

export interface AuditLog {
  id: number
  userId: number | null
  userName: string | null
  institutionId: number | null
  requestId: string
  httpMethod: string
  pathTemplate: string
  requiredPermission: string | null
  result: AuditResult
  denyType: DenyType | null
  detail: string | null
  clientIp: string
  createdAt: string
}

/** 统一响应包：成功 code 为 number，失败 code 为 string（PRD 6.1 已知不一致 Q-04） */
export interface ApiEnvelope<T> {
  code: number | string
  message: string
  data: T
}

export interface Paged<T> {
  list: T[]
  pageNo: number
  pageSize: number
  total: number
}

/** GET /me/permissions —— 前端菜单与按钮的唯一依据 */
export interface MePermissions {
  userId: number
  nickname: string
  institutionId: number
  institutionName: string
  campusId: number | null
  campusName: string | null
  roleCodes: string[]
  roleNames: string[]
  scopeType: ScopeType
  permissions: PermissionNo[]
  /** 匿名可用的权限点，不计入角色授权 */
  anonymousPermissions: PermissionNo[]
}

export interface Institution {
  institutionId: number
  name: string
  campuses: { campusId: number; name: string }[]
}
