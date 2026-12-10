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
import { RUNTIME, watchRuntime } from '@/chat/data'
import type { CaseNote, HandoffCase, RefundRequest, Slots, Ticket } from '@/chat/types'
import { stamp } from '@/lib/format'

export interface DeskSnapshot {
  /** 每次变更 +1，仅用于让快照换引用 */
  version: number
  tickets: Ticket[]
  refunds: RefundRequest[]
  handoffs: HandoffCase[]
}

let version = 0
const listeners = new Set<() => void>()

function build(): DeskSnapshot {
  return {
    version,
    tickets: [...RUNTIME.tickets],
    refunds: [...RUNTIME.refunds],
    handoffs: [...RUNTIME.handoffs],
  }
}

let snapshot = build()

function commit(): void {
  version += 1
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

/** 只有持 P043 的身份（运营、超管）才该看到这个动作——客服不含打款 */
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
  commit()
}
