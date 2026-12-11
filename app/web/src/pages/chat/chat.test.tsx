/**
 * 学员端客服页的交互测试。
 *
 * 这里不测引擎逻辑（那是 engine.test.ts 的事），只测「点得到、看得到」：
 * 入口能不能点、回复会不会出现、卡片有没有渲染出来。回复有 380ms 起的延迟，
 * 统一用 findBy* 等它。
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderAt } from '@/test/utils'
import { RUNTIME } from '@/chat/data'
import { replyToStudent } from '@/desk/store'
import { saveStreamPref } from '@/chat/useChat'

beforeEach(() => {
  // 会话会持久化到本地（v2 前缀），用例之间必须清掉，否则第二条会看到第一条的历史
  localStorage.removeItem('edu.chat.v2.sessions.70008')
})

describe('学员端客服', () => {
  it('进入后看到欢迎语与四个常用入口', async () => {
    renderAt('/chat', 70008)

    expect(await screen.findByText(/我是星辰教育的智能客服/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /我想了解课程/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /查我的订单/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /查学习进度/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /我要退款/ })).toBeInTheDocument()
  })

  it('点「查我的订单」会列出待选订单', async () => {
    const user = userEvent.setup()
    renderAt('/chat', 70008)

    await user.click(await screen.findByRole('button', { name: /查我的订单/ }))

    // 名下 3 笔，逐条列出让用户选，而不是替他猜
    expect(await screen.findByText(/你名下有 3 笔/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /ORD20240401005/ })).toBeInTheDocument()
  })

  it('问课程会渲染课程卡与班次卡', async () => {
    const user = userEvent.setup()
    renderAt('/chat', 70008)

    const input = await screen.findByLabelText('消息输入框')
    await user.type(input, 'Python 全栈课程大概什么情况')
    await user.click(screen.getByRole('button', { name: '发送' }))

    // 课程名在回复正文与课程卡里各出现一次，用 getAllByText 不必纠结次数
    expect((await screen.findAllByText(/Python 全栈开发（就业班）/)).length).toBeGreaterThan(0)
    // 班次与价格
    expect(screen.getAllByText(/Python 全栈第 5 期/).length).toBeGreaterThan(0)
    expect(screen.getByText('¥6,800')).toBeInTheDocument()
  })

  it('输入订单号能直接查到状态', async () => {
    const user = userEvent.setup()
    renderAt('/chat', 70008)

    const input = await screen.findByLabelText('消息输入框')
    await user.type(input, 'ORD20240401005{Enter}')

    expect((await screen.findAllByText(/已支付/)).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/ORD20240401005/).length).toBeGreaterThan(0)
  })

  it('进行中的任务会显示在状态条上（需求 5.3）', async () => {
    const user = userEvent.setup()
    renderAt('/chat', 70008)

    await user.click(await screen.findByRole('button', { name: /我要退款/ }))

    // 状态条出现流程名与已收集的订单
    expect(await screen.findByText('进行中')).toBeInTheDocument()
    expect(screen.getByText('退款申请')).toBeInTheDocument()
  })

  it('「会话列表」可新建对话', async () => {
    const user = userEvent.setup()
    renderAt('/chat', 70008)

    await screen.findByText(/我是星辰教育的智能客服/)
    await user.click(screen.getByRole('button', { name: '+ 新对话' }))

    // 新建后欢迎语重新出现（旧会话仍在侧栏）
    const nav = screen.getByRole('complementary')
    // 新建后侧栏至少有两个会话，且都还叫「新对话」（都没有用户消息）
    expect(within(nav).getAllByText('新对话').length).toBeGreaterThanOrEqual(2)
  })

  /**
   * 需求 5.1「支持接收业务对象消息」。
   *
   * 卡片上多了个「发送此卡」，它的意义不是多一个按钮：学员手上拿着班次卡，
   * 原来只能重新打一遍「第 5 期」，而「第 5 期」在别的课程下重名。
   * 发出去的是 id，对话里显示的是人能读的一句话。
   */
  it('点班次卡上的「发送此卡」，把班次作为对象发出去并直接出进度', async () => {
    const user = userEvent.setup()
    saveStreamPref(false)
    renderAt('/chat', 70008)

    // 先问课程拿到卡片：班次卡上才有「发送此卡」
    const input = await screen.findByLabelText('消息输入框')
    await user.type(input, 'Python 全栈课程大概什么情况')
    await user.click(screen.getByRole('button', { name: '发送' }))

    await screen.findAllByText(/Python 全栈第 5 期/)
    // 一屏里有多张卡，每张都有自己的「发送此卡」——按班次名点准那张
    await user.click(screen.getByRole('button', { name: '发送此卡：Python 全栈第 5 期' }))

    // 对话里出现的是一句人话，不是 cohort-py-05 这样的 id
    expect(await screen.findByText(/发送了班次：/)).toBeInTheDocument()
    // 对象即答案：不需要再问「你在读哪个班次」
    expect(await screen.findByText(/的进度拉出来了/)).toBeInTheDocument()
    expect(screen.queryByText(/你在读哪个班次/)).toBeNull()
  })

  /** 需求 5.2：流式与非流式都要能用；测试环境默认关流式，这里验证开关真的生效 */
  it('打开逐字输出后，回复先逐字出现再落成整段', async () => {
    const user = userEvent.setup()
    // setup.ts 默认关掉了逐字（帧时序不适合做断言对象），这一例专门把它打开
    renderAt('/chat', 70008)

    expect(await screen.findByRole('button', { name: '整段输出' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '整段输出' }))

    expect(screen.getByRole('button', { name: '逐字输出' })).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('edu.chat.v2.prefs') ?? '{}').stream).toBe(true)

    await user.click(screen.getByRole('button', { name: '查我的订单' }))
    // 逐字播放时消息带一个会闪的光标节点
    expect(await screen.findByTestId('streaming-text')).toBeInTheDocument()
  })

  /**
   * 需求 2.2：客服的回复要能到达学员。
   *
   * 这条链路跑通之前，界面写着「他会在这里答复你」——一句承诺了做不到的话。
   */
  it('客服在后台回复后，学员对话里能看到那条回复', async () => {
    replyToStudent({
      studentId: 70008,
      caseId: RUNTIME.tickets[0].ticketNo,
      text: '已核对你的情况，本周内走退款',
      by: '客服小林',
    })

    renderAt('/chat', 70008)

    expect(await screen.findByText('已核对你的情况，本周内走退款')).toBeInTheDocument()
    // 人工回复必须与机器人回复可区分，否则学员以为是自动生成的话术
    expect(screen.getByText('客服 · 客服小林')).toBeInTheDocument()
  })

  /** 需求 5.4：多意图时要给选择，并在输入区提示「在等什么」 */
  it('一句话里说了两件事时，先问先办哪件', async () => {
    const user = userEvent.setup()
    saveStreamPref(false)
    renderAt('/chat', 70008)

    const input = await screen.findByLabelText('消息输入框')
    await user.type(input, '我要退款，另外还要查学习进度')
    await user.click(screen.getByRole('button', { name: '发送' }))

    expect(await screen.findByText(/先办哪件/)).toBeInTheDocument()
    // 待选择的提示要跟着出现，否则用户不知道这一轮在等什么
    expect(await screen.findByText('等你选一件先办')).toBeInTheDocument()
  })
})
