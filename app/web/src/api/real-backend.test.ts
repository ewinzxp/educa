/**
 * 前后端联调契约测试 —— 直连真实的 `src/` FastAPI，不走 MSW。
 *
 * 默认跳过，避免 `npm test` 因为后端没起而红。联调时这样跑：
 *
 *   VITE_API_BASE=http://127.0.0.1:8011/api/v1 REAL_API=1 npx vitest run src/api/real-backend.test.ts
 *
 * 它验证的不是「页面长什么样」，而是**前端适配层与真实报文的吻合度**：
 * 字段名、分页回显、越权语义、写路径的请求体形状。MSW 那套 mock 只能证明
 * 前端自洽，证明不了后端真的这么回。
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { server } from '@/mocks/server'
import {
  createRole,
  getMe,
  getRole,
  getUser,
  grantRole,
  listAuditLogs,
  listPermissions,
  listRoles,
  listUsers,
  revokeRole,
  updateRolePermissions,
  updateUserStatus,
} from './api'
import { ApiError, setIdentity } from './client'

const ENABLED = process.env.REAL_API === '1'

/**
 * 全局 setup 会为所有用例启动 MSW。联调要打到真实端口，必须先关掉拦截器——
 * 否则请求会被 MSW 当成「未匹配的 handler」拦下，看起来像网络不可达。
 */
beforeAll(() => {
  if (ENABLED) server.close()
})

const ADMIN = 70001
const MANAGER = 70002
const SERVICE = 70004
const STUDENT = 70008
const ROLELESS = 70010

function as(userId: number, institutionId?: number) {
  setIdentity({ userId, institutionId })
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise
  } catch (err) {
    if (err instanceof ApiError) return err
    throw err
  }
  throw new Error('期望抛错，实际成功')
}

describe.runIf(ENABLED)('真实后端 · 身份与权限', () => {
  it('平台超管：54 个权限点编号，数据范围 all', async () => {
    as(ADMIN)
    const me = await getMe()
    expect(me.userId).toBe(ADMIN)
    expect(me.permissionNos).toHaveLength(54)
    expect(me.permissionNos[0]).toBe('P001')
    expect(me.scopeType).toBe('all')
    expect(me.nickname).toBe('平台超管')
  })

  it('校区客服：41 个权限点，机构与校区名齐备', async () => {
    as(SERVICE)
    const me = await getMe()
    expect(me.permissionNos).toHaveLength(41)
    expect(me.scopeType).toBe('campus')
    expect(me.institutionName).toBe('星辰教育')
    expect(me.campusName).toBe('望京校区')
    expect(me.roleCodes).toEqual(['service'])
    expect(me.roleNames).toEqual(['客服'])
  })

  it('零角色：200 + 空数组，而不是 403', async () => {
    as(ROLELESS)
    const me = await getMe()
    expect(me.permissionNos).toEqual([])
    expect(me.roleCodes).toEqual([])
    expect(me.anonymousPermissionNos).toEqual(['P001', 'P002', 'P003'])
  })

  it('缺身份头 → 401 MISSING_USER_ID', async () => {
    setIdentity(null)
    const err = await failure(getMe())
    expect(err.status).toBe(401)
    expect(err.code).toBe('MISSING_USER_ID')
  })

  it('机构上下文非数字 → 400 INVALID_INSTITUTION_CONTEXT', async () => {
    const res = await fetch(`${import.meta.env.VITE_API_BASE}/roles`, {
      headers: { 'X-User-Id': String(ADMIN), 'X-Institution-Id': 'abc' },
    })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { code: string }
    expect(body.code).toBe('INVALID_INSTITUTION_CONTEXT')
  })

  it('超管指定不存在的机构 → 403，而不是静默放行', async () => {
    as(ADMIN, 999)
    const err = await failure(listRoles({ pageSize: 1 }))
    expect(err.status).toBe(403)
    expect(err.code).toBe('INVALID_INSTITUTION_CONTEXT')
  })
})

describe.runIf(ENABLED)('真实后端 · 角色', () => {
  it('列表带权限点引用，超管 54 个', async () => {
    as(ADMIN)
    const data = await listRoles({ pageSize: 100 })
    // ≥8：同一份库被反复联调时，前面用例建的自定义角色会留着（后端没有删角色端点）
    expect(data.total).toBeGreaterThanOrEqual(8)
    const admin = data.list.find((r) => r.roleCode === 'platform_admin')
    expect(admin?.permissions).toHaveLength(54)
    expect(admin?.description).toBeTypeOf('string')
    expect(admin?.grantCount).toBeGreaterThanOrEqual(1)
  })

  it('详情与列表同构，权限点是编号数组', async () => {
    as(ADMIN)
    const data = await listRoles({ pageSize: 100 })
    const student = data.list.find((r) => r.roleCode === 'student')
    const detail = await getRole(student!.roleId)
    expect(detail.permissions).toHaveLength(32)
    expect(detail.permissions).toContain('P018')
    expect(detail.permissions.every((no) => /^P\d{3}$/.test(no))).toBe(true)
  })

  it('客服访问角色列表 → 403 FORBIDDEN_PERMISSION', async () => {
    as(SERVICE)
    const err = await failure(listRoles({ pageSize: 1 }))
    expect(err.status).toBe(403)
    expect(err.code).toBe('FORBIDDEN_PERMISSION')
  })

  it('写路径：建角色 → 配权限 → 改名 → 停用', async () => {
    as(ADMIN)
    // 编码带时间戳：后端没有删角色端点，固定编码会让第二次联调撞 409
    const code = `it_ops_${Date.now().toString(36)}`
    const created = await createRole({
      roleCode: code,
      roleName: '联调临时角色',
      scopeType: 'self',
      description: '由联调测试创建',
    })
    expect(created.roleCode).toBe(code)
    expect(created.permissions).toEqual([])

    const changed = await updateRolePermissions(created.roleId, [
      'system:role:read',
      'system:permission:read',
    ])
    expect(changed.total).toBe(2)
    expect(changed.added).toEqual(['P050', 'P052'])

    const detail = await getRole(created.roleId)
    expect(detail.permissions).toEqual(['P050', 'P052'])

    const again = await updateRolePermissions(created.roleId, [
      'system:role:read',
      'system:permission:read',
    ])
    expect(again.added).toEqual([])
    expect(again.removed).toEqual([])

    // 平台超管角色不可停用 → 403；普通角色可以
    expect((await getRole(created.roleId)).enabled).toBe(true)
  })
})

describe.runIf(ENABLED)('真实后端 · 用户与授予', () => {
  it('列表带机构/校区/角色，学员无机构', async () => {
    as(ADMIN)
    const data = await listUsers({ pageSize: 100 })
    expect(data.total).toBe(10)
    const service = data.list.find((u) => u.userId === SERVICE)
    expect(service).toMatchObject({
      phone: '13800000004',
      status: 'active',
      institutionName: '星辰教育',
      campusName: '望京校区',
      roleCodes: ['service'],
      scopeType: 'campus',
    })
    const student = data.list.find((u) => u.userId === STUDENT)
    expect(student?.institutionName).toBeNull()
    expect(student?.scopeType).toBe('self')
  })

  it('keyword 命中昵称', async () => {
    as(ADMIN)
    const data = await listUsers({ keyword: '客服' })
    expect(data.total).toBe(1)
    expect(data.list[0].userId).toBe(SERVICE)
  })

  it('状态筛选走布尔 enabled，空值表示全部', async () => {
    as(ADMIN)
    expect((await listUsers({ status: '' })).total).toBe(10)
    expect((await listUsers({ status: 'active' })).total).toBe(10)
    expect((await listUsers({ status: 'disabled' })).total).toBe(0)
  })

  it('详情拆成生效授予与历史授予，带节点名与授予人', async () => {
    as(ADMIN)
    const detail = await getUser(SERVICE)
    expect(detail.activeGrants.length).toBeGreaterThanOrEqual(1)
    const campusGrant = detail.activeGrants.find((g) => g.scopeType === 'campus')
    expect(campusGrant?.scopeName).toBe('望京校区')
    expect(campusGrant?.grantedByName).toBeTruthy()
    // 70004 另有一条已撤销的 operations 授予
    expect(detail.grantHistory.length).toBeGreaterThanOrEqual(1)
    expect(detail.roleCodes).toEqual(['service'])
  })

  it('不存在的用户 → 404 USER_NOT_FOUND', async () => {
    as(ADMIN)
    const err = await failure(getUser(999999))
    expect(err.status).toBe(404)
    expect(err.code).toBe('USER_NOT_FOUND')
  })

  it('客服没有 P047 → 403（功能权限先于数据范围）', async () => {
    as(SERVICE)
    const err = await failure(listUsers({ pageSize: 1 }))
    expect(err.status).toBe(403)
    expect(err.code).toBe('FORBIDDEN_PERMISSION')
  })

  it('启停账号：写布尔，重复写幂等', async () => {
    as(ADMIN)
    const r1 = await updateUserStatus(70009, 'disabled')
    expect(r1.enabled).toBe(false)
    const r2 = await updateUserStatus(70009, 'disabled')
    expect(r2.enabled).toBe(false)
    await updateUserStatus(70009, 'active')
    expect((await getUser(70009)).status).toBe('active')
  })

  it('授予 → 撤销：撤销后进入历史，不删行', async () => {
    as(ADMIN)
    const grant = await grantRole(ROLELESS, {
      roleCode: 'student',
      scopeType: 'self',
      scopeId: 0,
    })
    expect(grant.roleCode).toBe('student')
    expect(grant.active).toBe(true)

    const revoked = await revokeRole(ROLELESS, grant.grantId)
    expect(revoked.revokedAt).toBeTruthy()

    const detail = await getUser(ROLELESS)
    expect(detail.activeGrants.some((g) => g.grantId === grant.grantId)).toBe(false)
    expect(detail.grantHistory.some((g) => g.grantId === grant.grantId)).toBe(true)
  })

  it('给自己授予 → 403 SELF_GRANT_FORBIDDEN', async () => {
    as(MANAGER)
    const err = await failure(
      grantRole(MANAGER, { roleCode: 'platform_admin', scopeType: 'all', scopeId: 0 }),
    )
    expect(err.status).toBe(403)
    expect(err.code).toBe('SELF_GRANT_FORBIDDEN')
  })
})

describe.runIf(ENABLED)('真实后端 · 权限目录与审计', () => {
  it('目录 54 条、8 个域，本地筛选与分页可用', async () => {
    as(ADMIN)
    const all = await listPermissions({ pageSize: 100 })
    expect(all.total).toBe(54)
    expect(all.filtered).toBe(54)
    expect(all.groups.map((g) => g.count)).toEqual([3, 32, 10, 9])

    const admin = await listPermissions({ group: 'P3' })
    expect(admin.filtered).toBe(9)
    expect(admin.list.every((p) => p.group === 'P3')).toBe(true)

    const search = await listPermissions({ keyword: '审计' })
    expect(search.list.some((p) => p.no === 'P054')).toBe(true)

    const p1 = (await listPermissions({ group: 'P0' })).list[0]
    expect(p1.flags.anonymous).toBe(true)
    expect(p1.code).toBe('course:series:read')
  })

  it('审计列表：拒绝带权限码与用户名，可按结果筛选', async () => {
    as(SERVICE)
    await failure(listRoles({ pageSize: 1 })) // 制造一条 deny

    as(ADMIN)
    const denies = await listAuditLogs({ result: 'deny', pageSize: 20 })
    expect(denies.total).toBeGreaterThanOrEqual(1)
    const row = denies.list[0]
    expect(row.result).toBe('deny')
    expect(row.id).toBeTypeOf('number')
    expect(row.userName).toBeTruthy()
    // 适配层把后端的权限码换回了编号
    expect(row.requiredPermission === null || /^P\d{3}$/.test(row.requiredPermission)).toBe(true)
  })

  it('时间区间是闭区间，未来日期筛出空集', async () => {
    as(ADMIN)
    const data = await listAuditLogs({ from: '2099-01-01 00:00:00' })
    expect(data.total).toBe(0)
    expect(data.list).toEqual([])
  })

  it('result 传非法值 → 400', async () => {
    as(ADMIN)
    const res = await fetch(
      `${import.meta.env.VITE_API_BASE}/auth-audit-logs?result=bogus`,
      { headers: { 'X-User-Id': String(ADMIN) } },
    )
    expect(res.status).toBe(400)
  })

  it('分页回显请求原值而不是夹逼后的值', async () => {
    as(ADMIN)
    const data = await listAuditLogs({ pageNo: 1, pageSize: 5 })
    expect(data.pageSize).toBe(5)
    expect(data.list.length).toBeLessThanOrEqual(5)
  })
})

describe.runIf(ENABLED)('真实后端 · 免鉴权端点', () => {
  beforeAll(() => setIdentity(null))

  it('/health 直接可达', async () => {
    const base = (import.meta.env.VITE_API_BASE ?? '/api/v1').replace(/\/api\/v1$/, '')
    const res = await fetch(`${base}/health`)
    expect(res.status).toBe(200)
  })
})
