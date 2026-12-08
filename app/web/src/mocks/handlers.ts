import { http, HttpResponse, type DefaultBodyType } from 'msw'
import {
  activeAdminCount,
  activeGrantsOf,
  anonymousPermissions,
  canManageUser,
  campusName,
  effectiveGrantsOf,
  getDb,
  grantCountOf,
  institutionName,
  nextId,
  permissionsOf,
  roleByCode,
  roleById,
  scopeOf,
  userById,
  type DbAudit,
  type DbGrant,
  type DbRole,
  type DbUser,
} from './db'
import { PERMISSION_BY_CODE, PERMISSION_BY_NO, PERMISSIONS, GROUPS } from '@/constants/permissions'
import { SCOPES, scopeRank } from '@/constants/roles'
import { ORG_TREE } from '@/constants/org'
import { REVOKE_SENTINEL } from '@/types'
import type { WireAuditLog, WireGrant, WireMe, WireRole, WireUser } from '@/api/wire'
import type { ScopeType, UserStatus } from '@/types'

/**
 * MSW handlers —— 15 个管理端点的可执行契约。
 *
 * 判定顺序严格按 PRD 5.8：
 *   身份 → 用户启用 → 机构上下文 → 生效角色 → 权限并集 → 403
 * 数据范围不满足时返回 404（D-05：不泄露资源存在性）。
 */

const API = '/api/v1'

function ok(data: unknown) {
  return HttpResponse.json({ code: 0, message: 'ok', data })
}

function fail(status: number, code: string, message: string) {
  return HttpResponse.json({ code, message, data: null }, { status })
}

function now(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function search(request: Request) {
  const url = new URL(request.url)
  const rawNo = Number(url.searchParams.get('pageNo') ?? '1') || 1
  const rawSize = Number(url.searchParams.get('pageSize') ?? '20') || 20
  return {
    url,
    rawNo: Math.max(1, rawNo),
    rawSize: Math.max(1, rawSize),
    // 服务端夹逼到 [1,100]，但回显请求原值（PRD 6.1 Q-05）
    pageNo: Math.max(1, rawNo),
    pageSize: Math.min(100, Math.max(1, rawSize)),
  }
}

function paginate<T>(rows: T[], req: ReturnType<typeof search>) {
  const start = (req.pageNo - 1) * req.pageSize
  return {
    list: rows.slice(start, start + req.pageSize),
    pageNo: req.rawNo,
    pageSize: req.rawSize,
    total: rows.length,
  }
}

function addAudit(entry: {
  request: Request
  perm: string | null
  result: 'allow' | 'deny'
  denyType?: DbAudit['denyType']
  userId?: number | null
  detail?: string | null
}) {
  const db = getDb()
  const url = new URL(entry.request.url)
  db.audits.unshift({
    id: nextId('audit'),
    userId: entry.userId ?? null,
    institutionId: null,
    requestId: entry.request.headers.get('X-Request-Id') ?? `req_local${String(Date.now()).slice(-6)}`,
    httpMethod: entry.request.method,
    pathTemplate: url.pathname.replace(/\/\d+/g, '/:id'),
    requiredPermission: entry.perm,
    result: entry.result,
    denyType: entry.denyType ?? null,
    detail: entry.detail ?? null,
    clientIp: '127.0.0.1',
    createdAt: now(),
  })
}

interface Ctx {
  user: DbUser
  perms: Set<string>
  scope: ScopeType
}

/**
 * 全局守卫。返回 Ctx 表示放行，返回 Response 表示已拒。
 * 拒绝一律写审计（原则 P6）。
 */
function guard(request: Request, perm: string | null): Ctx | Response {
  const raw = request.headers.get('X-User-Id')

  if (!raw) {
    addAudit({ request, perm, result: 'deny', denyType: 'invalid_context', detail: '缺少 X-User-Id' })
    return fail(401, 'MISSING_USER_ID', '缺少 X-User-Id 请求头')
  }
  if (!/^\d+$/.test(raw)) {
    addAudit({ request, perm, result: 'deny', detail: `X-User-Id 非数字：${raw}` })
    return fail(401, 'INVALID_USER_ID', 'X-User-Id 必须是数字')
  }

  const user = userById(Number(raw))
  if (!user || user.status !== 'active') {
    addAudit({ request, perm, result: 'deny', detail: `用户 ${raw} 不存在或已停用` })
    return fail(404, 'USER_NOT_FOUND_OR_DISABLED', '用户不存在或已停用')
  }

  // 多机构上下文：显式指定时必须是他真实任职的机构（PRD 5.10）
  const instHeader = request.headers.get('X-Institution-Id')
  if (instHeader) {
    if (!/^\d+$/.test(instHeader) || Number(instHeader) !== user.institutionId) {
      addAudit({ request, perm, result: 'deny', denyType: 'invalid_context', userId: user.userId, detail: `机构上下文 ${instHeader} 不属于该用户` })
      return fail(403, 'INVALID_INSTITUTION_CONTEXT', '当前机构上下文不适用于该用户')
    }
  }

  const grants = effectiveGrantsOf(user.userId)
  const perms = new Set(permissionsOf(user.userId))
  const scope = scopeOf(user.userId)

  if (perm) {
    if (grants.length === 0) {
      addAudit({ request, perm, result: 'deny', denyType: 'no_role', userId: user.userId, detail: '该账号无任何生效角色' })
      return fail(403, 'NO_ROLE_ASSIGNED', '当前账号未分配任何角色')
    }
    if (!perms.has(perm)) {
      const code = PERMISSION_BY_NO[perm]?.code ?? perm
      addAudit({ request, perm, result: 'deny', denyType: 'missing_permission', userId: user.userId, detail: `缺少权限点 ${perm} ${code}` })
      return fail(403, 'FORBIDDEN_PERMISSION', `缺少权限点 ${code}`)
    }
    // P3 管理域端点成功也要留痕（flag_admin 语义）
    if (perm.startsWith('P0') && perm >= 'P046') {
      addAudit({ request, perm, result: 'allow', userId: user.userId, detail: '管理操作放行' })
    }
  }

  return { user, perms, scope }
}

function isResponse(x: Ctx | Response): x is Response {
  return x instanceof Response
}

/* ───────────────────────── 序列化 ───────────────────────── */

/**
 * Mock 的响应必须是**后端 wire 形状**，不是页面领域模型。
 * `api.ts` 里有一层 wire → 领域模型的转换；如果 mock 直接吐领域模型，
 * 那 mock 模式与真实模式走的就不是同一条代码路径，联调时会漏掉字段差异。
 */
function toRole(r: DbRole): WireRole {
  return {
    roleId: r.roleId,
    roleCode: r.roleCode,
    roleName: r.roleName,
    scopeType: r.scopeType,
    maxScopeType: r.maxScopeType,
    builtin: r.builtin,
    enabled: r.enabled,
    remark: r.description,
    grantCount: grantCountOf(r.roleCode),
    permissions: [...r.permissions]
      .sort()
      .map((no) => ({ permissionNo: no, permissionCode: PERMISSION_BY_NO[no]?.code ?? '' })),
    permissionCount: r.permissions.length,
  }
}

function toUser(u: DbUser): WireUser {
  const codes = [...new Set(effectiveGrantsOf(u.userId).map((g) => g.roleCode))]
  const widest = codes
    .map((c) => roleByCode(c)?.scopeType)
    .filter((s): s is ScopeType => Boolean(s))
    .sort((a, b) => scopeRank(b) - scopeRank(a))[0]
  return {
    userId: u.userId,
    nickname: u.nickname,
    realName: null,
    mobile: u.phone,
    email: u.email,
    gender: null,
    enabled: u.status === 'active',
    institutionId: u.institutionId,
    institutionName: institutionName(u.institutionId),
    campusId: u.campusId,
    campusName: u.campusId ? campusName(u.campusId) : null,
    createdAt: u.createdAt,
    roleCodes: codes,
    roleNames: codes.map((c) => roleByCode(c)?.roleName ?? c),
    scopeType: widest ?? null,
  }
}

function toGrant(g: DbGrant): WireGrant {
  const role = roleByCode(g.roleCode)
  return {
    grantId: g.grantId,
    roleCode: g.roleCode,
    roleName: role?.roleName ?? g.roleCode,
    scopeType: g.scopeType,
    scopeId: g.scopeId,
    scopeName:
      g.scopeType === 'campus'
        ? campusName(g.scopeId)
        : g.scopeType === 'institution'
          ? institutionName(g.scopeId)
          : null,
    grantedAt: g.grantedAt,
    grantedBy: g.grantedBy,
    grantedByName: g.grantedBy ? (userById(g.grantedBy)?.nickname ?? null) : null,
    revokedAt: g.revokedAt === REVOKE_SENTINEL ? null : g.revokedAt,
    revokeReason: g.revokeReason,
  }
}

function toAudit(a: DbAudit): WireAuditLog {
  return {
    auditId: a.id,
    userId: a.userId,
    userName: a.userId ? (userById(a.userId)?.nickname ?? null) : null,
    institutionId: a.userId ? (userById(a.userId)?.institutionId ?? null) : null,
    requestId: a.requestId,
    httpMethod: a.httpMethod,
    pathTemplate: a.pathTemplate,
    requiredPermission: a.requiredPermission
      ? (PERMISSION_BY_NO[a.requiredPermission]?.code ?? a.requiredPermission)
      : null,
    result: a.result,
    denyType: a.denyType,
    detail: a.detail,
    clientIp: a.clientIp,
    createdAt: a.createdAt,
  }
}

/* ───────────────────────── 角色 ───────────────────────── */

async function body(request: Request): Promise<Record<string, unknown>> {
  try {
    const v = (await request.json()) as unknown
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

export const handlers = [
  /* ── 6. 用户角色授予（放在用户详情之前，避免 :id 抢先匹配）── */
  http.get(`${API}/users/:userId/roles`, ({ request, params }) => {
    const g = guard(request, 'P049')
    if (isResponse(g)) return g

    const target = userById(Number(params.userId))
    if (!target) return fail(404, 'USER_NOT_FOUND_OR_DISABLED', '用户不存在')
    if (!canManageUser(g.user.userId, target)) {
      addAudit({ request, perm: 'P049', result: 'deny', denyType: 'scope_denied', userId: g.user.userId, detail: '目标用户不在数据范围内' })
      return fail(404, 'DATA_SCOPE_DENIED', '用户不在可管理范围内')
    }

    const all = getDb().grants.filter((x) => x.userId === target.userId)
    return ok({
      userId: target.userId,
      active: all.filter((x) => x.revokedAt === REVOKE_SENTINEL).map(toGrant),
      revoked: all.filter((x) => x.revokedAt !== REVOKE_SENTINEL).map(toGrant),
    })
  }),

  http.post(`${API}/users/:userId/roles`, async ({ request, params }) => {
    const g = guard(request, 'P049')
    if (isResponse(g)) return g

    const targetId = Number(params.userId)
    const target = userById(targetId)
    if (!target) return fail(404, 'USER_NOT_FOUND_OR_DISABLED', '用户不存在')

    // 不可自我授予（PRD 6.5 SELF_GRANT_FORBIDDEN）
    if (targetId === g.user.userId) {
      addAudit({ request, perm: 'P049', result: 'deny', userId: g.user.userId, detail: '尝试为自己授予角色' })
      return fail(403, 'SELF_GRANT_FORBIDDEN', '不能为自己授予角色，需由他人操作')
    }
    if (!canManageUser(g.user.userId, target)) {
      addAudit({ request, perm: 'P049', result: 'deny', denyType: 'scope_denied', userId: g.user.userId, detail: '目标用户不在数据范围内' })
      return fail(404, 'DATA_SCOPE_DENIED', '用户不在可管理范围内')
    }

    const b = await body(request)
    const roleCode = String(b.roleCode ?? '')
    const scopeType = String(b.scopeType ?? '') as ScopeType
    const scopeId = Number(b.scopeId ?? 0)

    const role = roleByCode(roleCode)
    if (!role || !role.enabled) return fail(404, 'ROLE_NOT_FOUND', '角色不存在或已停用')
    if (!SCOPES.includes(scopeType)) return fail(400, 'INVALID_SCOPE', '数据范围取值非法')
    if (scopeRank(scopeType) > scopeRank(role.maxScopeType)) {
      return fail(400, 'ROLE_SCOPE_INVALID', `角色 ${role.roleName} 最宽只能授予 ${role.maxScopeType}`)
    }

    // scope_id 必须落在调用者可管理范围（FR-IAM-07）
    if (scopeType === 'self' || scopeType === 'all') {
      if (scopeId !== 0) return fail(400, 'ROLE_SCOPE_INVALID', '该范围不应携带 scope_id')
    } else if (scopeType === 'institution') {
      if (!ORG_TREE.some((i) => i.institutionId === scopeId)) {
        return fail(400, 'ROLE_SCOPE_INVALID', '机构不存在')
      }
      if (g.scope !== 'all' && scopeId !== g.user.institutionId) {
        return fail(400, 'ROLE_SCOPE_INVALID', '机构超出可管理范围')
      }
    } else if (scopeType === 'campus') {
      const campus = ORG_TREE.flatMap((i) => i.campuses).find((c) => c.campusId === scopeId)
      if (!campus) return fail(400, 'ROLE_SCOPE_INVALID', '校区不存在')
      if (g.scope === 'campus' && scopeId !== g.user.campusId) {
        return fail(400, 'ROLE_SCOPE_INVALID', '校区超出可管理范围')
      }
      if (g.scope === 'institution') {
        const owner = ORG_TREE.find((i) => i.campuses.some((c) => c.campusId === scopeId))
        if (owner?.institutionId !== g.user.institutionId) {
          return fail(400, 'ROLE_SCOPE_INVALID', '校区不属于本机构')
        }
      }
    }

    const dup = activeGrantsOf(targetId).find((x) => x.roleCode === roleCode && x.scopeId === scopeId)
    if (dup) return fail(409, 'GRANT_EXISTS', '该用户已持有同一角色与范围')

    const grant: DbGrant = {
      grantId: nextId('grant'),
      userId: targetId,
      roleCode,
      scopeType,
      scopeId,
      grantedBy: g.user.userId,
      grantedAt: now(),
      revokedAt: REVOKE_SENTINEL,
      revokeReason: null,
    }
    getDb().grants.push(grant)
    return ok(toGrant(grant))
  }),

  http.delete(`${API}/users/:userId/roles/:grantId`, ({ request, params }) => {
    const g = guard(request, 'P049')
    if (isResponse(g)) return g

    const targetId = Number(params.userId)
    const target = userById(targetId)
    if (!target) return fail(404, 'USER_NOT_FOUND_OR_DISABLED', '用户不存在')
    if (!canManageUser(g.user.userId, target)) {
      return fail(404, 'DATA_SCOPE_DENIED', '用户不在可管理范围内')
    }

    const grant = getDb().grants.find(
      (x) => x.grantId === Number(params.grantId) && x.userId === targetId && x.revokedAt === REVOKE_SENTINEL,
    )
    if (!grant) return fail(404, 'GRANT_NOT_FOUND', '授予记录不存在或已撤销')

    // 最后一个超管不可移除（409 LAST_ADMIN_PROTECTED）
    if (grant.roleCode === 'platform_admin' && activeAdminCount() <= 1) {
      addAudit({ request, perm: 'P049', result: 'deny', userId: g.user.userId, detail: '尝试移除最后一个超管' })
      return fail(409, 'LAST_ADMIN_PROTECTED', '不能移除最后一个平台超管')
    }

    grant.revokedAt = now()
    grant.revokeReason = '后台撤销'
    return ok({ grantId: grant.grantId, revokedAt: grant.revokedAt })
  }),

  /* ── 用户状态 ── */
  http.patch(`${API}/users/:userId/status`, async ({ request, params }) => {
    const g = guard(request, 'P048')
    if (isResponse(g)) return g

    const target = userById(Number(params.userId))
    if (!target) return fail(404, 'USER_NOT_FOUND_OR_DISABLED', '用户不存在')
    if (!canManageUser(g.user.userId, target)) {
      return fail(404, 'DATA_SCOPE_DENIED', '用户不在可管理范围内')
    }

    const b = await body(request)
    // 后端入参是 `enabled: boolean`，不是 status 枚举
    const enabled = b.enabled
    if (typeof enabled !== 'boolean') {
      return fail(422, 'VALIDATION_ERROR', 'enabled 必须是布尔值')
    }
    const status: UserStatus = enabled ? 'active' : 'disabled'

    if (status === 'disabled') {
      const isAdmin = activeGrantsOf(target.userId).some((x) => x.roleCode === 'platform_admin')
      if (isAdmin && activeAdminCount() <= 1) {
        return fail(409, 'LAST_ADMIN_PROTECTED', '不能停用最后一个平台超管')
      }
    }

    target.status = status
    return ok({ userId: target.userId, enabled: target.status === 'active' })
  }),

  /* ── 用户 ── */
  http.get(`${API}/users`, ({ request }) => {
    const g = guard(request, 'P047')
    if (isResponse(g)) return g

    const req = search(request)
    const kw = (req.url.searchParams.get('keyword') ?? '').trim().toLowerCase()
    // 后端筛选用的是布尔 enabled，不是 status 枚举
    const enabledParam = req.url.searchParams.get('enabled')
    const roleCode = req.url.searchParams.get('roleCode')
    const institutionId = req.url.searchParams.get('institutionId')

    const scoped = getDb().users.filter((u) => canManageUser(g.user.userId, u))
    const filtered = scoped.filter((u) => {
      if (kw) {
        const hay = `${u.nickname}${u.phone ?? ''}${u.email ?? ''}`.toLowerCase()
        if (!hay.includes(kw)) return false
      }
      if (enabledParam !== null && String(u.status === 'active') !== enabledParam) return false
      if (institutionId && String(u.institutionId) !== institutionId) return false
      if (roleCode && !effectiveGrantsOf(u.userId).some((x) => x.roleCode === roleCode)) return false
      return true
    })

    const sorted = [...filtered].sort((a, b) => a.userId - b.userId).map(toUser)
    return ok(paginate(sorted, req))
  }),

  http.get(`${API}/users/:userId`, ({ request, params }) => {
    const g = guard(request, 'P047')
    if (isResponse(g)) return g

    const target = userById(Number(params.userId))
    if (!target) return fail(404, 'USER_NOT_FOUND_OR_DISABLED', '用户不存在')
    if (!canManageUser(g.user.userId, target)) {
      addAudit({ request, perm: 'P047', result: 'deny', denyType: 'scope_denied', userId: g.user.userId, detail: '目标用户不在数据范围内' })
      return fail(404, 'DATA_SCOPE_DENIED', '用户不在可管理范围内')
    }

    const all = getDb().grants.filter((x) => x.userId === target.userId)
    // 后端详情返回**全部**授予（含已撤销），前端按 revokedAt 分成 active / history。
    return ok({ ...toUser(target), roles: all.map(toGrant) })
  }),

  http.post(`${API}/users`, async ({ request }) => {
    const g = guard(request, 'P046')
    if (isResponse(g)) return g

    const b = await body(request)
    const nickname = String(b.nickname ?? '').trim()
    // 后端入参叫 mobile（sys_user.mobile），前端领域模型叫 phone，转换在 api.ts
    const phone = b.mobile ? String(b.mobile).trim() : ''
    const email = b.email ? String(b.email).trim() : ''
    const institutionId = Number(b.institutionId ?? g.user.institutionId)
    const campusId = b.campusId ? Number(b.campusId) : null

    if (!nickname) return fail(422, 'VALIDATION_ERROR', '昵称必填')
    if (!phone && !email) return fail(422, 'VALIDATION_ERROR', '手机号与邮箱至少填一项')
    if (phone && !/^1[3-9]\d{9}$/.test(phone)) return fail(422, 'VALIDATION_ERROR', '手机号格式不正确')
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return fail(422, 'VALIDATION_ERROR', '邮箱格式不正确')
    }

    const db = getDb()
    if (phone && db.users.some((u) => u.phone === phone)) {
      return fail(409, 'USER_CONTACT_EXISTS', '手机号已被占用')
    }
    if (email && db.users.some((u) => u.email === email)) {
      return fail(409, 'USER_CONTACT_EXISTS', '邮箱已被占用')
    }

    // 目标机构须在调用者范围内，否则 404（不泄露机构是否存在）
    const inst = ORG_TREE.find((i) => i.institutionId === institutionId)
    if (!inst) return fail(404, 'DATA_SCOPE_DENIED', '机构不在可管理范围内')
    if (g.scope === 'institution' && institutionId !== g.user.institutionId) {
      return fail(404, 'DATA_SCOPE_DENIED', '机构不在可管理范围内')
    }
    if (g.scope === 'campus' || g.scope === 'self') {
      return fail(403, 'FORBIDDEN_PERMISSION', '当前数据范围不允许创建用户')
    }
    if (campusId && !inst.campuses.some((c) => c.campusId === campusId)) {
      return fail(422, 'VALIDATION_ERROR', '校区不属于所选机构')
    }

    const user: DbUser = {
      userId: nextId('user'),
      nickname,
      phone: phone || null,
      email: email || null,
      status: 'active',
      institutionId,
      campusId,
      lastLoginAt: null,
      createdAt: now(),
      persona: '新建账号',
    }
    db.users.push(user)

    // 只授予 student，其余角色需另行分配（FR-IAM-06）
    const grant: DbGrant = {
      grantId: nextId('grant'),
      userId: user.userId,
      roleCode: 'student',
      scopeType: 'self',
      scopeId: 0,
      grantedBy: g.user.userId,
      grantedAt: now(),
      revokedAt: REVOKE_SENTINEL,
      revokeReason: null,
    }
    db.grants.push(grant)

    return ok({
      userId: user.userId,
      nickname: user.nickname,
      roles: [{ roleCode: 'student', scopeType: 'self', scopeId: 0 }],
    })
  }),

  /* ── 角色权限 ── */
  http.put(`${API}/roles/:roleId/permissions`, async ({ request, params }) => {
    const g = guard(request, 'P051')
    if (isResponse(g)) return g

    const role = roleById(Number(params.roleId))
    if (!role) return fail(404, 'ROLE_NOT_FOUND', '角色不存在')

    if (role.roleCode === 'platform_admin') {
      addAudit({ request, perm: 'P051', result: 'deny', userId: g.user.userId, detail: '平台超管权限矩阵拒绝改写' })
      return fail(403, 'PLATFORM_ADMIN_REQUIRED', '平台超管的权限集不可通过接口改写')
    }

    // 改自己所属角色的权限 = 变相自我提权
    if (effectiveGrantsOf(g.user.userId).some((x) => x.roleCode === role.roleCode)) {
      addAudit({ request, perm: 'P051', result: 'deny', userId: g.user.userId, detail: `尝试修改自身角色 ${role.roleCode} 的权限` })
      return fail(403, 'SELF_GRANT_FORBIDDEN', '不能修改自己所属角色的权限')
    }

    const b = await body(request)
    const codes = Array.isArray(b.permissionCodes) ? (b.permissionCodes as string[]) : null
    if (!codes) return fail(422, 'VALIDATION_ERROR', 'permissionCodes 必须是数组')

    const unknown = codes.filter((c) => !PERMISSION_BY_CODE[c])
    if (unknown.length > 0) {
      return fail(400, 'INVALID_PERMISSION_CODE', `未知权限码：${unknown.join('、')}`)
    }

    const next = new Set(codes.map((c) => PERMISSION_BY_CODE[c].no))
    const prev = new Set(role.permissions)
    // 后端回的是**权限码**（added_codes），不是编号；转换在前端 api.ts 完成
    const added = [...next].filter((n) => !prev.has(n)).sort()
    const removed = [...prev].filter((n) => !next.has(n)).sort()

    role.permissions = [...next].sort()
    return ok({
      added: added.map((n) => PERMISSION_BY_NO[n].code),
      removed: removed.map((n) => PERMISSION_BY_NO[n].code),
      total: role.permissions.length,
    })
  }),

  http.get(`${API}/roles/:roleId`, ({ request, params }) => {
    const g = guard(request, 'P050')
    if (isResponse(g)) return g
    const role = roleById(Number(params.roleId))
    if (!role) return fail(404, 'ROLE_NOT_FOUND', '角色不存在')
    return ok(toRole(role))
  }),

  http.put(`${API}/roles/:roleId`, async ({ request, params }) => {
    const g = guard(request, 'P053')
    if (isResponse(g)) return g

    const role = roleById(Number(params.roleId))
    if (!role) return fail(404, 'ROLE_NOT_FOUND', '角色不存在')

    const b = await body(request)
    if (role.roleCode === 'platform_admin' && b.enabled === false) {
      return fail(403, 'PLATFORM_ADMIN_REQUIRED', '平台超管角色不可停用')
    }

    const scopeType = b.scopeType ? (String(b.scopeType) as ScopeType) : role.scopeType
    const maxScopeType = b.maxScopeType ? (String(b.maxScopeType) as ScopeType) : role.maxScopeType
    if (!SCOPES.includes(scopeType) || !SCOPES.includes(maxScopeType)) {
      return fail(400, 'INVALID_SCOPE', '数据范围取值非法')
    }
    if (scopeRank(maxScopeType) < scopeRank(scopeType)) {
      return fail(400, 'ROLE_SCOPE_INVALID', '最宽范围不能小于默认范围')
    }

    const roleName = b.roleName ? String(b.roleName).trim() : role.roleName
    if (!roleName) return fail(422, 'VALIDATION_ERROR', '角色名称必填')

    role.roleName = roleName
    role.description = b.description !== undefined ? String(b.description) : role.description
    role.scopeType = scopeType
    role.maxScopeType = maxScopeType
    if (typeof b.enabled === 'boolean') role.enabled = b.enabled

    return ok(toRole(role))
  }),

  http.get(`${API}/roles`, ({ request }) => {
    const g = guard(request, 'P050')
    if (isResponse(g)) return g

    const req = search(request)
    const kw = (req.url.searchParams.get('keyword') ?? '').trim().toLowerCase()
    const enabled = req.url.searchParams.get('enabled')

    const rows = getDb()
      .roles.filter((r) => {
        if (kw && !`${r.roleCode}${r.roleName}`.toLowerCase().includes(kw)) return false
        if (enabled === 'true' && !r.enabled) return false
        if (enabled === 'false' && r.enabled) return false
        return true
      })
      .sort((a, b) => a.roleId - b.roleId)
      .map(toRole)

    return ok(paginate(rows, req))
  }),

  http.post(`${API}/roles`, async ({ request }) => {
    const g = guard(request, 'P053')
    if (isResponse(g)) return g

    const b = await body(request)
    const roleCode = String(b.roleCode ?? '').trim()
    const roleName = String(b.roleName ?? '').trim()
    const scopeType = String(b.scopeType ?? '') as ScopeType
    const maxScopeType = b.maxScopeType ? (String(b.maxScopeType) as ScopeType) : scopeType

    if (!/^[a-z][a-z0-9_]{2,31}$/.test(roleCode)) {
      return fail(400, 'INVALID_ROLE_CODE', '角色编码须为小写字母开头，3–32 位小写字母、数字或下划线')
    }
    if (!roleName) return fail(422, 'VALIDATION_ERROR', '角色名称必填')
    if (!SCOPES.includes(scopeType)) return fail(400, 'INVALID_SCOPE', '数据范围取值非法')
    if (!SCOPES.includes(maxScopeType) || scopeRank(maxScopeType) < scopeRank(scopeType)) {
      return fail(400, 'ROLE_SCOPE_INVALID', '最宽范围不能小于默认范围')
    }

    const db = getDb()
    if (db.roles.some((r) => r.roleCode === roleCode)) {
      return fail(409, 'ROLE_CODE_EXISTS', '角色编码已存在')
    }

    const role: DbRole = {
      roleId: nextId('role'),
      roleCode,
      roleName,
      description: b.description ? String(b.description) : '',
      scopeType,
      maxScopeType,
      builtin: false,
      enabled: true,
      permissions: [],
      createdAt: now(),
    }
    db.roles.push(role)
    return ok(toRole(role))
  }),

  /* ── 权限点 ── */
  http.get(`${API}/permissions`, ({ request }) => {
    const g = guard(request, 'P052')
    if (isResponse(g)) return g

    // 后端目录是一次性全量、按域分组，没有分页与筛选参数；筛选在前端本地做。
    return ok({
      total: PERMISSIONS.length,
      domains: GROUPS.map((key) => ({
        domain: key,
        permissions: PERMISSIONS.filter((p) => p.group === key).map((p) => ({
          permissionNo: p.no,
          permissionCode: p.code,
          permissionName: p.name,
          domain: p.domain,
          resource: p.resource,
          action: p.action,
          anonymous: p.flags.anonymous,
          self: p.flags.self,
          scope: p.flags.scope,
          admin: p.flags.admin,
          enabled: true,
        })),
      })).filter((group) => group.permissions.length > 0),
    })
  }),

  /* ── 我的权限（不绑权限点，否则「查自己的权限」要先有权限）── */
  http.get(`${API}/me/permissions`, ({ request }) => {
    const g = guard(request, null)
    if (isResponse(g)) return g

    const data: WireMe = {
      userId: g.user.userId,
      nickname: g.user.nickname,
      institutionId: g.user.institutionId,
      institutionName: institutionName(g.user.institutionId),
      campusName: g.user.campusId ? campusName(g.user.campusId) : null,
      institutionContexts: ORG_TREE.filter((i) => i.institutionId === g.user.institutionId).map(
        (i) => ({
          institutionId: i.institutionId,
          institutionName: i.name,
          active: true,
        }),
      ),
      roleCodes: [...new Set(effectiveGrantsOf(g.user.userId).map((x) => x.roleCode))],
      roleNames: [
        ...new Set(
          effectiveGrantsOf(g.user.userId).map((x) => roleByCode(x.roleCode)?.roleName ?? x.roleCode),
        ),
      ],
      roles: effectiveGrantsOf(g.user.userId).map(toGrant),
      permissions: [...g.perms].sort().map((no) => PERMISSION_BY_NO[no]?.code ?? no),
      permissionNos: [...g.perms].sort(),
      anonymousPermissions: anonymousPermissions()
        .map((no) => PERMISSION_BY_NO[no]?.code ?? no)
        .sort(),
      anonymousPermissionNos: [...anonymousPermissions()].sort(),
      scopeType: g.scope,
    }
    return ok(data)
  }),

  /* ── 审计 ── */
  http.get(`${API}/auth-audit-logs`, ({ request }) => {
    const g = guard(request, 'P054')
    if (isResponse(g)) return g

    const req = search(request)
    const userId = req.url.searchParams.get('userId')
    const result = req.url.searchParams.get('result')
    // 后端只支持「用户 / 结果 / 时间闭区间」，没有 denyType 与关键词参数
    const from = req.url.searchParams.get('from')
    const to = req.url.searchParams.get('to')

    const rows = getDb()
      .audits.filter((a) => {
        if (userId && String(a.userId) !== userId) return false
        if (result && a.result !== result) return false
        if (from && a.createdAt < from) return false
        if (to && a.createdAt > to) return false
        return true
      })
      .map(toAudit)

    return ok(paginate(rows, req))
  }),
]

export type MockBody = DefaultBodyType
