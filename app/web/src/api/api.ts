import { request } from './client'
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
  status?: UserStatus | ''
  roleCode?: string
  institutionId?: number
}

export interface AuditQuery {
  pageNo?: number
  pageSize?: number
  userId?: number
  result?: 'allow' | 'deny' | ''
  denyType?: string
  keyword?: string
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
    label: string
    range: string
    count: number
    note: string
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

/* ── 角色 ── */

export function listRoles(q: RoleQuery = {}): Promise<Paged<Role>> {
  return request<Paged<Role>>('/roles', { query: { ...q } })
}

export function getRole(roleId: number): Promise<Role> {
  return request<Role>(`/roles/${roleId}`)
}

export function createRole(payload: CreateRolePayload): Promise<Role> {
  return request<Role>('/roles', { method: 'POST', body: payload })
}

export function updateRole(roleId: number, payload: UpdateRolePayload): Promise<Role> {
  return request<Role>(`/roles/${roleId}`, { method: 'PUT', body: payload })
}

export function updateRolePermissions(
  roleId: number,
  permissionCodes: string[],
): Promise<RolePermissionResult> {
  return request<RolePermissionResult>(`/roles/${roleId}/permissions`, {
    method: 'PUT',
    body: { permissionCodes },
  })
}

/* ── 用户 ── */

export function listUsers(q: UserQuery = {}): Promise<Paged<User>> {
  return request<Paged<User>>('/users', { query: { ...q } })
}

export function getUser(userId: number): Promise<UserDetail> {
  return request<UserDetail>(`/users/${userId}`)
}

export function createUser(payload: CreateUserPayload): Promise<User & { initialGrant: UserRoleGrant }> {
  return request<User & { initialGrant: UserRoleGrant }>('/users', { method: 'POST', body: payload })
}

export function updateUserStatus(userId: number, status: UserStatus): Promise<User> {
  return request<User>(`/users/${userId}/status`, { method: 'PATCH', body: { status } })
}

export function listUserRoles(userId: number): Promise<{
  active: UserRoleGrant[]
  history: UserRoleGrant[]
}> {
  return request<{ active: UserRoleGrant[]; history: UserRoleGrant[] }>(`/users/${userId}/roles`)
}

export function grantRole(userId: number, payload: GrantPayload): Promise<UserRoleGrant> {
  return request<UserRoleGrant>(`/users/${userId}/roles`, { method: 'POST', body: payload })
}

export function revokeRole(userId: number, grantId: number): Promise<UserRoleGrant> {
  return request<UserRoleGrant>(`/users/${userId}/roles/${grantId}`, { method: 'DELETE' })
}

/* ── 权限点 ── */

export function listPermissions(q: PermissionQuery = {}): Promise<PermissionsResponse> {
  return request<PermissionsResponse>('/permissions', { query: { ...q } })
}

/* ── 我的权限 ── */

export function getMe(): Promise<MePermissions> {
  return request<MePermissions>('/me/permissions')
}

/* ── 审计 ── */

export function listAuditLogs(q: AuditQuery = {}): Promise<Paged<AuditLog>> {
  return request<Paged<AuditLog>>('/auth-audit-logs', { query: { ...q } })
}
