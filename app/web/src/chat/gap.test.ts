/**
 * 缺口补全的回归测试（对应 `docs/design/plans/学员端客服缺口补全-plan.md` WG-01 ~ WG-12）。
 *
 * 这些用例的共同点：**它们在改造前必然失败**。写在这里不是为了覆盖率，
 * 而是为了让「已经补上了」这句话能被重复验证——需求文档里那几条
 * （业务对象消息、多意图澄清、上下文冲突、处理轨迹、可配置流程……）
 * 原本都只是口头承诺，没有一条能被跑出来。
 *
 * 固定用 70008（学员-陈同学）：名下一笔可退订单 ORD20240401005、
 * 一笔待支付 ORD20240512008、一笔已取消 ORD20240315003。
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RUNTIME } from './data'
import { respond } from './engine'
import { detectCandidates, detectIntent, registerIntentRule, resetIntentRules } from './intents'
import { FlowConfigError, flowDefs, registerFlow, resetFlows } from './flow-defs'
import { getTraces, recordTrace, resetTraces } from './trace'
import { clearStored, readStored, sessionKey, writeStored } from './persist'
import { auditLog, replyToStudent, repliesFor, resetDesk } from '@/desk/store'
import type { ChatState } from './engine'
import type { ActiveFlow } from './types'

const U = 70008

const idle: ChatState = { flow: null, suspended: null }

/** 手动摆一个进行中的流程，用来测「上下文冲突」这类需要既有状态的场景 */
function flowAt(kind: string, slots: Record<string, string>): ActiveFlow {
  return { kind, slots, askedAt: Date.now() }
}

beforeEach(() => {
  resetFlows()
  resetIntentRules()
  resetTraces()
  resetDesk()
  clearStored()
})

afterEach(() => {
  resetFlows()
  resetIntentRules()
  resetTraces()
  resetDesk()
})

// ---------------------------------------------------------------- WG-01 业务对象消息

describe('WG-01 业务对象消息（需求 5.1）', () => {
  it('发一个班次对象，直接进学习进度流程并出卡', () => {
    const turn = respond('', idle, U, { kind: 'cohort', id: 'cohort-py-05' })

    expect(turn.trace.action).toBe('execute')
    expect(turn.flow).toBeNull()
    const card = turn.messages.find((m) => m.card)?.card
    expect(card?.kind).toBe('progress')
  })

  it('发一个订单对象，直接查到这笔订单', () => {
    const turn = respond('', idle, U, { kind: 'order', id: 'ORD20240401005' })

    expect(turn.trace.action).toBe('execute')
    expect(turn.messages.some((m) => m.card?.kind === 'order')).toBe(true)
  })

  it('发一个课程对象，回课程与班次，而不是当成没听懂', () => {
    const turn = respond('', idle, U, { kind: 'series', id: 'py-fullstack' })

    expect(turn.trace.action).toBe('answer_course')
    expect(turn.messages.some((m) => m.card?.kind === 'courses')).toBe(true)
  })

  it('对象 id 查不到时说明白，不静默吞掉', () => {
    const turn = respond('', idle, U, { kind: 'series', id: 'not-a-series' })

    expect(turn.trace.action).toBe('unknown')
    expect(turn.messages[0].text).toContain('查不到')
  })

  it('流程正等这个槽位时，对象直接填进去，不打断当前任务', () => {
    const state: ChatState = { flow: flowAt('refund', {}), suspended: null }
    const turn = respond('', state, U, { kind: 'order', id: 'ORD20240401005' })

    // orderNo 补上后进入下一问（退款原因），action 是追问而不是切换
    expect(turn.flow?.kind).toBe('refund')
    expect(turn.flow?.slots.orderNo).toBe('ORD20240401005')
    expect(turn.trace.action).toBe('ask_slot')
  })
})

// ---------------------------------------------------------------- WG-03 多意图澄清

describe('WG-03 多意图澄清（需求 5.4）', () => {
  it('用户明说两件事时先问先办哪件', () => {
    const turn = respond('我要退款，另外还要查学习进度', idle, U)

    expect(turn.trace.action).toBe('clarify')
    expect(turn.pending).toEqual({ kind: 'choose_intent', kinds: ['refund', 'progress'] })
    expect(turn.messages[0].text).toContain('先办哪件')
  })

  it('没有并列关系的话不算多意图——否则每句都要反问', () => {
    // 「订单 + 退款」是一个意图（对这笔单退款），不是两件事
    expect(detectCandidates('订单 ORD20240401005 我要退款')).toEqual([])
    const turn = respond('订单 ORD20240401005 我要退款', idle, U)
    expect(turn.pending).toBeNull()
  })

  it('选了一件之后按那件走，不再反复追问', () => {
    const first = respond('我要退款，另外还要查学习进度', idle, U)
    const next = respond('我要退款', { flow: first.flow, suspended: first.suspended, pending: first.pending }, U)

    expect(next.pending).toBeNull()
    expect(next.flow?.kind).toBe('refund')
  })
})

// ---------------------------------------------------------------- WG-04 上下文冲突

describe('WG-04 上下文冲突澄清（需求 5.4）', () => {
  it('已定的订单被另一笔替换时，先问用哪一笔', () => {
    const state: ChatState = { flow: flowAt('refund', { orderNo: 'ORD20240401005' }), suspended: null }
    const turn = respond('不对，是 ORD20240512008', state, U)

    expect(turn.trace.action).toBe('conflict')
    expect(turn.pending).toEqual({
      kind: 'choose_value',
      slot: 'orderNo',
      values: ['ORD20240401005', 'ORD20240512008'],
    })
  })

  it('用户选定后按选定的那笔继续，冲突不会留在状态里', () => {
    const state: ChatState = { flow: flowAt('refund', { orderNo: 'ORD20240401005' }), suspended: null }
    const asked = respond('不对，是 ORD20240512008', state, U)
    const next = respond(
      'ORD20240512008',
      { flow: asked.flow, suspended: asked.suspended, pending: asked.pending },
      U,
    )

    expect(next.pending).toBeNull()
    expect(next.flow?.slots.orderNo).toBe('ORD20240512008')
    // 单号换了，退款原因还没给，接着问原因
    expect(next.trace.action).toBe('ask_slot')
  })
})

// ---------------------------------------------------------------- WG-05 处理轨迹与耗时

describe('WG-05 处理轨迹与耗时（需求 6.2）', () => {
  it('每一轮都带回可观测信息：意图、置信度、轨道、动作、耗时', () => {
    const turn = respond('我要退款', idle, U)

    expect(turn.trace.intent).toBe('refund')
    expect(turn.trace.confidence).toBe('high')
    expect(turn.trace.track).toBe('refund')
    expect(turn.trace.action).toBe('ask_slot')
    expect(Number.isInteger(turn.trace.ms)).toBe(true)
    expect(turn.trace.ms).toBeGreaterThanOrEqual(0)
  })

  it('轨迹按时间倒序留在本地，能翻回刚才那几轮', () => {
    recordTrace({
      userId: U,
      input: '第一句',
      intent: 'refund',
      confidence: 'high',
      track: 'refund',
      action: 'ask_slot',
      ms: 3,
      reply: '要退哪一笔？',
    })
    recordTrace({
      userId: U,
      input: '第二句',
      intent: 'refund',
      confidence: 'high',
      track: 'refund',
      action: 'execute',
      ms: 5,
      reply: '退款申请已提交。',
    })

    const list = getTraces()
    expect(list[0].input).toBe('第二句')
    expect(list[1].input).toBe('第一句')
    // 时间用库内格式，字符串比较即可排序，界面上的「几分钟前」也才解析得了
    expect(list[0].at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
  })
})

// ---------------------------------------------------------------- WG-07 / WG-08 可扩展

describe('WG-07 流程配置化（需求 6.4）', () => {
  it('注册一条新流程后，引擎不认 kind 也照样能办完', () => {
    registerFlow({
      kind: 'invoice',
      label: '开发票',
      required: ['orderNo'],
      prompts: { orderNo: '要开哪一笔订单的发票？' },
      confirm: false,
      action: 'order',
    })
    // 意图规则也得能让「开发票」这句话认出来——这就是 WG-08
    registerIntentRule(
      {
        id: 'invoice.action',
        match: (t) => (/开发票|要发票/.test(t) ? { kind: 'invoice', confidence: 'high' as const } : null),
      },
      0,
    )

    const asked = respond('我要开发票', idle, U)
    expect(asked.flow?.kind).toBe('invoice')
    expect(asked.trace.action).toBe('ask_slot')
    expect(asked.messages.some((m) => m.text.includes('要开哪一笔订单的发票'))).toBe(true)

    const done = respond('ORD20240401005', { flow: asked.flow, suspended: null }, U)
    expect(done.trace.action).toBe('execute')
    expect(done.messages.some((m) => m.card?.kind === 'order')).toBe(true)
  })

  it('配置写错在注册时就报错，而不是跑到一半才发现', () => {
    expect(() =>
      registerFlow({ kind: 'bad', label: '', required: ['orderNo'], prompts: {}, confirm: false, action: 'order' }),
    ).toThrow(FlowConfigError)

    expect(() =>
      registerFlow({
        kind: 'bad',
        label: '坏流程',
        required: ['noSuchSlot' as 'orderNo'],
        prompts: {},
        confirm: false,
        action: 'order',
      }),
    ).toThrow(FlowConfigError)

    expect(() => registerFlow({ kind: 'bad', label: '坏流程', required: [], prompts: {}, confirm: false, action: 'order' })).toThrow(
      FlowConfigError,
    )
  })

  it('流程下线后，遗留的流程状态会被自愈掉，而不是崩', () => {
    const state: ChatState = { flow: flowAt('ghost-flow', { orderNo: 'ORD20240401005' }), suspended: null }
    const turn = respond('接着说', state, U)

    expect(turn.trace.action).toBe('cancel')
    expect(turn.flow).toBeNull()
    expect(turn.messages[0].text).toContain('已经下线')
  })

  it('内置四条流程与注册表一致', () => {
    expect(flowDefs().map((d) => d.kind).sort()).toEqual(['order', 'progress', 'refund', 'ticket'])
  })
})

describe('WG-08 意图可扩展（需求 6.4）', () => {
  it('加一条规则就能识别一个新意图，判定骨架不动', () => {
    expect(detectIntent('我要开一张培训发票').kind).toBe('chitchat') // 走的是 FAQ「发票」

    registerIntentRule(
      {
        id: 'invoice.action',
        match: (t) => (/培训发票|开一张培训发票/.test(t) ? { kind: 'invoice', confidence: 'high' as const } : null),
      },
      0,
    )

    expect(detectIntent('我要开一张培训发票').kind).toBe('invoice')
  })

  it('规则 id 重复时直接报错，不静默覆盖', () => {
    const rule = { id: 'dup', match: () => null }
    registerIntentRule(rule, 0)
    expect(() => registerIntentRule(rule, 0)).toThrow(/已存在/)
  })
})

// ---------------------------------------------------------------- WG-09 单次失败隔离

describe('WG-09 单次失败不影响整体（需求 6.1）', () => {
  it('某条规则抛异常时，这一轮降级回复，进度保留且不抛给调用方', () => {
    registerIntentRule(
      {
        id: 'boom',
        match: () => {
          throw new Error('规则炸了')
        },
      },
      0,
    )

    const state: ChatState = { flow: flowAt('refund', { orderNo: 'ORD20240401005', refundReason: '时间冲突' }), suspended: null }
    const turn = respond('随便一句话', state, U)

    expect(turn.trace.action).toBe('fallback')
    expect(turn.messages[0].text).toContain('出了点问题')
    // 进度必须还在：失败不等于把用户填的内容清了
    expect(turn.flow?.slots.refundReason).toBe('时间冲突')
  })
})

// ---------------------------------------------------------------- WG-10 持久化

describe('WG-10 状态持久化（需求 5.3 / 8.5）', () => {
  it('会话按账号分开存取，互不串台', () => {
    const ok = writeStored(sessionKey(U), [{ id: 's1', messages: [] }])
    expect(ok).toBe(true)
    expect(readStored(sessionKey(U), [])).toEqual([{ id: 's1', messages: [] }])
    expect(readStored(sessionKey(70009), [])).toEqual([])
  })

  it('清空只清自己前缀下的键，不误伤同域的其他演示', () => {
    localStorage.setItem('other.demo', 'keep-me')
    writeStored(sessionKey(U), [{ id: 's1' }])
    clearStored()

    expect(readStored(sessionKey(U), [])).toEqual([])
    expect(localStorage.getItem('other.demo')).toBe('keep-me')
  })

  it('读不懂的数据当作没有，而不是抛错白屏', () => {
    localStorage.setItem(sessionKey(U), '{not json')
    expect(readStored(sessionKey(U), [])).toEqual([])
  })
})

// ---------------------------------------------------------------- WG-11 客服回复学员

describe('WG-11 客服回复能到达学员（需求 2.2）', () => {
  it('回复写进共享消息流，并按学员归档', () => {
    const caseId = RUNTIME.tickets[0].ticketNo
    const msg = replyToStudent({ studentId: U, caseId, text: '已核对，明天走打款', by: '客服小林' })

    expect(msg).not.toBeNull()
    expect(repliesFor(U).map((m) => m.text)).toContain('已核对，明天走打款')
    expect(repliesFor(70009)).toEqual([])
  })

  it('回复同时落一条处理记录，审计里查得到', () => {
    const caseId = RUNTIME.tickets[0].ticketNo
    replyToStudent({ studentId: U, caseId, text: '已联系教务确认', by: '客服小林' })

    const hit = auditLog().find((e) => e.targetId === caseId && e.text?.includes('已联系教务确认'))
    expect(hit).toBeDefined()
    expect(hit?.by).toBe('客服小林')
  })

  it('空白回复不提交，避免给学员发一条空消息', () => {
    const caseId = RUNTIME.tickets[0].ticketNo
    expect(replyToStudent({ studentId: U, caseId, text: '   ', by: '客服小林' })).toBeNull()
    expect(repliesFor(U).length).toBe(0)
  })
})

// ---------------------------------------------------------------- WG-12 检索精度

describe('WG-12 检索与抽取精度（需求 6.3）', () => {
  it('具体词压过泛词：泛化的「退款」FAQ 抢不走「退款政策」那条', () => {
    // 造一条只写了「退款」的泛化条目：旧口径（按命中词数打分）它会与正主平票
    RUNTIME.faqs.push({
      id: 'FAQX01',
      category: '退款政策',
      question: '退款相关',
      answer: '这是泛化回答',
      keywords: ['退款'],
      enabled: true,
      hits: 0,
      updatedAt: '2026-12-01 00:00:00',
    })
    try {
      const r = detectIntent('开课后还能退吗，退款政策是怎样的')
      expect(r.faqAnswer).toContain('开课前 7 天')
      expect(r.sourceId).toBe('FAQ001')
    } finally {
      // 断言失败时也要清掉，否则这条泛化条目会污染后面的用例
      const i = RUNTIME.faqs.findIndex((f) => f.id === 'FAQX01')
      if (i >= 0) RUNTIME.faqs.splice(i, 1)
    }
  })

  it('低置信的课程命中不能压过高置信的 FAQ', () => {
    // 「开课」两字会让课程子问题（low）抢先命中；但这句话问的是退款政策
    const r = detectIntent('开课后还能退吗，退款政策是怎样的')
    expect(r.sourceKind).toBe('faq')
    expect(r.confidence).toBe('high')
  })

  it('停用的条目不参与检索', () => {
    const faq = RUNTIME.faqs.find((f) => f.id === 'FAQ001')
    if (!faq) throw new Error('种子数据缺失 FAQ001')
    const before = faq.enabled
    faq.enabled = false
    try {
      expect(detectIntent('退款多久到账').sourceKind).not.toBe('faq')
    } finally {
      // 种子是模块级常量，判错也要改回去，否则后续用例全部失去这条 FAQ
      faq.enabled = before
    }
  })

  it('班次数字能认中文写法，「第五期」不必再追问一次', () => {
    expect(detectIntent('我在 Python 全栈第五期的学习进度怎么样').kind).toBe('progress')
  })
})
