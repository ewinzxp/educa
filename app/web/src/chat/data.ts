/**
 * 学员端客服的业务样本数据。
 *
 * 这一层是**静态数据**，不请求后端：本轮的交付目标是可交互的界面与对话流程，
 * 不是真实查询。字段形状刻意与 PRD 第 6 章的端点响应保持一致（课程、班次、
 * 订单、进度、退款、工单），将来换成真实接口时只替换取数函数，对话层不用改。
 *
 * 日期基准取 2026-12，与仓库种子的时间语义一致。
 */

import { RUNTIME_KEY, readStored, writeStored } from './persist'
import type {
  AgentMessage,
  Cohort,
  CourseSeries,
  FaqItem,
  FlowConfig,
  HandoffCase,
  KbArticle,
  LearningProgress,
  Order,
  RefundRequest,
  Ticket,
  UnmatchedQuery,
} from './types'

export const COURSES: CourseSeries[] = [
  {
    seriesId: 'py-fullstack',
    title: 'Python 全栈开发（就业班）',
    category: '编程开发',
    summary: '从语法到部署，用 6 个月把零基础带到能独立交付 Web 项目。',
    audience: '零基础转行、在校学生、想补后端的初级开发',
    outcomes: ['独立完成前后端分离项目', '掌握 Flask/FastAPI 与 MySQL', '能过技术面试的项目讲解'],
  },
  {
    seriesId: 'java-backend',
    title: 'Java 后端开发（进阶班）',
    category: '编程开发',
    summary: '面向已有编程基础的学习者，主攻 Spring 生态与高并发场景。',
    audience: '有 1 年以上开发经验、想系统补后端架构的在职者',
    outcomes: ['掌握 Spring Boot 全家桶', '能设计中等规模微服务', '具备性能调优与排查能力'],
  },
  {
    seriesId: 'data-analysis',
    title: '数据分析与可视化',
    category: '数据方向',
    summary: 'SQL + Python + BI 三件套，从取数到讲清楚结论。',
    audience: '运营、产品、财务等需要数据支撑决策的岗位',
    outcomes: ['独立完成业务取数与清洗', '产出可复用的看板', '写出有结论的分析报告'],
  },
]

export const COHORTS: Cohort[] = [
  {
    cohortId: 'cohort-py-05',
    seriesId: 'py-fullstack',
    title: 'Python 全栈第 5 期',
    startDate: '2026-09-01',
    endDate: '2027-03-31',
    price: 6800,
    campusName: '望京校区',
    status: 'started',
    seats: 0,
  },
  {
    cohortId: 'cohort-py-06',
    seriesId: 'py-fullstack',
    title: 'Python 全栈第 6 期',
    startDate: '2027-01-10',
    endDate: '2027-07-31',
    price: 7280,
    campusName: '中关村校区',
    status: 'open',
    seats: 12,
  },
  {
    cohortId: 'cohort-java-03',
    seriesId: 'java-backend',
    title: 'Java 后端第 3 期',
    startDate: '2026-10-15',
    endDate: '2027-04-30',
    price: 9800,
    campusName: '海淀校区',
    status: 'started',
    seats: 0,
  },
  {
    cohortId: 'cohort-java-04',
    seriesId: 'java-backend',
    title: 'Java 后端第 4 期',
    startDate: '2027-02-20',
    endDate: '2027-08-31',
    price: 10200,
    campusName: '海淀校区',
    status: 'open',
    seats: 8,
  },
  {
    cohortId: 'cohort-data-02',
    seriesId: 'data-analysis',
    title: '数据分析第 2 期',
    startDate: '2026-11-01',
    endDate: '2027-05-31',
    price: 5200,
    campusName: '望京校区',
    status: 'started',
    seats: 0,
  },
  {
    cohortId: 'cohort-data-03',
    seriesId: 'data-analysis',
    title: '数据分析第 3 期',
    startDate: '2027-03-05',
    endDate: '2027-09-30',
    price: 5600,
    campusName: '中关村校区',
    status: 'full',
    seats: 0,
  },
]

export const ORDERS: Order[] = [
  {
    orderNo: 'ORD20240401005',
    ownerId: 70008,
    seriesId: 'py-fullstack',
    cohortId: 'cohort-py-05',
    amount: 6800,
    status: 'paid',
    createdAt: '2026-08-18 20:14:02',
    paidAt: '2026-08-18 20:19:41',
  },
  {
    orderNo: 'ORD20240512008',
    ownerId: 70008,
    seriesId: 'py-fullstack',
    cohortId: 'cohort-py-06',
    amount: 7280,
    status: 'pending',
    createdAt: '2026-12-06 09:32:15',
    paidAt: null,
  },
  {
    orderNo: 'ORD20240401012',
    ownerId: 70009,
    seriesId: 'data-analysis',
    cohortId: 'cohort-data-02',
    amount: 5200,
    status: 'paid',
    createdAt: '2026-10-22 15:07:33',
    paidAt: '2026-10-22 15:12:08',
  },
  {
    orderNo: 'ORD20240315003',
    ownerId: 70008,
    seriesId: 'java-backend',
    cohortId: 'cohort-java-03',
    amount: 9800,
    status: 'cancelled',
    createdAt: '2026-07-02 11:20:00',
    paidAt: null,
  },
]

export const PROGRESS: LearningProgress[] = [
  {
    cohortId: 'cohort-py-05',
    attendance: { present: 38, absent: 4, total: 42 },
    video: { finished: 96, total: 128 },
    homework: { submitted: 9, total: 14 },
    exam: { taken: 2, total: 3 },
  },
  {
    cohortId: 'cohort-data-02',
    attendance: { present: 12, absent: 1, total: 13 },
    video: { finished: 31, total: 48 },
    homework: { submitted: 4, total: 6 },
    exam: { taken: 1, total: 2 },
  },
]

/**
 * 工单与退款是**学员与客服共用的同一份事实**：学员那头新建，客服这头受理。
 * 因此它们只有一份种子，落在 `RUNTIME`，两个界面各按自己的权限读同一个数组。
 * 已经区分 `studentId`，学员只看自己的，客服按校区分组。
 */
export const TICKETS: Ticket[] = [
  {
    ticketNo: 'TK20261209001',
    type: 'complaint',
    orderNo: 'ORD20240401005',
    studentId: 70008,
    description: '第三章的视频反复加载失败，换浏览器、清缓存都一样，已经耽误两节课了。',
    status: 'open',
    createdAt: '2026-12-09 09:12:30',
    eta: '承诺 4 小时内首次响应',
    assignee: null,
    notes: [],
  },
  {
    ticketNo: 'TK20261209002',
    type: 'after_sale',
    orderNo: 'ORD20240401012',
    studentId: 70009,
    description: '作业附件上传成功，但老师那边看不到，页面显示「未提交」。',
    status: 'processing',
    createdAt: '2026-12-08 20:41:07',
    eta: '承诺 4 小时内首次响应',
    assignee: '星辰-客服',
    notes: [
      { at: '2026-12-08 21:02:15', by: '星辰-客服', action: 'claim', text: '已认领，先复现上传问题' },
      { at: '2026-12-08 21:26:44', by: '星辰-客服', action: 'follow', text: '复现成功：附件超过 20MB 时前端未提示，已转技术' },
    ],
  },
  {
    ticketNo: 'TK20261208003',
    type: 'refund',
    orderNo: 'ORD20240401005',
    studentId: 70008,
    description: '退款审核超过 5 个工作日了，还没收到款项。',
    status: 'open',
    createdAt: '2026-12-08 11:03:52',
    eta: '承诺 4 小时内首次响应',
    assignee: null,
    notes: [],
  },
  {
    ticketNo: 'TK20261207004',
    type: 'after_sale',
    orderNo: null,
    studentId: 70009,
    description: '换了手机号之后收不到登录验证码，旧号 138****6621 已停用。',
    status: 'open',
    createdAt: '2026-12-07 15:20:18',
    eta: '承诺 4 小时内首次响应',
    assignee: null,
    notes: [],
  },
  {
    ticketNo: 'TK20261128007',
    type: 'after_sale',
    orderNo: 'ORD20240401005',
    studentId: 70008,
    description: '第 6 章的课件 PDF 打不开，提示文件损坏。',
    status: 'resolved',
    createdAt: '2026-11-28 21:03:11',
    eta: '已于 2026-11-29 10:22 处理完成',
    assignee: '星辰-客服',
    notes: [
      { at: '2026-11-29 10:22:03', by: '星辰-客服', action: 'close', text: '课件已重新上传，学员确认可正常打开' },
    ],
  },
]

/** 退款种子。其中一笔已审批待打款，可在客服工作台继续完成打款 */
export const REFUNDS: RefundRequest[] = [
  {
    refundNo: 'RF20261209002',
    orderNo: 'ORD20240401005',
    studentId: 70008,
    reason: '课程内容与试听时讲的不一致，实战项目太少',
    type: 'full',
    amount: 6800,
    status: 'reviewing',
    createdAt: '2026-12-09 08:47:11',
    eta: '1-3 个工作日审核，款项原路退回',
    notes: [],
  },
  {
    refundNo: 'RF20261208001',
    orderNo: 'ORD20240401012',
    studentId: 70009,
    reason: '工作调动，上课时间冲突',
    type: 'partial',
    amount: 2600,
    status: 'reviewing',
    createdAt: '2026-12-08 16:02:39',
    eta: '1-3 个工作日审核，款项原路退回',
    notes: [],
  },
  {
    refundNo: 'RF20261203002',
    orderNo: 'ORD20240401005',
    studentId: 70008,
    reason: '申请转班未成功，不再继续学习',
    type: 'full',
    amount: 6800,
    status: 'approved',
    createdAt: '2026-12-03 10:15:22',
    eta: '已审批，等待财务打款',
    notes: [
      { at: '2026-12-03 14:30:08', by: '星辰-客服', action: 'approve', text: '核对课时与开课时间，符合全额退款条件' },
    ],
  },
]

/** 尚未被受理的会话（需求 2.2 人工兜底：智能对话处理不了的部分交给人） */
export const HANDOFFS: HandoffCase[] = [
  {
    id: 'HO20261209101',
    studentId: 70008,
    studentName: '学员-陈同学',
    reason: '连续两次未识别',
    intentLabel: '未知意图',
    slots: {},
    transcript: [
      { role: 'student', text: '我想问下那个能退我一半不', at: 1765240000000 },
      { role: 'bot', text: '没太理解你的意思。你是想咨询课程、查订单，还是办理退款？', at: 1765240002000 },
      { role: 'student', text: '就是钱的事，你别给我绕', at: 1765240030000 },
    ],
    status: 'waiting',
    createdAt: '2026-12-09 10:07:02',
    notes: [],
  },
  {
    id: 'HO20261209102',
    studentId: 70009,
    studentName: '辰光-学员',
    reason: '学员主动要求',
    intentLabel: '退款申请',
    slots: { orderNo: 'ORD20240401012', refundReason: '公司调整培训预算', refundType: 'partial' },
    transcript: [
      { role: 'student', text: '我要退款', at: 1765235000000 },
      { role: 'student', text: '金额不对，我要找人确认一下', at: 1765235100000 },
    ],
    status: 'waiting',
    createdAt: '2026-12-09 10:31:44',
    notes: [],
  },
]

/**
 * FAQ 条目：需求 3.1「匹配退款政策、开课政策等相对固定的制度性问题」。
 *
 * 与上一版（裸 `{keywords, answer}` 数组）的差别是运营可维护：有了 id 才能编辑，
 * 有了 enabled 才能下线，有了 hits 才知道哪条真在被问。**这些状态是学员端在读的**，
 * 运营改了立刻生效——工作台改完、学员端还是旧答案的演示，等于没做。
 */
export const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'FAQ001',
    category: '退款政策',
    question: '退款规则是什么？多久能到账？',
    answer:
      '退款规则：开课前 7 天（含）可全额退；开课后 7 天内按已上课时扣费，剩余部分退回；开课超过 7 天原则上不支持退款，可申请转班。审核 1~3 个工作日，款项原路退回到原支付渠道，银行处理需 1~7 个工作日。',
    keywords: ['退款', '退费', '退钱', '多久到账', '退款政策'],
    enabled: true,
    hits: 128,
    updatedAt: '2026-11-24 15:02:18',
  },
  {
    id: 'FAQ002',
    category: '发票财务',
    question: '怎么开发票？能开专票吗？',
    answer:
      '发票在学习中心「我的订单 → 申请开票」提交，支持电子普票与专票。电子普票 1 个工作日内发到预留邮箱；专票需补填税号与开户信息，3 个工作日内寄出。',
    keywords: ['发票', '开票', '报销'],
    enabled: true,
    hits: 46,
    updatedAt: '2026-11-20 09:41:07',
  },
  {
    id: 'FAQ003',
    category: '开课政策',
    question: '可以转班或改期吗？',
    answer:
      '同系列班次之间可以转班：开课前免费转一次；开课后需两班进度差不超过 2 周，且补差价。在「我的班次 → 申请转班」提交，教务 1 个工作日内处理。',
    keywords: ['转班', '换班', '改期', '调到'],
    enabled: true,
    hits: 22,
    updatedAt: '2026-11-18 17:28:33',
  },
  {
    id: 'FAQ004',
    category: '学习服务',
    question: '缺课了怎么看回放？',
    answer:
      '每节课的直播回放在课后 2 小时内上传，保留到班次结束。缺勤不影响回放观看，但考勤按直播签到计算。',
    keywords: ['直播', '回放', '录播', '补课'],
    enabled: true,
    hits: 61,
    updatedAt: '2026-11-26 11:15:52',
  },
  {
    id: 'FAQ005',
    category: '学习服务',
    question: '考试没过可以补考吗？',
    answer:
      '结课考试未通过可申请一次补考，在「我的班次 → 考试」里提交申请，教务安排在下个考期。补考成绩按实际得分记录，不设上限。',
    keywords: ['补考', '挂科', '考试没过', '重考'],
    // 这条刻意留在下线状态：运营台需要有「已下线」的真实例子，
    // 否则看不出「停用」到底改变了什么。
    enabled: false,
    hits: 0,
    updatedAt: '2026-12-08 16:50:04',
  },
]

/**
 * 知识库文章：需求 3.1「检索平台规则、使用指南等通用内容」。
 *
 * 与 FAQ 的分界不是篇幅，是**问题能不能穷举**：FAQ 是「一句话一问一答」，
 * 文章是「一段讲清一件事」。学员问「你们平台有什么规则」匹配不到任何 FAQ，
 * 但能匹配到这里的标题与正文。
 */
export const KB_ARTICLES: KbArticle[] = [
  {
    id: 'KB001',
    title: '平台服务规则总则',
    category: '平台规则',
    body:
      '一、账号仅限本人使用，转借他人产生的学习记录不作为退费依据。\n二、课程内容与课件版权归机构所有，禁止录制传播。\n三、退费、转班、请假等事项以本章各专项条款为准。\n四、学员对服务有异议，可在结课后 30 天内提交工单申诉。',
    keywords: ['平台规则', '服务规则', '总则', '条款', '规则'],
    enabled: true,
    hits: 34,
    updatedAt: '2026-11-12 10:20:00',
  },
  {
    id: 'KB002',
    title: '学习中心使用指南',
    category: '使用指南',
    body:
      '登录后进入「我的班次」可看到课表、课件与作业入口。\n直播课在开课前 10 分钟开放进入，回放课后 2 小时上传。\n作业在「作业」页提交，支持附件；逾期提交会标注但不影响批改。\n成绩与考勤在「学习报告」里按周汇总。',
    keywords: ['使用指南', '怎么用', '学习中心', '入口在哪', '怎么看课表'],
    enabled: true,
    hits: 52,
    updatedAt: '2026-11-19 14:06:41',
  },
  {
    id: 'KB003',
    title: '请假与补课办法',
    category: '常见问题',
    body:
      '因故不能到课，需在开课前 2 小时于「我的班次 → 请假」提交，注明事由。\n单期累计请假不超过 6 次，超出部分不计入考勤合格。\n请假后可在同系列其他班次插班补课，需提前一天联系教务。',
    keywords: ['请假', '缺席', '来不了', '补课办法'],
    enabled: true,
    hits: 18,
    updatedAt: '2026-11-22 09:33:10',
  },
]

/**
 * 流程的运营可配置项（需求 6.4「新增任务流程应可通过配置方式实现」）。
 *
 * `prompts` 只存**覆盖项**，不存全量：卡片上同时展示「系统默认」与「当前生效」，
 * 运营才看得出自己改了什么、能不能改回去。初始为空表示全部沿用代码里的默认话术。
 */
export const FLOW_CONFIGS: FlowConfig[] = [
  { kind: 'order', prompts: {}, enabled: true, updatedAt: '2026-11-10 09:00:00' },
  { kind: 'progress', prompts: {}, enabled: true, updatedAt: '2026-11-10 09:00:00' },
  {
    kind: 'refund',
    prompts: { refundReason: '方便说下退款原因吗？写一句就行，审核会看。' },
    enabled: true,
    updatedAt: '2026-11-27 13:44:19',
  },
  { kind: 'ticket', prompts: {}, enabled: true, updatedAt: '2026-11-10 09:00:00' },
]

/**
 * 学员问了但引擎没答上来的问题（需求 6.2 / 6.3）。
 *
 * 这是运营补 FAQ 的真实入口：不是凭空想「学员会问什么」，而是把漏答的句子
 * 摊在面前，一条条决定「补成 FAQ」还是「本来就不该答，忽略」。
 */
export const UNMATCHED_SEED: UnmatchedQuery[] = [
  {
    id: 'UM001',
    text: '能不能分期付款',
    count: 7,
    studentId: 70009,
    firstAt: '2026-12-04 19:12:33',
    lastAt: '2026-12-09 09:31:07',
  },
  {
    id: 'UM002',
    text: '学完会推荐工作吗',
    count: 5,
    studentId: 70008,
    firstAt: '2026-12-05 10:44:12',
    lastAt: '2026-12-08 20:02:45',
  },
  {
    id: 'UM003',
    text: '你们有线下班吗',
    count: 3,
    studentId: 70009,
    firstAt: '2026-12-06 15:20:00',
    lastAt: '2026-12-07 11:48:29',
  },
  {
    id: 'UM004',
    text: '能开个培训班发票吗',
    count: 2,
    studentId: 70009,
    firstAt: '2026-12-08 08:15:02',
    lastAt: '2026-12-08 08:15:02',
  },
]

/**
 * 新建的退款单、工单、待接入会话、人工回复与运营改动都追加到这里。
 *
 * 从前这里是「刷新即复位」的纯内存单例，代价是：学员刚提交的退款单，
 * 刷新一下就没了——而需求 5.3 要求状态持久化、需求 8.5 明确要「支持会话恢复」。
 * 现在这里落本地存储（G-10），刷新还在，跨标签页也能看到同一份。
 *
 * 仍然不接数据库：这是静态演示的边界（见 `scope-boundary.md`）。
 */
interface RuntimeSnapshot {
  refunds: RefundRequest[]
  tickets: Ticket[]
  handoffs: HandoffCase[]
  faqs: FaqItem[]
  articles: KbArticle[]
  flowConfigs: FlowConfig[]
  unmatched: UnmatchedQuery[]
  agentMessages: AgentMessage[]
}

export const RUNTIME: RuntimeSnapshot = {
  refunds: [...REFUNDS],
  tickets: [...TICKETS],
  handoffs: [...HANDOFFS],
  // 深拷贝一层：`keywords` 是数组，浅拷贝会让运营编辑直接改到种子常量上
  faqs: FAQ_ITEMS.map((f) => ({ ...f, keywords: [...f.keywords] })),
  articles: KB_ARTICLES.map((a) => ({ ...a, keywords: [...a.keywords] })),
  flowConfigs: FLOW_CONFIGS.map((f) => ({ ...f, prompts: { ...f.prompts } })),
  unmatched: UNMATCHED_SEED.map((u) => ({ ...u })),
  agentMessages: [],
}

/** 落盘时只存数据，不存任何函数与订阅 */
export function persistRuntime(): void {
  writeStored(RUNTIME_KEY, RUNTIME)
}

/**
 * 启动时把上次的数据读回来。
 *
 * 用 splice 原地替换而不是重新赋值：`RUNTIME` 是模块级常量，别处已经拿着它的
 * 引用（客服台、运营台都直接读），换一个对象会让它们看不到。
 *
 * 只认形状对的：旧版本或手工改坏的数据一律忽略，宁可从种子重来，也不要带着
 * 一个缺字段的数组去渲染页面。
 */
function hydrateRuntime(): void {
  const saved = readStored<Partial<RuntimeSnapshot> | null>(RUNTIME_KEY, null)
  if (!saved) return
  const restore = <T>(target: T[], next: T[] | undefined): void => {
    if (Array.isArray(next)) target.splice(0, target.length, ...next)
  }
  restore(RUNTIME.refunds, saved.refunds)
  restore(RUNTIME.tickets, saved.tickets)
  restore(RUNTIME.handoffs, saved.handoffs)
  restore(RUNTIME.faqs, saved.faqs)
  restore(RUNTIME.articles, saved.articles)
  restore(RUNTIME.flowConfigs, saved.flowConfigs)
  restore(RUNTIME.unmatched, saved.unmatched)
  restore(RUNTIME.agentMessages, saved.agentMessages)
}

hydrateRuntime()

/**
 * 运行时数据变更的订阅点。
 *
 * 学员端往 `RUNTIME` 里写了一条工单，客服工作台的快照必须跟着换引用，
 * 否则客服看到的是「你提交之前」的世界——这类「两边各说各话」的问题在真实系统里
 * 通常表现为客服坚称没收到单子。写入方（`engine.ts`、`desk/store.ts`、
 * `ops/store.ts`）改完数据调一次 `markRuntimeDirty()`，订阅方各自重建视图。
 *
 * 运营改 FAQ 也走这条路：改完学员端下一次提问就用新答案，不需要刷新页面。
 *
 * 2026-12-11 起这里顺带落盘：所有写入都经过这一个函数，持久化就没有第二个入口，
 * 不会出现「某个界面改了但没存」的半吊子状态。
 */
const watchers = new Set<() => void>()

export function watchRuntime(fn: () => void): () => void {
  watchers.add(fn)
  return () => {
    watchers.delete(fn)
  }
}

export function markRuntimeDirty(): void {
  persistRuntime()
  for (const fn of watchers) fn()
}

/** 演示前「清空所有本地数据」：连运行时数据一起回到种子状态 */
export function resetRuntime(): void {
  RUNTIME.refunds.splice(0, RUNTIME.refunds.length, ...REFUNDS.map((r) => ({ ...r, notes: [...(r.notes ?? [])] })))
  RUNTIME.tickets.splice(0, RUNTIME.tickets.length, ...TICKETS.map((t) => ({ ...t, notes: [...(t.notes ?? [])] })))
  RUNTIME.handoffs.splice(0, RUNTIME.handoffs.length, ...HANDOFFS.map((h) => ({ ...h, notes: [...(h.notes ?? [])] })))
  RUNTIME.faqs.splice(0, RUNTIME.faqs.length, ...FAQ_ITEMS.map((f) => ({ ...f, keywords: [...f.keywords] })))
  RUNTIME.articles.splice(0, RUNTIME.articles.length, ...KB_ARTICLES.map((a) => ({ ...a, keywords: [...a.keywords] })))
  RUNTIME.flowConfigs.splice(
    0,
    RUNTIME.flowConfigs.length,
    ...FLOW_CONFIGS.map((f) => ({ ...f, prompts: { ...f.prompts } })),
  )
  RUNTIME.unmatched.splice(0, RUNTIME.unmatched.length, ...UNMATCHED_SEED.map((u) => ({ ...u })))
  RUNTIME.agentMessages.splice(0, RUNTIME.agentMessages.length)
  markRuntimeDirty()
}

/** 课程名的口语别名，意图识别用——「Python 全栈」会被说成很多种 */
export const SERIES_ALIASES: Record<string, string[]> = {
  'py-fullstack': ['python', '全栈', 'py', 'python全栈', '就业班'],
  'java-backend': ['java', '后端', 'spring', '进阶班'],
  'data-analysis': ['数据分析', '分析', 'bi', '取数', '可视化'],
}
