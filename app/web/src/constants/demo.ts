/** 演示身份。登录页不是真实认证，只是选一个 X-User-Id 注入到请求头。 */
export interface DemoIdentity {
  userId: number
  name: string
  role: string
  scope: string
  note: string
  tone: 'plain' | 'ok' | 'warn' | 'danger'
}

export const DEMO_IDENTITIES: DemoIdentity[] = [
  {
    userId: 70004,
    name: '平台运营',
    role: 'platform_admin',
    scope: '全部',
    note: '54 个权限点全通，但权限矩阵本身只读',
    tone: 'warn',
  },
  {
    userId: 70003,
    name: '陆敏',
    role: 'management',
    scope: '本机构',
    note: '49 个权限点：能建用户、授角色，改不了权限矩阵',
    tone: 'ok',
  },
  {
    userId: 70002,
    name: '周舟',
    role: 'service',
    scope: '本校区',
    note: '41 个权限点，全部在学员与作业域，管理端一律 403',
    tone: 'plain',
  },
  {
    userId: 70001,
    name: '林知远',
    role: 'student',
    scope: '本人',
    note: '32 个权限点，只能看自己的数据',
    tone: 'plain',
  },
  {
    userId: 70015,
    name: '新入职-待分配',
    role: '—',
    scope: '—',
    note: '零角色账号：任何需权限的页面都是 NO_ROLE_ASSIGNED',
    tone: 'danger',
  },
  {
    userId: 70014,
    name: '孟迟',
    role: 'student',
    scope: '本人',
    note: '已停用账号：请求直接 404 USER_NOT_FOUND_OR_DISABLED',
    tone: 'danger',
  },
]
