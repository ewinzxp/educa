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

beforeEach(() => {
  // 会话会持久化到 localStorage，用例之间必须清掉，否则第二条会看到第一条的历史
  localStorage.removeItem('edu.chat.v1.70008')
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
})
