import { beforeEach, describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderAt } from '@/test/utils'
import { getSnapshot, raiseHandoff, repliesFor, resetDesk } from '@/desk/store'

/**
 * 客服工作台。
 *
 * 这一组用例守的不是「页面能打开」，而是**客服不该是学员**：
 * 他要看到的是队列、上下文和处理动作，而不是一个可以继续聊天的输入框。
 * 上一版的 bug 正是客服（70004）被当成学员塞进了对话页。
 */
beforeEach(() => {
  resetDesk()
})

describe('身份分流', () => {
  it('客服登录后落在工作台，而不是学员对话页', async () => {
    renderAt('/', 70004)

    expect(await screen.findByText('客服工作台')).toBeInTheDocument()
    expect(screen.getAllByText('待接入会话').length).toBeGreaterThan(0)
    expect(screen.queryByText(/我是星辰教育的智能客服/)).toBeNull()
  })

  it('学员访问 /desk 会被告知需要客服身份，而不是看到空壳', async () => {
    renderAt('/desk', 70008)

    expect(await screen.findByText('这个页面需要客服身份')).toBeInTheDocument()
    expect(screen.queryByTestId('desk-list')).toBeNull()
    expect(screen.queryByText(/P036/)).toBeNull()
  })

  it('运营访问 /desk 也被告知需要客服身份——三个端口按角色隔离', async () => {
    renderAt('/desk', 70003)
    expect(await screen.findByText('这个页面需要客服身份')).toBeInTheDocument()
    expect(screen.queryByTestId('desk-list')).toBeNull()
  })
})

describe('待接入会话', () => {
  it('列出等待人工的会话，带移交原因与已收集槽位', async () => {
    const user = userEvent.setup()
    renderAt('/desk', 70004)

    const list = await screen.findByTestId('desk-list')
    // 队列按提交时间倒序，辰光那条在前；这里显式选陈同学，避免断言跟着排序走
    const row = within(list).getByText(/学员-陈同学 · 连续两次未识别/)
    await user.click(row)

    expect(await screen.findByText('就是钱的事，你别给我绕')).toBeInTheDocument()
    expect(screen.getByText(/以上为移交时的上下文快照/)).toBeInTheDocument()
  })

  it('接入后状态变处理中，并留下一条处理记录', async () => {
    const user = userEvent.setup()
    renderAt('/desk', 70004)

    await user.click(await screen.findByRole('button', { name: '接入并处理' }))

    expect(await screen.findByText('接入会话')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '接入并处理' })).toBeNull()
  })
})

describe('工单处理', () => {
  it('工单详情带关联订单的课程与班次，不是内部 id', async () => {
    const user = userEvent.setup()
    renderAt('/desk', 70004)

    await user.click(await screen.findByRole('button', { name: /^工单/ }))

    const list = await screen.findByTestId('desk-list')
    await user.click(within(list).getByText(/第三章的视频反复加载失败/))

    expect(await screen.findByText('Python 全栈开发（就业班）')).toBeInTheDocument()
    expect(screen.getByText('Python 全栈第 5 期')).toBeInTheDocument()
    expect(screen.getByText('¥6,800')).toBeInTheDocument()
  })

  it('追加跟进后，记录出现在处理时间线上', async () => {
    const user = userEvent.setup()
    renderAt('/desk', 70004)

    await user.click(await screen.findByRole('button', { name: /^工单/ }))
    const list = await screen.findByTestId('desk-list')
    await user.click(within(list).getByText(/第三章的视频反复加载失败/))

    const box = await screen.findByPlaceholderText(/追加一条跟进记录/)
    await user.type(box, '已联系学员，确认是网络问题')
    await user.click(screen.getByRole('button', { name: '追加跟进' }))

    expect(await screen.findByText('已联系学员，确认是网络问题')).toBeInTheDocument()
    expect(screen.getByText('跟进')).toBeInTheDocument()
  })

  it('结案后工单从待办列表里消失', async () => {
    const user = userEvent.setup()
    renderAt('/desk', 70004)

    await user.click(await screen.findByRole('button', { name: /^工单/ }))
    const list = await screen.findByTestId('desk-list')
    await user.click(within(list).getByText(/第三章的视频反复加载失败/))
    await user.click(await screen.findByRole('button', { name: '标记已解决' }))

    const after = await screen.findByTestId('desk-list')
    expect(within(after).queryByText(/第三章的视频反复加载失败/)).toBeNull()
  })
})

describe('退款审批', () => {
  it('客服审批通过后，同一工作台就能确认打款——不再按权限点拆分职责', async () => {
    const user = userEvent.setup()
    renderAt('/desk', 70004)

    await user.click(await screen.findByRole('button', { name: /^退款审核/ }))
    const list = await screen.findByTestId('desk-list')
    await user.click(within(list).getByText(/课程内容与试听时讲的不一致/))

    await user.click(await screen.findByRole('button', { name: '审批通过' }))

    expect((await screen.findAllByText('已通过 · 待打款')).length).toBeGreaterThan(0)
    expect(await screen.findByText(/已通过，下一步确认打款/)).toBeInTheDocument()
    // 初版这里打款按钮被 P043 挡住，客服只能看到「职责分离」的说明；
    // 权限体系删除后，进工作台的就是客服，审批到打款是同一条闭环。
    expect(await screen.findByRole('button', { name: '确认打款' })).toBeInTheDocument()
    expect(screen.queryByText(/职责分离/)).toBeNull()
  })

  it('打款后单据进入已完结，客服侧全程可走', async () => {
    const user = userEvent.setup()
    renderAt('/desk', 70004)

    await user.click(await screen.findByRole('button', { name: /^退款审核/ }))
    const list = await screen.findByTestId('desk-list')
    await user.click(within(list).getByText(/申请转班未成功/))

    await user.click(await screen.findByRole('button', { name: '确认打款' }))
    expect(await screen.findByText(/已确认打款/)).toBeInTheDocument()
  })

  it('驳回必须填原因，填了才落状态', async () => {
    const user = userEvent.setup()
    renderAt('/desk', 70004)

    await user.click(await screen.findByRole('button', { name: /^退款审核/ }))
    const list = await screen.findByTestId('desk-list')
    await user.click(within(list).getByText(/课程内容与试听时讲的不一致/))

    await user.click(await screen.findByRole('button', { name: '驳回' }))
    const confirm = await screen.findByRole('button', { name: '确认驳回' })
    expect(confirm).toBeDisabled()

    await user.type(screen.getByPlaceholderText(/驳回原因必填/), '已上完 8 节课，不符合全额退款条件')
    await user.click(confirm)

    // 处理完的单子会从待办里移走，所以用 toast 确认结果，再切「含已完结」看留痕
    expect(await screen.findByText(/已驳回，原因已同步给学员/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '含已完结' }))
    const done = await screen.findByTestId('desk-list')
    await user.click(within(done).getByText(/课程内容与试听时讲的不一致/))
    expect((await screen.findAllByText(/已上完 8 节课/)).length).toBeGreaterThan(0)
  })
})

describe('转人工：学员与客服共用同一份事实', () => {
  it('学员点「转人工」后，会话连同上下文进入待接入队列', async () => {
    const user = userEvent.setup()
    renderAt('/chat', 70008)

    await user.click(await screen.findByRole('button', { name: '转人工' }))
    expect(await screen.findByText(/已转人工/)).toBeInTheDocument()

    const raised = getSnapshot().handoffs.find((h) => h.studentId === 70008 && h.status === 'waiting')
    expect(raised).toBeDefined()
    // 移交的是上下文快照，不是一句「我要转人工」
    expect(raised?.transcript.length).toBeGreaterThan(0)
    expect(raised?.transcript[0]?.role).toBe('bot')
  })

  it('同一学员重复点转人工不会堆出一串重复案件', async () => {
    const user = userEvent.setup()
    renderAt('/chat', 70008)

    const btn = await screen.findByRole('button', { name: '转人工' })
    await user.click(btn)
    await user.click(btn)

    const mine = getSnapshot().handoffs.filter((h) => h.studentId === 70008 && h.status === 'waiting')
    expect(mine).toHaveLength(1)
  })

  it('学员提交的工单会出现在客服的工单队列里', async () => {
    raiseHandoff({
      studentId: 70009,
      studentName: '辰光-学员',
      reason: '学员主动要求',
      intentLabel: '退款申请',
      slots: { orderNo: 'ORD20240401012' },
      transcript: [{ role: 'student', text: '我要转人工', at: Date.now() }],
    })

    renderAt('/desk', 70004)
    expect(await screen.findByText(/辰光-学员 · 学员主动要求/)).toBeInTheDocument()
  })
})

/**
 * 需求 2.2 的最后一公里：客服说的话要**真的到学员那里**。
 *
 * 改造前这里没有回复通道，学员端界面却写着「他会在这里答复你」——
 * 一句系统做不到的承诺。这两条用例守的是「承诺已兑现」：
 * 回复进了共享消息流，同时在这单的处理记录里留痕。
 */
describe('回复学员', () => {
  it('客服发一条回复，学员端收得到', async () => {
    const user = userEvent.setup()
    renderAt('/desk', 70004)

    const list = await screen.findByTestId('desk-list')
    await user.click(within(list).getByText(/学员-陈同学 · 连续两次未识别/))

    const box = await screen.findByPlaceholderText(/给学员的答复/)
    await user.type(box, '已核对，本周内走退款流程')
    await user.click(screen.getByRole('button', { name: '发送给学员' }))

    // 客服台这边：已发出的回复列在原处，发完输入框清空
    expect(await screen.findByText('已核对，本周内走退款流程')).toBeInTheDocument()
    expect(box).toHaveValue('')
    // 学员端那边：同一句话进了共享消息流
    expect(repliesFor(70008).map((m) => m.text)).toContain('已核对，本周内走退款流程')
  })

  it('回复同时写进处理记录，审计查得到', async () => {
    const user = userEvent.setup()
    renderAt('/desk', 70004)

    const list = await screen.findByTestId('desk-list')
    await user.click(within(list).getByText(/学员-陈同学 · 连续两次未识别/))
    await user.type(await screen.findByPlaceholderText(/给学员的答复/), '已联系教务确认')
    await user.click(screen.getByRole('button', { name: '发送给学员' }))

    await user.click(screen.getByRole('button', { name: /审计日志/ }))
    const log = await screen.findByTestId('audit-log')
    expect(within(log).getByText(/回复学员：已联系教务确认/)).toBeInTheDocument()
  })
})

/**
 * 需求 6.2「工单处理过程应支持日志记录与审计」。
 *
 * 处理记录按案件存，想回答「今天谁做了什么」得逐个点开——那不叫审计。
 * 这里把三处记录摊成一条时间线，并且能跳回原案。
 */
describe('审计日志', () => {
  it('把所有案件的处理动作摊成一条按时间倒序的时间线', async () => {
    const user = userEvent.setup()
    renderAt('/desk', 70004)

    await user.click(await screen.findByRole('button', { name: /审计日志/ }))
    const log = await screen.findByTestId('audit-log')

    // 种子里已有工单的处理记录：认领、跟进、结案
    expect(within(log).getAllByText(/接入会话|跟进|结案|指派/).length).toBeGreaterThan(0)
    // 每一条都要能看出「在哪件事上」，只给时间与动作等于没有上下文
    expect(within(log).getAllByText(/^TK/).length).toBeGreaterThan(0)
  })

  it('点一条日志能跳回原来的案件', async () => {
    const user = userEvent.setup()
    renderAt('/desk', 70004)

    await user.click(await screen.findByRole('button', { name: /审计日志/ }))
    const log = await screen.findByTestId('audit-log')
    await user.click(within(log).getAllByRole('button')[0])

    // 跳回案件详情：右侧重新出现处理记录分区
    expect(await screen.findByText('处理记录')).toBeInTheDocument()
  })
})
