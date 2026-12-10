/**
 * 客服台的展示标签。
 *
 * 集中在这里而不是散落在组件里，原因很实际：同一个 `resolved` 在工单列表、
 * 详情面板、时间线里都要出现，写法一旦不统一，用户会以为它们是两种状态。
 */

import { COHORTS, COURSES } from '@/chat/data'
import type { RefundRequest, Ticket } from '@/chat/types'
import { accountName } from '@/constants/demo'

/** 与 `Badge` 的 tone 取值保持一致（结构类型，无需导入内部别名） */
export type Tone = 'ok' | 'info' | 'warn' | 'danger' | 'plain'

/** 提单人昵称。拿不到就退化成 id，不编造名字 */
export function studentName(id: number): string {
  return accountName(id) ?? `#${id}`
}

export const TICKET_TYPE: Record<Ticket['type'], string> = {
  after_sale: '售后问题',
  complaint: '投诉',
  refund: '退费咨询',
}

export const TICKET_STATUS: Record<Ticket['status'], { label: string; tone: Tone }> = {
  open: { label: '待受理', tone: 'warn' },
  processing: { label: '处理中', tone: 'info' },
  resolved: { label: '已解决', tone: 'ok' },
}

export const REFUND_STATUS: Record<RefundRequest['status'], { label: string; tone: Tone }> = {
  reviewing: { label: '待审核', tone: 'warn' },
  approved: { label: '已通过 · 待打款', tone: 'info' },
  rejected: { label: '已驳回', tone: 'danger' },
  paid: { label: '已打款', tone: 'ok' },
}

export const REFUND_TYPE: Record<RefundRequest['type'], string> = {
  full: '全额退款',
  partial: '部分退款',
}

export const HANDOFF_STATUS: Record<string, { label: string; tone: Tone }> = {
  waiting: { label: '待接入', tone: 'warn' },
  taken: { label: '处理中', tone: 'info' },
  closed: { label: '已结束', tone: 'ok' },
}

export const ACTION_LABEL: Record<string, string> = {
  claim: '接入会话',
  assign: '指派',
  follow: '跟进',
  close: '结案',
  approve: '审批通过',
  reject: '驳回',
  payout: '打款',
  handoff: '转人工',
}

/** 槽位键 → 中文；客服看的是「还缺什么」，不是内部字段名 */
export const SLOT_LABEL: Record<string, string> = {
  seriesId: '课程',
  cohortId: '班次',
  orderNo: '订单号',
  refundReason: '退款原因',
  refundType: '退款类型',
  ticketType: '工单类型',
  description: '问题描述',
  confirm: '提交确认',
}

/** 槽位值里可能存的是内部 id，展示前翻译成业务名称 */
export function slotValue(key: string, value: string): string {
  if (key === 'seriesId') return COURSES.find((c) => c.seriesId === value)?.title ?? value
  if (key === 'cohortId') return COHORTS.find((c) => c.cohortId === value)?.title ?? value
  if (key === 'refundType') return REFUND_TYPE[value as RefundRequest['type']] ?? value
  if (key === 'ticketType') return TICKET_TYPE[value as Ticket['type']] ?? value
  if (key === 'confirm') return value === 'yes' ? '已确认' : '未确认'
  if (key === 'orderNo' && value === 'none') return '不关联订单'
  return value
}
