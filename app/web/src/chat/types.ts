/**
 * 学员端智能客服的领域类型。
 *
 * 与 `types.ts`（RBAC 后台）完全独立：学员不关心权限点、角色、数据范围，
 * 他关心的是「我的课」「我的订单」「我学到哪了」。两套类型不共用基类，
 * 因为它们的生命周期本来就不一样——后台类型跟着后端契约走，对话类型跟着
 * 需求文档 `docs/education-need.md` 第 3~5 章走。
 */

/** 内置意图（需求 3.1/3.2/3.4/5.4 合起来就这七类） */
export type BuiltinIntentKind =
  | 'course' // 课程咨询（4.1）
  | 'order' // 订单查询（4.2）
  | 'progress' // 学习进度（4.3）
  | 'refund' // 退款申请（4.4，多轮）
  | 'ticket' // 工单提交（4.5，多轮）
  | 'chitchat' // 闲聊兜底（3.4）
  | 'unknown' // 无法判断，走澄清（5.4）

/**
 * 需求 3.1/3.2 的意图类别。
 *
 * 类型上是 `string`：意图规则already配置化（需求 6.4「新增知识意图类型应可灵活扩展」），
 * 运行期注册的新意图不该被类型系统挡住。内置七类见 `BuiltinIntentKind`。
 */
export type IntentKind = string

/**
 * 课程咨询里可被单独问到的一维（需求 4.1）。
 *
 * 「Python 全栈多少钱」与「零基础能学吗」都是课程咨询，但要看的是不同字段：
 * 前者 `price`，后者 `audience`。拆开才能答到点上，不然只能把整张卡再甩一遍。
 */
export type CourseTopic = 'audience' | 'price' | 'content' | 'outcome' | 'schedule'

/** 任务流程的槽位键。需求 3.3 要求能主动追问缺失信息 */
export type SlotKey =
  | 'seriesId' // 课程系列
  | 'cohortId' // 班次
  | 'orderNo' // 订单号
  | 'refundReason' // 退款原因
  | 'refundType' // 退款类型
  | 'ticketType' // 工单类型
  | 'description' // 问题描述
  /**
   * 提交前的确认位。存 'pending' 表示已问过、等回答；'yes' 执行；'no' 放弃。
   * 不放进 `required`——它不是「要收集的信息」，是「要征得的同意」。
   */
  | 'confirm'

/** 槽位值一律存字符串，展示时再翻译——状态机不该关心业务对象长什么样 */
export type Slots = Partial<Record<SlotKey, string>>

/** 课程系列（需求 4.1「课程内容、适用人群」） */
export interface CourseSeries {
  seriesId: string
  title: string
  category: string
  /** 一句话概述 */
  summary: string
  /** 适用人群 */
  audience: string
  /** 学完能做什么，3 条以内 */
  outcomes: string[]
}

/** 班次（需求 4.1「班次安排、价格」） */
export interface Cohort {
  cohortId: string
  seriesId: string
  title: string
  startDate: string
  endDate: string
  /** 元 */
  price: number
  campusName: string
  /** 在售 / 满员 / 已开课 */
  status: 'open' | 'full' | 'started'
  seats: number
}

/** 订单状态，与需求 4.2「待支付/已支付/已取消等」对齐 */
export type OrderStatus = 'pending' | 'paid' | 'cancelled' | 'refunded'

export interface Order {
  orderNo: string
  /** 下单账号，学员只能查自己的 */
  ownerId: number
  seriesId: string
  cohortId: string
  /** 成交金额 */
  amount: number
  status: OrderStatus
  createdAt: string
  paidAt: string | null
}

/** 学习进度（需求 4.3 四个维度，缺一不可） */
export interface LearningProgress {
  cohortId: string
  attendance: { present: number; absent: number; total: number }
  video: { finished: number; total: number }
  homework: { submitted: number; total: number }
  exam: { taken: number; total: number }
}

/** 退款单（需求 4.4 创建后返回处理结果） */
export interface RefundRequest {
  refundNo: string
  orderNo: string
  /** 申请人。学员只能看到自己的；客服按数据范围看到本校区/本机构的 */
  studentId: number
  reason: string
  /** 全额 / 部分 */
  type: 'full' | 'partial'
  amount: number
  status: 'reviewing' | 'approved' | 'rejected' | 'paid'
  createdAt: string
  /** 预计处理完成的自然语言描述 */
  eta: string
  /** 客服处理记录（需求 6.2：工单处理过程应支持日志记录与审计） */
  notes?: CaseNote[]
}

/** 工单（需求 4.5 创建后返回工单编号与处理预期） */
export interface Ticket {
  ticketNo: string
  type: 'after_sale' | 'complaint' | 'refund'
  orderNo: string | null
  /** 提单人，客服台据此分组与判范围 */
  studentId: number
  description: string
  status: 'open' | 'processing' | 'resolved'
  createdAt: string
  eta: string
  /** 受理人。null 表示还没人认领 */
  assignee?: string | null
  notes?: CaseNote[]
}

/** 客服人工回复（需求 2.2：承接系统无法自动处理的问题） */
export interface AgentMessage {
  id: string
  /** 收件学员 */
  studentId: number
  /** 关联的案件（工单号 / 退款单号 / 移交编号），便于客服溯源 */
  caseId: string
  text: string
  /** 处理人昵称 */
  by: string
  at: string
}

/**
 * 一条处理记录。
 *
 * 客服每做一次动作（认领、指派、跟进、结案、审批、驳回、打款）都追加一条，
 * 而不是覆盖某个 `updatedAt`——需求 6.2 要的是可追溯的处理过程，
 * 只有一个时间戳等于没有过程。
 */
export interface CaseNote {
  at: string
  /** 操作人昵称 */
  by: string
  /** 动作标识，用于渲染成不同标签 */
  action: 'claim' | 'assign' | 'follow' | 'close' | 'approve' | 'reject' | 'payout' | 'handoff'
  text?: string
}

/** 内置的四条任务流程（需求 3.2） */
export type BuiltinFlowKind = 'order' | 'progress' | 'refund' | 'ticket'

/**
 * 会进入「多轮流程」的意图。
 * `course` / `chitchat` / `unknown` 不进流程——它们在单轮里就答完了，
 * 硬塞进状态机只会多出无意义的「槽位」。
 *
 * 这里是 `string` 而不是四元联合：流程已经配置化（需求 6.4），
 * 运行期可以注册新流程，类型上就不能写死四种。内置四种见 `BuiltinFlowKind`。
 */
export type FlowKind = string

/**
 * 流程中「等用户选一个」的挂起项。
 *
 * 两种来源，形状不同但都需要跨轮保存：
 *   - 一句话命中了多个任务意图 → 先问「先办哪件」
 *   - 用户的输入与已收集的槽位冲突 → 先问「用哪一个」
 *
 * 不放进 `Slots`：它不是「收集到的信息」，是「还没定的事」。
 */
export type PendingChoice =
  | { kind: 'choose_intent'; kinds: FlowKind[] }
  | { kind: 'choose_value'; slot: SlotKey; values: string[] }

/**
 * 转人工的会话（需求 2.2：客服承接系统无法自动处理的问题）。
 *
 * 它是「一段对话的移交」，不是一条新消息——所以带的是**上下文快照**
 * （意图、已收集槽位、最近几轮原话），而不是一个可继续输入的聊天窗口。
 * 客服看的是「这人卡在哪」，不是「接着聊」。
 */
export interface HandoffCase {
  /** HO + 日期 + 序号 */
  id: string
  studentId: number
  studentName: string
  /** 为什么转过来：连续未识别 / 学员主动要求 / 流程内报错 */
  reason: string
  /** 移交时的意图标签，中文，直接展示 */
  intentLabel: string
  /** 已收集到的槽位，客服据此判断缺什么 */
  slots: Slots
  /** 最近几轮原话，只读 */
  transcript: Array<{ role: 'student' | 'bot'; text: string; at: number }>
  status: 'waiting' | 'taken' | 'closed'
  createdAt: string
  notes?: CaseNote[]
}

/** 任务流程定义（需求 6.4：新增流程应可通过配置实现） */
export interface FlowSpec {
  kind: FlowKind
  /** 流程名，展示在任务面板上 */
  label: string
  /** 必填槽位，按顺序追问 */
  required: SlotKey[]
  /** 每个槽位的追问话术 */
  prompts: Partial<Record<SlotKey, string>>
}

// ---------------------------------------------------------------- 运营侧（需求 2.3）

/**
 * FAQ 条目（需求 3.1「匹配退款政策、开课政策等相对固定的制度性问题」）。
 *
 * 上一版只是 `{ keywords, answer }` 的裸数组——没有 id 就无法编辑定位，
 * 没有 enabled 就无法下线，没有 hits 就不知道哪条在真的被问。运营要维护它，
 * 这三个字段都得有。
 */
export interface FaqItem {
  /** FAQ + 三位序号 */
  id: string
  category: FaqCategory
  /** 规范问法，给运营看的；学员怎么问由 keywords 决定 */
  question: string
  answer: string
  /** 命中任一关键词即匹配（不区分大小写） */
  keywords: string[]
  /** 下线后学员端不再匹配，但条目与历史命中保留 */
  enabled: boolean
  /** 被学员端问答匹配到的次数，由对话引擎累加 */
  hits: number
  updatedAt: string
}

export type FaqCategory = '退款政策' | '开课政策' | '发票财务' | '学习服务'

/**
 * 知识库文章（需求 3.1「检索平台规则、使用指南等通用内容」）。
 *
 * 与 FAQ 的区别不是长度，是**问题是否可穷举**：FAQ 是「一句话一问一答」，
 * 文章是「一段讲清楚一件事」——学员问「平台有哪些规则」时匹配不到任何 FAQ，
 * 但能匹配到文章标题与正文里的关键词。
 */
export interface KbArticle {
  /** KB + 三位序号 */
  id: string
  title: string
  category: KbCategory
  /** 正文，纯文本段落，展示时按换行分段 */
  body: string
  /** 标题与正文之外的补充检索词 */
  keywords: string[]
  enabled: boolean
  hits: number
  updatedAt: string
}

export type KbCategory = '平台规则' | '使用指南' | '常见问题'

/**
 * 流程的运营可配置项。
 *
 * 只开放「追问话术」与「是否启用」两项：槽位顺序与确认规则改了会破坏
 * 对话状态机（需求 3.3 的流程切换/恢复都依赖它），那不是配置能兜住的改动，
 * 应该由开发改代码。这里刻意不做成「什么都能改」的假灵活。
 */
export interface FlowConfig {
  kind: FlowKind
  /** 覆盖 `FLOWS[kind].prompts`，只填需要改的槽位 */
  prompts: Partial<Record<SlotKey, string>>
  enabled: boolean
  updatedAt: string
}

/**
 * 学员问了、但引擎没答上来的问题（需求 6.2 可观测性 / 6.3 准确性）。
 *
 * 这是运营补 FAQ 的**入口**：不是让运营凭空想「学员会问什么」，
 * 而是把真实漏答的问句摊在面前。同一句话问多次只累计次数，不堆记录。
 */
export interface UnmatchedQuery {
  id: string
  /** 原话，去掉首尾空白后按原样保存 */
  text: string
  count: number
  /** 首次出现的学员，便于找上下文 */
  studentId: number
  firstAt: string
  lastAt: string
  /** 已转成 FAQ 草稿的标记，避免重复处理 */
  promotedFaqId?: string
  dismissed?: boolean
}

/** 对话引擎产出的一条消息 */
export type MessageRole = 'user' | 'bot'

/** 卡片类型，决定气泡里渲染什么组件 */
export type CardKind = 'courses' | 'cohorts' | 'order' | 'progress' | 'refund' | 'ticket' | 'orders'

export interface QuickOption {
  label: string
  /** 点击后等同用户发送这句话 */
  value: string
  hint?: string
}

/**
 * 一条消息里携带的业务对象（需求 5.1「支持接收业务对象消息」）。
 *
 * 学员从卡片上点「发送此卡」时，发出去的不是一句话，是「这个对象」。
 * 用对象而不是解析标题文本，是因为标题会重名（两个班次都可能叫「第 5 期」），
 * 而 id 不会。
 */
export interface ObjectRef {
  kind: 'cohort' | 'order' | 'series'
  id: string
}

export interface ChatMessage {
  id: string
  role: MessageRole
  createdAt: number
  /** 纯文本正文；卡片消息也允许带一句引导语 */
  text: string
  card?: {
    kind: CardKind
    /** 各卡片自己解释，避免一个联合类型塞下所有业务对象 */
    payload: unknown
  }
  /** 机器人给的快捷选项 */
  options?: QuickOption[]
  /** 这条消息是否标记为「系统提示」（如流程取消），渲染成中性小字 */
  system?: boolean
  /** 用户发出的业务对象消息（需求 5.1） */
  object?: ObjectRef
  /** 正在逐字呈现中（需求 5.2 流式）。落盘前会被清掉，避免刷新后又动画一遍 */
  streaming?: boolean
  /** 客服人工回复的标识：有它说明这条不是引擎生成的（需求 2.2） */
  agentId?: string
  /** 人工回复的操作人昵称，渲染时标在气泡上 */
  author?: string
}

/** 会话（需求 5.3：创建、历史消息、当前状态、可恢复） */
export interface ChatSession {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: ChatMessage[]
  /** 当前激活的任务流程；null 表示空闲 */
  flow: ActiveFlow | null
  /** 被暂存的任务（需求 3.3 流程切换） */
  suspended: ActiveFlow | null
  /** 最近提到的订单号，供「这笔」「这单」这类指代使用（需求 3.3 上下文保持） */
  lastOrderNo?: string | null
  /** 正在等用户做的选择（多意图澄清 / 冲突澄清） */
  pending?: PendingChoice | null
}

export interface ActiveFlow {
  kind: FlowKind
  slots: Slots
  /** 已经问过但用户没给的槽位，用于「再问一次」的措辞 */
  askedAt: number
}

/** 引擎单步输出：要么回一条消息，要么是一串（先回应再追问） */
export interface EngineTurn {
  messages: Array<Omit<ChatMessage, 'id' | 'createdAt' | 'role'>>
  /** 更新后的流程状态 */
  flow: ActiveFlow | null
  suspended: ActiveFlow | null
}
