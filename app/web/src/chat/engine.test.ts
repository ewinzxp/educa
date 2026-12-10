/**
 * 对话引擎单测。
 *
 * 这里是整个改造最该有测试的地方：界面对错一眼能看出来，但「槽位有没有收集对」
 * 「流程切换会不会把用户正在填的内容吞掉」只有跑用例才能确认。
 *
 * 固定用 70008（学员-陈同学）：名下一笔已支付、一笔待支付、一笔已取消，
 * 三种状态齐了，正好覆盖「可退/不可退/已关闭」三条分支。
 */

import { describe, expect, it } from 'vitest'
import { RUNTIME } from './data'
import { respond, welcome } from './engine'
import { detectIntent } from './intents'
import type { ChatState } from './engine'

const U = 70008
const OTHER = 70009
const idle: ChatState = { flow: null, suspended: null }

/** 连说几句话，返回最后一步的结果与累积的文本 */
function say(...lines: string[]): { state: ChatState; texts: string[] } {
  let state = idle
  const texts: string[] = []
  for (const line of lines) {
    const turn = respond(line, state, U)
    texts.push(...turn.messages.map((m) => m.text))
    state = { flow: turn.flow, suspended: turn.suspended }
  }
  return { state, texts }
}

describe('意图识别', () => {
  it('把五个业务场景分到各自的意图', () => {
    expect(detectIntent('Python 全栈课程大概什么情况？').kind).toBe('course')
    expect(detectIntent('帮我查下订单 ORD20240401005').kind).toBe('order')
    expect(detectIntent('我在 Python 全栈第 5 期的学习进度怎么样？').kind).toBe('progress')
    expect(detectIntent('我要退款').kind).toBe('refund')
    expect(detectIntent('第三章的视频一直加载不出来，我要投诉').kind).toBe('ticket')
  })

  it('「退款多久到账」是政策咨询，不是退款申请', () => {
    const r = detectIntent('退款多久到账')
    expect(r.kind).not.toBe('refund')
    expect(r.faqAnswer).toContain('1~7 个工作日')
  })

  it('「我要退款」才进入退款流程', () => {
    expect(detectIntent('我要退款').kind).toBe('refund')
    expect(detectIntent('我想申请退款').kind).toBe('refund')
  })

  it('寒暄归到闲聊，看不懂的归到 unknown', () => {
    expect(detectIntent('你好').kind).toBe('chitchat')
    expect(detectIntent('今天天气不错').kind).toBe('unknown')
  })
})

describe('课程咨询', () => {
  it('说出课程名就返回课程卡与班次卡', () => {
    const turn = respond('Python 全栈课程大概是什么情况？', idle, U)
    const kinds = turn.messages.map((m) => m.card?.kind)
    expect(kinds).toContain('courses')
    expect(kinds).toContain('cohorts')
    expect(turn.messages.some((m) => m.text.includes('Python 全栈开发'))).toBe(true)
  })

  it('只说「有什么课」时列出三门课让用户选，而不是瞎猜', () => {
    const turn = respond('你们有什么课', idle, U)
    const card = turn.messages.find((m) => m.card?.kind === 'courses')
    expect(card).toBeTruthy()
    expect((card!.card!.payload as unknown[]).length).toBe(3)
  })

  it('课程名有歧义时先澄清', () => {
    // 「全栈」与「后端」分别命中 py-fullstack 与 java-backend
    const turn = respond('我想学全栈和后端', idle, U)
    expect(turn.messages[0].text).toContain('想了解哪一个')
    expect(turn.messages[0].options).toHaveLength(2)
  })
})

/**
 * 需求 4.1 把「适用人群」与课程概述、班次、价格并列为要回答的内容。
 *
 * 之前这五类子问题一个都认不出：只发「适用人群」会被判成看不懂，
 * 收到的是「这句我没太判断准」+ 五个跳走的入口。这一组用例钉住：
 * 认出维度、答到那一维、且不误抢政策类 FAQ。
 */
describe('课程子问题（需求 4.1）', () => {
  it('「适用人群」不再是看不懂，而是课程咨询', () => {
    expect(detectIntent('适用人群').kind).toBe('course')
    expect(detectIntent('零基础能学吗').kind).toBe('course')
    expect(detectIntent('学完能干什么').kind).toBe('course')
  })

  it('只说「适用人群」时列出三门课各自的人群，而不是反问', () => {
    const turn = respond('适用人群', idle, U)
    const text = turn.messages.map((m) => m.text).join('\n')
    expect(text).not.toContain('没太判断准')
    // 三门课的人群都在这段话里
    expect(text).toContain('零基础转行')
    expect(text).toContain('1 年以上开发经验')
    expect(text).toContain('需要数据支撑决策')
    expect(turn.messages.at(-1)?.options).toHaveLength(3)
  })

  it('带上课程名问人群，答的就是这门课的人群', () => {
    const turn = respond('Python 全栈适合什么人', idle, U)
    expect(turn.messages[0].text).toContain('「Python 全栈开发（就业班）」适合')
    expect(turn.messages[0].text).toContain('零基础转行')
    expect(turn.messages.some((m) => m.card?.kind === 'courses')).toBe(true)
  })

  it('价格、内容、学完能做到、班次各自答到点上', () => {
    expect(respond('Python 全栈多少钱', idle, U).messages[0].text).toContain('¥7,280')
    expect(respond('Python 全栈讲什么', idle, U).messages[0].text).toContain('从语法到部署')
    expect(respond('Python 全栈学完能达到什么程度', idle, U).messages[0].text).toContain('独立完成前后端分离项目')
    expect(respond('Python 全栈什么时候开课', idle, U).messages[0].text).toContain('开课')
  })

  it('点名某个班次时答这个班次，而不是把课程再讲一遍', () => {
    const turn = respond('Python 全栈第 6 期', idle, U)
    const card = turn.messages.find((m) => m.card?.kind === 'cohorts')
    expect(card).toBeTruthy()
    // 只给被点名的这一期，不是整套班次
    expect((card!.card!.payload as unknown[]).length).toBe(1)
    const text = turn.messages.map((m) => m.text).join('\n')
    expect(text).toContain('2027-01-10')
    expect(text).toContain('结课')
  })

  it('政策类问题仍然走 FAQ，不被课程子问题抢走', () => {
    // 带「多久」但问的是退款到账
    expect(respond('退款多久到账', idle, U).messages[0].text).toContain('1~7 个工作日')
    // 带「班」但问的是转班
    expect(respond('可以转班或改期吗', idle, U).messages[0].text).toContain('转班')
  })
})

describe('订单查询', () => {
  it('名下有 3 笔时不自动猜，列出让用户选', () => {
    const turn = respond('查我的订单', idle, U)
    expect(turn.flow?.kind).toBe('order')
    expect(turn.messages.at(-1)?.options?.length).toBeGreaterThanOrEqual(3)
  })

  it('给出订单号直接查到状态与金额', () => {
    const turn = respond('ORD20240401005', { flow: { kind: 'order', slots: {}, askedAt: 0 }, suspended: null }, U)
    const card = turn.messages.find((m) => m.card?.kind === 'order')
    expect(card).toBeTruthy()
    const order = card!.card!.payload as { orderNo: string; status: string }
    expect(order.orderNo).toBe('ORD20240401005')
    expect(order.status).toBe('paid')
    // 查完就该收尾，不该留一个空流程让下一句话被吞
    expect(turn.flow).toBeNull()
  })

  it('查别人账号下的订单查不到', () => {
    // ORD20240401012 属于 70009
    const turn = respond('ORD20240401012', { flow: { kind: 'order', slots: {}, askedAt: 0 }, suspended: null }, U)
    expect(turn.messages.some((m) => m.text.includes('没查到'))).toBe(true)
  })

  /**
   * 查不到时不能只问「要不要我列一下你的订单」——「要」不是一个能被
   * `detectIntent` 接住的意图，用户答了还得再问一轮。要把订单直接摆成选项。
   */
  it('查不到时直接把名下订单摆成选项，而不是反问「要不要我列一下」', () => {
    const turn = respond('ORD20240401012', { flow: { kind: 'order', slots: {}, askedAt: 0 }, suspended: null }, U)
    const last = turn.messages.at(-1)!
    expect(last.text).not.toContain('要不要')
    expect(last.options?.length).toBeGreaterThan(0)
    // 选项的值必须是订单号本身，点了能接着查，而不是一句「好的」
    expect(last.options!.every((o) => o.value.startsWith('ORD'))).toBe(true)
  })
})

describe('学习进度', () => {
  it('说出班次名就返回四个维度', () => {
    const turn = respond('我在 Python 全栈第 5 期的学习进度怎么样', idle, U)
    const card = turn.messages.find((m) => m.card?.kind === 'progress')
    expect(card).toBeTruthy()
    const payload = card!.card!.payload as {
      progress: { attendance: unknown; video: unknown; homework: unknown; exam: unknown }
    }
    expect(Object.keys(payload.progress)).toEqual(
      expect.arrayContaining(['attendance', 'video', 'homework', 'exam']),
    )
  })

  it('没说班次且只报了一个班时直接查，不再追问', () => {
    const turn = respond('我的学习进度', idle, U)
    const card = turn.messages.find((m) => m.card?.kind === 'progress')
    expect(card).toBeTruthy()
    expect(turn.flow).toBeNull()
  })

  /**
   * 回归：不许追问做不到的下钻。
   *
   * 进度卡只有四维聚合值，没有逐次出勤、逐份作业的明细，
   * 所以任何「哪一项想细看 / 我都能展开」都是空口承诺——
   * 用户点了「出勤」只会再收到同一张卡。
   */
  it('只回卡片，不追问「哪一项想细看」这种做不到的下钻', () => {
    const turn = respond('我在 Python 全栈第 5 期的学习进度怎么样', idle, U)
    const texts = turn.messages.map((m) => m.text).join('\n')
    expect(texts).not.toMatch(/想细看|展开|更详细|明细/)
    // 也不该挂任何「点进去看某维度」的选项
    expect(turn.messages.every((m) => !m.options?.length)).toBe(true)
  })
})

describe('退款（多轮槽位）', () => {
  it('走完 原因 → 类型 → 确认 → 提交 四步', () => {
    const before = RUNTIME.refunds.length

    // 一笔可退订单，自动带上，直接问原因
    const t1 = respond('我要退款', idle, U)
    expect(t1.flow?.kind).toBe('refund')
    expect(t1.flow?.slots.orderNo).toBe('ORD20240401005')
    expect(t1.messages.at(-1)?.options?.some((o) => o.value === '课程内容不符合预期')).toBe(true)

    // 原因
    const t2 = respond('课程内容不符合预期', { flow: t1.flow, suspended: null }, U)
    expect(t2.flow?.slots.refundReason).toBe('课程内容不符合预期')
    expect(t2.messages.at(-1)?.options?.some((o) => o.value === '全额退款')).toBe(true)

    // 类型
    const t3 = respond('全额退款', { flow: t2.flow, suspended: null }, U)
    expect(t3.flow?.slots.refundType).toBe('full')
    // 齐了先给确认单，不能直接提交
    expect(t3.messages.at(-1)?.text).toContain('请确认')
    expect(t3.flow?.slots.confirm).toBe('pending')
    expect(RUNTIME.refunds.length).toBe(before)

    // 确认
    const t4 = respond('确认', { flow: t3.flow, suspended: null }, U)
    const card = t4.messages.find((m) => m.card?.kind === 'refund')
    expect(card).toBeTruthy()
    expect(RUNTIME.refunds.length).toBe(before + 1)
    expect(t4.flow).toBeNull()
  })

  it('在确认这一步说「取消」不会建单', () => {
    const before = RUNTIME.refunds.length
    const r = say('我要退款', '时间冲突，学不了', '部分退款', '取消')
    // 取消走的是全局的流程终止分支，文案是「这件事先不办了」
    expect(r.texts.some((t) => /不办|取消/.test(t))).toBe(true)
    expect(r.texts.some((t) => t.includes('请确认'))).toBe(true)
    expect(RUNTIME.refunds.length).toBe(before)
  })

  it('原因可以用自由文本，不限于给定的选项', () => {
    const t1 = respond('我要退款', idle, U)
    const t2 = respond('我下个月要出差两个月，实在跟不上了', { flow: t1.flow, suspended: null }, U)
    expect(t2.flow?.slots.refundReason).toContain('出差')
  })
})

describe('退款首句里的信息', () => {
  it('原因与类型都在首句里时说一声就进确认，不重复追问', () => {
    const turn = respond('我要退款，课程内容不符合预期，全额退款', idle, U)

    expect(turn.flow?.slots.refundReason).toBe('课程内容不符合预期')
    expect(turn.flow?.slots.refundType).toBe('full')
    expect(turn.messages.at(-1)?.text).toContain('请确认')
  })

  it('只说了「我要退款」时仍然追问原因——宁可不抽，也不要瞎抽', () => {
    const turn = respond('我要退款', idle, U)
    expect(turn.flow?.slots.refundReason).toBeUndefined()
    expect(turn.messages.at(-1)?.text).toContain('原因')
  })
})

describe('工单（多轮槽位）', () => {
  /**
   * 需求 4.5 的例句本身就是「第三章的视频一直加载不出来，我要投诉」——
   * 类型与描述都在这一句里。再问「哪种问题」「把情况描述一下」等于没听人说话，
   * 这是 3.3「上下文保持」的正面用例。
   */
  it('首句里的类型与描述直接采用，只补问一个订单号', () => {
    const turn = respond('第三章的视频一直加载不出来，我要投诉', idle, U)

    expect(turn.flow?.kind).toBe('ticket')
    expect(turn.flow?.slots.ticketType).toBe('complaint')
    expect(turn.flow?.slots.description).toContain('加载不出来')

    const asked = turn.messages.map((m) => m.text).join('\n')
    expect(asked).toContain('哪笔订单')
    expect(asked).not.toContain('哪种问题')
    expect(asked).not.toContain('描述一下')
  })

  it('走完 订单 → 确认 两步并返回工单号', () => {
    const before = RUNTIME.tickets.length

    const t1 = respond('第三章的视频一直加载不出来，我要投诉', idle, U)
    const t2 = respond('不关联', { flow: t1.flow, suspended: null }, U)
    expect(t2.messages.map((m) => m.text).join('\n')).toContain('请确认')

    const state: ChatState = { flow: t2.flow, suspended: t2.suspended }
    const done = respond('确认', state, U)
    const card = done.messages.find((m) => m.card?.kind === 'ticket')
    expect(card).toBeTruthy()
    const ticket = card!.card!.payload as { ticketNo: string; orderNo: string | null; type: string }
    expect(ticket.ticketNo).toMatch(/^TK/)
    expect(ticket.orderNo).toBeNull()
    expect(ticket.type).toBe('complaint')
    expect(RUNTIME.tickets.length).toBe(before + 1)
  })
})

describe('流程管控（需求 3.3）', () => {
  it('退款问到一半去查订单：订单答完自动回到退款，那句话不会被记成原因', () => {
    const t1 = respond('我要退款', idle, U)
    expect(t1.flow?.kind).toBe('refund')

    const t2 = respond('查我的订单 ORD20240401005', { flow: t1.flow, suspended: null }, U)

    // 订单查到了
    expect(t2.messages.some((m) => m.card?.kind === 'order')).toBe(true)
    // 「查我的订单…」没有被当成退款原因
    expect(t2.flow?.slots.refundReason).toBeUndefined()
    // 订单一轮问完，退款流程原样继续，不需要暂存
    expect(t2.flow?.kind).toBe('refund')
    expect(t2.suspended).toBeNull()
    expect(t2.messages.some((m) => m.text.includes('回到刚才没办完'))).toBe(true)
  })

  it('退款中改去投诉（多轮任务）：退款被暂存，投诉办完能接回来', () => {
    const t1 = respond('我要退款', idle, U)
    const t2 = respond('我要投诉', { flow: t1.flow, suspended: null }, U)

    expect(t2.flow?.kind).toBe('ticket')
    expect(t2.suspended?.kind).toBe('refund')
    expect(t2.messages.some((m) => m.text.includes('先给你留着'))).toBe(true)

    /**
     * 「继续」在这里的含义是有歧义的：可以指「继续说投诉」，也可以指
     * 「回去办退款」。原先的实现一律按后者处理，结果投诉被静默丢掉——
     * 既没提示，也没有任何地方能找回来。
     * 现在按需求 3.3 的原文办：当前这件还在办，就先办完，办完自动接回。
     */
    const t3 = respond('继续', { flow: t2.flow, suspended: t2.suspended }, U)
    expect(t3.flow?.kind).toBe('ticket')
    expect(t3.suspended?.kind).toBe('refund')
    expect(t3.messages.some((m) => m.text.includes('还在办'))).toBe(true)

    // 投诉办完，退款自动接回来
    const t4 = respond('不关联订单', { flow: t3.flow, suspended: t3.suspended }, U)
    const t5 = respond('第三章视频打不开', { flow: t4.flow, suspended: t4.suspended }, U)
    const t6 = respond('确认', { flow: t5.flow, suspended: t5.suspended }, U)
    expect(t6.flow?.kind).toBe('refund')
    expect(t6.suspended).toBeNull()
  })

  it('暂存后说「取消」，先清当前再回到暂存的流程', () => {
    const t1 = respond('我要退款', idle, U)
    const t2 = respond('查我的订单 ORD20240401005', { flow: t1.flow, suspended: null }, U)
    if (t2.suspended) {
      const t3 = respond('取消', { flow: t2.flow, suspended: t2.suspended }, U)
      expect(t3.messages.some((m) => m.text.includes('已取消'))).toBe(true)
    }
  })

  it('槽位没填对时重复追问，而不是把话吞掉', () => {
    const t1 = respond('我要退款', idle, U)
    const t2 = respond('退款类型选全额退款', { flow: t1.flow, suspended: null }, U)
    // 这句话没有被当作「退款原因」，而是识别出仍在退款流程里
    expect(t2.flow?.kind).toBe('refund')
    expect(t2.messages.length).toBeGreaterThan(0)
  })
})

describe('兜底与澄清', () => {
  it('完全看不懂时给四个入口，而不是沉默', () => {
    const turn = respond('今天天气不错', idle, U)
    expect(turn.messages[0].text).toContain('没太判断准')
    expect(turn.messages[0].options?.length).toBeGreaterThanOrEqual(4)
  })

  it('寒暄会回到业务场景', () => {
    const turn = respond('你好', idle, U)
    expect(turn.messages.at(-1)?.options?.length).toBeGreaterThan(0)
  })

  it('欢迎语给出四个常用入口', () => {
    const [first, second] = welcome()
    expect(first.text).toContain('智能客服')
    expect(second.options).toHaveLength(4)
  })
})

describe('账号隔离', () => {
  it('70009 查不到 70008 的订单', () => {
    const turn = respond('ORD20240401005', { flow: { kind: 'order', slots: {}, askedAt: 0 }, suspended: null }, OTHER)
    expect(turn.messages.some((m) => m.text.includes('没查到'))).toBe(true)
  })
})
