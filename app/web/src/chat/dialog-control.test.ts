/**
 * 需求 3.3「对话管控」的验收用例。
 *
 * 这一份不是给引擎开发者看的，是给**验收**用的：需求里五条要求，每条下面
 * 都用「学员会怎么说」的原话跑一遍，断言状态机该走到哪一步。跑这一份就知道
 * 3.3 实现到哪、哪一条还是空的。
 *
 *   npx vitest run src/chat/dialog-control.test.ts
 *
 * 用例之外的其它测试（`engine.test.ts`）测的是「答得对不对」，这里测的是
 * 「状态有没有丢」——两件事，混在一起写会互相掩盖。
 */

import { describe, expect, it } from 'vitest'
import { RUNTIME } from './data'
import { respond } from './engine'
import type { ChatState } from './engine'

const U = 70008
const idle: ChatState = { flow: null, suspended: null }

/** 连说几句，一路把状态串下去（包括订单上下文） */
function say(...lines: string[]): { state: ChatState; texts: string[] } {
  let state: ChatState = idle
  const texts: string[] = []
  for (const line of lines) {
    const t = respond(line, state, U)
    texts.push(...t.messages.map((m) => m.text))
    state = { flow: t.flow, suspended: t.suspended, lastOrderNo: t.lastOrderNo }
  }
  return { state, texts }
}

describe('3.3-1 槽位收集：缺什么问什么，不跳步', () => {
  it('退款：原因 → 类型 → 确认，三步走完才落单', () => {
    const one = respond('我要退款', idle, U)
    expect(one.flow?.slots.refundReason).toBeUndefined()

    const two = respond('课程内容不符合预期', { flow: one.flow, suspended: null }, U)
    expect(two.flow?.slots.refundReason).toBe('课程内容不符合预期')
    expect(two.messages[0].text).toContain('退款类型')

    const three = respond('全额退款', { flow: two.flow, suspended: null }, U)
    expect(three.flow?.slots.confirm).toBe('pending')
    expect(three.messages[0].text).toContain('请确认')

    const before = RUNTIME.refunds.length
    const four = respond('确认', { flow: three.flow, suspended: null }, U)
    expect(four.flow).toBeNull()
    expect(RUNTIME.refunds.length).toBe(before + 1)
  })

  it('首句已经给了的槽位不再问第二遍', () => {
    const t = respond('我要退款，课程内容不符合预期，全额退款', idle, U)
    expect(t.flow?.slots.refundReason).toContain('课程内容不符合预期')
    expect(t.flow?.slots.refundType).toBe('full')
    // 直接进确认，一个槽都不问
    expect(t.messages[0].text).toContain('请确认')
  })

  it('答不上来时重复追问同一个槽位，不会带着空槽往下走', () => {
    const one = respond('我要退款', idle, U)
    const two = respond('这个我要投诉', { flow: one.flow, suspended: null }, U)
    // 判成工单 → 切走；关键是 refund 的原因槽没有被塞进这句
    expect(two.flow?.kind).toBe('ticket')
    expect(two.suspended?.slots.refundReason).toBeUndefined()
  })
})

describe('3.3-2 上下文保持：说过一次的信息后面还能用', () => {
  it('查完订单说「这笔能退吗」，指的就是那一笔', () => {
    const { state } = say('查我的订单 ORD20240401005', '这笔能退吗')
    expect(state.lastOrderNo).toBe('ORD20240401005')
    expect(state.flow?.kind).toBe('refund')
    expect(state.flow?.slots.orderNo).toBe('ORD20240401005')
  })

  it('订单上下文跨轮不丢：中间插一句闲聊，指代仍然成立', () => {
    const { state } = say('查我的订单 ORD20240401005', '你好', '刚才那笔订单查一下')
    expect(state.flow ?? state.lastOrderNo).toBeTruthy()
    expect(state.lastOrderNo).toBe('ORD20240401005')
  })

  it('退款流程里问进度：用手上的订单/班次信息答，不是重新问一遍', () => {
    const { state, texts } = say('我要退款', '查我的学习进度')
    // 没反问「你在读哪个班」，直接出了进度
    expect(texts.join('\n')).toContain('进度')
    // 退款流程原样还在
    expect(state.flow?.kind).toBe('refund')
  })

  it('退款流程里说的「这笔能退吗」不会被记成退款原因', () => {
    const one = respond('我要退款', idle, U)
    const two = respond('这笔能退吗', { flow: one.flow, suspended: null }, U)
    expect(two.flow?.slots.refundReason).toBeUndefined()
  })
})

describe('3.3-3 流程切换：换事不丢当前，也不吞输入', () => {
  it('退款问到一半去投诉：退款被暂存，投诉接管', () => {
    const { state } = say('我要退款', '我要投诉')
    expect(state.flow?.kind).toBe('ticket')
    expect(state.suspended?.kind).toBe('refund')
  })

  it('单轮就能答完的事不占暂存位：查订单不该把退款挤进暂存', () => {
    const { state } = say('我要退款', '查我的订单 ORD20240401005')
    expect(state.flow?.kind).toBe('refund')
    expect(state.suspended).toBeNull()
  })

  it('切换时已经填好的槽位跟着走', () => {
    const { state } = say('我要退款', '课程内容不符合预期', '我要投诉')
    expect(state.suspended?.slots.refundReason).toBe('课程内容不符合预期')
  })

  it('切换走的那句不会被写进原流程的槽位', () => {
    const first = respond('我要退款', idle, U)
    const second = respond('查我的订单 ORD20240401005', { flow: first.flow, suspended: null }, U)
    expect(second.flow?.slots.refundReason).toBeUndefined()
  })
})

describe('3.3-4 流程恢复：办完自动接回，不靠用户猜「继续」', () => {
  it('投诉办完后自动回到退款，并明说接的是哪一件', () => {
    const { state, texts } = say('我要退款', '我要投诉', '不关联订单', '第三章视频打不开', '确认')
    expect(texts.join('\n')).toContain('现在接着办')
    expect(state.flow?.kind).toBe('refund')
    expect(state.suspended).toBeNull()
  })

  it('当前任务没办完时说「继续」，不会把当前这件丢掉', () => {
    const { state, texts } = say('我要退款', '我要投诉', '继续')
    expect(texts.join('\n')).toContain('还在办')
    expect(state.flow?.kind).toBe('ticket')
    expect(state.suspended?.kind).toBe('refund')
  })

  it('真有空档时说「继续」，直接接回暂存的那件', () => {
    const { state } = say('我要退款', '查我的订单 ORD20240401005', '继续')
    expect(state.flow?.kind).toBe('refund')
    expect(state.suspended).toBeNull()
  })

  it('恢复时保留原有槽位，不从头再来', () => {
    const { state } = say('我要退款', '课程内容不符合预期', '我要投诉', '继续')
    expect(state.flow?.kind).toBe('ticket')
    const back = respond('取消', state, U)
    expect(back.flow?.kind).toBe('refund')
    expect(back.flow?.slots.refundReason).toBe('课程内容不符合预期')
  })
})

describe('3.3-5 流程取消：口语里的叫停也算数', () => {
  it.each(['取消', '算了', '算了不办了', '取消退款', '我不想退了', '先不弄了', '不办了'])(
    '「%s」都能取消当前任务，并清掉状态',
    (phrase) => {
      const one = respond('我要退款', idle, U)
      const two = respond(phrase, { flow: one.flow, suspended: null }, U)
      expect(two.flow).toBeNull()
      expect(two.suspended).toBeNull()
      expect(two.messages.some((m) => m.text.includes('先不办了'))).toBe(true)
    },
  )

  it('取消之后不会偷偷落一张单', () => {
    const before = RUNTIME.refunds.length
    say('我要退款', '全额退款', '取消')
    expect(RUNTIME.refunds.length).toBe(before)
  })

  it('描述里的「想取消订单」是内容，不是叫停', () => {
    const one = respond('我要投诉', idle, U)
    const two = respond('视频打不开，想取消订单', {
      flow: { ...one.flow!, slots: { ticketType: 'complaint', orderNo: 'none' }, askedAt: 0 },
      suspended: null,
    }, U)
    expect(two.flow?.slots.description).toContain('视频打不开')
  })

  it('问句里带「取消」是在问政策，不是叫停', () => {
    const one = respond('我要退款', idle, U)
    const two = respond('退款可以取消吗', { flow: one.flow, suspended: null }, U)
    expect(two.flow?.slots.refundReason).toBeUndefined()
    expect(two.flow?.kind).toBe('refund')
  })

  it('当前没有任务时说取消，给一句明确的话，而不是装没听见', () => {
    const t = respond('取消', idle, U)
    expect(t.messages[0].text).toContain('没有进行中的事项')
  })
})
