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
 */

import { COHORTS, COURSES, RUNTIME, SERIES_ALIASES } from './data'
import type { CourseTopic, FaqItem, FlowKind, IntentKind, KbArticle, Slots } from './types'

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

/** 订单号形如 ORD20240401005 */
export const ORDER_NO_RE = /\bORD\d{6,}\b/i

/** 「要办事」的动词，用来把任务型从信息检索里择出来 */
const DO_VERB = /(我要|我想|想要|帮我|给我|申请|办理|发起|提交|办个|走一下)/

const CANCELLED = /^(取消|算了|不办了|不用了|先不弄了|退出|停止)[。！!，,\s]*$/
const RESUME = /^(继续|接着|恢复|刚才那个|刚才的)/

/** 表达「这不是在回答上一个问题，我有别的事」的信号 */
const SWITCH_HINT = /(等等|等一下|先不管|另外|顺便|对了|还有个事)/

function hits(text: string, words: string[]): boolean {
  const low = text.toLowerCase()
  return words.some((w) => low.includes(w.toLowerCase()))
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

/** 从文本里认出班次，如「第 5 期」 */
export function matchCohort(text: string, seriesIds?: string[]): string[] {
  const num = text.match(/第?\s*(\d{1,2})\s*期/)
  const pool = seriesIds?.length
    ? COHORTS.filter((c) => seriesIds.includes(c.seriesId))
    : COHORTS
  if (num) {
    const hit = pool.filter((c) => c.title.includes(`第 ${num[1]} 期`) || c.title.includes(`第${num[1]}期`))
    if (hit.length) return hit.map((c) => c.cohortId)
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
 * 「这句我没太判断准」。判成课程咨询不够，还得知道他问的是哪一维，否则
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

/**
 * 意图判定。顺序是有意的：命令 → 任务动作 → 信息查询 → 课程 → 闲聊 → 未知。
 */
export function detectIntent(text: string): IntentResult {
  const t = text.trim()
  if (!t) return { kind: 'unknown', confidence: 'low' }

  // 退款：有动词才算任务，否则是政策咨询
  const aboutRefund = hits(t, ['退款', '退费', '退钱'])
  if (aboutRefund && (DO_VERB.test(t) || /^退(款|费|钱)$/.test(t))) {
    return { kind: 'refund', confidence: 'high' }
  }

  // 工单类：投诉/售后/人工。这类基本没有「查政策」的用法，一律走任务
  if (hits(t, ['投诉', '工单', '售后', '报修', '转人工', '人工客服', '找客服'])
      && !hits(t, ['怎么投诉', '投诉电话'])) {
    return { kind: 'ticket', confidence: 'high' }
  }

  // 订单：带单号直接查，不带单号也能进流程（进去再问）
  if (ORDER_NO_RE.test(t) || hits(t, ['订单', '单号', '我的购买', '买了什么'])) {
    return { kind: 'order', confidence: 'high' }
  }

  // 学习进度
  if (hits(t, ['进度', '学到哪', '学到什么', '考勤', '出勤', '缺勤', '作业', '考试', '视频完成', '学习情况'])) {
    return { kind: 'progress', confidence: 'high' }
  }

  // 课程咨询：有具体课程词才算 high，泛泛问「有什么课」给候选
  const series = matchSeries(t)
  if (series.length) return { kind: 'course', confidence: series.length > 1 ? 'low' : 'high' }
  if (hits(t, ['课程', '班次', '多少钱', '学费', '价格', '开课', '学什么', '有什么课', '报班'])) {
    const kb = matchKb(t)
    if (kb) return { kind: 'chitchat', confidence: 'high', ...kb }
    return { kind: 'course', confidence: 'low' }
  }

  /**
   * 课程子问题：只说「适用人群」「零基础能学吗」时一个课程词都不含，
   * 上面那条用不上，就会落到兜底——需求 4.1 明确把「适用人群」列为
   * 应当回答的内容，不能当成看不懂。
   *
   * 但退款、发票、转班这类政策问题仍优先走 FAQ：它们碰巧也带「多久」
   * 「价格」之类的词，不能因为几个字相似就改口去讲课程。
   */
  if (detectCourseTopic(t)) {
    const faq = matchFaq(t)
    if (faq) return { kind: 'chitchat', confidence: 'high', ...faq }
    const kb = matchKb(t)
    if (kb) return { kind: 'chitchat', confidence: 'high', ...kb }
    return { kind: 'course', confidence: 'low' }
  }

  // 制度性问题：FAQ 优先于知识库——FAQ 是一问一答的直接答案，
  // 文章是一整段规则，能用短答案解决就别甩一整页。
  const kb = matchFaq(t) ?? matchKb(t)
  if (kb) return { kind: 'chitchat', confidence: 'high', ...kb }

  // 闲聊
  if (hits(t, ['你好', '您好', '在吗', '在不在', 'hi', 'hello', '谢谢', '多谢', '辛苦'])) {
    return { kind: 'chitchat', confidence: 'high' }
  }

  return { kind: 'unknown', confidence: 'low' }
}

/**
 * FAQ 匹配：只看**已启用**的条目。
 *
 * 运营在控制台把一条 FAQ 停用，学员端下一次提问就不再命中它——这是
 * 「维护 FAQ 条目」（需求 2.3）的可验证效果。按关键词数量降序打分，
 * 命中词多的排前面：问「退款多久到账」时，同时命中「退款」与「多久到账」
 * 的条目比只命中「退款」的更应该被选中。
 */
export function matchFaq(text: string): { faqAnswer: string; sourceId: string; sourceKind: 'faq' } | null {
  const low = text.toLowerCase()
  let best: { item: FaqItem; score: number } | null = null
  for (const item of RUNTIME.faqs) {
    if (!item.enabled) continue
    const score = item.keywords.filter((k) => low.includes(k.toLowerCase())).length
    if (!score) continue
    if (!best || score > best.score) best = { item, score }
  }
  if (!best) return null
  return { faqAnswer: best.item.answer, sourceId: best.item.id, sourceKind: 'faq' }
}

/**
 * 知识库检索：标题命中权重高于正文，正文命中要求至少 2 个字的关键词全中。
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
    if (low.includes(item.title.toLowerCase())) score += 3
    else if (item.keywords.some((k) => low.includes(k.toLowerCase()))) score += 2
    if (score && item.body.toLowerCase().includes(low) && low.length >= 2) score += 1
    if (!score) continue
    if (!best || score > best.score) best = { item, score }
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
    else if (/售后|报修|故障|打不开|加载|坏|无法|不能|缺失/.test(text)) slots.ticketType = 'after_sale'
    else if (/退款|退费|到账/.test(text)) slots.ticketType = 'refund'

    const desc = residue(text, TICKET_NOISE)
    if (substance(desc) >= 4) slots.description = desc
  }

  if (kind === 'refund') {
    if (/全额/.test(text)) slots.refundType = 'full'
    else if (/部分|按比例/.test(text)) slots.refundType = 'partial'

    const reason = residue(text, REFUND_NOISE)
    if (substance(reason) >= 4) slots.refundReason = reason
  }

  return slots
}

export { CANCELLED, RESUME, SWITCH_HINT }
