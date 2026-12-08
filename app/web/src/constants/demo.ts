/**
 * 演示身份。登录页不是真实认证，只是选一个 X-User-Id 注入到请求头。
 *
 * 这里列的是 `script.sql` / `init_data.sql` 里真实写入的 10 个种子账号，
 * 与 `src/` 后端保持一致——名字、角色、数据范围都取自真实报文，
 * 改种子数据时这份名单要跟着改，否则登录页会「说明」一个系统里并不存在的人。
 */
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
    userId: 70001,
    name: '平台超管',
    role: 'platform_admin',
    scope: '全部',
    note: '54 个权限点全通，但权限矩阵本身只读',
    tone: 'warn',
  },
  {
    userId: 70002,
    name: '星辰-机构管理者',
    role: 'management',
    scope: '本机构',
    note: '49 个权限点：能建用户、授角色，改不了权限矩阵',
    tone: 'ok',
  },
  {
    userId: 70003,
    name: '星辰-运营',
    role: 'operations',
    scope: '本机构',
    note: '40 个权限点：可管工单与用户，但看不到审计',
    tone: 'plain',
  },
  {
    userId: 70004,
    name: '星辰-客服',
    role: 'service',
    scope: '本校区',
    note: '41 个权限点，全在学员与作业域，管理端一律 403',
    tone: 'plain',
  },
  {
    userId: 70005,
    name: '星辰-课程顾问',
    role: 'sales',
    scope: '本校区',
    note: '34 个权限点：订单与回款只到本校区',
    tone: 'plain',
  },
  {
    userId: 70006,
    name: '星辰-教务',
    role: 'academic',
    scope: '本机构',
    note: '35 个权限点：排课答疑，可查范围内学员档案',
    tone: 'plain',
  },
  {
    userId: 70007,
    name: '星辰-讲师',
    role: 'teacher',
    scope: '本校区',
    note: '33 个权限点：自助域 + 范围内学员档案只读',
    tone: 'plain',
  },
  {
    userId: 70008,
    name: '学员-陈同学',
    role: 'student',
    scope: '本人',
    note: '32 个权限点，只能看自己的数据；学员无机构档案',
    tone: 'plain',
  },
  {
    userId: 70009,
    name: '辰光-学员',
    role: 'student',
    scope: '本人',
    note: '同一角色、另一机构：跨机构越权访问会落到 404',
    tone: 'plain',
  },
  {
    userId: 70010,
    name: '新入职-待分配',
    role: '—',
    scope: '—',
    note: '零角色账号：任何需权限的页面都是 NO_ROLE_ASSIGNED',
    tone: 'danger',
  },
]
