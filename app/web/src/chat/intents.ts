/**
 * 意图识别：关键词 + 正则，不接模型。
 *
 * 需求 3.1 与 3.2 是两类东西——**信息检索**（问政策、问课程）和**任务型对话**
 * （要走多轮把事办了）。同一个词「退款」两边都出现：
 *
 *   「退款多久到账」      → 信息检索，直接答政策
 *   「我要退款」          → 任务，得走订单号 → 原因 → 确认
 *
 * 所以判断顺序必须是「先看动作，再看名词」，不能关键词一命中就分流。
 *
 * 改造（需求 6.4「新增知识意图类型应可灵活扩展」）：判定从一串 `if` 改成**有序规则表**，
 * 加一条规则就能识别一个新意图，`detectIntent` 的骨架不动。
 */

import { COHORTS, COURSES, RUNTIME, SERIES_ALIASES } from './data'
import { getFlow } from './flow-defs'
import type {
  CourseTopic,
  FaqItem,
  FlowKind,
  IntentKind,
  KbArticle,
  ObjectRef,
  Slots,
} from './types'

export interface IntentResult {
  kind: IntentKind
  /** high：直接按意图走；low：需要澄清或给候选 */
  confidence: 'high' | 'low'
  /** FAQ / 知识库命中时的答案；由调用方决定怎么包装 */
  faqAnswer?: string
  /** 命中的条目 id，供上层累计命中次数（需求 6.2 可观测性） */
  sourceId?: string
  /** 命中来源，决定运营台把这次命中记在 FAQ 还是知识库上 */
  sourceKind?: 'faq' | 'kb'
}

/**
 * 一条意图规则。
 *
 * `match` 必须是纯函数：同一句话同一结果。规则之间按数组顺序短路，
 * 顺序本身就是优先级，所以注册时只能「追加」或「插到指定位置」，
 * 不允许悄悄重排——那会让已有的话术在没人察觉的情况下改口。
 */
export interface IntentRule {
  /** 稳定标识，测试与运营台都按它定位 */
  id: string
  match: (text: string) => IntentResult | null
}

/** 订单号形如 ORD20240401005 */
export const ORDER_NO_RE = /\bORD\d{6,}\b/i

/** 「要办事」的动词，用来把任务型从信息检索里择出来 */
const DO_VERB = /(我要|我想|想要|帮我|给我|申请|办理|发起|提交|办个|走一下)/

export const CANCELLED = /^(取消|算了|不办了|不用了|先不弄了|退出|停止)[。！!，,\s]*$/
export const RESUME = /^(继续|接着|恢复|刚才那个|刚才的)/

/** 表达「这不是在回答上一个问题，我有别的事」的信号 */
const SWITCH_HINT = /(等等|等一下|先不管|另外|顺便|对了|还有个事)/

/**
 * 多意图的触发词。
 *
 * 需求 5.4 要求「用户输入同时匹配多个意图」时澄清。但「同时匹配」不能简单等于
 * 「多个规则都命中」：一句「订单 ORD20240401005，我要退款」会同时命中订单规则与
 * 退款规则，可它明明是**一个**意图（对这笔单退款）。整天反问「你到底想办哪件」
 * 比不反问更糟。
 *
 * 所以只在用户**自己说出并列关系**时才认为有多件事：还要 / 也 / 和 / 另外 / 顺便 / 同时。
 */
const CONJUNCTION = /(还要|也|和|另外|顺便|同时|一起)/

function hits(text: string, words: string[]): boolean {
  const low = text.toLowerCase()
  return words.some((w) => low.includes(w.toLowerCase()))
}

/** 中文数字 → 阿拉伯数字，只覆盖「期数」这类小数字 */
const CN_DIGIT: Record<string, number> = {
  一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
}

function toNumber(raw: string): number | null {
  if (/^\d+$/.test(raw)) return Number(raw)
  if (raw === '十') return 10
  if (raw.length === 2 && raw[0] === '十') return 10 + (CN_DIGIT[raw[1]] ?? 0)
  if (raw.length === 2 && raw[1] === '十') return (CN_DIGIT[raw[0]] ?? 0) * 10
  return CN_DIGIT[raw] ?? null
}

/** 从文本里认出课程系列，可能认出多个 → 交给调用方澄清 */
export function matchSeries(text: string): string[] {
  const low = text.toLowerCase()
  const found: string[] = []
  for (const [seriesId, aliases] of Object.entries(SERIES_ALIASES)) {
    const course = COURSES.find((c) => c.seriesId === seriesId)
    const names = [...aliases, course?.title ?? '']
    if (names.some((n) => n && low.includes(n.toLowerCase()))) found.push(seriesId)
  }
  return found
}

/**
 * 从文本里认出班次。
 *
 * 「第 5 期」「第5期」「第五期」都是同一件事——学员手写时不会统一格式，
 * 只认阿拉伯数字会把「第五期」判成没提班次，然后追问他「你在读哪个班次」，
 * 而他刚刚说过。
 */
export function matchCohort(text: string, seriesIds?: string[]): string[] {
  const num = text.match(/第?\s*(\d{1,3}|[一二三四五六七八九十]{1,2})\s*期/)
  const pool = seriesIds?.length ? COHORTS.filter((c) => seriesIds.includes(c.seriesId)) : COHORTS
  if (num) {
    const n = toNumber(num[1])
    if (n !== null) {
      const hit = pool.filter((c) => c.title.includes(`第 ${n} 期`) || c.title.includes(`第${n}期`))
      if (hit.length) return hit.map((c) => c.cohortId)
    }
  }
  // 直接点名班次标题
  const named = pool.filter((c) => text.includes(c.title))
  return named.map((c) => c.cohortId)
}

// ------------------------------------------------- 课程咨询的子问题（需求 4.1）

/**
 * 4.1 把课程咨询拆成五个可单独提问的维度：概述、适用人群、班次安排、价格、
 * 学完能做到。学员不会先说「我想咨询课程」再问，他会直接问「零基础能学吗」。
 *
 * 没有这层，这类问题会被判成「看不懂」——用户点了「适用人群」，收到的却是
 * 「这句我没太判准」。判成课程咨询不够，还得知道他问的是哪一维，否则
 * 只能把整张课程卡再甩一遍。
 */

/** 判定顺序即优先级：一句话里同时问了人群和价格时，先答更具体的那个人群 */
const TOPIC_WORDS: Array<[CourseTopic, RegExp]> = [
  ['audience', /适用人群|适合谁|适合什么|什么人适合|的人群|零基础|什么基础|什么要求|能不能学|学得会|难不难|学不会|我适合|适合我吗/],
  ['price', /多少钱|学费|价格|费用|贵不贵|优惠|分期|便宜吗/],
  ['content', /课程内容|讲什么|学什么|教什么|大纲|知识点|课程安排/],
  ['outcome', /学完|能干什么|能做到|能做什么|就业|找工作|学到什么程度/],
  ['schedule', /班次|开课时间|什么时候开|几期|上课时间|学多久|多长周期/],
]

export function detectCourseTopic(text: string): CourseTopic | null {
  const t = text.trim()
  if (!t) return null
  for (const [topic, re] of TOPIC_WORDS) {
    if (re.test(t)) return topic
  }
  return null
}

// ---------------------------------------------------------------- 规则表

const BUILTIN_RULES: readonly IntentRule[] = [
  {
    // 退款：有动词才算任务，否则是政策咨询
    id: 'refund.action',
    match: (t) => {
      const aboutRefund = hits(t, ['退款', '退费', '退钱'])
      if (aboutRefund && (DO_VERB.test(t) || /^退(款|费|钱)$/.test(t))) {
        return { kind: 'refund', confidence: 'high' }
      }
      return null
    },
  },
  {
    // 工单类：投诉/售后/人工。这类基本没有「查政策」的用法，一律走任务
    id: 'ticket.action',
    match: (t) => {
      if (
        hits(t, ['投诉', '工单', '售后', '报修', '转人工', '人工客服', '找客服']) &&
        !hits(t, ['怎么投诉', '投诉电话'])
      ) {
        return { kind: 'ticket', confidence: 'high' }
      }
      return null
    },
  },
  {
    // 订单：带单号直接查，不带单号也能进流程（进去再问）
    id: 'order.query',
    match: (t) => {
      if (ORDER_NO_RE.test(t) || hits(t, ['订单', '单号', '我的购买', '买了什么'])) {
        return { kind: 'order', confidence: 'high' }
      }
      return null
    },
  },
  {
    id: 'progress.query',
    match: (t) => {
      if (hits(t, ['进度', '学到哪', '学到什么', '考勤', '出勤', '缺勤', '作业', '考试', '视频完成', '学习情况'])) {
        return { kind: 'progress', confidence: 'high' }
      }
      return null
    },
  },
  {
    // 课程咨询：有具体课程词才算 high，泛泛问「有什么课」给候选
    id: 'course.series',
    match: (t) => {
      const series = matchSeries(t)
      if (series.length) return { kind: 'course', confidence: series.length > 1 ? 'low' : 'high' }
      return null
    },
  },
  {
    id: 'course.generic',
    match: (t) => {
      if (!hits(t, ['课程', '班次', '多少钱', '学费', '价格', '开课', '学什么', '有什么课', '报班'])) return null
      const kb = matchKb(t)
      if (kb) return { kind: 'chitchat', confidence: 'high', ...kb }
      return { kind: 'course', confidence: 'low' }
    },
  },
  {
    /**
     * 课程子问题：只说「适用人群」「零基础能学吗」时一个课程词都不含，
     * 上面那条用不上，就会落到兜底——需求 4.1 明确把「适用人群」列为
     * 应当回答的内容，不能当成看不懂。
     *
     * 但退款、发票、转班这类政策问题仍优先走 FAQ：它们碰巧也带「多久」
     * 「价格」之类的词，不能因为几个字相似就改口去讲课程。
     */
    id: 'course.topic',
    match: (t) => {
      if (!detectCourseTopic(t)) return null
      const faq = matchFaq(t)
      if (faq) return { kind: 'chitchat', confidence: 'high', ...faq }
      const kb = matchKb(t)
      if (kb) return { kind: 'chitchat', confidence: 'high', ...kb }
      return { kind: 'course', confidence: 'low' }
    },
  },
  {
    // 制度性问题：FAQ 优先于知识库——FAQ 是一问一答的直接答案，
    // 文章是一整段规则，能用短答案解决就别甩一整页。
    id: 'kb.faq',
    match: (t) => {
      const kb = matchFaq(t) ?? matchKb(t)
      if (kb) return { kind: 'chitchat', confidence: 'high', ...kb }
      return null
    },
  },
  {
    id: 'chitchat.greeting',
    match: (t) => {
      if (hits(t, ['你好', '您好', '在吗', '在不在', 'hi', 'hello', '谢谢', '多谢', '辛苦'])) {
        return { kind: 'chitchat', confidence: 'high' }
      }
      return null
    },
  },
]

let rules: IntentRule[] = [...BUILTIN_RULES]

/**
 * 追加一条意图规则（需求 6.4）。
 *
 * `at` 给的是插入位置：新规则默认排在最后（优先级最低），
 * 但像「转班」这种必须在「课程咨询」之前判的规则要能插到前面去。
 */
export function registerIntentRule(rule: IntentRule, at?: number): void {
  if (!rule.id.trim()) throw new Error('意图规则缺少 id')
  if (rules.some((r) => r.id === rule.id)) throw new Error(`意图规则 ${rule.id} 已存在`)
  const index = at === undefined ? rules.length : Math.max(0, Math.min(at, rules.length))
  rules = [...rules.slice(0, index), rule, ...rules.slice(index)]
}

export function resetIntentRules(): void {
  rules = [...BUILTIN_RULES]
}

export function intentRules(): IntentRule[] {
  return [...rules]
}

/**
 * 意图判定。顺序是有意的：命令 → 任务动作 → 信息查询 → 课程 → 闲聊 → 未知。
 *
 * 但**低置信命中不能压过后面的高置信命中**。规则按序短路时，
 * 「开课后还能退吗，退款政策是怎样的」会被课程维度的「开课」两字抢先接住
 * （课程子问题，low），于是明明有一条 FAQ 写清了退款规则，学员却收到
 * 「这句我没太判断准」外加一张课程卡。所以 low 命中先记下、继续往下找，
 * 找到 high 就用 high；一路都是 low 时才用第一条 low。
 */
export function detectIntent(text: string): IntentResult {
  const t = text.trim()
  if (!t) return { kind: 'unknown', confidence: 'low' }
  let weak: IntentResult | null = null
  for (const rule of rules) {
    const hit = rule.match(t)
    if (!hit) continue
    if (hit.confidence === 'high') return hit
    weak ??= hit
  }
  return weak ?? { kind: 'unknown', confidence: 'low' }
}

/**
 * 一句话里能同时成立的**多个任务意图**（需求 5.4）。
 *
 * 只在用户明确说出并列关系时返回；否则返回空数组，让调用方按原顺序走单意图。
 * 返回的是去重后的 kind，顺序即判定顺序。
 *
 * 「算不算任务意图」的判据是**注册表里有没有这条流程**，不是代码里列了哪几种。
 * 写死成四个 kind 的话，运营新注册的流程永远进不了多意图澄清——它明明也是
 * 一件要办的事，却会被当成旁支忽略掉。
 */
export function detectCandidates(text: string): IntentKind[] {
  const t = text.trim()
  if (!t || !CONJUNCTION.test(t)) return []
  const found: IntentKind[] = []
  for (const rule of rules) {
    const hit = rule.match(t)
    if (!hit) continue
    if (hit.confidence !== 'high') continue
    if (!getFlow(hit.kind)) continue
    if (!found.includes(hit.kind)) found.push(hit.kind)
  }
  return found
}

/**
 * FAQ 匹配：只看**已启用**的条目。
 *
 * 运营在控制台把一条 FAQ 停用，学员端下一次提问就不再命中它——这是
 * 「维护 FAQ 条目」（需求 2.3）的可验证效果。
 *
 * 打分（需求 6.3「应优先返回最匹配的内容」）：命中词**按长度加权**。
 * 旧口径是「命中几个词」，于是「退款」这种泛词与「多久到账」这种具体词同权，
 * 一条只写了「退款」的泛化 FAQ 能压过真正答到点上的那条。现在长词更重，
 * 同分再看命中词数 → 历史命中数 → 更新时间，保证排序稳定可复现。
 */
export function matchFaq(text: string): { faqAnswer: string; sourceId: string; sourceKind: 'faq' } | null {
  const low = text.toLowerCase()
  let best: { item: FaqItem; score: number; count: number } | null = null
  for (const item of RUNTIME.faqs) {
    if (!item.enabled) continue
    const matched = item.keywords.filter((k) => low.includes(k.toLowerCase()))
    if (!matched.length) continue
    const score = matched.reduce((sum, k) => sum + Math.min(6, k.length), 0)
    const better =
      !best ||
      score > best.score ||
      (score === best.score &&
        (matched.length > best.count ||
          (matched.length === best.count &&
            (item.hits > best.item.hits ||
              (item.hits === best.item.hits && item.updatedAt > best.item.updatedAt)))))
    if (better) best = { item, score, count: matched.length }
  }
  if (!best) return null
  return { faqAnswer: best.item.answer, sourceId: best.item.id, sourceKind: 'faq' }
}

/**
 * 知识库检索：标题命中权重高于关键词，关键词高于正文。
 *
 * 这里刻意不做分词与向量检索（需求 3.1 提到知识库检索，但向量检索要有 embedding，
 * 属于「静态页面」之外的边界）。用「关键词包含」保证可预期：运营填什么词，
 * 学员问什么就能命中，改一个词立刻见效——比一个不透明的相似度分数更适合演示。
 */
export function matchKb(text: string): { faqAnswer: string; sourceId: string; sourceKind: 'kb' } | null {
  const low = text.toLowerCase()
  let best: { item: KbArticle; score: number } | null = null
  for (const item of RUNTIME.articles) {
    if (!item.enabled) continue
    let score = 0
    if (low.includes(item.title.toLowerCase())) score += 8
    const matched = item.keywords.filter((k) => low.includes(k.toLowerCase()))
    if (matched.length) score += 4 + matched.reduce((sum, k) => sum + Math.min(4, k.length), 0)
    if (score && item.body.toLowerCase().includes(low) && low.length >= 2) score += 2
    if (!score) continue
    const better = !best || score > best.score || (score === best.score && item.updatedAt > best.item.updatedAt)
    if (better) best = { item, score }
  }
  if (!best) return null
  const { item } = best
  return {
    faqAnswer: `${item.title}\n\n${item.body}`,
    sourceId: item.id,
    sourceKind: 'kb',
  }
}

/** 从文本里抽槽位（不强求，抽不到就由流程追问） */
export function extractSlots(text: string): Slots {
  const slots: Slots = {}
  const orderNo = text.match(ORDER_NO_RE)?.[0]
  if (orderNo) slots.orderNo = orderNo.toUpperCase()

  const series = matchSeries(text)
  if (series.length === 1) {
    slots.seriesId = series[0]
    const cohort = matchCohort(text, series)
    if (cohort.length === 1) slots.cohortId = cohort[0]
  } else if (series.length === 0) {
    const cohort = matchCohort(text)
    if (cohort.length === 1) slots.cohortId = cohort[0]
  }
  return slots
}

/**
 * 业务对象消息 → 槽位（需求 5.1）。
 *
 * 卡片上点「发送此卡」时走这条路，而不是把标题当文本再解析一遍：
 * 标题会重名，id 不会。这就是需求里「自动提取对象信息」的那一步。
 */
export function objectToSlots(object: ObjectRef): Slots {
  if (object.kind === 'order') return { orderNo: object.id.toUpperCase() }
  if (object.kind === 'cohort') return { cohortId: object.id }
  return { seriesId: object.id }
}

// ------------------------------------------------- 首句里的槽位（需求 3.3 上下文保持）

/**
 * 意图词与虚词。只用来判断「剩下的还算不算实质内容」，
 * 不追求裁剪得漂亮——最终的描述与原因要能让客服看懂就行。
 */
const REFUND_NOISE =
  /(帮我|给我|麻烦|我想|我要|想要|需要|申请|办理|发起|提交|走一下|退款|退费|退钱|全额|部分|按比例|这个|这笔|订单|单号|一下|然后|因为|由于|的|了|吧|呢|啊|吗|是|我)/g
const TICKET_NOISE =
  /(帮我|给我|麻烦|我想|我要|想要|需要|提交|申请|转人工|人工客服|找客服|投诉|工单|售后|报修|这个|这笔|订单|单号|一下|然后|因为|由于|的|了|吧|呢|啊|吗|是|我)/g

function residue(text: string, noise: RegExp): string {
  let out = text.replace(ORDER_NO_RE, ' ').replace(noise, ' ')
  // 剥掉「的」「了」会在原位置留下空格：「第三章的视频」→「第三章 视频」。
  // 汉字之间的空格没有语义，直接粘连；保留汉字与字母/数字之间的分隔。
  for (let i = 0; i < 4; i += 1) {
    out = out.replace(/([\u4e00-\u9fa5])\s+([\u4e00-\u9fa5])/g, '$1$2')
  }
  return out
    .replace(/[，。、；：！？,.;:!?~～\s]+/g, ' ')
    .trim()
}

/** 实质字数：汉字、字母、数字才算，标点不计 */
function substance(text: string): number {
  return (text.match(/[\u4e00-\u9fa5a-zA-Z0-9]/g) ?? []).length
}

/**
 * 首句里已经给出的槽位。
 *
 * 「第三章的视频一直加载不出来，我要投诉」这句里，类型是投诉、描述是视频加载不出来；
 * 再问一遍「哪种问题」「把情况描述一下」，等于没听人说话（需求 3.3 上下文保持）。
 *
 * 只抽**能确定**的：类型靠词表，描述与原因要求剥掉意图词后还剩 4 个实质字符。
 * 短于此的宁可不抽——把「我要退款」抽成退款原因，比多问一句更糟。
 * 注意这是「补首句」，不是替代追问：后面几轮仍然走原来的 `fillSlot` 校验。
 */
export function extractFlowSlots(kind: FlowKind, text: string): Slots {
  const slots: Slots = {}

  if (kind === 'ticket') {
    if (/投诉|态度|质量/.test(text)) slots.ticketType = 'complaint'
    else if (/售后|报修|故障|打不开|加载|坏|无法|不能|缺失|卡顿|黑屏|听不|登录不上/.test(text)) {
      slots.ticketType = 'after_sale'
    } else if (/退款|退费|到账/.test(text)) slots.ticketType = 'refund'

    const desc = residue(text, TICKET_NOISE)
    if (substance(desc) >= 4) slots.description = desc
  }

  if (kind === 'refund') {
    // 「退一半」「退六成」这类口语，与「部分退款」是同一件事
    if (/全额|全退|退全款|都退/.test(text)) slots.refundType = 'full'
    else if (/部分|按比例|退一半|一半|六成|七成|折/.test(text)) slots.refundType = 'partial'

    const reason = residue(text, REFUND_NOISE)
    if (substance(reason) >= 4) slots.refundReason = reason
  }

  return slots
}

export { SWITCH_HINT }
