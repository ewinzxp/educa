import type { Permission, PermissionGroup, PermissionNo } from '@/types'

/**
 * 54 个权限点，逐条对齐 PROJECT_PRD_V3 附录 C。
 * 编号规则：一旦发布不复用、不重排（PRD 5.4）。
 *
 * 标记位不手写，由编号区间与编码后缀推导：
 *   P0 区间 → anonymous；后缀 _self → self；后缀 _scope → scope；P3 区间 → admin
 * 这样新增权限点时不可能忘记打标记，也不会出现编码与标记位矛盾。
 */

type Row = readonly [no: string, code: string, name: string]

const ROWS: readonly Row[] = [
  // ── P0 公共域（3）──────────────────────────────────────────
  ['P001', 'course:series:read', '课程系列读取'],
  ['P002', 'course:cohort:read', '班次读取'],
  ['P003', 'interaction:review:read', '班次评价读取'],

  // ── P1 学员自助域（32）──────────────────────────────────────
  ['P004', 'user:profile:read_self', '个人资料'],
  ['P005', 'user:student_profile:read_self', '学员档案'],
  ['P006', 'user:learning_summary:read_self', '学习汇总'],
  ['P007', 'marketing:favorite:read_self', '收藏列表'],
  ['P008', 'marketing:favorite:write_self', '收藏增删'],
  ['P009', 'marketing:consultation:create_self', '提交咨询'],
  ['P010', 'marketing:consultation:read_self', '我的咨询'],
  ['P011', 'marketing:coupon:read', '可领券列表'],
  ['P012', 'marketing:coupon:receive_self', '领取优惠券'],
  ['P013', 'marketing:coupon:read_self', '我的优惠券'],
  ['P014', 'trade:cart:read_self', '购物车查看'],
  ['P015', 'trade:cart:write_self', '购物车增删'],
  ['P016', 'trade:order:quote_self', '订单试算'],
  ['P017', 'trade:order:create_self', '创建订单'],
  ['P018', 'trade:order:read_self', '订单查看'],
  ['P019', 'trade:order:cancel_self', '取消订单'],
  ['P020', 'trade:payment:create_self', '创建支付'],
  ['P021', 'trade:payment:read_self', '支付查看'],
  ['P022', 'trade:payment:close_self', '关闭支付'],
  ['P023', 'trade:refund:create_self', '申请退款'],
  ['P024', 'trade:refund:read_self', '退款查看'],
  ['P025', 'learning:enrollment:read_self', '我的班次'],
  ['P026', 'learning:session:read_self', '课次查看'],
  ['P027', 'learning:progress:read_self', '学习进度'],
  ['P028', 'learning:video:read_self', '视频与章节'],
  ['P029', 'learning:video:history_self', '播放记录'],
  ['P030', 'learning:homework:read_self', '作业查看'],
  ['P031', 'learning:exam:read_self', '考试查看'],
  ['P032', 'interaction:review:create_self', '提交评价'],
  ['P033', 'service:ticket:create_self', '创建工单'],
  ['P034', 'service:ticket:read_self', '我的工单'],
  ['P035', 'service:survey:create_self', '提交满意度'],

  // ── P2 客服/运营作业域（10，端点属 M5）──────────────────────
  ['P036', 'service:ticket:read_scope', '范围内工单查看'],
  ['P037', 'service:ticket:assign', '工单指派'],
  ['P038', 'service:ticket:close', '工单结案'],
  ['P039', 'service:ticket:follow:write', '追加跟进记录'],
  ['P040', 'trade:refund:read_scope', '范围内退款查看'],
  ['P041', 'trade:refund:approve', '退款审批通过'],
  ['P042', 'trade:refund:reject', '退款驳回'],
  ['P043', 'trade:refund:payout', '退款打款确认'],
  ['P044', 'marketing:consultation:assign', '咨询分配改派'],
  ['P045', 'user:student_profile:read_scope', '范围内学员档案查看'],

  // ── P3 管理域（9）──────────────────────────────────────────
  ['P046', 'system:user:create', '创建用户'],
  ['P047', 'system:user:read', '查看用户'],
  ['P048', 'system:user:update_status', '启用停用用户'],
  ['P049', 'system:user:assign_role', '授予撤销角色'],
  ['P050', 'system:role:read', '查看角色'],
  ['P051', 'system:role:update_permissions', '配置角色权限'],
  ['P052', 'system:permission:read', '查看权限点'],
  ['P053', 'system:role:write', '创建修改角色'],
  ['P054', 'system:audit_log:read', '查看鉴权审计'],
]

function groupOf(no: string): PermissionGroup {
  const n = Number(no.slice(1))
  if (n <= 3) return 'P0'
  if (n <= 35) return 'P1'
  if (n <= 45) return 'P2'
  return 'P3'
}

function build(): Permission[] {
  return ROWS.map(([no, code, name]) => {
    const parts = code.split(':')
    const group = groupOf(no)
    return {
      no,
      code,
      name,
      group,
      domain: parts[0],
      resource: parts[1],
      action: parts.slice(2).join(':'),
      flags: {
        anonymous: group === 'P0',
        self: code.endsWith('_self'),
        scope: code.endsWith('_scope'),
        admin: group === 'P3',
      },
    }
  })
}

export const PERMISSIONS: readonly Permission[] = build()

export const PERMISSION_BY_NO: Readonly<Record<string, Permission>> = Object.fromEntries(
  PERMISSIONS.map((p) => [p.no, p]),
)

export const PERMISSION_BY_CODE: Readonly<Record<string, Permission>> = Object.fromEntries(
  PERMISSIONS.map((p) => [p.code, p]),
)

export const ALL_PERMISSION_NOS: readonly PermissionNo[] = PERMISSIONS.map((p) => p.no)

export const ANONYMOUS_NOS: readonly PermissionNo[] = PERMISSIONS.filter((p) => p.flags.anonymous).map(
  (p) => p.no,
)

export const GROUP_META: Record<
  PermissionGroup,
  { label: string; range: string; count: number; note: string }
> = {
  P0: { label: '公共域', range: 'P001–P003', count: 3, note: '匿名可访问的公开查询' },
  P1: { label: '学员自助域', range: 'P004–P035', count: 32, note: '本人数据的读与写' },
  P2: { label: '客服作业域', range: 'P036–P045', count: 10, note: '跨人作业，端点属 M5' },
  P3: { label: '管理域', range: 'P046–P054', count: 9, note: '账号、角色、权限、审计' },
}

export const GROUPS: readonly PermissionGroup[] = ['P0', 'P1', 'P2', 'P3']

export const DOMAIN_LABEL: Record<string, string> = {
  course: '课程',
  marketing: '营销',
  trade: '交易',
  learning: '学习',
  interaction: '互动',
  service: '服务',
  user: '用户',
  system: '系统',
}

export function permissionName(no: PermissionNo): string {
  return PERMISSION_BY_NO[no]?.name ?? no
}

export function permissionCode(no: PermissionNo): string {
  return PERMISSION_BY_NO[no]?.code ?? no
}
