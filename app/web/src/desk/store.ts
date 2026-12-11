/**
 * 客服工作台的数据层。
 *
 * 原则：**一份业务事实，两个界面**。工单、退款、待接入会话都只有一份，
 * 存在 `chat/data.ts` 的 `RUNTIME` 里；学员端写入，客服台受理，双方读同一个数组。
 * 这里不做第二份拷贝——两个界面各说各话，是这类系统最典型的 bug 来源
 * （学员看到「审核中」，客服这头已经驳回了）。
 *
 * 为什么用 `useSyncExternalStore` 而不是 Context：
 * 数据源是一个模块级对象，页面之间不构成父子关系（学员端和客服台是两个路由），
 * Context 需要把 Provider 提到根节点、再把整棵树包起来，代价大于收益。
 * 订阅式的好处是「学员在另一个标签页提单，客服这头刷新即可见」；
 * 同一个标签页内切身份，也能立刻看到刚提交的单子。
 */

import { useSyncExternalStore } from 'react'
import { RUNTIME, persistRuntime, watchRuntime } from '@/chat/data'
import type { AgentMessage, CaseNote, HandoffCase, RefundRequest, Slots, Ticket } from '@/chat/types'
import { stamp } from '@/lib/format'

export interface DeskSnapshot {
  /** 每次变更 +1，仅用于让快照换引用 */
  version: number
  tickets: Ticket[]
  refunds: RefundRequest[]
  handoffs: HandoffCase[]
  /** 客服发给学员的人工回复（需求 2.2） */
  replies: AgentMessage[]
}

let version = 0
const listeners = new Set<() => void>()

function build(): DeskSnapshot {
  return {
    version,
    tickets: [...RUNTIME.tickets],
    refunds: [...RUNTIME.refunds],
    handoffs: [...RUNTIME.handoffs],
    replies: [...RUNTIME.agentMessages],
  }
}

let snapshot = build()

/**
 * 一次客服动作 = 改数据 + 落盘 + 通知。
 *
 * 落盘放在这里而不是各个写函数里：写函数有十几个，漏一个就会出现
 * 「界面显示已受理、刷新后案件还在待办」的鬼故事。
 */
function commit(): void {
  version += 1
  persistRuntime()
  snapshot = build()
  for (const fn of listeners) fn()
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getSnapshot(): DeskSnapshot {
  return snapshot
}

export function useDesk(): DeskSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

// 学员端新建工单/退款时，工作台的快照要跟着换引用，否则客服看到的是旧世界
watchRuntime(() => {
  version += 1
  snapshot = build()
  for (const fn of listeners) fn()
})

/**
 * 替换数组里的一个元素，而不是就地改字段。
 *
 * 就地改会留下一个隐患：`useDesk()` 拿到的数组换了引用、但元素还是同一个对象，
 * 任何按元素做 memo 的组件都不会更新。换对象是最省事的正确做法。
 */
function replace<T>(list: T[], index: number, next: T): void {
  list[index] = next
}

function noteOf(action: CaseNote['action'], by: string, text?: string): CaseNote {
  return { at: stamp(), by, action, text }
}

// ---------------------------------------------------------------- 待接入会话

export interface HandoffInput {
  studentId: number
  studentName: string
  reason: string
  intentLabel: string
  slots: Slots
  transcript: HandoffCase['transcript']
}

/** 学员点「转人工」时调用。同一学员重复点不会堆出一串重复案件 */
export function raiseHandoff(input: HandoffInput): HandoffCase {
  const waiting = RUNTIME.handoffs.find(
    (h) => h.studentId === input.studentId && h.status === 'waiting',
  )
  if (waiting) {
    // 已经排在队里了：更新上下文快照，让客服从最新的对话状态接手
    Object.assign(waiting, {
      reason: input.reason,
      intentLabel: input.intentLabel,
      slots: input.slots,
      transcript: input.transcript,
    })
    commit()
    return waiting
  }

  const seq = String(RUNTIME.handoffs.length + 1).padStart(2, '0')
  const created: HandoffCase = {
    id: `HO20261209${seq}`,
    studentId: input.studentId,
    studentName: input.studentName,
    reason: input.reason,
    intentLabel: input.intentLabel,
    slots: input.slots,
    transcript: input.transcript,
    status: 'waiting',
    createdAt: stamp(),
    notes: [],
  }
  RUNTIME.handoffs.push(created)
  commit()
  return created
}

export function acceptHandoff(id: string, by: string): void {
  const i = RUNTIME.handoffs.findIndex((h) => h.id === id)
  if (i < 0) return
  const h = RUNTIME.handoffs[i]
  replace(RUNTIME.handoffs, i, {
    ...h,
    status: 'taken',
    notes: [...(h.notes ?? []), noteOf('claim', by, '已接入，正在核对学员情况')],
  })
  commit()
}

export function closeHandoff(id: string, by: string, text?: string): void {
  const i = RUNTIME.handoffs.findIndex((h) => h.id === id)
  if (i < 0) return
  const h = RUNTIME.handoffs[i]
  replace(RUNTIME.handoffs, i, {
    ...h,
    status: 'closed',
    notes: [...(h.notes ?? []), noteOf('close', by, text || '已答复学员并结束会话')],
  })
  commit()
}

// ---------------------------------------------------------------- 工单

export function assignTicket(id: string, assignee: string, by: string): void {
  const i = RUNTIME.tickets.findIndex((t) => t.ticketNo === id)
  if (i < 0) return
  const t = RUNTIME.tickets[i]
  replace(RUNTIME.tickets, i, {
    ...t,
    assignee,
    status: t.status === 'open' ? 'processing' : t.status,
    notes: [...(t.notes ?? []), noteOf('assign', by, `指派给 ${assignee}`)],
  })
  commit()
}

export function followTicket(id: string, text: string, by: string): void {
  const i = RUNTIME.tickets.findIndex((t) => t.ticketNo === id)
  if (i < 0) return
  const t = RUNTIME.tickets[i]
  replace(RUNTIME.tickets, i, {
    ...t,
    status: t.status === 'open' ? 'processing' : t.status,
    notes: [...(t.notes ?? []), noteOf('follow', by, text)],
  })
  commit()
}

export function closeTicket(id: string, by: string, text?: string): void {
  const i = RUNTIME.tickets.findIndex((t) => t.ticketNo === id)
  if (i < 0) return
  const t = RUNTIME.tickets[i]
  replace(RUNTIME.tickets, i, {
    ...t,
    status: 'resolved',
    notes: [...(t.notes ?? []), noteOf('close', by, text || '已处理完成，学员确认')],
  })
  commit()
}

// ---------------------------------------------------------------- 退款

export function approveRefund(id: string, by: string, text?: string): void {
  const i = RUNTIME.refunds.findIndex((r) => r.refundNo === id)
  if (i < 0) return
  const r = RUNTIME.refunds[i]
  replace(RUNTIME.refunds, i, {
    ...r,
    status: 'approved',
    eta: '已审批，等待财务打款',
    notes: [...(r.notes ?? []), noteOf('approve', by, text || '核对课时与开课时间，符合退款条件')],
  })
  commit()
}

export function rejectRefund(id: string, reason: string, by: string): void {
  const i = RUNTIME.refunds.findIndex((r) => r.refundNo === id)
  if (i < 0) return
  const r = RUNTIME.refunds[i]
  replace(RUNTIME.refunds, i, {
    ...r,
    status: 'rejected',
    eta: `已驳回：${reason}`,
    notes: [...(r.notes ?? []), noteOf('reject', by, reason)],
  })
  commit()
}

/** 审批通过后在同一客服工作台完成打款，不再拆分给另一身份 */
export function payoutRefund(id: string, by: string): void {
  const i = RUNTIME.refunds.findIndex((r) => r.refundNo === id)
  if (i < 0) return
  const r = RUNTIME.refunds[i]
  replace(RUNTIME.refunds, i, {
    ...r,
    status: 'paid',
    eta: '已打款，1~7 个工作日内到账',
    notes: [...(r.notes ?? []), noteOf('payout', by, '财务已确认打款')],
  })
  commit()
}

// ---------------------------------------------------------------- 人工回复（需求 2.2）

/**
 * 客服给学员回一句话。
 *
 * 为什么走共享消息流而不是「客服台自己的备注」：需求 2.2 要求客服承接系统处理不了
 * 的问题，承接的意思是**学员能收到结果**。之前这里没有回复通道，界面却写着
 * 「他会在这里答复你」——那是一句承诺了做不到的话（`scope-boundary.md` B-06）。
 *
 * 回复同时写一条处理记录到对应案件上：学员看到的是答复，客服台留下的是轨迹，
 * 两边说的是同一件事。
 */
export function replyToStudent(input: {
  studentId: number
  caseId: string
  text: string
  by: string
}): AgentMessage | null {
  const text = input.text.trim()
  if (!text) return null

  const message: AgentMessage = {
    id: `AG${Date.now().toString(36)}${String(RUNTIME.agentMessages.length + 1).padStart(2, '0')}`,
    studentId: input.studentId,
    caseId: input.caseId,
    text,
    by: input.by,
    at: stamp(),
  }
  RUNTIME.agentMessages.push(message)

  const ticketIndex = RUNTIME.tickets.findIndex((t) => t.ticketNo === input.caseId)
  if (ticketIndex >= 0) {
    const t = RUNTIME.tickets[ticketIndex]
    replace(RUNTIME.tickets, ticketIndex, {
      ...t,
      status: t.status === 'open' ? 'processing' : t.status,
      notes: [...(t.notes ?? []), noteOf('follow', input.by, `回复学员：${text}`)],
    })
  }
  const handoffIndex = RUNTIME.handoffs.findIndex((h) => h.id === input.caseId)
  if (handoffIndex >= 0) {
    const h = RUNTIME.handoffs[handoffIndex]
    replace(RUNTIME.handoffs, handoffIndex, {
      ...h,
      status: h.status === 'waiting' ? 'taken' : h.status,
      notes: [...(h.notes ?? []), noteOf('handoff', input.by, `回复学员：${text}`)],
    })
  }
  const refundIndex = RUNTIME.refunds.findIndex((r) => r.refundNo === input.caseId)
  if (refundIndex >= 0) {
    const r = RUNTIME.refunds[refundIndex]
    replace(RUNTIME.refunds, refundIndex, {
      ...r,
      notes: [...(r.notes ?? []), noteOf('follow', input.by, `回复学员：${text}`)],
    })
  }

  commit()
  return message
}

/** 某个学员收到的人工回复，按时间正序——学员端按这个顺序合进对话 */
export function repliesFor(studentId: number): AgentMessage[] {
  return RUNTIME.agentMessages
    .filter((m) => m.studentId === studentId)
    .slice()
    .sort((a, b) => a.at.localeCompare(b.at))
}

// ---------------------------------------------------------------- 审计日志（需求 6.2）

export type AuditKind = 'ticket' | 'refund' | 'handoff'

export interface AuditEntry {
  /** 时间，倒序展示 */
  at: string
  by: string
  action: CaseNote['action']
  kind: AuditKind
  targetId: string
  /** 这个动作发生在哪件事上，一行能认出来 */
  summary: string
  text?: string
}

const AUDIT_KIND_LABEL: Record<AuditKind, string> = {
  ticket: '工单',
  refund: '退款',
  handoff: '移交',
}

export function auditKindLabel(kind: AuditKind): string {
  return AUDIT_KIND_LABEL[kind]
}

/**
 * 把所有案件的处理记录摊成一条时间线。
 *
 * 需求 6.2「工单处理过程应支持日志记录与审计」：记录本来就有（每条动作都追加
 * `CaseNote`），但只藏在各自的案件面板里——想回答「今天谁做了什么」得逐个点开，
 * 那不叫审计。这里只做汇总与排序，不制造第二份数据。
 */
export function auditLog(): AuditEntry[] {
  const out: AuditEntry[] = []
  for (const t of RUNTIME.tickets) {
    for (const note of t.notes ?? []) {
      out.push({
        at: note.at,
        by: note.by,
        action: note.action,
        kind: 'ticket',
        targetId: t.ticketNo,
        summary: t.description.slice(0, 28),
        text: note.text,
      })
    }
  }
  for (const r of RUNTIME.refunds) {
    for (const note of r.notes ?? []) {
      out.push({
        at: note.at,
        by: note.by,
        action: note.action,
        kind: 'refund',
        targetId: r.refundNo,
        summary: `${r.orderNo} · ${r.reason.slice(0, 20)}`,
        text: note.text,
      })
    }
  }
  for (const h of RUNTIME.handoffs) {
    for (const note of h.notes ?? []) {
      out.push({
        at: note.at,
        by: note.by,
        action: note.action,
        kind: 'handoff',
        targetId: h.id,
        summary: `${h.studentName} · ${h.reason}`,
        text: note.text,
      })
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at))
}

/**
 * 复位到种子状态，仅供测试与演示用。
 *
 * `RUNTIME` 是模块级单例，多个用例共享它——不复位的话，前一个用例审批过的退款
 * 会让后一个用例看到「已通过」，测试之间产生隐式依赖。这里用深拷贝还原，
 * 而不是重新 import 模块（那需要每个用例重置模块缓存，反而更脆）。
 */
const SEED = JSON.parse(
  JSON.stringify({
    tickets: RUNTIME.tickets,
    refunds: RUNTIME.refunds,
    handoffs: RUNTIME.handoffs,
  }),
) as Pick<DeskSnapshot, 'tickets' | 'refunds' | 'handoffs'>

export function resetDesk(): void {
  RUNTIME.tickets.splice(0, RUNTIME.tickets.length, ...JSON.parse(JSON.stringify(SEED.tickets)))
  RUNTIME.refunds.splice(0, RUNTIME.refunds.length, ...JSON.parse(JSON.stringify(SEED.refunds)))
  RUNTIME.handoffs.splice(0, RUNTIME.handoffs.length, ...JSON.parse(JSON.stringify(SEED.handoffs)))
  RUNTIME.agentMessages.splice(0, RUNTIME.agentMessages.length)
  commit()
}
