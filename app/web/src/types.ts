/**
 * 领域类型 —— 逐条对齐 PROJECT_PRD_V3 第 5 章与 6.3 节、权限数据模型-plan 的五张表。
 *
 * **本文件描述的是「页面消费的形状」，不是后端原始报文。** 后端的 wire 形状见
 * `api/wire.ts`，两者之间的转换全部集中在 `api/api.ts`。这样做的理由：后端字段
 * 由 PRD 与实现决定（`remark`、`mobile`、`enabled`、`permissions[{permissionNo,...}]`），
 * 而页面要的是可读的领域模型（`description`、`phone`、`status`、`permissions: P0xx[]`）。
 * 把转换放一处，页面代码不必知道后端改过几次字段名。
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

/** 服务端返回的角色（含授权人数与权限点） */
export interface Role {
  roleId: number
  roleCode: string
  roleName: string
  /** 来自 `remark` 列 */
  description: string
  scopeType: ScopeType
  maxScopeType: ScopeType
  builtin: boolean
  enabled: boolean
  /** 有效授予去重人数 */
  grantCount: number
  permissions: PermissionNo[]
}

export type UserStatus = 'active' | 'disabled'

export interface User {
  userId: number
  nickname: string
  realName: string | null
  /** 来自 `mobile` 列 */
  phone: string | null
  email: string | null
  gender: string | null
  /** 由 `enabled` 布尔推导 */
  status: UserStatus
  institutionId: number | null
  institutionName: string | null
  campusId: number | null
  campusName: string | null
  roleCodes: string[]
  roleNames: string[]
  /** 该用户当前生效的最宽数据范围；无生效授予时为 null */
  scopeType: ScopeType | null
  createdAt: string
}

/** sys_user_role —— 撤销写时间戳不删行（D2），未撤销用哨兵值 */
export const REVOKE_SENTINEL = '9999-12-31 23:59:59'

export interface UserRoleGrant {
  grantId: number
  roleCode: string
  roleName: string
  scopeType: ScopeType
  scopeId: number
  /** 节点名称；`self`/`all` 档无节点，为 null */
  scopeName: string | null
  grantedBy: number | null
  grantedByName: string | null
  grantedAt: string
  revokedAt: string | null
  revokeReason: string | null
  /** 撤销时间为空即生效中 */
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
  nickname: string | null
  institutionId: number | null
  institutionName: string | null
  campusName: string | null
  /** 我可切换的机构列表 */
  institutionContexts: { institutionId: number; institutionName: string | null; active: boolean }[]
  roleCodes: string[]
  roleNames: string[]
  scopeType: ScopeType
  /** 生效权限码全集（`trade:order:read_self`） */
  permissions: string[]
  /** 生效权限点编号（`P018`）—— 菜单与按钮以编号为键 */
  permissionNos: PermissionNo[]
  /** 匿名可用的权限点编码，不计入角色授权 */
  anonymousPermissions: string[]
  anonymousPermissionNos: PermissionNo[]
}

/** 职务节点（来自后端 staff_profile 关联） */
export interface Institution {
  institutionId: number
  name: string
  campuses: { campusId: number; name: string }[]
}
