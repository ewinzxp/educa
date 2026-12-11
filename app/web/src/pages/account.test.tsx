/**
 * 「我的账户」页面（学员端入口）。
 *
 * 这一份测的是「学员打开这个入口，看到的是不是他会用到的信息」：
 * 之前的入口叫「我的权限」，给学员看 54 格权限刻度，那是在回答一个他没问的问题。
 */

import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderAt } from '@/test/utils'

const STUDENT = 70008
const SERVICE = 70004

describe('我的账户（学员）', () => {
  it('标题说明这是谁的账户，不给权限刻度', async () => {
    renderAt('/account', STUDENT)
    expect(await screen.findByRole('heading', { name: /的账户$/ })).toBeInTheDocument()

    // 权限面那套东西不该出现在学员的账户页
    expect(screen.queryByText(/我现在的授权面/)).toBeNull()
    // 刻度条整个组件已经删掉，这里连痕迹都不该有
    expect(screen.queryByText(/权限刻度/)).toBeNull()
    expect(screen.queryByTestId('perm-ratio')).toBeNull()
  })

  it('列出自己报的课，含待支付与已取消', async () => {
    renderAt('/account', STUDENT)
    await screen.findByRole('heading', { name: /的账户$/ })

    // 两笔都在 Python 全栈名下（一笔已支付、一笔待支付），所以是复数
    expect(screen.getAllByText('Python 全栈开发（就业班）', { exact: false }).length).toBeGreaterThan(0)
    // 订单号在「我的课程」和「服务记录」里都会出现（退款单关联的是它）
    expect(screen.getAllByText(/ORD20240401005/).length).toBeGreaterThan(0)
    // 待支付那笔也要在——否则学员会以为订单丢了
    expect(screen.getAllByText(/ORD20240512008/).length).toBeGreaterThan(0)
    expect(screen.getByText('待支付')).toBeInTheDocument()
  })

  it('只在读班次给进度，未开课的不编造数字', async () => {
    renderAt('/account', STUDENT)
    await screen.findByRole('heading', { name: /的账户$/ })

    expect(screen.getByText(/出勤 \d+\/\d+/)).toBeInTheDocument()
    expect(screen.getAllByText(/开课后才有学习记录/).length).toBeGreaterThan(0)
  })

  it('服务记录只来自本人：看不到另一个学员的单子', async () => {
    renderAt('/account', STUDENT)
    await screen.findByRole('heading', { name: /的账户$/ })

    // 70008 自己的退款单
    expect(screen.getAllByText(/RF2026/).length).toBeGreaterThan(0)
    // 70009 的退款单不应出现（RF20261208001）
    expect(screen.queryByText(/RF20261208001/)).toBeNull()
  })

  it('学员端没有后台侧栏，给的是自己的顶栏', async () => {
    renderAt('/account', STUDENT)
    await screen.findByRole('heading', { name: /的账户$/ })

    expect(screen.queryByRole('navigation', { name: '主导航' })).toBeNull()
    expect(screen.getByRole('link', { name: '回到对话' })).toBeInTheDocument()
  })

  it('清除本机会话给出明确反馈', async () => {
    const user = userEvent.setup()
    renderAt('/account', STUDENT)
    await screen.findByRole('heading', { name: /的账户$/ })

    await user.click(screen.getByRole('button', { name: '清除' }))
    await waitFor(() => expect(screen.getByText('本机对话记录已清除')).toBeInTheDocument())
  })
})

describe('我的账户（员工）', () => {
  it('员工保留后台侧栏，但侧栏与页面都不再挂权限刻度', async () => {
    renderAt('/account', SERVICE)
    await screen.findByRole('heading', { name: /的账户$/ })

    const nav = await screen.findByRole('navigation', { name: '主导航' })
    // 员工确实还在治理侧（保留侧栏），但「我的权限」已经整页删除
    expect(within(nav).getByRole('link', { name: '我的账户' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /我的权限/ })).toBeNull()
    expect(screen.queryByText(/权限刻度/)).toBeNull()
  })

  it('员工账号不冒充学员：没有报名记录时说明原因', async () => {
    renderAt('/account', SERVICE)
    await screen.findByRole('heading', { name: /的账户$/ })

    expect(screen.getByText(/这是员工账号，没有学员报名记录/)).toBeInTheDocument()
  })
})

describe('入口位置', () => {
  it('学员对话页的入口叫「我的账户」，不是「我的权限」', async () => {
    renderAt('/', STUDENT)
    const link = await screen.findByRole('link', { name: '我的账户' })
    expect(screen.queryByRole('link', { name: '我的权限' })).toBeNull()

    expect(link).toHaveAttribute('href', '/account')
  })

  it('点进去落在账户页，而不是授权面', async () => {
    const user = userEvent.setup()
    renderAt('/', STUDENT)
    await user.click(await screen.findByRole('link', { name: '我的账户' }))

    expect(await screen.findByRole('heading', { name: /的账户$/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '我现在的授权面' })).toBeNull()
  })

  it('员工侧栏只留三个业务落点，没有权限治理入口', async () => {
    renderAt('/account', SERVICE)
    const nav = await screen.findByRole('navigation', { name: '主导航' })

    expect(within(nav).getByRole('link', { name: '我的账户' })).toHaveAttribute('href', '/account')
    expect(within(nav).queryByRole('link', { name: /我的权限|权限点|角色|用户管理|审计/ })).toBeNull()
  })
})
