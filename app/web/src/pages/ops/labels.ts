import type { FaqItem, KbArticle } from '@/chat/types'

/** 与 `Badge` 的 tone 取值保持一致（结构类型，无需导入内部别名） */
type Tone = 'ok' | 'info' | 'warn' | 'danger' | 'plain'

/** 状态标签：运营看的是「这条现在对学员生效吗」，所以只有三档，不用内部枚举名 */
export function faqStatus(f: FaqItem): { label: string; tone: Tone } {
  if (!f.answer.trim()) return { label: '草稿', tone: 'warn' }
  return f.enabled ? { label: '已启用', tone: 'ok' } : { label: '已下线', tone: 'plain' }
}

export function articleStatus(a: KbArticle): { label: string; tone: Tone } {
  return a.enabled ? { label: '已发布', tone: 'ok' } : { label: '已下线', tone: 'plain' }
}

/** 流程的展示名。`FLOWS` 里的 label 是代码侧的事实，这里补上「它在干什么」 */
export const FLOW_META: Record<string, { label: string; goal: string; slots: string[] }> = {
  order: {
    label: '查询订单',
    goal: '收订单号 → 返回状态、课程、金额与支付时间',
    slots: ['orderNo'],
  },
  progress: {
    label: '学习进度',
    goal: '收班次 → 返回考勤、视频、作业、考试四维进度',
    slots: ['cohortId'],
  },
  refund: {
    label: '退款申请',
    goal: '收订单号、原因、类型 → 确认后建单',
    slots: ['orderNo', 'refundReason', 'refundType'],
  },
  ticket: {
    label: '提交工单',
    goal: '收类型、关联订单、描述 → 确认后建单',
    slots: ['ticketType', 'orderNo', 'description'],
  },
}

/** 槽位的中文名，运营改话术时要知道自己在改哪一问 */
export const SLOT_LABEL: Record<string, string> = {
  orderNo: '订单号',
  cohortId: '班次',
  refundReason: '退款原因',
  refundType: '退款类型',
  ticketType: '工单类型',
  description: '问题描述',
  seriesId: '课程',
  confirm: '确认',
}
