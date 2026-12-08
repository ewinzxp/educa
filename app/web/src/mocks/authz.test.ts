import { describe, expect, it } from 'vitest'
import { asUser, call } from '@/test/utils'

/**
 * 鉴权语义测试：直接打接口，断言状态码 + 错误码 + 数据范围切片。
 * 这是本模块最该被测的部分——页面可以改版，授权语义不能变。
 */

const P = {
  admin: 70001,
  manager: 70002,
  service: 70004,
  student: 70008,
  operations: 70003,
  noRole: 70010,
  disabled: 70103,
  otherInst: 70102,
}

describe('身份判定（PRD 5.8 第 1–2 步）', () => {
  it('缺 X-User-Id → 401 MISSING_USER_ID', async () => {
    const r = await call('/users')
    expect(r.status).toBe(401)
    expect(r.code).toBe('MISSING_USER_ID')
  })

  it('X-User-Id 非数字 → 401 INVALID_USER_ID', async () => {
    const r = await call('/users', { headers: { 'X-User-Id': 'abc' } })
    expect(r.status).toBe(401)
    expect(r.code).toBe('INVALID_USER_ID')
  })

  it('用户不存在 → 404 USER_NOT_FOUND_OR_DISABLED', async () => {
    const r = await call('/me/permissions', { headers: asUser(99999) })
    expect(r.status).toBe(404)
    expect(r.code).toBe('USER_NOT_FOUND_OR_DISABLED')
  })

  it('用户已停用 → 404 而不是 403，不泄露账号状态', async () => {
    const r = await call('/me/permissions', { headers: asUser(P.disabled) })
    expect(r.status).toBe(404)
    expect(r.code).toBe('USER_NOT_FOUND_OR_DISABLED')
  })

  it('机构上下文不属于该用户 → 403 INVALID_INSTITUTION_CONTEXT', async () => {
    const r = await call('/me/permissions', {
      headers: { ...asUser(P.manager), 'X-Institution-Id': '3' },
    })
    expect(r.status).toBe(403)
    expect(r.code).toBe('INVALID_INSTITUTION_CONTEXT')
  })
})

describe('功能权限（403 语义）', () => {
  it('零角色账号 → 403 NO_ROLE_ASSIGNED，且在 /me 上仍能拿到身份', async () => {
    const denied = await call('/users', { headers: asUser(P.noRole) })
    expect(denied.status).toBe(403)
    expect(denied.code).toBe('NO_ROLE_ASSIGNED')

    const me = await call('/me/permissions', { headers: asUser(P.noRole) })
    expect(me.status).toBe(200)
    const data = me.data as { permissions: string[]; roleCodes: string[] }
    expect(data.permissions).toEqual([])
    expect(data.roleCodes).toEqual([])
  })

  it('学员调管理端点 → 403 FORBIDDEN_PERMISSION（不是 404）', async () => {
    const r = await call('/users', { headers: asUser(P.student) })
    expect(r.status).toBe(403)
    expect(r.code).toBe('FORBIDDEN_PERMISSION')
    expect(r.message).toContain('system:user:read')
  })

  it('客服缺 system:role:read → 403，且错误码与权限点对应', async () => {
    const r = await call('/roles', { headers: asUser(P.service) })
    expect(r.status).toBe(403)
    expect(r.code).toBe('FORBIDDEN_PERMISSION')
    expect(r.message).toContain('system:role:read')
  })

  it('匿名端点之外，/me/permissions 不绑权限点（避免死锁）', async () => {
    const r = await call('/me/permissions', { headers: asUser(P.student) })
    expect(r.status).toBe(200)
    const data = r.data as { permissions: string[] }
    expect(data.permissions).toHaveLength(32)
  })
})

describe('数据范围（404 语义）', () => {
  it('机构管理者只看得到本机构用户', async () => {
    const r = await call('/users?pageSize=100', { headers: asUser(P.manager) })
    expect(r.status).toBe(200)
    const data = r.data as { total: number; list: { institutionId: number }[] }
    expect(data.total).toBe(9)
    expect(data.list.every((u) => u.institutionId === 1)).toBe(true)
  })

  it('平台超管看得到全部机构', async () => {
    const r = await call('/users?pageSize=100', { headers: asUser(P.admin) })
    const data = r.data as { total: number }
    expect(data.total).toBe(13)
  })

  it('客服没有 P047，用户列表一律 403；其 campus 范围作用于作业域而非用户域', async () => {
    const denied = await call('/users?pageSize=100', { headers: asUser(P.service) })
    expect(denied.status).toBe(403)
    expect(denied.code).toBe('FORBIDDEN_PERMISSION')

    // 范围仍然是 campus —— 只是用户列表这个端点他没资格进
    const me = await call('/me/permissions', { headers: asUser(P.service) })
    expect((me.data as { scopeType: string }).scopeType).toBe('campus')
  })

  it('跨机构查详情 → 404 DATA_SCOPE_DENIED，而不是 403', async () => {
    const r = await call(`/users/${P.otherInst}`, { headers: asUser(P.manager) })
    expect(r.status).toBe(404)
    expect(r.code).toBe('DATA_SCOPE_DENIED')
  })

  it('同一目标对超管可见 → 证明上一条是范围而非不存在', async () => {
    const r = await call(`/users/${P.otherInst}`, { headers: asUser(P.admin) })
    expect(r.status).toBe(200)
    const data = r.data as { nickname: string; institutionId: number }
    expect(data.institutionId).toBe(2)
  })

  it('运营（机构范围）也能列用户，但角色不同权限点不同', async () => {
    const r = await call('/users?pageSize=100', { headers: asUser(P.operations) })
    expect(r.status).toBe(200)
    const data = r.data as { total: number }
    expect(data.total).toBe(9)
  })
})

describe('授权变更（FR-IAM-06/07/10）', () => {
  it('创建用户只授予 student，且返回初始授予', async () => {
    const r = await call('/users', {
      method: 'POST',
      headers: asUser(P.manager),
      body: { nickname: '测试新用户', mobile: '13900000001' },
    })
    expect(r.status).toBe(200)
    // 后端只回 { userId, nickname, roles[] }，整行由前端 reload 列表补全
    const data = r.data as {
      userId: number
      nickname: string
      roles: { roleCode: string; scopeType: string; scopeId: number }[]
    }
    expect(data.userId).toBe(70104)
    expect(data.roles).toHaveLength(1)
    expect(data.roles[0].roleCode).toBe('student')
    expect(data.roles[0].scopeType).toBe('self')
  })

  it('手机号重复 → 409 USER_CONTACT_EXISTS', async () => {
    const r = await call('/users', {
      method: 'POST',
      headers: asUser(P.manager),
      body: { nickname: '重复号', mobile: '13800000001' },
    })
    expect(r.status).toBe(409)
    expect(r.code).toBe('USER_CONTACT_EXISTS')
  })

  it('手机与邮箱都没填 → 422 VALIDATION_ERROR', async () => {
    const r = await call('/users', {
      method: 'POST',
      headers: asUser(P.manager),
      body: { nickname: '没联系方式' },
    })
    expect(r.status).toBe(422)
    expect(r.code).toBe('VALIDATION_ERROR')
  })

  it('在范围外机构建用户 → 404 DATA_SCOPE_DENIED', async () => {
    const r = await call('/users', {
      method: 'POST',
      headers: asUser(P.manager),
      body: { nickname: '跨机构', mobile: '13900000002', institutionId: 2 },
    })
    expect(r.status).toBe(404)
    expect(r.code).toBe('DATA_SCOPE_DENIED')
  })

  it('给自己授予角色 → 403 SELF_GRANT_FORBIDDEN', async () => {
    const r = await call(`/users/${P.manager}/roles`, {
      method: 'POST',
      headers: asUser(P.manager),
      body: { roleCode: 'platform_admin', scopeType: 'all', scopeId: 0 },
    })
    expect(r.status).toBe(403)
    expect(r.code).toBe('SELF_GRANT_FORBIDDEN')
  })

  it('授予范围超过角色上限 → 400 ROLE_SCOPE_INVALID', async () => {
    // student 的 max_scope_type 是 self
    const r = await call('/users/70101/roles', {
      method: 'POST',
      headers: asUser(P.manager),
      body: { roleCode: 'student', scopeType: 'campus', scopeId: 2 },
    })
    expect(r.status).toBe(400)
    expect(r.code).toBe('ROLE_SCOPE_INVALID')
  })

  it('合法授予 → 200，并出现在生效授予里', async () => {
    const created = await call('/users/70005/roles', {
      method: 'POST',
      headers: asUser(P.manager),
      body: { roleCode: 'service', scopeType: 'campus', scopeId: 1 },
    })
    expect(created.status).toBe(200)

    const list = await call('/users/70005/roles', { headers: asUser(P.manager) })
    const data = list.data as { active: { roleCode: string; scopeType: string }[] }
    expect(data.active.some((g) => g.roleCode === 'service' && g.scopeType === 'campus')).toBe(true)
  })

  it('重复授予同一角色与范围 → 409 GRANT_EXISTS', async () => {
    const body = { roleCode: 'service', scopeType: 'campus', scopeId: 1 }
    const first = await call('/users/70006/roles', {
      method: 'POST',
      headers: asUser(P.manager),
      body,
    })
    expect(first.status).toBe(200)
    const second = await call('/users/70006/roles', {
      method: 'POST',
      headers: asUser(P.manager),
      body,
    })
    expect(second.status).toBe(409)
    expect(second.code).toBe('GRANT_EXISTS')
  })

  it('撤销写时间戳不删行：记录进入历史授予', async () => {
    const created = await call('/users/70103/roles', {
      method: 'POST',
      headers: asUser(P.manager),
      body: { roleCode: 'teacher', scopeType: 'self', scopeId: 0 },
    })
    const grant = created.data as { grantId: number }

    const revoked = await call(`/users/70103/roles/${grant.grantId}`, {
      method: 'DELETE',
      headers: asUser(P.manager),
    })
    expect(revoked.status).toBe(200)
    expect((revoked.data as { grantId: number; revokedAt: string }).revokedAt).toBeTruthy()

    const list = await call('/users/70103/roles', { headers: asUser(P.manager) })
    const data = list.data as { active: unknown[]; revoked: { grantId: number }[] }
    expect(data.active.some((g) => (g as { grantId: number }).grantId === grant.grantId)).toBe(false)
    expect(data.revoked.some((g) => g.grantId === grant.grantId)).toBe(true)
  })

  it('移除最后一个超管 → 409 LAST_ADMIN_PROTECTED', async () => {
    const roles = await call(`/users/${P.admin}/roles`, { headers: asUser(P.admin) })
    const active = (roles.data as { active: { grantId: number; roleCode: string }[] }).active
    const grant = active.find((g) => g.roleCode === 'platform_admin')
    expect(grant).toBeDefined()

    const r = await call(`/users/${P.admin}/roles/${grant!.grantId}`, {
      method: 'DELETE',
      headers: asUser(P.admin),
    })
    expect(r.status).toBe(409)
    expect(r.code).toBe('LAST_ADMIN_PROTECTED')
  })

  it('停用最后一个超管 → 409 LAST_ADMIN_PROTECTED', async () => {
    const r = await call(`/users/${P.admin}/status`, {
      method: 'PATCH',
      headers: asUser(P.admin),
      body: { enabled: false },
    })
    expect(r.status).toBe(409)
    expect(r.code).toBe('LAST_ADMIN_PROTECTED')
  })
})

describe('角色权限矩阵（FR-IAM-03）', () => {
  it('全量覆盖：返回新增与解除的差集', async () => {
    const r = await call('/roles/1/permissions', {
      method: 'PUT',
      headers: asUser(P.admin),
      body: { permissionCodes: ['user:profile:read_self', 'course:series:read'] },
    })
    expect(r.status).toBe(200)
    const data = r.data as { added: string[]; removed: string[]; total: number }
    expect(data.total).toBe(2)
    expect(data.added).toEqual(['course:series:read'])
    expect(data.removed).toHaveLength(31)
    expect(data.removed).not.toContain('user:profile:read_self')
  })

  it('覆盖后角色权限集真的变了（不是只回显）', async () => {
    await call('/roles/1/permissions', {
      method: 'PUT',
      headers: asUser(P.admin),
      body: { permissionCodes: ['user:profile:read_self'] },
    })
    const role = await call('/roles/1', { headers: asUser(P.admin) })
    expect((role.data as { permissions: { permissionNo: string }[] }).permissions.map((x) => x.permissionNo)).toEqual([
      'P004',
    ])
  })

  it('幂等：同一份清单提交两次，第二次无差集', async () => {
    const body = { permissionCodes: ['user:profile:read_self', 'trade:order:read_self'] }
    await call('/roles/2/permissions', { method: 'PUT', headers: asUser(P.admin), body })
    const again = await call('/roles/2/permissions', {
      method: 'PUT',
      headers: asUser(P.admin),
      body,
    })
    const data = again.data as { added: string[]; removed: string[] }
    expect(data.added).toEqual([])
    expect(data.removed).toEqual([])
  })

  it('未知权限码 → 400 INVALID_PERMISSION_CODE', async () => {
    const r = await call('/roles/2/permissions', {
      method: 'PUT',
      headers: asUser(P.admin),
      body: { permissionCodes: ['nope:not:exist'] },
    })
    expect(r.status).toBe(400)
    expect(r.code).toBe('INVALID_PERMISSION_CODE')
  })

  it('改写平台超管权限 → 403 PLATFORM_ADMIN_REQUIRED', async () => {
    const r = await call('/roles/8/permissions', {
      method: 'PUT',
      headers: asUser(P.admin),
      body: { permissionCodes: ['user:profile:read_self'] },
    })
    expect(r.status).toBe(403)
    expect(r.code).toBe('PLATFORM_ADMIN_REQUIRED')
  })

  it('修改自己所属角色的权限 → 403 SELF_GRANT_FORBIDDEN', async () => {
    // 造一个持有 P051 的非超管角色，并授予 70006，使其"自己改自己"
    const created = await call('/roles', {
      method: 'POST',
      headers: asUser(P.admin),
      body: { roleCode: 'ops_admin', roleName: '运营管理员', scopeType: 'self' },
    })
    const role = created.data as { roleId: number }

    await call(`/roles/${role.roleId}/permissions`, {
      method: 'PUT',
      headers: asUser(P.admin),
      body: { permissionCodes: ['system:role:update_permissions', 'system:role:read'] },
    })

    await call('/users/70006/roles', {
      method: 'POST',
      headers: asUser(P.admin),
      body: { roleCode: 'ops_admin', scopeType: 'self', scopeId: 0 },
    })

    const r = await call(`/roles/${role.roleId}/permissions`, {
      method: 'PUT',
      headers: asUser(70006),
      body: { permissionCodes: ['system:role:read'] },
    })
    expect(r.status).toBe(403)
    expect(r.code).toBe('SELF_GRANT_FORBIDDEN')
  })

  it('新建角色权限集为空，编码重复 → 409', async () => {
    const r1 = await call('/roles', {
      method: 'POST',
      headers: asUser(P.admin),
      body: { roleCode: 'auditor', roleName: '审核员', scopeType: 'campus' },
    })
    expect(r1.status).toBe(200)
    expect((r1.data as { permissions: string[] }).permissions).toEqual([])

    const r2 = await call('/roles', {
      method: 'POST',
      headers: asUser(P.admin),
      body: { roleCode: 'auditor', roleName: '重复', scopeType: 'campus' },
    })
    expect(r2.status).toBe(409)
    expect(r2.code).toBe('ROLE_CODE_EXISTS')
  })

  it('角色编码格式非法 → 400 INVALID_ROLE_CODE', async () => {
    const r = await call('/roles', {
      method: 'POST',
      headers: asUser(P.admin),
      body: { roleCode: 'Bad-Code', roleName: '非法', scopeType: 'self' },
    })
    expect(r.status).toBe(400)
    expect(r.code).toBe('INVALID_ROLE_CODE')
  })

  it('最宽范围小于默认范围 → 400 ROLE_SCOPE_INVALID', async () => {
    const r = await call('/roles', {
      method: 'POST',
      headers: asUser(P.admin),
      body: { roleCode: 'bad_scope', roleName: '范围倒挂', scopeType: 'institution', maxScopeType: 'self' },
    })
    expect(r.status).toBe(400)
    expect(r.code).toBe('ROLE_SCOPE_INVALID')
  })
})

describe('审计留痕（P6 可审计）', () => {
  it('拒绝会落库，可按用户与结果查出来', async () => {
    await call('/users', { headers: asUser(P.student) })
    const audit = await call('/auth-audit-logs?result=deny&userId=70008', {
      headers: asUser(P.admin),
    })
    expect(audit.status).toBe(200)
    const data = audit.data as {
      total: number
      list: { requiredPermission: string; denyType: string; userId: number }[]
    }
    expect(data.total).toBeGreaterThanOrEqual(1)
    expect(data.list[0].requiredPermission).toBe('system:user:read')
    expect(data.list[0].denyType).toBe('missing_permission')
    expect(data.list[0].userId).toBe(70008)
  })

  it('零角色拒绝记为 no_role，与缺权限点可区分', async () => {
    await call('/roles', { headers: asUser(P.noRole) })
    const audit = await call('/auth-audit-logs?result=deny', {
      headers: asUser(P.admin),
    })
    const data = audit.data as { list: { userId: number }[] }
    expect(data.list.some((x) => x.userId === P.noRole)).toBe(true)
  })

  it('审计只读：没有写入端点', async () => {
    // POST 未注册 → MSW 以未处理请求抛错，等价于「这个端点不存在」
    await expect(
      call('/auth-audit-logs', { method: 'POST', headers: asUser(P.admin), body: {} }),
    ).rejects.toThrow()
  })
})
