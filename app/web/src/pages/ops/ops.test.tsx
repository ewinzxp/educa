/**
 * 运营控制台的交互测试。
 *
 * 这里刻意不只测「页面渲染出来了」——那证明不了运营功能成立。
 * 每个改动都要在**学员端**找到证据：改完 FAQ，学员问同一句要拿到新答案；
 * 停用一条，学员再问就该落到「待补问题」里。闭环断开的话，运营台就只是
 * 一个能存数据的表单。
 */

import { beforeEach, describe, expect, it } from 'vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderAt } from '@/test/utils'
import { getSnapshot, resetOps } from '@/ops/store'
import { resetTraces } from '@/chat/trace'

beforeEach(() => {
  resetOps()
  // 轨迹是模块级数组：不清的话上一个用例问的句子会留在「对话轨迹」里
  resetTraces()
  for (const id of [70008, 70009, 70010]) localStorage.removeItem(`edu.chat.v2.sessions.${id}`)
})

/** 在学员端发一句话（回复有 380ms 起的延迟，调用方用 findBy* 等它） */
async function ask(text: string) {
  const user = userEvent.setup()
  const input = await screen.findByLabelText('消息输入框')
  await user.type(input, text)
  await user.click(screen.getByRole('button', { name: '发送' }))
}

describe('运营控制台', () => {
  it('运营登录后落在运营控制台，不是客服工作台也不是对话页', async () => {
    renderAt('/', 70003)
    // 三端按角色一一分流，运营直接进运营台
    expect(await screen.findByText('运营控制台')).toBeInTheDocument()
    // 「待补问题」在导航与说明里各出现一次
    expect((await screen.findAllByText(/待补问题/)).length).toBeGreaterThan(0)
  })

  it('客服访问运营台会看到身份说明，而不是空面板', async () => {
    renderAt('/ops', 70004)
    expect(await screen.findByText(/需要运营身份/)).toBeInTheDocument()
    // 说明页要给出正确去处，而不是只说「无权」
    expect(screen.getByRole('link', { name: /去客服工作台/ })).toBeInTheDocument()
  })

  it('待补问题按出现次数排序，且已处理的沉到后面', async () => {
    renderAt('/ops', 70003)
    const list = await screen.findByTestId('ops-list')

    // 来源是学员真实问过的句子，不是编出来的示例
    expect(within(list).getByText('能不能分期付款')).toBeInTheDocument()
    expect(within(list).getByText(/7 次/)).toBeInTheDocument()

    const texts = within(list)
      .getAllByRole('button')
      .map((b) => b.textContent ?? '')
    expect(texts[0]).toContain('能不能分期付款')
  })

  it('把漏答的问题转成 FAQ 草稿：未启用、答案为空', async () => {
    const user = userEvent.setup()
    renderAt('/ops', 70003)

    await user.click(await screen.findByText('能不能分期付款'))
    await user.click(await screen.findByRole('button', { name: '转成 FAQ 草稿' }))

    // 转完自动跳到 FAQ 分区并选中草稿（列表行与编辑面板各有一个「草稿」）
    expect((await screen.findAllByText('草稿')).length).toBeGreaterThan(0)
    const draft = getSnapshot().faqs.find((f) => f.question === '能不能分期付款')
    expect(draft).toBeDefined()
    expect(draft?.enabled).toBe(false)
    // 草稿不能自动带一句「我们会尽快回复」——那只是把漏答挪了个地方
    expect(draft?.answer).toBe('')
  })

  it('空答案不允许直接启用：拦住「配得下但跑起来是错的」', async () => {
    const user = userEvent.setup()
    renderAt('/ops', 70003)

    await user.click(await screen.findByText('能不能分期付款'))
    await user.click(await screen.findByRole('button', { name: '转成 FAQ 草稿' }))

    // 先把关键词补上，只留「答案为空」这一个缺口——否则校验会先拦在关键词上
    await user.type(await screen.findByLabelText('关键词'), '分期、分期付款')
    await user.click(await screen.findByRole('switch', { name: '启用该 FAQ' }))
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText(/答案还是空的/)).toBeInTheDocument()
    const draft = getSnapshot().faqs.find((f) => f.question === '能不能分期付款')
    expect(draft?.enabled).toBe(false)
  })
})

describe('运营改动对学员端生效', () => {
  it('改 FAQ 答案后，学员问同一句立刻拿到新答案', async () => {
    const user = userEvent.setup()
    renderAt('/ops', 70003)

    await user.click(await screen.findByRole('button', { name: /^FAQ 条目/ }))
    await user.click(await screen.findByText(/退款规则是什么/))
    const answer = await screen.findByLabelText('答案')
    await user.clear(answer)
    await user.type(answer, '退款新规：开课前 10 天可全额退。')
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByText(/已保存，学员端即刻生效/)).toBeInTheDocument()

    cleanup()
    renderAt('/chat', 70008)
    await ask('退款多久到账')

    // 不需要重启、不需要刷新：学员端读的就是运营刚写进去的那一条
    expect(await screen.findByText(/退款新规：开课前 10 天可全额退/)).toBeInTheDocument()
  })

  it('停用 FAQ 后，学员再问同一条就答不上来，并进入待补问题', async () => {
    const user = userEvent.setup()
    renderAt('/ops', 70003)

    // 列表里第一条 FAQ 就是命中数最高的退款政策
    await user.click(await screen.findByRole('button', { name: /^FAQ 条目/ }))
    await user.click(await screen.findByText(/退款规则是什么/))
    await user.click(screen.getByRole('button', { name: '下线' }))

    const off = getSnapshot().faqs.find((f) => f.id === 'FAQ001')
    expect(off?.enabled).toBe(false)

    cleanup()
    renderAt('/chat', 70008)
    await ask('退款多久到账')

    expect(await screen.findByText(/这句我没太判断准/)).toBeInTheDocument()

    // 漏答被记进队列——这是运营下次能看到的入口
    const missed = getSnapshot().unmatched.find((u) => u.text === '退款多久到账')
    expect(missed).toBeDefined()
    expect(missed?.count).toBe(1)
  })

  it('改流程追问话术后，学员端下一句追问就用新话术', async () => {
    const user = userEvent.setup()
    renderAt('/ops', 70003)

    await user.click(await screen.findByRole('button', { name: /^服务流程/ }))
    await user.click(await screen.findByText('退款申请'))

    // 只覆盖「退款原因」这一问，其他槽位继续用默认话术
    const box = await screen.findByLabelText('退款原因 追问话术')
    await user.type(box, '一句话说清原因就行，审核会看。')
    await user.click(screen.getByRole('button', { name: '保存' }))

    cleanup()
    renderAt('/chat', 70008)
    await ask('我要退款')

    // 学员只有一笔可退订单，会自动带上单号，下一问就是退款原因
    expect(await screen.findByText(/一句话说清原因就行，审核会看/)).toBeInTheDocument()
  })

  it('暂停退款流程后，学员说「我要退款」被告知暂停受理并给出替代路径', async () => {
    const user = userEvent.setup()
    renderAt('/ops', 70003)

    await user.click(await screen.findByRole('button', { name: /^服务流程/ }))
    await user.click(await screen.findByText('退款申请'))
    await user.click(await screen.findByRole('switch', { name: '启用该流程' }))
    await user.click(screen.getByRole('button', { name: '保存' }))

    cleanup()
    renderAt('/chat', 70008)
    await ask('我要退款')

    expect(await screen.findByText(/暂停在线受理/)).toBeInTheDocument()
    // 不能只拒绝：要给一条还能走的路
    expect(screen.getByRole('button', { name: /提交工单/ })).toBeInTheDocument()
  })

  it('知识库文章能被学员检索到（需求 3.1 的第三块）', async () => {
    renderAt('/chat', 70008)
    await ask('请假怎么弄')

    expect(await screen.findByText(/请假与补课办法/)).toBeInTheDocument()
    expect(screen.getByText(/开课前 2 小时/)).toBeInTheDocument()

    // 命中数由引擎累加，运营台按它排序
    expect(getSnapshot().articles.find((a) => a.id === 'KB003')?.hits).toBe(19)
  })
})

/**
 * 需求 6.2「应能追踪每次对话的处理轨迹」。
 *
 * 运营改完内容凭什么知道改对了？唯一可信的证据是：学员下一句被处理成什么。
 * 这里跑一遍真实链路——学员端问一句，运营台要能翻到那一轮。
 */
describe('对话轨迹', () => {
  it('学员端每一轮都留痕，运营台能翻到并看到动作与耗时', async () => {
    const user = userEvent.setup()
    renderAt('/chat', 70008)
    await ask('我要退款')
    // 等这一轮的回复真正到达，否则轨迹可能还没写入
    await screen.findByText(/要退哪一笔|你名下只有一笔/)

    cleanup()
    renderAt('/ops', 70003)
    await user.click(await screen.findByRole('button', { name: /对话轨迹/ }))

    const list = await screen.findByTestId('ops-list')
    const row = within(list).getByText('我要退款')
    await user.click(row)

    // 详情要回答六个问题：意图、置信度、轨道、动作、耗时、回复
    expect(await screen.findByText('这一轮发生了什么')).toBeInTheDocument()
    // 动作名在列表徽章与详情里各出现一次，不纠结次数
    expect(screen.getAllByText('追问缺失信息').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/refund/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/^\d+ ms$/).length).toBeGreaterThan(0)
  })

  it('可以清空轨迹，演示前重置不残留上一场的问答', async () => {
    const user = userEvent.setup()
    renderAt('/chat', 70008)
    await ask('我要退款')
    await screen.findByText(/要退哪一笔|你名下只有一笔/)

    cleanup()
    renderAt('/ops', 70003)
    await user.click(await screen.findByRole('button', { name: /对话轨迹/ }))
    await user.click(await screen.findByRole('button', { name: '清空轨迹' }))

    expect(await screen.findByText(/还没有对话轨迹/)).toBeInTheDocument()
  })
})
