import type { PermissionNo, RoleDef, ScopeType } from '@/types'

/** 四档数据范围，rank 越大越宽（PRD 5.7） */
export const SCOPES: readonly ScopeType[] = ['self', 'campus', 'institution', 'all']

export const SCOPE_META: Record<ScopeType, { label: string; rank: number; hint: string }> = {
  self: { label: '本人', rank: 0, hint: '资源直接或间接归属当前用户' },
  campus: { label: '本校区', rank: 1, hint: '资源所属校区在任职校区集内' },
  institution: { label: '本机构', rank: 2, hint: '资源所属机构在任职机构集内' },
  all: { label: '全部', rank: 3, hint: '不限，仅平台超管持有' },
}

export function scopeRank(scope: ScopeType): number {
  return SCOPE_META[scope].rank
}

export function scopeLabel(scope: ScopeType): string {
  return SCOPE_META[scope]?.label ?? scope
}

/** 取两者中较宽的范围（多角色叠加，PRD 5.9） */
export function widestScope(a: ScopeType, b: ScopeType): ScopeType {
  return scopeRank(a) >= scopeRank(b) ? a : b
}

/** 取两者中较窄的范围（多机构无上下文时，PRD 5.10） */
export function narrowestScope(a: ScopeType, b: ScopeType): ScopeType {
  return scopeRank(a) <= scopeRank(b) ? a : b
}

/** P004–P035 学员自助域，全部角色都持有 */
export function range(from: string, to: string): PermissionNo[] {
  const start = Number(from.slice(1))
  const end = Number(to.slice(1))
  const out: PermissionNo[] = []
  for (let n = start; n <= end; n += 1) out.push(`P${String(n).padStart(3, '0')}`)
  return out
}

const SELF_BASE = range('P004', 'P035')

/**
 * 8 个预置角色，权限集逐条对齐 PROJECT_PRD_V3 附录 D.1。
 * 角色是权限点的集合，不硬编码在代码里（PRD 5.1 P2）——
 * 这里的常量只是种子数据的前端镜像，真实授权事实源在 sys_role_permission。
 */
export const ROLE_DEFS: readonly RoleDef[] = [
  {
    code: 'student',
    name: '学员',
    description: '仅本人数据。看不到任何人的订单、工单与档案。',
    scopeType: 'self',
    maxScopeType: 'self',
    builtin: true,
    permissions: [...SELF_BASE],
  },
  {
    code: 'teacher',
    name: '讲师',
    description: '自助域 + 范围内学员档案查看。',
    scopeType: 'self',
    maxScopeType: 'campus',
    builtin: true,
    permissions: [...SELF_BASE, 'P045'],
  },
  {
    code: 'academic',
    name: '教务',
    description: '自助域 + 工单查看、追加跟进、学员档案。',
    scopeType: 'institution',
    maxScopeType: 'institution',
    builtin: true,
    permissions: [...SELF_BASE, 'P036', 'P039', 'P045'],
  },
  {
    code: 'sales',
    name: '销售',
    description: '自助域 + 咨询分配、学员档案。',
    scopeType: 'campus',
    maxScopeType: 'campus',
    builtin: true,
    permissions: [...SELF_BASE, 'P044', 'P045'],
  },
  {
    code: 'service',
    name: '客服',
    description: '自助域 + 工单与退款的读、审批、驳回、指派；不含打款。',
    scopeType: 'campus',
    maxScopeType: 'institution',
    builtin: true,
    permissions: [...SELF_BASE, ...range('P036', 'P042'), 'P044', 'P045'],
  },
  {
    code: 'operations',
    name: '运营',
    description: '自助域 + 工单指派、退款打款、咨询分配、用户查看、权限点查看。',
    scopeType: 'institution',
    maxScopeType: 'institution',
    builtin: true,
    permissions: [...SELF_BASE, 'P036', 'P037', 'P040', 'P043', 'P044', 'P045', 'P047', 'P052'],
  },
  {
    code: 'management',
    name: '机构管理者',
    description: '作业域全量 + 账号与角色管理，不含权限矩阵改写与审计导出。',
    scopeType: 'institution',
    maxScopeType: 'institution',
    builtin: true,
    permissions: [
      ...SELF_BASE,
      ...range('P036', 'P045'),
      ...range('P046', 'P050'),
      'P052',
      'P054',
    ],
  },
  {
    code: 'platform_admin',
    name: '平台超管',
    description: '全部 54 个权限点。权限矩阵只读，需由另一名超管授权。',
    scopeType: 'all',
    maxScopeType: 'all',
    builtin: true,
    permissions: range('P001', 'P054'),
  },
]

export const ROLE_BY_CODE: Readonly<Record<string, RoleDef>> = Object.fromEntries(
  ROLE_DEFS.map((r) => [r.code, r]),
)

export const ROLE_CODES: readonly string[] = ROLE_DEFS.map((r) => r.code)
