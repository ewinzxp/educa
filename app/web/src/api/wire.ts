/**
 * 后端报文的原始形状（wire types）。
 *
 * 唯一事实源是后端实现与 `docs/api/edu-data-api.md`；本文件只是把它**照抄一份带类型**，
 * 好让 `api.ts` 的转换函数有据可依、字段写错时在编译期就报出来。
 * 不要在这里加派生字段——派生属于 `api.ts`。
 */

/** 统一响应包：成功 code 为 number，失败 code 为 string（PRD 6.1 已知不一致 Q-04） */
export interface Envelope<T> {
  code: number | string
  message: string
  data: T
}

export interface WirePage<T> {
  list: T[]
  pageNo: number
  pageSize: number
  total: number
}

export interface WireGrant {
  grantId: number
  roleCode: string
  roleName: string
  scopeType: string
  scopeId: number
  scopeName: string | null
  grantedAt: string
  grantedBy: number | null
  grantedByName: string | null
  revokedAt: string | null
  revokeReason: string | null
}

export interface WirePermissionRef {
  permissionNo: string
  permissionCode: string
}

export interface WireRole {
  roleId: number
  roleCode: string
  roleName: string
  scopeType: string
  maxScopeType: string
  builtin: boolean
  enabled: boolean
  /** 后端列名就是 remark，不是 description */
  remark: string | null
  grantCount: number
  sortNo?: number
  /** 列表与详情都带；创建响应为空数组 */
  permissions?: WirePermissionRef[]
  permissionCount?: number
}

export interface WireUser {
  userId: number
  nickname: string
  realName: string | null
  /** 后端列名就是 mobile，不是 phone */
  mobile: string | null
  email: string | null
  gender: string | null
  enabled: boolean
  institutionId: number | null
  institutionName: string | null
  campusId: number | null
  campusName: string | null
  createdAt: string
  roles?: WireGrant[]
  roleCodes?: string[]
  roleNames?: string[]
  scopeType?: string | null
}

export interface WireMe {
  userId: number
  nickname: string | null
  institutionId: number | null
  institutionName: string | null
  campusName: string | null
  institutionContexts: { institutionId: number; institutionName: string | null; active: boolean }[]
  roleCodes: string[]
  roleNames: string[]
  roles: WireGrant[]
  permissions: string[]
  permissionNos: string[]
  anonymousPermissions: string[]
  anonymousPermissionNos: string[]
  scopeType: string
}

export interface WirePermission {
  permissionNo: string
  permissionCode: string
  permissionName: string
  domain: string
  resource: string
  action: string
  anonymous: boolean
  self: boolean
  scope: boolean
  admin: boolean
  enabled?: boolean
}

/** 权限目录是**按域分组**的一次性全量返回，没有分页与筛选参数 */
export interface WireCatalog {
  total: number
  domains: { domain: string; permissions: WirePermission[] }[]
}

export interface WireAuditLog {
  auditId: number
  userId: number | null
  userName: string | null
  institutionId: number | null
  requestId: string
  httpMethod: string
  pathTemplate: string
  /** 权限**码**，不是编号 */
  requiredPermission: string | null
  result: 'allow' | 'deny'
  denyType: string | null
  detail: string | null
  clientIp: string
  createdAt: string
}
