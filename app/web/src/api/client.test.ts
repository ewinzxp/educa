import { describe, expect, it } from 'vitest'
import { ApiError } from '@/api/client'
import { getIdentity, request, setIdentity } from '@/api/client'

describe('传输层', () => {
  it('setIdentity / getIdentity 往返一致', () => {
    expect(getIdentity()).toBeNull()
    setIdentity({ userId: 70002 })
    expect(getIdentity()).toEqual({ userId: 70002 })
    setIdentity(null)
    expect(getIdentity()).toBeNull()
  })

  it('成功响应被解包：返回 data 而不是整个响应包', async () => {
    setIdentity({ userId: 70002 })
    const data = await request<{ userId: number; permissions: string[] }>('/me/permissions')
    expect(data.userId).toBe(70002)
    expect(data.permissions).toHaveLength(49)
  })

  it('身份头按当前身份注入', async () => {
    setIdentity({ userId: 70004 })
    const me = await request<{ userId: number }>('/me/permissions')
    expect(me.userId).toBe(70004)
  })

  it('显式 identity 覆盖存储中的身份', async () => {
    setIdentity({ userId: 70004 })
    const me = await request<{ userId: number }>('/me/permissions', {
      identity: { userId: 70001 },
    })
    expect(me.userId).toBe(70001)
  })

  it('失败响应抛出 ApiError，保留 status 与字符串 code', async () => {
    setIdentity({ userId: 70008 })
    await expect(request('/users')).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN_PERMISSION',
    })
  })

  it('403 被识别为功能权限拒绝', async () => {
    setIdentity({ userId: 70008 })
    try {
      await request('/roles')
      throw new Error('应该抛错')
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError)
      expect((e as ApiError).isForbidden).toBe(true)
      expect((e as ApiError).isScopeDenied).toBe(false)
    }
  })

  it('404 被识别为数据范围拒绝', async () => {
    setIdentity({ userId: 70002 })
    try {
      await request('/users/70102')
      throw new Error('应该抛错')
    } catch (e) {
      expect((e as ApiError).isScopeDenied).toBe(true)
      expect((e as ApiError).isForbidden).toBe(false)
    }
  })

  it('查询参数跳过 undefined / null / 空串', async () => {
    setIdentity({ userId: 70002 })
    const page = await request<{ list: unknown[]; pageNo: number }>('/users', {
      query: { pageNo: 1, pageSize: 5, keyword: undefined, status: '', roleCode: null },
    })
    expect(page.pageNo).toBe(1)
    expect(page.list).toHaveLength(5)
  })

  it('pageSize 超过 100 时由服务端夹逼，但回显请求原值（Q-05）', async () => {
    setIdentity({ userId: 70001 })
    const page = await request<{ list: unknown[]; pageSize: number }>('/users', {
      query: { pageSize: 500 },
    })
    expect(page.list.length).toBeLessThanOrEqual(100)
    expect(page.pageSize).toBe(500)
  })

  it('无身份时仍然发请求，由服务端返回 401', async () => {
    setIdentity(null)
    await expect(request('/me/permissions')).rejects.toMatchObject({
      status: 401,
      code: 'MISSING_USER_ID',
    })
  })
})
