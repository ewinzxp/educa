/**
 * 对话引擎：纯函数，输入一句话 + 当前状态，输出要回的消息与新状态。
 *
 * 它不做三件事，都是刻意的：
 * - 不调模型：意图靠 `intents.ts` 的规则表，回复靠模板。这是静态演示的边界。
 * - 不写库：退款单与工单写进 `data.ts` 的 `RUNTIME`（落本地存储），刷新不丢。
 * - 不改 UI：只产出消息草稿，id 与时间戳由 store 补。
 *
 * 它做的事对应需求第 3 章：意图分派（3.1/3.2）、槽位追问（3.3）、
 * 流程切换与恢复（3.3）、闲聊兜底（3.4）、意图澄清（5.4）、
 * 业务对象消息（5.1）、处理轨迹（6.2）。
 *
 * 流程本身不再写在这里：`flow-defs.ts` 是配置，`execute` 是动作。
 */

import { COHORTS, COURSES, ORDERS, PROGRESS, RUNTIME, markRuntimeDirty } from './data'
import { stamp } from '@/lib/format'
import {
  CANCELLED,
  ORDER_NO_RE,
  RESUME,
  detectCandidates,
  detectCourseTopic,
  detectIntent,
  extractFlowSlots,
  extractSlots,
  matchCohort,
  matchSeries,
  objectToSlots,
} from './intents'
import { defaultPrompts, flowLabel, getFlow, requireFlow } from './flow-defs'
import type { TraceAction } from './trace'
import type {
  ActiveFlow,
  ChatMessage,
  Cohort,
  CourseSeries,
  CourseTopic,
  FlowKind,
  IntentKind,
  LearningProgress,
  ObjectRef,
  Order,
  PendingChoice,
  QuickOption,
  Slots,
  SlotKey,
} from './types'

type Draft = Omit<ChatMessage, 'id' | 'createdAt' | 'role'>

export interface ChatState {
  flow: ActiveFlow | null
  suspended: ActiveFlow | null
  /**
   * 最近一次提到或查到的订单号（需求 3.3 上下文保持）。
   *
   * 用户不会每句话都把单号重抄一遍：查完订单再问「这笔能退吗」，指代的就是
   * 刚查过的那一笔。这个字段就是「这笔」的落点。
   */
  lastOrderNo?: string | null
  /** 等用户做的选择（多意图 / 槽位冲突），需求 5.4 */
  pending?: PendingChoice | null
}

export interface Turn {
  messages: Draft[]
  flow: ActiveFlow | null
  suspended: ActiveFlow | null
  pending?: PendingChoice | null
  lastOrderNo?: string | null
  /** 本轮的可观测信息，由会话层写入轨迹（需求 6.2） */
  trace: {
    intent: IntentKind
    confidence: 'high' | 'low'
    track: string
    action: TraceAction
    ms: number
  }
}

/** 内部返回值：比 Turn 多带意图与动作，供 respond 组装轨迹 */
interface Core {
  messages: Draft[]
  flow: ActiveFlow | null
  suspended: ActiveFlow | null
  pending: PendingChoice | null
  action: TraceAction
  intent: IntentKind
  confidence: 'high' | 'low'
}

function core(p: {
  action: TraceAction
  messages: Draft[]
  flow?: ActiveFlow | null
  suspended?: ActiveFlow | null
  pending?: PendingChoice | null
  intent?: IntentKind
  confidence?: 'high' | 'low'
}): Core {
  return {
    messages: p.messages,
    flow: p.flow ?? null,
    suspended: p.suspended ?? null,
    pending: p.pending ?? null,
    action: p.action,
    intent: p.intent ?? 'unknown',
    confidence: p.confidence ?? 'low',
  }
}

// ---------------------------------------------------------------- 业务查询

const orderStatusText: Record<Order['status'], string> = {
  pending: '待支付',
  paid: '已支付',
  cancelled: '已取消',
  refunded: '已退款',
}

const money = (n: number) => `¥${n.toLocaleString('zh-CN')}`

const myOrders = (userId: number) => ORDERS.filter((o) => o.ownerId === userId)

const paidOrders = (userId: number) => myOrders(userId).filter((o) => o.status === 'paid')

function findOrder(orderNo: string, userId: number): Order | undefined {
  const key = orderNo.trim().toUpperCase()
  return ORDERS.find((o) => o.orderNo === key && o.ownerId === userId)
}

/** 学员在读班次：由已支付订单反推，不单独存一张报名表 */
function myCohorts(userId: number): Cohort[] {
  const ids = new Set(paidOrders(userId).map((o) => o.cohortId))
  return COHORTS.filter((c) => ids.has(c.cohortId))
}

const seriesOf = (id: string) => COURSES.find((c) => c.seriesId === id)
const cohortOf = (id: string) => COHORTS.find((c) => c.cohortId === id)
const progressOf = (cohortId: string): LearningProgress | undefined =>
  PROGRESS.find((p) => p.cohortId === cohortId)

// ---------------------------------------------------------------- 选项构造

const REFUND_REASONS: QuickOption[] = [
  { label: '课程内容不符合预期', value: '课程内容不符合预期' },
  { label: '时间冲突，学不了', value: '时间冲突，学不了' },
  { label: '买错课程了', value: '买错课程了' },
  { label: '其他原因', value: '其他原因' },
]

const REFUND_TYPES: QuickOption[] = [
  { label: '全额退款', value: '全额退款', hint: '开课前 7 天内可全额退' },
  { label: '部分退款', value: '部分退款', hint: '开课后按已上课时扣费' },
]

const TICKET_TYPES: QuickOption[] = [
  { label: '售后问题', value: '售后问题', hint: '课程打不开、资料缺失' },
  { label: '投诉', value: '投诉', hint: '服务态度、教学质量' },
  { label: '退款咨询', value: '退款咨询', hint: '退款进度、到账问题' },
]

/** 多意图澄清时，每个意图对应的「一句话发起」——点选项与打字走同一条路 */
const INTENT_STARTER: Record<string, string> = {
  order: '查我的订单',
  progress: '查我的学习进度',
  refund: '我要退款',
  ticket: '我要投诉',
}

function orderOptions(orders: Order[]): QuickOption[] {
  return orders.map((o) => ({
    label: `${o.orderNo} · ${seriesOf(o.seriesId)?.title ?? o.seriesId}`,
    value: o.orderNo,
    hint: `${money(o.amount)} · ${orderStatusText[o.status]}`,
  }))
}

function cohortOptions(cohorts: Cohort[]): QuickOption[] {
  return cohorts.map((c) => ({
    label: c.title,
    value: c.cohortId,
    hint: `${c.campusName} · ${c.startDate} 开课`,
  }))
}

// ---------------------------------------------------------------- 槽位

/** 下一个待填槽位；都填好了返回 null */
function nextSlot(flow: ActiveFlow): SlotKey | null {
  const def = getFlow(flow.kind)
  if (!def) return null
  return def.required.find((k) => !flow.slots[k]) ?? null
}

const YES = /^(确认|确定|好的|可以|是的|对|提交|没问题|嗯|好|行)[。！!，,\s]*$/
const NO = /^(不|不要|取消|算了|先不|不用|别)[。！!，,\s]*$/

/**
 * 取消的判定（需求 3.3「流程取消」）。
 *
 * 只认整句 `/^(取消|算了…)$/` 是不够的：真实用户说「算了不办了」「取消退款」
 * 「我不想退了」，这些句子一句都不匹配，于是被当成退款原因收下去——用户想
 * 叫停，系统却记下了「我不想退了」当退款理由，然后接着问「全额还是部分」。
 *
 * 判据拆成两层：
 *   1. 按标点切开，看**有没有一个分句纯粹是在叫停**
 *   2. 「纯粹」用字表判定：这个分句的每个字都只能来自叫停用语的字表
 *
 * 第 2 条是为了不误伤：「视频打不开，想取消订单」是工单描述里的话，
 * 「想」「订单」不在字表里，所以整句不会被判成取消。
 */
const CANCEL_WORD = /(取消|算了|不办|不弄|不退|退出|停止|不想)/
const CANCEL_CHARS = /^[取消算了不办弄退先吧的呀啊这单它掉款工伤申请停止出连也就那嗯好想我]{2,10}$/

/** 指代上一笔订单：「这笔」「这单」指的是上一轮提到的那一笔（需求 3.3 上下文保持） */
const REFERENCE = /(这笔|这单|这一单|这个订单|这笔订单|该订单|刚才那笔|刚那笔|那笔订单)/

/** 这句话（或其中一个分句）是不是纯粹在叫停 */
export function isCancelPhrase(text: string): boolean {
  const clauses = text
    .split(/[，,。.！!？?\s、]+/)
    .map((c) => c.trim())
    .filter(Boolean)
  return clauses.some((c) => CANCEL_WORD.test(c) && CANCEL_CHARS.test(c))
}

/**
 * 尝试把一句话填进指定槽位。返回 null 表示「这句话不是这个槽位的答案」。
 *
 * 这里是引擎最容易出错的地方：判得太松，用户问个别的事会被当成答案吞掉；
 * 判得太严，正常的口语又填不进去。
 */
function fillSlot(slot: SlotKey, text: string, userId: number): string | null {
  const t = text.trim()
  if (!t) return null

  switch (slot) {
    case 'orderNo': {
      const m = t.match(ORDER_NO_RE)
      if (m) return m[0].toUpperCase()
      if (/^(不关联|没有订单|无关|跳过|不用)/.test(t)) return 'none'
      // 用户可能直接说「第一个」——用他的订单列表兜住
      const idx = t.match(/^(第)?([一二三123])(个|笔)?$/)
      if (idx) {
        const map: Record<string, number> = { 一: 0, 二: 1, 三: 2, '1': 0, '2': 1, '3': 2 }
        const list = paidOrders(userId)
        const picked = list[map[idx[2]] ?? -1]
        return picked ? picked.orderNo : null
      }
      return null
    }
    case 'cohortId': {
      if (cohortOf(t)) return t
      const named = COHORTS.find((c) => t.includes(c.title))
      if (named) return named.cohortId
      const guess = matchCohort(t)
      return guess.length === 1 ? guess[0] : null
    }
    case 'refundReason': {
      /**
       * 关键排除：用户在退款流程里突然去做别的事时，那句话往往超过 2 个字。
       * 无脑收下就会出现「查我的订单 ORD…」甚至「我要投诉」被记成退款原因。
       *
       * 判据不是关键词黑名单，而是「这句话是不是明确表达了另一个任务」——
       * 命中高置信度的任务意图就交还给上层去切换流程。
       * 「课程内容不符合预期」只算低置信度（碰巧含「课程」），照收；
       * 「我要投诉」是高置信度 ticket，拒绝。
       */
      const other = detectIntent(t)

      /**
       * 在流程里问政策（「退款可以取消吗」）：这是在问，不是在给理由。
       * 答完还会回到这一问，所以这里必须拒收——否则一句政策提问被存成
       * 「退款原因」，提交上去的单子上理由就是「退款可以取消吗」。
       */
      if (other.kind === 'chitchat' && other.faqAnswer && /[?？]|吗|呢/.test(t)) return null

      const isOtherTask =
        other.confidence === 'high' &&
        (other.kind === 'order' || other.kind === 'progress' || other.kind === 'refund' || other.kind === 'ticket')
      if (isOtherTask) return null
      if (ORDER_NO_RE.test(t)) return null
      // 「这笔能退吗」是在问我上一轮那笔单，不是在给退款理由
      if (REFERENCE.test(t) && /[?？吗呢]/.test(t)) return null
      return t.length >= 2 ? t : null
    }
    case 'refundType':
      if (/全额|全退|退全款|都退/.test(t)) return 'full'
      if (/部分|按比例|扣费|一半|六成|七成/.test(t)) return 'partial'
      return null
    case 'ticketType':
      if (/售后|打不开|资料|课件|卡顿|黑屏|听不|登录不上/.test(t)) return 'after_sale'
      if (/投诉|态度|质量/.test(t)) return 'complaint'
      if (/退款|到账|退费/.test(t)) return 'refund'
      return null
    case 'description':
      return t.length >= 2 ? t : null
    case 'confirm':
      if (YES.test(t)) return 'yes'
      if (NO.test(t)) return 'no'
      return null
    default:
      return null
  }
}

// ---------------------------------------------------------------- 追问

/**
 * 取流程定义，并把运营在控制台配置的追问话术合并进来（需求 2.3 / 6.4）。
 *
 * 不把注册表改成可变对象，而是每次查询时合并：运营改完话术，学员端
 * 下一句话就用新话术，不需要刷新页面。`prompts` 只覆盖配置里填了的槽位，
 * 没填的继续用代码默认——否则运营改一句就得把整段话术抄一遍。
 */
function specOf(kind: FlowKind) {
  const base = requireFlow(kind)
  const cfg = RUNTIME.flowConfigs.find((c) => c.kind === kind)
  if (!cfg || !Object.keys(cfg.prompts).length) return base
  return { ...base, prompts: { ...base.prompts, ...cfg.prompts } }
}

/** 运营可以停用某个流程（比如退款政策调整期间暂停受理） */
function flowEnabled(kind: FlowKind): boolean {
  const cfg = RUNTIME.flowConfigs.find((c) => c.kind === kind)
  return cfg ? cfg.enabled : true
}

/**
 * 代码里写死的默认追问话术，给运营台展示「不改的话学员收到的是什么」。
 *
 * 导出的是拷贝而不是注册表本身：调用方改到它，等于改掉了默认话术，
 * 而默认话术应该在配置里，不在界面上。
 */
export function defaultFlowPrompts(kind: FlowKind): Record<string, string> {
  return defaultPrompts(kind)
}

function askFor(slot: SlotKey, flow: ActiveFlow, userId: number): Draft {
  const spec = specOf(flow.kind)
  const base = spec.prompts[slot] ?? '还差一点信息，麻烦补充一下。'

  switch (slot) {
    case 'orderNo': {
      const list = flow.kind === 'refund' ? paidOrders(userId) : myOrders(userId)
      // 工单允许不关联订单——投诉服务态度这类事本来就说不清是哪一单
      const skip: QuickOption[] = flow.kind === 'ticket' ? [{ label: '不关联订单', value: '不关联订单' }] : []
      if (list.length === 1 && flow.kind !== 'ticket') {
        return {
          text: `你名下只有一笔${flow.kind === 'refund' ? '可退' : ''}订单，我直接用它：${list[0].orderNo}。如果不是，把正确单号发我。`,
          options: orderOptions(list),
        }
      }
      if (list.length > 0) {
        return {
          text: `${base}你名下有 ${list.length} 笔，选一个：`,
          options: [...orderOptions(list), ...skip, { label: '都不对，我手动输入单号', value: '手动输入' }],
        }
      }
      return { text: '我在你名下没查到可用订单。把订单号发我核对一下？', options: skip }
    }
    case 'cohortId': {
      const list = myCohorts(userId)
      if (list.length === 1) {
        return { text: `你在读的是「${list[0].title}」，我按这个查：`, options: cohortOptions(list) }
      }
      if (list.length > 1) return { text: `${base}你同时报了 ${list.length} 个班：`, options: cohortOptions(list) }
      return { text: '没查到你名下有在读班次，确认下是不是用同一个账号报的名？' }
    }
    case 'refundReason':
      return { text: base, options: REFUND_REASONS }
    case 'refundType':
      return { text: base, options: REFUND_TYPES }
    case 'ticketType':
      return { text: base, options: TICKET_TYPES }
    case 'description':
      return { text: base }
    default:
      return { text: base }
  }
}

// ---------------------------------------------------------------- 执行（槽位齐了之后）

/** 动作实现。流程定义里只能引用这里已有的动作——新增业务才需要动这个函数 */
function execute(flow: ActiveFlow, userId: number): Draft[] {
  const def = requireFlow(flow.kind)

  switch (def.action) {
    case 'order': {
      const order = flow.slots.orderNo === 'none' ? undefined : findOrder(flow.slots.orderNo!, userId)
      if (!order) {
        /**
         * 查不到时不能只问「要不要我列一下你的订单」——那是个问句，
         * 而「要」本身不是一个能接住的意图，用户答了还得再问一轮。
         * 直接把名下订单摆成选项，勾一个就能继续查。
         */
        const list = myOrders(userId)
        if (!list.length) {
          return [{ text: '这个单号我没查到，你名下也没有订单记录。确认下是不是用别的账号买的？' }]
        }
        return [
          {
            text: '这笔订单我没查到，可能是单号有误，或者不是这个账号下的单。你名下这几笔：',
            options: orderOptions(list),
          },
        ]
      }
      return [
        {
          text: `查到了，这笔是${orderStatusText[order.status]}状态。`,
          card: { kind: 'order', payload: order },
        },
        {
          text:
            order.status === 'paid'
              ? '需要的话我可以帮你查这个班的学习进度，或者发起退款。'
              : order.status === 'pending'
                ? '还没支付。要付款的话在学习中心「我的订单」里点继续支付，订单会保留 24 小时。'
                : '这笔订单已经关闭了，不用再处理。',
          options: [{ label: '查学习进度', value: '查我的学习进度' }],
        },
      ]
    }

    case 'progress': {
      const cohort = cohortOf(flow.slots.cohortId!)
      const p = cohort ? progressOf(cohort.cohortId) : undefined
      if (!cohort || !p) return [{ text: '这个班次还没攒够学习数据，等开课后就有记录了。' }]
      /**
       * 只回卡片，不再追问「哪一项想细看」。
       *
       * 数据只有四维的聚合值（38/42、96/128…），没有逐次出勤、逐份作业的明细，
       * 所以「出勤、作业、考试我都能展开」是一句做不到的承诺：用户点「出勤」
       * 只会再收到同一张卡。卡片本身已经把四个维度一次给全，没有更多可下的钻，
       * 就不该多问一句把用户引到一个走不下去的地方。
       */
      return [
        { text: `「${cohort.title}」的进度拉出来了：`, card: { kind: 'progress', payload: { cohort, progress: p } } },
      ]
    }

    case 'refund': {
      const orderNo = flow.slots.orderNo!
      const order = findOrder(orderNo, userId)
      if (!order) return [{ text: '这笔订单查不到了，退款没法继续。' }]
      const type: 'full' | 'partial' = flow.slots.refundType === 'partial' ? 'partial' : 'full'
      const amount = type === 'full' ? order.amount : Math.round(order.amount * 0.6)
      const seq = String(RUNTIME.refunds.length + 1).padStart(3, '0')
      const refund = {
        refundNo: `RF20261209${seq}`,
        orderNo,
        studentId: userId,
        reason: flow.slots.refundReason ?? '',
        type,
        amount,
        status: 'reviewing' as const,
        createdAt: stamp(),
        eta: '1~3 个工作日审核，款项原路退回，银行处理需 1~7 个工作日',
        notes: [],
      }
      RUNTIME.refunds.push(refund)
      markRuntimeDirty()
      return [
        { text: '退款申请已提交。', card: { kind: 'refund', payload: refund } },
        {
          text: '审核结果会发到你留的手机号。这期间如果想催进度，可以直接问我「退款进度」。',
          options: [
            { label: '查我的订单', value: '查我的订单' },
            { label: '还有其他问题', value: '我还有其他问题' },
          ],
        },
      ]
    }

    case 'ticket': {
      const seq = String(RUNTIME.tickets.length + 1).padStart(3, '0')
      const ticket = {
        ticketNo: `TK20261209${seq}`,
        type: (flow.slots.ticketType as 'after_sale' | 'complaint' | 'refund') ?? 'after_sale',
        orderNo: flow.slots.orderNo === 'none' ? null : (flow.slots.orderNo ?? null),
        studentId: userId,
        description: flow.slots.description ?? '',
        status: 'open' as const,
        createdAt: stamp(),
        eta: '客服会在 2 小时内首次响应，工作日 9:00~21:00',
        assignee: null,
        notes: [],
      }
      RUNTIME.tickets.push(ticket)
      markRuntimeDirty()
      return [
        { text: '工单已经建好了。', card: { kind: 'ticket', payload: ticket } },
        { text: '2 小时内客服会联系你。期间补充信息直接在这里说，会追加到同一张工单上。' },
      ]
    }
  }
}

// ---------------------------------------------------------------- 确认

function askConfirm(flow: ActiveFlow, userId: number): Draft {
  const spec = requireFlow(flow.kind)
  const lines: string[] = [`请确认一下这张${spec.label}：`]

  if (flow.kind === 'refund') {
    const order = findOrder(flow.slots.orderNo!, userId)
    const partial = flow.slots.refundType === 'partial'
    lines.push(`· 订单：${flow.slots.orderNo}`)
    if (order) lines.push(`· 课程：${seriesOf(order.seriesId)?.title ?? '—'}（${money(order.amount)}）`)
    lines.push(`· 原因：${flow.slots.refundReason}`)
    lines.push(`· 类型：${partial ? '部分退款（按已上课时扣费）' : '全额退款'}`)
    if (order) lines.push(`· 预计退回：${money(partial ? Math.round(order.amount * 0.6) : order.amount)}`)
  } else if (flow.kind === 'ticket') {
    const typeText = { after_sale: '售后问题', complaint: '投诉', refund: '退款咨询' }[
      (flow.slots.ticketType as 'after_sale' | 'complaint' | 'refund') ?? 'after_sale'
    ]
    lines.push(`· 类型：${typeText}`)
    lines.push(`· 关联订单：${flow.slots.orderNo === 'none' ? '不关联' : flow.slots.orderNo}`)
    lines.push(`· 描述：${flow.slots.description}`)
  }

  return {
    text: lines.join('\n'),
    options: [
      { label: '确认提交', value: '确认' },
      { label: '取消', value: '取消' },
    ],
  }
}

// ---------------------------------------------------------------- 收尾

/**
 * 一件事办完了。
 *
 * 需求 3.3「流程恢复」：**新任务完成后**，恢复之前暂存的流程继续处理。
 *
 * 原来这里只是把 `suspended` 原样留着、`flow` 置空——状态确实还在，但界面上
 * 一句话都没有，用户得自己猜「继续」这两个字才能回去。真实用户不会猜。
 * 所以做完一件事就主动接回，并说清接的是哪一件。
 */
function finishCore(
  action: TraceAction,
  drafts: Draft[],
  suspended: ActiveFlow | null,
  userId: number,
  intent: IntentKind,
): Core {
  if (!suspended) return core({ action, messages: drafts, intent, confidence: 'high' })
  const slot = nextSlot(suspended)
  return core({
    action,
    messages: [
      ...drafts,
      { text: `「${flowLabel(suspended.kind)}」刚才给你留着，现在接着办。`, system: true },
      slot ? askFor(slot, suspended, userId) : askConfirm(suspended, userId),
    ],
    flow: suspended,
    intent,
    confidence: 'high',
  })
}

/**
 * 槽位补上之后统一往前推：追问下一个 / 进确认 / 执行。
 *
 * `action` 不再由调用方指定。之前的签名让调用方传 'object'，表示「这个槽位是
 * 用户发对象填进来的」——可槽位补齐后引擎真正做的是**再问一个**，
 * 轨迹里写成 `object` 就会让运营看到「发了对象」却看不到「还在追问」。
 * 动作应该描述这一轮发生了什么，而不是输入从哪来。
 */
function advance(next: ActiveFlow, suspended: ActiveFlow | null, userId: number): Core {
  const def = requireFlow(next.kind)
  const slot = nextSlot(next)
  if (slot) {
    return core({
      action: 'ask_slot',
      messages: [askFor(slot, next, userId)],
      flow: next,
      suspended,
      intent: next.kind,
      confidence: 'high',
    })
  }
  if (def.confirm) {
    const pendingFlow: ActiveFlow = { ...next, slots: { ...next.slots, confirm: 'pending' } }
    return core({
      action: 'confirm',
      messages: [askConfirm(pendingFlow, userId)],
      flow: pendingFlow,
      suspended,
      intent: next.kind,
      confidence: 'high',
    })
  }
  return finishCore('execute', execute(next, userId), suspended, userId, next.kind)
}

// ---------------------------------------------------------------- 直接回答（不进流程）

const TOPIC_LABEL: Record<CourseTopic, string> = {
  audience: '适用人群',
  price: '价格',
  content: '课程内容',
  outcome: '学完能做到',
  schedule: '班次安排',
}

const COHORT_STATUS_TEXT: Record<Cohort['status'], string> = {
  open: '在售',
  full: '已满员',
  started: '已开课',
}

/** 一句话讲清一个班次：开课、校区、学费、状态、余位，都在数据里 */
function cohortLine(c: Cohort): string {
  const bits = [`${c.campusName} ${c.startDate} 开课`, money(c.price), COHORT_STATUS_TEXT[c.status]]
  if (c.status === 'open') bits.push(`剩 ${c.seats} 席`)
  return `${c.title}（${bits.join('，')}）`
}

/**
 * 需求 4.1 要求的「结合课程与班次数据返回清晰回复」。
 *
 * 关键是第一句就回答用户问的那一维，而不是把概述、人群、班次、价格一起端上来
 * 让人自己找。卡片仍然全给——想再看别的维度不用重新问一遍。
 */
function topicAnswer(topic: CourseTopic, series: CourseSeries, cohorts: Cohort[]): string {
  switch (topic) {
    case 'audience':
      return `「${series.title}」适合：${series.audience}。`
    case 'price': {
      const open = cohorts.filter((c) => c.status === 'open')
      if (open.length) {
        return `「${series.title}」在售班次的学费：${open.map((c) => `${c.title} ${money(c.price)}`).join('、')}。`
      }
      const lowest = cohorts.length ? Math.min(...cohorts.map((c) => c.price)) : 0
      return cohorts.length
        ? `「${series.title}」目前没有在售班次，往期学费 ${money(lowest)} 起。`
        : `「${series.title}」还没有排班次，学费待定。`
    }
    case 'content':
      return `「${series.title}」讲的是：${series.summary}`
    case 'outcome':
      return `「${series.title}」学完能做到：${series.outcomes.join('；')}。`
    case 'schedule':
      return `「${series.title}」目前 ${cohorts.length} 个班次：${cohorts.map(cohortLine).join('；')}。`
  }
}

/** 点名了某一门课（文本里带课程名，或发来一张课程卡）时的回答 */
function answerCourseForSeries(series: CourseSeries, topic: CourseTopic | null): Draft[] {
  const cohorts = COHORTS.filter((c) => c.seriesId === series.seriesId)
  return [
    {
      text: topic ? topicAnswer(topic, series, cohorts) : `${series.title} 的情况：`,
      card: { kind: 'courses', payload: [series] },
    },
    { text: '在售/在读的班次如下，价格和开课时间都在里面：', card: { kind: 'cohorts', payload: cohorts } },
    cohorts.length
      ? {
          text: '点一个班次，可以单独看它的开课时间、校区和余位：',
          options: cohorts.map((c) => ({
            label: c.title,
            value: c.title,
            hint: `${COHORT_STATUS_TEXT[c.status]} · ${c.campusName}`,
          })),
        }
      : { text: '这门课目前还没排班次。' },
  ]
}

function answerCourse(text: string): Draft[] {
  const ids = matchSeries(text)
  const topic = detectCourseTopic(text)

  if (ids.length > 1) {
    return [
      {
        text: topic
          ? `你提到几门课，想了解哪一门的${TOPIC_LABEL[topic]}？`
          : '你提到的方向有几门课都对得上，想了解哪一个？',
        options: ids.map((id) => {
          const c = seriesOf(id)!
          return { label: c.title, value: c.title, hint: c.category }
        }),
      },
    ]
  }

  // 一门课都没提到
  if (ids.length === 0) {
    /**
     * 「适用人群」在没点名课程时，答案恰好就是「哪门课适合哪种人」——
     * 三门课的人群各不相同，直接列出来比反问一句「你想了解哪门」更有用。
     * 其余维度没有这个性质（价格、班次都得先知道是哪门课），先澄清。
     */
    if (topic === 'audience') {
      return [
        {
          text: ['我们三门课面向的人不一样：', ...COURSES.map((c) => `· ${c.title}：${c.audience}`)].join('\n'),
        },
        {
          text: '想细看哪一门？',
          options: COURSES.map((c) => ({ label: c.title, value: c.title, hint: c.category })),
        },
      ]
    }
    return [
      {
        text: topic
          ? `你想了解哪门课的${TOPIC_LABEL[topic]}？我们目前主推这三门：`
          : '我们目前主推三门课，你想往哪个方向走？',
        card: { kind: 'courses', payload: COURSES },
        options: COURSES.map((c) => ({ label: c.title, value: c.title, hint: c.category })),
      },
    ]
  }

  const series = seriesOf(ids[0])!

  /**
   * 点名了某个具体班次（如点班次按钮后发来「Python 全栈第 6 期」）：
   * 答这个班次本身，而不是把整套课程再讲一遍——需求 4.1 结尾那句
   * 「引导学员选择具体班次了解更多」，落点就在这里。
   */
  const picked = matchCohort(text, [series.seriesId])
  if (picked.length === 1) {
    const c = COHORTS.find((x) => x.cohortId === picked[0])
    if (c) {
      const seats = c.status === 'open' ? `，剩 ${c.seats} 席` : ''
      return [
        { text: `「${c.title}」的情况：`, card: { kind: 'cohorts', payload: [c] } },
        {
          text: `${c.campusName} ${c.startDate} 开课、${c.endDate} 结课，学费 ${money(c.price)}，当前${COHORT_STATUS_TEXT[c.status]}${seats}。`,
          options: [{ label: '看这门课的介绍', value: series.title }],
        },
      ]
    }
  }

  return answerCourseForSeries(series, topic)
}

/**
 * 累计 FAQ / 知识库命中次数（需求 6.2 可观测性）。
 *
 * 运营台按命中数排序看「哪些条目真的在被问」，而不是靠猜该补什么。
 * 写到 `RUNTIME` 上，所以运营刷新列表就能看到数字变化。
 */
function recordHit(intent: { sourceId?: string; sourceKind?: 'faq' | 'kb' }): void {
  if (!intent.sourceId || !intent.sourceKind) return
  const list = intent.sourceKind === 'faq' ? RUNTIME.faqs : RUNTIME.articles
  const item = list.find((x) => x.id === intent.sourceId)
  if (!item) return
  item.hits += 1
  markRuntimeDirty()
}

/**
 * 记下一次「没答上来」的提问（需求 6.2 可观测性 / 6.3 准确性）。
 *
 * 这是运营补 FAQ 的真实入口。同一句话只留一条记录并累加次数——运营要看的是
 * 「哪些问法没人接」，不是一串重复的同一句。纯符号、单字与过短输入不记：
 * 那是误触或回车，不是提问。
 */
function recordUnknown(text: string, userId: number): void {
  const t = text.trim()
  if (t.length < 2 || !/[\u4e00-\u9fa5a-z0-9]/i.test(t)) return
  const now = stamp()
  const existed = RUNTIME.unmatched.find((u) => u.text === t && !u.dismissed)
  if (existed) {
    existed.count += 1
    existed.lastAt = now
  } else {
    RUNTIME.unmatched.push({
      id: `UM${String(RUNTIME.unmatched.length + 1).padStart(3, '0')}`,
      text: t,
      count: 1,
      studentId: userId,
      firstAt: now,
      lastAt: now,
    })
  }
  markRuntimeDirty()
}

function answerChitchat(faqAnswer?: string): Draft[] {
  if (faqAnswer) {
    return [
      { text: faqAnswer },
      {
        text: '还有别的想确认的吗？',
        options: [
          { label: '查订单', value: '查我的订单' },
          { label: '查学习进度', value: '查我的学习进度' },
          { label: '申请退款', value: '我要退款' },
        ],
      },
    ]
  }
  return [
    { text: '在的。课程、订单、学习进度、退款、投诉，这些我都能处理。' },
    {
      text: '想从哪个开始？',
      options: [
        { label: '课程咨询', value: '我想了解课程' },
        { label: '查订单', value: '查我的订单' },
        { label: '查学习进度', value: '查我的学习进度' },
        { label: '退款 / 投诉', value: '我要退款' },
      ],
    },
  ]
}

function clarify(): Draft[] {
  return [
    {
      text: '这句我没太判断准。你可以直接说要办的事，或者点下面的入口：',
      options: [
        { label: '课程咨询', value: '我想了解课程' },
        { label: '查询订单', value: '查我的订单' },
        { label: '学习进度', value: '查我的学习进度' },
        { label: '退款申请', value: '我要退款' },
      ],
    },
  ]
}

/** welcome 首屏 */
export function welcome(): Draft[] {
  return [
    {
      text: '你好，我是星辰教育的智能客服。课程咨询、订单与支付、学习进度、退款和投诉，都可以直接跟我说。',
    },
    {
      text: '也可以点下面的入口，或者直接问「Python 全栈多少钱」。',
      options: [
        { label: '我想了解课程', value: '我想了解课程' },
        { label: '查我的订单', value: '查我的订单' },
        { label: '查学习进度', value: '查我的学习进度' },
        { label: '我要退款', value: '我要退款' },
      ],
    },
  ]
}

// ---------------------------------------------------------------- 主入口

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

/**
 * 处理一句话（或一条业务对象消息）。
 *
 * 有激活流程时的处理顺序很关键：
 *   1. 先看是不是「取消」
 *   2. 再看是不是在回答一个挂着的问题（多意图 / 冲突）
 *   3. 再试着当作当前槽位的答案（普通对话占多数）
 *   4. 只有当它明显是另一个任务时，才暂存当前流程并切换——不能因为关键词
 *      碰巧命中就把用户正在填的内容丢掉
 */
export function respond(input: string, state: ChatState, userId: number, object?: ObjectRef): Turn {
  const started = nowMs()
  let result: Core
  try {
    result = respondCore(input, state, userId, object)
  } catch {
    /**
     * 需求 6.1「单次对话处理失败不应影响整体服务可用性」。
     *
     * 引擎是同步纯函数，正常不该抛；会抛的多半是数据形状出了问题
     * （比如持久化下来的旧状态引用了已删除的班次）。这时**保留原状态**、
     * 给一句能懂的话，比白屏或清空进度好得多——用户接着说就行。
     */
    result = core({
      action: 'fallback',
      messages: [
        { text: '我这边处理这句时出了点问题，你的进度都还在。换句话再说一次，或者点下面的入口：' },
        ...clarify(),
      ],
      flow: state.flow,
      suspended: state.suspended,
      pending: state.pending ?? null,
    })
  }

  const ms = Math.round(nowMs() - started)

  /**
   * 维护「刚才说的是哪一笔订单」。
   *
   * 包一层而不是往 `respondCore` 的十几个 return 里逐个塞：漏一处，
   * 上下文就会在某一轮悄悄断掉，而这种断点用界面看不出来，只有用例查得到。
   */
  const mentioned = input.match(ORDER_NO_RE)?.[0]?.toUpperCase() ?? null
  const inFlow = result.flow?.slots.orderNo
  const lastOrderNo =
    mentioned ??
    (inFlow && inFlow !== 'none' ? inFlow : null) ??
    result.suspended?.slots.orderNo ??
    state.lastOrderNo ??
    null

  return {
    messages: result.messages,
    flow: result.flow,
    suspended: result.suspended,
    pending: result.pending,
    lastOrderNo,
    trace: {
      intent: result.intent,
      confidence: result.confidence,
      track: result.flow ? result.flow.kind : 'idle',
      action: result.action,
      ms,
    },
  }
}

function respondCore(input: string, state: ChatState, userId: number, object?: ObjectRef): Core {
  const text = input.trim()
  const { flow, suspended } = state
  const pending = state.pending ?? null
  const objSlots: Slots = object ? objectToSlots(object) : {}

  if (!text && !object) return core({ action: 'clarify', messages: clarify(), flow, suspended, pending })

  // 数据自愈：持久化下来的流程可能引用一条已经下线的流程定义
  if (flow && !getFlow(flow.kind)) {
    return core({
      action: 'cancel',
      messages: [{ text: '你刚才办的那件事已经下线了，先帮你退出来。有别的需要随时说。', system: true }],
      flow: null,
      suspended: null,
    })
  }

  // 1) 取消：整句叫停，或者某一句纯粹在叫停（「算了不办了」「取消退款」）
  if (CANCELLED.test(text) || isCancelPhrase(text)) {
    if (flow) {
      if (suspended) {
        return core({
          action: 'cancel',
          messages: [
            { text: `已取消「${flowLabel(flow.kind)}」。`, system: true },
            { text: `回到刚才没办完的「${flowLabel(suspended.kind)}」，我们接着来。` },
            askFor(nextSlot(suspended) ?? 'orderNo', suspended, userId),
          ],
          flow: suspended,
          intent: flow.kind,
          confidence: 'high',
        })
      }
      return core({
        action: 'cancel',
        messages: [
          { text: '好的，这件事先不办了。还有其他需要吗？', system: false },
          {
            text: '随时可以重新开始。',
            options: [
              { label: '查订单', value: '查我的订单' },
              { label: '查学习进度', value: '查我的学习进度' },
            ],
          },
        ],
        flow: null,
        intent: flow.kind,
        confidence: 'high',
      })
    }
    if (pending) {
      return core({
        action: 'cancel',
        messages: [{ text: '好，先不选了。需要的时候再说。' }],
        flow: null,
        pending: null,
      })
    }
    return core({ action: 'cancel', messages: [{ text: '当前没有进行中的事项。' }], flow: null, suspended: null })
  }

  // 2) 挂起的选择题（需求 5.4：多意图 / 上下文冲突）
  if (pending?.kind === 'choose_intent') {
    const intent = detectIntent(text)
    if (pending.kinds.includes(intent.kind)) {
      const started = startFlow(intent.kind, text, userId, objSlots)
      if (started) {
        return core({
          action: started.flow ? 'ask_slot' : 'execute',
          messages: started.messages,
          flow: started.flow,
          suspended,
          pending: null,
          intent: intent.kind,
          confidence: 'high',
        })
      }
    }
    return core({
      action: 'clarify',
      messages: [
        {
          text: '这两件事都能办，先做哪一件？',
          options: pending.kinds.map((k) => ({
            label: flowLabel(k),
            value: INTENT_STARTER[k] ?? flowLabel(k),
          })),
        },
      ],
      flow: null,
      suspended,
      pending,
    })
  }

  if (pending?.kind === 'choose_value') {
    const picked = pending.values.find((v) => text.toUpperCase().includes(v.toUpperCase()))
    if (picked && flow) {
      const slots: Slots = { ...flow.slots }
      delete slots.confirm
      slots[pending.slot] = picked
      return advance({ ...flow, slots }, suspended, userId)
    }
    return core({
      action: 'conflict',
      messages: [
        {
          text: '要按哪一个来？选中后我接着办。',
          options: pending.values.map((v) => ({ label: v, value: v })),
        },
      ],
      flow,
      suspended,
      pending,
    })
  }

  // 3) 恢复
  if (RESUME.test(text) && suspended) {
    const slot = nextSlot(suspended)

    /**
     * 有件事正在办、又被暂存了另一件时，「继续」不能把当前这件**丢掉**。
     *
     * 原来这里直接 `flow: suspended`，用户刚切到工单说了句「继续」，工单就
     * 无影无踪了——既没提示，也没有任何地方能找回来。现在把话说清：这件先办，
     * 办完自动接回去（`finishCore`）。用户真想放弃当前这件，说「取消」即可。
     */
    if (flow) {
      const currentSlot = nextSlot(flow)
      return core({
        action: 'stay_flow',
        messages: [
          {
            text: `「${flowLabel(flow.kind)}」还在办，「${flowLabel(suspended.kind)}」给你留着——这件办完我自动接回来。`,
            system: true,
          },
          currentSlot ? askFor(currentSlot, flow, userId) : askConfirm(flow, userId),
        ],
        flow,
        suspended,
        intent: flow.kind,
        confidence: 'high',
      })
    }

    return core({
      action: 'resume',
      messages: [
        { text: `好，接着办「${flowLabel(suspended.kind)}」。` },
        slot ? askFor(slot, suspended, userId) : { text: '信息已经齐了，确认一下就能提交。' },
      ],
      flow: suspended,
      intent: suspended.kind,
      confidence: 'high',
    })
  }

  // 4) 业务对象消息（需求 5.1）：对象本身就是答案，直接落槽
  if (object) {
    if (object.kind === 'series') {
      const series = seriesOf(object.id)
      if (!series) {
        return core({ action: 'unknown', messages: [{ text: '这门课在我这儿查不到了，可能已经下架。' }], flow, suspended })
      }
      return core({
        action: 'answer_course',
        messages: answerCourseForSeries(series, null),
        flow,
        suspended,
        intent: 'course',
        confidence: 'high',
      })
    }

    const kind: FlowKind = object.kind === 'order' ? 'order' : 'progress'
    const slotKey: SlotKey = object.kind === 'order' ? 'orderNo' : 'cohortId'

    /**
     * 当前流程正好缺这一项 → 直接填，不打断。
     *
     * 判据不能只是「流程 kind 与对象 kind 相同」：退款问到「要退哪一笔」时，
     * 学员从订单卡上点「发送此卡」，流程 kind 是 refund、对象 kind 是 order，
     * 两者不等，于是被当成「换了件事」——明明手上这张卡就是答案，
     * 却把退款流程暂存起来去查了一遍订单。所以补一条：**流程下一问要的就是它**。
     */
    if (flow && (flow.kind === kind || nextSlot(flow) === slotKey)) {
      const next: ActiveFlow = { ...flow, slots: { ...flow.slots, [slotKey]: objSlots[slotKey] } }
      return advance(next, suspended, userId)
    }
    if (flow) {
      const switched = startFlow(kind, '', userId, objSlots)
      if (switched) {
        return core({
          action: 'switch_flow',
          messages: [
            { text: `「${flowLabel(flow.kind)}」先给你留着，办完这件再回来。`, system: true },
            ...switched.messages,
          ],
          flow: switched.flow,
          suspended: flow,
          intent: kind,
          confidence: 'high',
        })
      }
    }
    const started = startFlow(kind, '', userId, objSlots)
    if (started) {
      return core({
        action: started.flow ? 'object' : 'execute',
        messages: started.messages,
        flow: started.flow,
        suspended,
        intent: kind,
        confidence: 'high',
      })
    }
    return core({ action: 'unknown', messages: clarify(), flow, suspended })
  }

  // 5) 有流程时：先看冲突，再试着填槽
  if (flow) {
    const def = requireFlow(flow.kind)
    const slot = nextSlot(flow)
    const expectsConfirm = slot === null && def.confirm

    // 需求 5.4「用户输入与当前任务上下文存在冲突」：已定的订单号被另一笔替换
    const currentOrderNo = flow.slots.orderNo
    const mentionedOrderNo = text.match(ORDER_NO_RE)?.[0]?.toUpperCase()
    if (
      def.required.includes('orderNo') &&
      currentOrderNo &&
      currentOrderNo !== 'none' &&
      mentionedOrderNo &&
      mentionedOrderNo !== currentOrderNo &&
      findOrder(mentionedOrderNo, userId)
    ) {
      return core({
        action: 'conflict',
        messages: [
          {
            text: `你刚才定的是 ${currentOrderNo}，这句提到 ${mentionedOrderNo}。这一单要用哪一笔？`,
            options: [currentOrderNo, mentionedOrderNo].map((no) => ({ label: no, value: no })),
          },
        ],
        flow,
        suspended,
        pending: { kind: 'choose_value', slot: 'orderNo', values: [currentOrderNo, mentionedOrderNo] },
        intent: flow.kind,
        confidence: 'high',
      })
    }

    if (expectsConfirm) {
      const answer = fillSlot('confirm', text, userId)
      if (answer === 'yes') {
        const next: ActiveFlow = { ...flow, slots: { ...flow.slots, confirm: 'yes' } }
        return finishCore('execute', execute(next, userId), suspended, userId, flow.kind)
      }
      if (answer === 'no') {
        return finishCore(
          'cancel',
          [{ text: '好的，没有提交。需要的话可以重新发起。', system: true }],
          suspended,
          userId,
          flow.kind,
        )
      }
    }

    if (slot) {
      const value = fillSlot(slot, text, userId)
      if (value !== null) {
        const next: ActiveFlow = { ...flow, slots: { ...flow.slots, [slot]: value } }
        return advance(next, suspended, userId)
      }
    }

    // 填不进去——再看是不是换了件事
    const intent = detectIntent(text)
    if (intent.kind !== flow.kind) {
      const backTo = nextSlot(flow)
      const backNote: Draft = {
        text: `回到刚才没办完的「${flowLabel(flow.kind)}」：`,
        system: true,
      }
      const resumeAsk: Draft = backTo ? askFor(backTo, flow, userId) : askConfirm(flow, userId)

      // 流程进行中没听懂：不要甩一屏「你可以问我这些」的入口——
      // 用户正在办一件事，给他五个跳走的选项等于把人从流程里推出去。
      // 说清「进度还在」，然后把当前那一问原样再问一次。
      if (intent.kind === 'unknown') {
        recordUnknown(text, userId)
        return core({
          action: 'unknown',
          messages: [
            {
              text: expectsConfirm ? '这句我没接住，单子还没提交。' : '这句我没接住，不过刚才的进度都还在。',
              system: true,
            },
            resumeAsk,
          ],
          flow,
          suspended,
          intent: flow.kind,
          confidence: 'low',
        })
      }

      // 单轮就能答完的（课程、闲聊、FAQ），答完顺手把用户拉回原流程，
      // 不为了「切换」而把状态搬来搬去
      if (intent.kind === 'course' || intent.kind === 'chitchat') {
        // 流程进行中问制度性问题也算一次命中
        if (intent.kind === 'chitchat') recordHit(intent)
        const reply = intent.kind === 'course' ? answerCourse(text) : answerChitchat(intent.faqAnswer)
        return core({
          action: intent.kind === 'course' ? 'answer_course' : 'stay_flow',
          messages: [...reply, backNote, resumeAsk],
          flow,
          suspended,
          intent: intent.kind,
          confidence: intent.confidence,
        })
      }

      const switched = startFlow(intent.kind, text, userId, objSlots)
      if (switched?.flow) {
        return core({
          action: 'switch_flow',
          messages: [
            { text: `「${flowLabel(flow.kind)}」先给你留着，办完这件再回来。`, system: true },
            ...switched.messages,
          ],
          flow: switched.flow,
          suspended: flow,
          intent: intent.kind,
          confidence: 'high',
        })
      }
      if (switched) {
        // 新任务一轮就问完了（比如订单只有一笔），原流程继续
        return core({
          action: 'stay_flow',
          messages: [...switched.messages, backNote, resumeAsk],
          flow,
          suspended,
          intent: intent.kind,
          confidence: 'high',
        })
      }
    }

    // 否则就当作没听懂当前问题，再问一次
    return core({
      action: 'stay_flow',
      messages: [
        { text: '这个我没太对上。', system: true },
        slot ? askFor(slot, flow, userId) : askConfirm(flow, userId),
      ],
      flow,
      suspended,
      intent: flow.kind,
      confidence: 'low',
    })
  }

  // 6) 空闲：先看是不是在指代上一笔订单，再看是不是多件事
  const byReference = resolveReference(text, state, userId)
  if (byReference) return byReference

  const candidates = detectCandidates(text)
  if (candidates.length > 1) {
    return core({
      action: 'clarify',
      messages: [
        {
          text: `这两件事我都能办：${candidates.map((k) => flowLabel(k)).join('、')}。先办哪件？`,
          options: candidates.map((k) => ({ label: flowLabel(k), value: INTENT_STARTER[k] ?? flowLabel(k) })),
        },
      ],
      flow: null,
      suspended,
      pending: { kind: 'choose_intent', kinds: candidates },
      confidence: 'high',
    })
  }

  const intent = detectIntent(text)
  switch (intent.kind) {
    case 'course':
      return core({
        action: 'answer_course',
        messages: answerCourse(text),
        flow: null,
        suspended: null,
        intent: 'course',
        confidence: intent.confidence,
      })
    case 'chitchat':
      recordHit(intent)
      return core({
        action: intent.faqAnswer ? 'answer_faq' : 'answer_chitchat',
        messages: answerChitchat(intent.faqAnswer),
        flow: null,
        suspended: null,
        intent: 'chitchat',
        confidence: intent.confidence,
      })
    default:
      break
  }

  /**
   * 剩下的意图一律按「任务型」处理，且**不逐个列举是哪四种**。
   *
   * 改造前这里写的是 `case 'order': case 'progress': case 'refund': case 'ticket':`，
   * 于是「新增一条流程只需加配置」是假的：流程注册进表了，意图规则也能把话认出来，
   * 可走到这个 switch 仍然落进 default 当没听懂。判据应该是「注册表里有没有这条流程」，
   * 而不是「代码里有没有这个 case」。
   */
  if (!getFlow(intent.kind)) {
    recordUnknown(text, userId)
    return core({ action: 'unknown', messages: clarify(), flow: null, suspended: null })
  }

  // 运营停用了这条流程（比如退款政策调整期间暂停受理），
  // 学员仍然会说「我要退款」，这时不能装作没听懂，要给出原因与替代路径
  if (!flowEnabled(intent.kind)) {
    return core({
      action: 'clarify',
      messages: [
        { text: `「${flowLabel(intent.kind)}」目前暂停在线受理，政策在调整中。` },
        {
          text: '你可以先提交一张工单，客服会人工跟进；也可以稍后再来。',
          options: [{ label: '提交工单', value: '我要投诉' }],
        },
      ],
      flow: null,
      suspended: null,
      intent: intent.kind,
      confidence: 'high',
    })
  }

  const started = startFlow(intent.kind, text, userId, objSlots)
  if (started) {
    return core({
      action: started.flow ? 'ask_slot' : 'execute',
      messages: started.messages,
      flow: started.flow,
      suspended: null,
      intent: intent.kind,
      confidence: 'high',
    })
  }
  return core({ action: 'clarify', messages: clarify(), flow: null, suspended: null, intent: intent.kind })
}

/**
 * 指代解析（需求 3.3「上下文保持」）。
 *
 * 用户查完一笔订单，下一句往往只说「这笔能退吗」——不会把 20 位的单号重抄
 * 一遍。没有这层，`detectIntent` 认不出「退」要配「款」才算退款，只能落到
 * 「这句我没太判断准」，而这句话在上下文里其实非常明确。
 */
function resolveReference(text: string, state: ChatState, userId: number): Core | null {
  const orderNo = state.lastOrderNo
  if (!orderNo || !REFERENCE.test(text)) return null

  const kind: FlowKind = /退/.test(text) ? 'refund' : 'order'
  if (!flowEnabled(kind)) return null

  const started = startFlow(kind, '', userId, { orderNo })
  if (!started) return null

  const lead: Draft[] = kind === 'refund' ? [{ text: `你是说 ${orderNo} 这一笔吧。` }] : []
  return core({
    action: 'reference',
    messages: [...lead, ...started.messages],
    flow: started.flow,
    intent: kind,
    confidence: 'high',
  })
}

/**
 * 启动一个任务流程，顺带把这句话里已经有的槽位填进去。
 *
 * 返回 `flow: null` 表示「这句话就问完了，没有留下进行中的流程」——
 * 典型是订单只有一笔时直接查掉。调用方必须尊重这一点，否则下一句话会被
 * 莫名其妙地塞回上一条流程里。
 */
function startFlow(
  kind: FlowKind,
  text: string,
  userId: number,
  /** 已知的槽位（上一轮查过的订单号、卡片发来的对象），优先于从这句话里抽的结果 */
  seed: Slots = {},
): { messages: Draft[]; flow: ActiveFlow | null } | null {
  const spec = getFlow(kind)
  if (!spec) return null

  // 首句里已经说过的信息（工单类型与描述、退款原因与类型）一并收下，
  // 别让用户把同一件事再说一遍——需求 3.3 上下文保持
  const slots: Slots = { ...extractSlots(text), ...extractFlowSlots(kind, text), ...seed }

  // 退款：名下只有一笔可退订单时直接带上。让用户把单号再抄一遍是没必要的摩擦，
  // 但要在开场白里说明，否则他不知道自己正在退哪一笔。
  let autoNote = ''
  if (kind === 'refund' && !slots.orderNo) {
    const list = paidOrders(userId)
    if (list.length === 1) {
      slots.orderNo = list[0].orderNo
      const course = seriesOf(list[0].seriesId)
      autoNote = `你名下只有一笔可退订单（${list[0].orderNo}${course ? ` · ${course.title}` : ''}），先按这笔办。`
    }
  }

  // 课程咨询里带来的班次信息可以给进度用
  if (kind === 'progress' && !slots.cohortId) {
    const cs = matchCohort(text)
    if (cs.length === 1) {
      slots.cohortId = cs[0]
    } else {
      // 句子里没提班次，但在读的只有一个——直接查，别为了「走流程」多问一句
      const mine = myCohorts(userId)
      if (mine.length === 1) slots.cohortId = mine[0].cohortId
    }
  }

  const flow: ActiveFlow = { kind, slots, askedAt: Date.now() }

  // 订单查询：名下一笔就直查，不为了「走流程」而多问一句
  if (kind === 'order' && !slots.orderNo) {
    const list = myOrders(userId)
    if (list.length === 1) {
      const only = list[0]
      return {
        messages: [
          { text: '你名下只有一笔订单，我直接查了：' },
          ...execute({ ...flow, slots: { ...slots, orderNo: only.orderNo } }, userId),
        ],
        flow: null,
      }
    }
  }

  const slot = nextSlot(flow)
  if (!slot) {
    // 槽位一次就齐了（比如句子里已经带了订单号）
    if (spec.confirm) {
      const pendingFlow: ActiveFlow = { ...flow, slots: { ...slots, confirm: 'pending' } }
      return { messages: [askConfirm(pendingFlow, userId)], flow: pendingFlow }
    }
    return { messages: execute(flow, userId), flow: null }
  }

  const opening: Record<string, string> = {
    order: '好，查订单。',
    progress: '好，看学习进度。',
    refund: '可以退。先确认几件事，很快。',
    ticket: '我来建工单。',
  }

  return {
    messages: [
      { text: opening[kind] ?? `好，办「${spec.label}」。` },
      ...(autoNote ? [{ text: autoNote } as Draft] : []),
      askFor(slot, flow, userId),
    ],
    flow,
  }
}
