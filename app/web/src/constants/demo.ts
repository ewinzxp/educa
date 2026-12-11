/**
 * 登录页的门户与账号目录。
 *
 * 只开需求文档里写到的人：学员（2.1）、客服（2.2）、运营（2.3）。
 * 种子库里另外还有课程顾问、教务、讲师、待分配四个账号，它们不进登录页——
 * 不是因为「文档没写」，而是因为**点进去没事可做**：课程顾问与讲师落在学员对话页，
 * 看到的是别人的空订单列表；教务只比学员多一张工单；待分配账号零角色，进去只有一句
 * NO_ROLE_ASSIGNED。把这些摆在登录页上，等于让评审去点四个死胡同。
 *
 * 初版还有第四个「系统管理」门户（平台超管 / 机构管理者）通往 RBAC 治理后台，
 * 需求里没有这个角色，后台已整体删除，门户也一并收掉——留着就是一个点进去没内容的门。
 */

/** 演示环境统一密码。登录不接真实认证，见 `AuthContext.signIn` */
export const DEMO_PASSWORD = '123456'

export type PortalKey = 'student' | 'service' | 'operations'

export interface DemoAccount {
  userId: number
  /** 登录名：学员用学号，员工用工号。目前两者都与 userId 同值 */
  account: string
  name: string
  /** 这个账号能验什么，填在账号输入框下方 */
  note: string
}

export interface DemoPortal {
  key: PortalKey
  label: string
  /** 一句话职责，取自需求 2.1 / 2.2 / 2.3 的原意 */
  duty: string
  /** 账号输入框的标签 */
  accountLabel: string
  /** 登录后落在哪个界面 */
  landing: string
  /** 需求文档对应的小节号 */
  spec: '2.1' | '2.2' | '2.3'
  /** 选中该身份时默认填入的账号 */
  accounts: DemoAccount[]
}

export const PORTALS: readonly DemoPortal[] = [
  {
    key: 'student',
    label: '学员',
    duty: '咨询课程、查订单与学习进度，发起退款或提交工单。',
    accountLabel: '学号',
    landing: '智能客服对话',
    spec: '2.1',
    accounts: [
      {
        userId: 70008,
        account: '70008',
        name: '学员-陈同学',
        note: '3 笔订单、1 个在学班次，退款与工单都走他名下',
      },
      {
        userId: 70009,
        account: '70009',
        name: '辰光-学员',
        note: '同一角色的另一个学员，隶属另一机构',
      },
    ],
  },
  {
    key: 'service',
    label: '客服',
    duty: '人工兜底：接住智能客服答不了的问题，处理工单与退款审批。',
    accountLabel: '工号',
    landing: '客服工作台',
    spec: '2.2',
    accounts: [
      {
        userId: 70004,
        account: '70004',
        name: '星辰-客服',
        note: '三个队列都在手上：待接入会话、工单、退款审核',
      },
    ],
  },
  {
    key: 'operations',
    label: '运营',
    duty: '维护知识库、FAQ 条目与服务流程配置。',
    accountLabel: '工号',
    landing: '运营控制台',
    spec: '2.3',
    accounts: [
      {
        userId: 70003,
        account: '70003',
        name: '星辰-运营',
        note: '改完 FAQ，学员端下一次提问就用新答案',
      },
    ],
  },
]

const ACCOUNT_INDEX = new Map<string, { portal: DemoPortal; account: DemoAccount }>(
  PORTALS.flatMap((portal) =>
    portal.accounts.map((a) => [a.account, { portal, account: a }] as const),
  ),
)

/** 按登录名查账号；查不到返回 null，登录页据此给出「不在演示名单里」 */
export function findAccount(account: string) {
  return ACCOUNT_INDEX.get(account.trim()) ?? null
}

/** 按 userId 查昵称。客服工作台把工单里的 studentId 还原成人名时用 */
export function accountName(userId: number): string | undefined {
  for (const portal of PORTALS) {
    const hit = portal.accounts.find((a) => a.userId === userId)
    if (hit) return hit.name
  }
  return undefined
}

export function portalLabel(key: PortalKey): string {
  return PORTALS.find((p) => p.key === key)?.label ?? key
}
