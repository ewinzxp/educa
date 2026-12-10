/**
 * 登录页的门户与账号目录。
 *
 * 只开**需求文档里写到的人**：学员（2.1）、客服（2.2）、运营（2.3）。
 * 种子库里另外还有课程顾问、教务、讲师、待分配四个账号，它们不进登录页——
 * 不是因为「文档没写」，而是因为**点进去没事可做**：课程顾问与讲师落在学员对话页，
 * 看到的是别人的空订单列表；教务只比学员多一张工单；待分配账号零角色，进去只有一句
 * NO_ROLE_ASSIGNED。把这些摆在登录页上，等于让评审去点四个死胡同。
 *
 * 「系统管理」是唯一的例外，如实标注它不在需求文档的角色表里：本仓库同时承载
 * RBAC 权限治理后台，没有这个入口，用户 / 角色 / 权限点 / 审计四个页面就没人能进。
 *
 * 这些账号仍在 `/users` 里作为数据存在，也仍是审计样本的引用对象——删数据是另一件事，
 * 这里只收窄**入口**。
 */
import { ROLE_BY_CODE } from './roles'

/** 演示环境统一密码。登录不接真实认证，见 `AuthContext.signIn` */
export const DEMO_PASSWORD = '123456'

export type PortalKey = 'student' | 'service' | 'operations' | 'admin'

export interface DemoAccount {
  userId: number
  /** 登录名：学员用学号，员工用工号。目前两者都与 userId 同值 */
  account: string
  name: string
  /** 这个账号能验什么，填在账号输入框下方 */
  note: string
  roleCode: string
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
  /** 需求文档对应的小节号；null 表示它不是文档里的角色 */
  spec: '2.1' | '2.2' | '2.3' | null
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
        roleCode: 'student',
      },
      {
        userId: 70009,
        account: '70009',
        name: '辰光-学员',
        note: '同一角色的另一个学员，隶属另一机构',
        roleCode: 'student',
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
        note: '有审批与驳回权，没有打款权（P043 不在客服角色里）',
        roleCode: 'service',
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
        note: '唯一持打款权（P043）的岗位，同时能改知识库',
        roleCode: 'operations',
      },
    ],
  },
  {
    key: 'admin',
    label: '系统管理',
    duty: '权限治理后台：用户、角色、权限点目录与鉴权审计。',
    accountLabel: '工号',
    landing: '权限后台',
    spec: null,
    accounts: [
      {
        userId: 70001,
        account: '70001',
        name: '平台超管',
        note: '持有全部权限点，但权限矩阵本身只读',
        roleCode: 'platform_admin',
      },
      {
        userId: 70002,
        account: '70002',
        name: '星辰-机构管理者',
        note: '能建用户、授角色，改不了权限矩阵，看不到审计',
        roleCode: 'management',
      },
    ],
  },
]

const ACCOUNT_INDEX = new Map<string, { portal: DemoPortal; account: DemoAccount }>(
  PORTALS.flatMap((portal) => portal.accounts.map((a) => [a.account, { portal, account: a }] as const)),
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

/** 权限点数从角色定义算，不写死——角色集变了这里跟着变 */
export function permissionCount(account: DemoAccount): number {
  return ROLE_BY_CODE[account.roleCode]?.permissions.length ?? 0
}

export function portalLabel(key: PortalKey): string {
  return PORTALS.find((p) => p.key === key)?.label ?? key
}
