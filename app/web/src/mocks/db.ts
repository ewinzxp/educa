import { ROLE_DEFS, SCOPES, scopeRank, widestScope } from '@/constants/roles'
import { ANONYMOUS_NOS, PERMISSION_BY_NO } from '@/constants/permissions'
import { ORG_TREE } from '@/constants/org'
import type { AuditResult, DenyType, Institution, ScopeType, UserStatus } from '@/types'
import { REVOKE_SENTINEL } from '@/types'

/**
 * 内存库：模拟 PRD 第 5 章与 6.3 节的 15 个端点的服务端行为。
 *
 * 它只做一件事——把「授权判定」写成可执行的形式，供前端与测试共用。
 * 之所以放在 src/mocks 而不是测试目录，是因为开发时浏览器也跑它（MSW worker），
 * 保证「看到的界面」与「测过的界面」是同一条代码路径。
 */

export interface DbUser {
  userId: number
  nickname: string
  phone: string | null
  email: string | null
  status: UserStatus
  institutionId: number
  campusId: number | null
  lastLoginAt: string | null
  createdAt: string
  /** 仅用于登录页展示，不参与授权 */
  persona: string
}

export interface DbGrant {
  grantId: number
  userId: number
  roleCode: string
  scopeType: ScopeType
  scopeId: number
  grantedBy: number | null
  grantedAt: string
  /** 哨兵值表示未撤销（PRD 决策 D2，不用 NULL） */
  revokedAt: string
  revokeReason: string | null
}

export interface DbRole {
  roleId: number
  roleCode: string
  roleName: string
  description: string
  scopeType: ScopeType
  maxScopeType: ScopeType
  builtin: boolean
  enabled: boolean
  permissions: string[]
  createdAt: string
}

export interface DbAudit {
  id: number
  userId: number | null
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

interface DbState {
  institutions: Institution[]
  users: DbUser[]
  grants: DbGrant[]
  roles: DbRole[]
  audits: DbAudit[]
  seq: { grant: number; role: number; audit: number; user: number }
}

/** 组织树只有一份定义，db 直接引用，避免种子与界面漂移 */
export const INSTITUTIONS: Institution[] = ORG_TREE.map((i) => ({
  institutionId: i.institutionId,
  name: i.name,
  campuses: i.campuses.map((c) => ({ ...c })),
}))

function pad(n: number, len = 2): string {
  return String(n).padStart(len, '0')
}

/** 固定基准时间，种子数据与断言都基于它，避免测试随当前时钟漂移 */
export const BASE_TIME = new Date('2026-12-01T09:00:00+08:00')

function ts(dayOffset: number, hour: number, minute: number): string {
  const d = new Date(BASE_TIME)
  d.setDate(d.getDate() + dayOffset)
  d.setHours(hour, minute, 0, 0)
  const y = d.getFullYear()
  return `${y}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(hour)}:${pad(minute)}:00`
}

function seedRoles(): DbRole[] {
  return ROLE_DEFS.map((r, i) => ({
    roleId: i + 1,
    roleCode: r.code,
    roleName: r.name,
    description: r.description,
    scopeType: r.scopeType,
    maxScopeType: r.maxScopeType,
    builtin: true,
    enabled: true,
    permissions: [...r.permissions],
    createdAt: ts(-90, 10, 0),
  }))
}

interface SeedUser {
  userId: number
  nickname: string
  phone: string | null
  email: string | null
  status?: UserStatus
  institutionId: number
  campusId: number | null
  persona: string
  role?: string
  scope?: ScopeType
  noRole?: boolean
}

/**
 * 14 个种子用户，覆盖 8 个角色 + 3 种边界：
 * 停用账号、零角色账号、跨机构账号。
 */
const SEED_USERS: SeedUser[] = [
  {
    userId: 70001,
    nickname: '林知远',
    phone: '13800000001',
    email: 'linzhiyuan@edu.example',
    institutionId: 1001,
    campusId: 2001,
    persona: '学员 · 只有本人数据',
    role: 'student',
    scope: 'self',
  },
  {
    userId: 70002,
    nickname: '周舟',
    phone: '13800000002',
    email: 'zhouzhou@edu.example',
    institutionId: 1001,
    campusId: 2001,
    persona: '客服 · 望京校区',
    role: 'service',
    scope: 'campus',
  },
  {
    userId: 70003,
    nickname: '陆敏',
    phone: '13800000003',
    email: 'lumin@edu.example',
    institutionId: 1001,
    campusId: null,
    persona: '机构管理者 · 星辰教育',
    role: 'management',
    scope: 'institution',
  },
  {
    userId: 70004,
    nickname: '平台运营',
    phone: '13800000004',
    email: 'ops@platform.example',
    institutionId: 1001,
    campusId: null,
    persona: '平台超管 · 全部范围',
    role: 'platform_admin',
    scope: 'all',
  },
  {
    userId: 70005,
    nickname: '韩雪',
    phone: '13800000005',
    email: 'hanxue@edu.example',
    institutionId: 1001,
    campusId: null,
    persona: '教务 · 星辰教育',
    role: 'academic',
    scope: 'institution',
  },
  {
    userId: 70006,
    nickname: '陈默',
    phone: '13800000006',
    email: 'chenmo@edu.example',
    institutionId: 1001,
    campusId: 2001,
    persona: '销售 · 望京校区',
    role: 'sales',
    scope: 'campus',
  },
  {
    userId: 70007,
    nickname: '吴岚',
    phone: '13800000007',
    email: 'wulan@edu.example',
    institutionId: 1001,
    campusId: null,
    persona: '运营 · 星辰教育',
    role: 'operations',
    scope: 'institution',
  },
  {
    userId: 70008,
    nickname: '郑楠',
    phone: '13800000008',
    email: 'zhengnan@edu.example',
    institutionId: 1001,
    campusId: 2001,
    persona: '讲师 · 望京校区',
    role: 'teacher',
    scope: 'self',
  },
  {
    userId: 70009,
    nickname: '苏晓',
    phone: '13800000009',
    email: 'suxiao@edu.example',
    institutionId: 1001,
    campusId: 2001,
    persona: '学员 · 望京校区',
    role: 'student',
    scope: 'self',
  },
  {
    userId: 70010,
    nickname: '何川',
    phone: '13800000010',
    email: 'hechuan@edu.example',
    institutionId: 1001,
    campusId: 2002,
    persona: '学员 · 中关村校区',
    role: 'student',
    scope: 'self',
  },
  {
    userId: 70011,
    nickname: '许安',
    phone: '13800000011',
    email: 'xuan@edu.example',
    institutionId: 1001,
    campusId: 2002,
    persona: '客服 · 中关村校区（跨范围对照组）',
    role: 'service',
    scope: 'campus',
  },
  {
    userId: 70012,
    nickname: '王沐',
    phone: '13800000012',
    email: 'wangmu@edu.example',
    institutionId: 1001,
    campusId: 2002,
    persona: '学员 · 中关村校区',
    role: 'student',
    scope: 'self',
  },
  {
    userId: 70013,
    nickname: '顾南',
    phone: '13800000013',
    email: 'gunan@edu.example',
    institutionId: 1002,
    campusId: 2003,
    persona: '机构管理者 · 辰光教育（跨机构）',
    role: 'management',
    scope: 'institution',
  },
  {
    userId: 70014,
    nickname: '孟迟',
    phone: '13800000014',
    email: 'mengchi@edu.example',
    status: 'disabled',
    institutionId: 1001,
    campusId: 2001,
    persona: '已停用账号',
    role: 'student',
    scope: 'self',
  },
  {
    userId: 70015,
    nickname: '新入职-待分配',
    phone: '13800000015',
    email: 'pending@edu.example',
    institutionId: 1001,
    campusId: 2001,
    persona: '零角色 · 什么都看不到',
    noRole: true,
  },
]

function seedUsersAndGrants(): { users: DbUser[]; grants: DbGrant[] } {
  const users: DbUser[] = []
  const grants: DbGrant[] = []
  let gid = 1

  SEED_USERS.forEach((s, idx) => {
    users.push({
      userId: s.userId,
      nickname: s.nickname,
      phone: s.phone,
      email: s.email,
      status: s.status ?? 'active',
      institutionId: s.institutionId,
      campusId: s.campusId,
      lastLoginAt: s.status === 'disabled' ? ts(-12, 8, 30) : ts(-1, 9 + (idx % 8), 10 + idx),
      createdAt: ts(-60 + idx, 10, 0),
      persona: s.persona,
    })

    if (s.role && s.scope) {
      grants.push({
        grantId: gid++,
        userId: s.userId,
        roleCode: s.role,
        scopeType: s.scope,
        scopeId:
          s.scope === 'campus'
            ? (s.campusId ?? 0)
            : s.scope === 'institution'
              ? s.institutionId
              : 0,
        grantedBy: 70004,
        grantedAt: ts(-55 + idx, 10, 0),
        revokedAt: REVOKE_SENTINEL,
        revokeReason: null,
      })
    }
  })

  // 一条历史授予：周舟曾是「运营」，两个月前被撤销 —— 用来验证「撤销不删行」
  grants.push({
    grantId: gid++,
    userId: 70002,
    roleCode: 'operations',
    scopeType: 'institution',
    scopeId: 1001,
    grantedBy: 70004,
    grantedAt: ts(-80, 10, 0),
    revokedAt: ts(-45, 15, 20),
    revokeReason: '岗位调整，转为客服',
  })

  return { users, grants }
}

const AUDIT_TEMPLATES: {
  offsetMin: number
  userId: number | null
  method: string
  path: string
  perm: string | null
  result: AuditResult
  denyType: DenyType | null
  detail: string | null
}[] = [
  { offsetMin: 3, userId: 70002, method: 'GET', path: '/api/v1/users', perm: 'P047', result: 'deny', denyType: 'missing_permission', detail: '客服角色不含 system:user:read' },
  { offsetMin: 8, userId: 70003, method: 'GET', path: '/api/v1/users', perm: 'P047', result: 'allow', denyType: null, detail: null },
  { offsetMin: 14, userId: 70015, method: 'GET', path: '/api/v1/roles', perm: 'P050', result: 'deny', denyType: 'no_role', detail: '该账号无任何生效角色' },
  { offsetMin: 19, userId: 70011, method: 'GET', path: '/api/v1/roles/:id', perm: 'P050', result: 'deny', denyType: 'missing_permission', detail: '客服角色不含 system:role:read' },
  { offsetMin: 25, userId: 70001, method: 'GET', path: '/api/v1/users/70009', perm: 'P047', result: 'deny', denyType: 'missing_permission', detail: '学员角色不含 system:user:read' },
  { offsetMin: 32, userId: 70003, method: 'PUT', path: '/api/v1/roles/3/permissions', perm: 'P051', result: 'deny', denyType: 'missing_permission', detail: '机构管理者不含 system:role:update_permissions' },
  { offsetMin: 41, userId: 70004, method: 'PUT', path: '/api/v1/roles/8/permissions', perm: 'P051', result: 'deny', denyType: 'missing_permission', detail: '平台超管权限矩阵拒绝改写' },
  { offsetMin: 52, userId: 70003, method: 'GET', path: '/api/v1/users/70013', perm: 'P047', result: 'deny', denyType: 'scope_denied', detail: '目标用户不在本机构范围内' },
  { offsetMin: 63, userId: 70002, method: 'POST', path: '/api/v1/users/70002/roles', perm: 'P049', result: 'deny', denyType: 'missing_permission', detail: '自我授予被拦截' },
  { offsetMin: 74, userId: 70007, method: 'GET', path: '/api/v1/users', perm: 'P047', result: 'allow', denyType: null, detail: null },
  { offsetMin: 88, userId: 70004, method: 'GET', path: '/api/v1/auth-audit-logs', perm: 'P054', result: 'allow', denyType: null, detail: null },
  { offsetMin: 96, userId: 70005, method: 'GET', path: '/api/v1/roles', perm: 'P050', result: 'deny', denyType: 'missing_permission', detail: '教务角色不含 system:role:read' },
  { offsetMin: 110, userId: 70002, method: 'GET', path: '/api/v1/users', perm: 'P047', result: 'deny', denyType: 'missing_permission', detail: '客服角色不含 system:user:read' },
  { offsetMin: 124, userId: 70003, method: 'POST', path: '/api/v1/users', perm: 'P046', result: 'allow', denyType: null, detail: null },
  { offsetMin: 139, userId: 70013, method: 'GET', path: '/api/v1/users', perm: 'P047', result: 'allow', denyType: null, detail: null },
  { offsetMin: 152, userId: 70010, method: 'GET', path: '/api/v1/me/permissions', perm: null, result: 'allow', denyType: null, detail: null },
  { offsetMin: 166, userId: null, method: 'GET', path: '/api/v1/roles', perm: 'P050', result: 'deny', denyType: 'missing_permission', detail: '未携带 X-User-Id，匿名不可访问' },
  { offsetMin: 181, userId: 70006, method: 'GET', path: '/api/v1/users', perm: 'P047', result: 'deny', denyType: 'missing_permission', detail: '销售角色不含 system:user:read' },
  { offsetMin: 205, userId: 70003, method: 'GET', path: '/api/v1/users/70004', perm: 'P047', result: 'deny', denyType: 'scope_denied', detail: '超管账号不在机构管理者的可管理范围' },
  { offsetMin: 230, userId: 70004, method: 'PATCH', path: '/api/v1/users/70003/status', perm: 'P048', result: 'allow', denyType: null, detail: null },
]

function seedAudits(): DbAudit[] {
  const now = Date.now()
  return AUDIT_TEMPLATES.map((t, i) => {
    const d = new Date(now - t.offsetMin * 60_000)
    return {
      id: AUDIT_TEMPLATES.length - i,
      userId: t.userId,
      institutionId: t.userId
        ? (SEED_USERS.find((u) => u.userId === t.userId)?.institutionId ?? null)
        : null,
      requestId: `req_${(1000 + i).toString(36)}${pad(i, 3)}`,
      httpMethod: t.method,
      // 审计表存的是 path 模板而不是实际路径（sys_auth_audit_log.path_template）
      pathTemplate: t.path.replace(/\/\d+/g, '/:id'),
      requiredPermission: t.perm,
      result: t.result,
      denyType: t.denyType,
      detail: t.detail,
      clientIp: `10.24.${8 + (i % 4)}.${20 + i}`,
      createdAt: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
    }
  })
}

function seed(): DbState {
  const { users, grants } = seedUsersAndGrants()
  return {
    institutions: INSTITUTIONS.map((i) => ({ ...i, campuses: [...i.campuses] })),
    users,
    grants,
    roles: seedRoles(),
    audits: seedAudits(),
    seq: { grant: grants.length + 1, role: 100, audit: AUDIT_TEMPLATES.length + 1, user: 70016 },
  }
}

let state: DbState = seed()

export function getDb(): DbState {
  return state
}

/** 每个用例前重置，避免用例间互相污染 */
export function resetDb(): void {
  state = seed()
}

export function nextId(key: 'grant' | 'role' | 'audit' | 'user'): number {
  const id = state.seq[key]
  state.seq[key] += 1
  return id
}

export function activeGrantsOf(userId: number): DbGrant[] {
  return state.grants.filter((g) => g.userId === userId && g.revokedAt === REVOKE_SENTINEL)
}

export function roleByCode(code: string): DbRole | undefined {
  return state.roles.find((r) => r.roleCode === code)
}

export function roleById(id: number): DbRole | undefined {
  return state.roles.find((r) => r.roleId === id)
}

export function userById(id: number): DbUser | undefined {
  return state.users.find((u) => u.userId === id)
}

/** 生效角色：授予未撤销 + 角色未停用（PRD 5.8 第 5 步） */
export function effectiveGrantsOf(userId: number): DbGrant[] {
  return activeGrantsOf(userId).filter((g) => roleByCode(g.roleCode)?.enabled)
}

/** 权限并集（PRD 5.9：多角色取并集） */
export function permissionsOf(userId: number): string[] {
  const set = new Set<string>()
  for (const g of effectiveGrantsOf(userId)) {
    const role = roleByCode(g.roleCode)
    role?.permissions.forEach((p) => set.add(p))
  }
  return [...set].sort()
}

/** 用户当前最宽数据范围（PRD 5.9） */
export function scopeOf(userId: number): ScopeType {
  const grants = effectiveGrantsOf(userId)
  if (grants.length === 0) return 'self'
  return grants.map((g) => g.scopeType).reduce(widestScope)
}

export function institutionName(id: number | null): string {
  if (!id) return '—'
  return state.institutions.find((i) => i.institutionId === id)?.name ?? '—'
}

export function campusName(id: number | null): string {
  if (!id) return '—'
  for (const inst of state.institutions) {
    const c = inst.campuses.find((x) => x.campusId === id)
    if (c) return c.name
  }
  return '—'
}

/** 授权人数：有效授予去重计数（FR-IAM-04） */
export function grantCountOf(roleCode: string): number {
  const ids = new Set(
    state.grants.filter((g) => g.roleCode === roleCode && g.revokedAt === REVOKE_SENTINEL).map((g) => g.userId),
  )
  return ids.size
}

/** 调用者能否管理某个用户（数据范围四档，PRD 5.7） */
export function canManageUser(callerId: number, target: DbUser): boolean {
  const caller = userById(callerId)
  if (!caller) return false
  const scope = scopeOf(callerId)
  if (scope === 'all') return true
  if (scope === 'institution') return target.institutionId === caller.institutionId
  if (scope === 'campus') return target.campusId !== null && target.campusId === caller.campusId
  return target.userId === callerId
}

/** 最近一个仍在生效的超管数量，用于「最后一个超管」保护（PRD 6.5 409） */
export function activeAdminCount(): number {
  const ids = new Set(
    state.grants
      .filter((g) => g.roleCode === 'platform_admin' && g.revokedAt === REVOKE_SENTINEL)
      .map((g) => g.userId),
  )
  return [...ids].filter((id) => userById(id)?.status === 'active').length
}

export function anonymousPermissions(): string[] {
  return [...ANONYMOUS_NOS]
}

export function isAnonymousPerm(no: string): boolean {
  return PERMISSION_BY_NO[no]?.flags.anonymous ?? false
}

export { SCOPES, scopeRank }
