/**
 * 三角色身份模型 —— 与需求文档 2.1 / 2.2 / 2.3 一一对应。
 *
 * 需求只定义了三种人：学员、客服、运营。初版在这之上叠过一整套 RBAC 权限点
 * （54 点 / 8 角色 / 四档数据范围 / 平台超管），需求里一个字都没提，且实际只
 * 会把演示带进死胡同：给学员看 54 格刻度、让运营和超管在治理后台之间跳。
 * 这套已整体移除（见 docs/design/scope-boundary.md 的删除记录）。
 *
 * 现在身份只由「登录时选的门户 + 账号」决定，落点也只由角色决定：
 *   student ───→ /chat   学员客服对话（需求 2.1 / 第 3-4 章）
 *   service ───→ /desk   客服工作台（需求 2.2）
 *   operations ─→ /ops   运营控制台（需求 2.3）
 *
 * 账号目录仍在 constants/demo.ts 里，本模块只把它翻译成页面消费的身份形状；
 * 不再有「缺哪个权限点」这种概念——能进哪个门，看角色就够了。
 */

import { PORTALS, type PortalKey } from '@/constants/demo'

export type RoleId = PortalKey

/** 页面消费的最小身份：够显示昵称、机构、判断落在哪一端即可 */
export interface SessionUser {
  userId: number
  nickname: string
  role: RoleId
  roleName: string
  institutionName: string | null
  campusName: string | null
}

const ROLE_LABEL: Record<RoleId, string> = {
  student: '学员',
  service: '客服',
  operations: '运营',
}

/**
 * 账号 → 机构 / 校区名。seed 数据固定（见 docs/design/db/init_data.sql 的
 * org_institution / org_campus），这里只取登录页展示需要的两个名字。
 * 初版的 constants/org.ts 还带四档数据范围与授权树，那些只服务 RBAC 后台，
 * 已随权限体系一起删除。
 */
const ORG_OF: Record<number, { institutionName: string; campusName: string }> = {
  70008: { institutionName: '星辰教育', campusName: '望京校区' },
  70009: { institutionName: '辰光教育', campusName: '海淀校区' },
  70004: { institutionName: '星辰教育', campusName: '望京校区' },
  70003: { institutionName: '星辰教育', campusName: '中关村校区' },
}

/** 由账号目录反查身份：登录写入的 userId 一定来自 PORTALS，查不到就是坏身份 */
export function sessionUserOf(userId: number): SessionUser | null {
  for (const portal of PORTALS) {
    const account = portal.accounts.find((a) => a.userId === userId)
    if (!account) continue
    const org = ORG_OF[userId]
    return {
      userId,
      nickname: account.name,
      role: portal.key,
      roleName: ROLE_LABEL[portal.key],
      institutionName: org?.institutionName ?? null,
      campusName: org?.campusName ?? null,
    }
  }
  return null
}

/** 首页分流：一个 userId 该落到哪一端。与 App.tsx 的 HomeRoute 共用同一判据 */
export function landingOf(role: RoleId): '/chat' | '/desk' | '/ops' {
  if (role === 'operations') return '/ops'
  if (role === 'service') return '/desk'
  return '/chat'
}
