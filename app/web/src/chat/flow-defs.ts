/**
 * 任务流程的声明式定义（需求 6.4「新增任务流程应可通过配置方式实现，无需修改核心代码」）。
 *
 * 改造前：`engine.ts` 里一张 `FLOWS` 常量 + `execute()` 里一个 `switch (flow.kind)`。
 * 新增一条流程要同时改两处，还要改 `FlowKind` 的联合类型——三处，一处漏了就编译不过。
 *
 * 改造后：
 *   - 流程长什么样（槽位顺序、追问话术、是否要确认）→ 本文件的配置表
 *   - 流程填完之后干什么 → `FlowAction` 注册表里的一个动作
 *   - 引擎只认「配置 + 动作」，不再认识具体的四种业务
 *
 * 于是「新增一条流程」= 加一条配置 + 复用一个已有动作，`engine.ts` 一行不用动。
 * 真要新增一种**动作**（比如「开发票」），才需要动 `execute()`——那是业务代码，
 * 本来就该写代码，硬做成配置只会得到一个解释不了自己的四不像。
 */

import type { FlowKind, SlotKey } from './types'

/** 槽位齐了之后要执行哪一种业务动作 */
export type FlowAction = 'order' | 'progress' | 'refund' | 'ticket'

export interface FlowDef {
  kind: FlowKind
  /** 展示名，出现在状态条、确认单、切换提示里 */
  label: string
  /** 必填槽位：按顺序追问 */
  required: SlotKey[]
  /** 每个槽位的默认追问话术；运营可在控制台覆盖 */
  prompts: Partial<Record<SlotKey, string>>
  /** 提交前是否需要用户确认 */
  confirm: boolean
  action: FlowAction
}

/** 合法的槽位键，注册流程时用来校验——写错一个字母不该等到运行时才发现 */
export const SLOT_KEYS: readonly SlotKey[] = [
  'seriesId',
  'cohortId',
  'orderNo',
  'refundReason',
  'refundType',
  'ticketType',
  'description',
  'confirm',
]

/** 已实现的动作。新增动作要改 `engine.execute`，这是有意的边界 */
export const FLOW_ACTIONS: readonly FlowAction[] = ['order', 'progress', 'refund', 'ticket']

/** 内置的四条流程（需求 3.2） */
const BUILTIN_FLOWS: readonly FlowDef[] = [
  {
    kind: 'order',
    label: '查询订单',
    required: ['orderNo'],
    prompts: { orderNo: '把订单号发我一下（形如 ORD20240401005），或者从下面选。' },
    confirm: false,
    action: 'order',
  },
  {
    kind: 'progress',
    label: '学习进度',
    required: ['cohortId'],
    prompts: { cohortId: '你在读哪个班次？' },
    confirm: false,
    action: 'progress',
  },
  {
    kind: 'refund',
    label: '退款申请',
    required: ['orderNo', 'refundReason', 'refundType'],
    prompts: {
      orderNo: '退款要对应到具体订单。你要退哪一笔？',
      refundReason: '方便说下退款原因吗？',
      refundType: '退款类型选哪种？',
    },
    confirm: true,
    action: 'refund',
  },
  {
    kind: 'ticket',
    label: '提交工单',
    required: ['ticketType', 'orderNo', 'description'],
    prompts: {
      ticketType: '先说下是哪种问题？',
      orderNo: '和哪笔订单有关？没有关联订单也直接说「不关联」。',
      description: '把情况描述一下，越具体处理越快。',
    },
    confirm: true,
    action: 'ticket',
  },
]

const registry = new Map<FlowKind, FlowDef>(BUILTIN_FLOWS.map((d) => [d.kind, d]))

export class FlowConfigError extends Error {}

/**
 * 注册（或覆盖）一条流程。
 *
 * 校验在注册时做，而不是等有人问起才炸：配置错误最贵的地方不是写错，
 * 是写错了却安静地跑了一半——学员填到第二问才发现没有第三问。
 */
export function registerFlow(def: FlowDef): void {
  if (!def.kind || !def.kind.trim()) throw new FlowConfigError('流程 kind 不能为空')
  if (!def.label || !def.label.trim()) throw new FlowConfigError(`流程 ${def.kind} 缺少 label`)
  if (!def.required.length) throw new FlowConfigError(`流程 ${def.kind} 至少要有一个必填槽位`)
  for (const slot of def.required) {
    if (!SLOT_KEYS.includes(slot)) throw new FlowConfigError(`流程 ${def.kind} 的槽位 ${slot} 不存在`)
  }
  for (const slot of Object.keys(def.prompts) as SlotKey[]) {
    if (!def.required.includes(slot)) {
      throw new FlowConfigError(`流程 ${def.kind} 给非必填槽位 ${slot} 配了追问话术`)
    }
  }
  if (!FLOW_ACTIONS.includes(def.action)) {
    throw new FlowConfigError(`流程 ${def.kind} 的动作 ${def.action} 没有实现`)
  }
  registry.set(def.kind, {
    ...def,
    required: [...def.required],
    prompts: { ...def.prompts },
  })
}

/** 取流程定义；不存在返回 undefined（调用方要处理，而不是崩） */
export function getFlow(kind: FlowKind): FlowDef | undefined {
  return registry.get(kind)
}

/** 取流程定义；不存在直接抛——用在「这里必须有一个流程」的地方 */
export function requireFlow(kind: FlowKind): FlowDef {
  const def = registry.get(kind)
  if (!def) throw new FlowConfigError(`流程 ${kind} 不存在`)
  return def
}

export function flowDefs(): FlowDef[] {
  return [...registry.values()]
}

/** 展示名：未注册的 kind 退化为 kind 本身，界面不该因为少一条配置就空白 */
export function flowLabel(kind: FlowKind): string {
  return registry.get(kind)?.label ?? kind
}

/** 代码里的默认追问话术，给运营台展示「不改的话学员收到的是什么」 */
export function defaultPrompts(kind: FlowKind): Record<string, string> {
  return { ...(registry.get(kind)?.prompts ?? {}) }
}

/** 测试与「恢复默认」用：把注册表还原成内置四条 */
export function resetFlows(): void {
  registry.clear()
  for (const d of BUILTIN_FLOWS) registry.set(d.kind, { ...d, required: [...d.required], prompts: { ...d.prompts } })
}

resetFlows()
