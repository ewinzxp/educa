import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderAt } from '@/test/utils'

/**
 * 登录页：先选身份，再填账号密码。
 *
 * 这里刻意不测「点一下账号就进去了」——那不是本页的行为。要测的是三件事：
 * 门户与账号必须对得上、密码要过、登录后按身份落到不同界面。
 */
describe('登录：选身份 + 填账号', () => {
  it('只开需求文档里的三类角色，外加系统管理入口', async () => {
    renderAt('/login')

    expect(await screen.findByText('登录星辰教育')).toBeInTheDocument()

    const group = screen.getByRole('radiogroup', { name: '选择登录身份' })
    expect(within(group).getAllByRole('radio')).toHaveLength(4)
    // 卡片的可及名称以身份名开头（学员 / 客服 / 运营 / 系统管理），后面跟需求小节号与落地页
    for (const label of ['学员', '客服', '运营', '系统管理']) {
      expect(within(group).getByRole('radio', { name: new RegExp(`^${label}`) })).toBeInTheDocument()
    }

    // 文档没写的岗位不进登录页：点进去没有可做的事
    for (const gone of ['课程顾问', '教务', '讲师', '待分配']) {
      expect(screen.queryByText(new RegExp(gone))).toBeNull()
    }
  })

  it('身份卡上标出需求小节号，系统管理如实标为无对应条目', async () => {
    renderAt('/login')

    const group = await screen.findByRole('radiogroup', { name: '选择登录身份' })
    const student = within(group).getByRole('radio', { name: /学员/ })
    expect(within(student).getByText('2.1')).toBeInTheDocument()
    expect(within(student).getByText('智能客服对话')).toBeInTheDocument()
    expect(within(group).getByText('2.2')).toBeInTheDocument()
    expect(within(group).getByText('2.3')).toBeInTheDocument()
    expect(within(group).getByText('—')).toBeInTheDocument()
  })

  it('选学员并登录 → 落到客服对话，而不是权限后台', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    const group = await screen.findByRole('radiogroup', { name: '选择登录身份' })
    await user.click(within(group).getByRole('radio', { name: /学员/ }))

    // 选身份会带上该身份的演示账号，账号与密码都可见可改
    expect(screen.getByLabelText('学号')).toHaveValue('70008')
    expect(screen.getByLabelText('密码')).toHaveValue('123456')

    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(await screen.findByText(/我是星辰教育的智能客服/)).toBeInTheDocument()
    expect(screen.queryByText(/权限刻度/)).toBeNull()
  })

  it('选运营并登录 → 落到运营控制台，不是权限后台', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    const group = await screen.findByRole('radiogroup', { name: '选择登录身份' })
    await user.click(within(group).getByRole('radio', { name: /运营/ }))
    expect(screen.getByLabelText('工号')).toHaveValue('70003')

    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(await screen.findByText('运营控制台')).toBeInTheDocument()
  })

  it('身份与账号对不上 → 指出该切到哪个身份，不放进系统', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    await screen.findByRole('radiogroup', { name: '选择登录身份' })
    const account = screen.getByLabelText('学号')
    await user.clear(account)
    await user.type(account, '70003')
    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('是「运营」的账号')
    // 仍然停在登录页
    expect(screen.getByText('登录星辰教育')).toBeInTheDocument()
  })

  it('密码不对 → 拒绝登录', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    const pwd = await screen.findByLabelText('密码')
    await user.clear(pwd)
    await user.type(pwd, '000000')
    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('密码不正确')
    expect(screen.queryByText(/我是星辰教育的智能客服/)).toBeNull()
  })

  it('账号不在演示名单里 → 直接拒绝，不发请求', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    const account = await screen.findByLabelText('学号')
    await user.clear(account)
    await user.type(account, '70103')
    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('不在演示名单里')
  })

  it('切换演示账号后，输入框下方的说明跟着换', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    await user.click(await screen.findByRole('button', { name: /70009 辰光-学员/ }))

    expect(screen.getByLabelText('学号')).toHaveValue('70009')
    expect(screen.getByText(/同一角色的另一个学员/)).toBeInTheDocument()
  })
})

describe('身份切换', () => {
  it('已登录时进来显示当前身份，重新登录后换成新身份', async () => {
    const user = userEvent.setup()
    renderAt('/login', 70008)

    expect(await screen.findByText('当前身份')).toBeInTheDocument()
    // 昵称在「当前身份」与演示账号按钮里各出现一次，这里只确认它确实显示出来了
    expect(screen.getAllByText(/学员-陈同学/).length).toBeGreaterThan(0)

    const group = screen.getByRole('radiogroup', { name: '选择登录身份' })
    await user.click(within(group).getByRole('radio', { name: /^系统管理/ }))
    // 系统管理下有两个账号，默认第一个是超管；这里改成机构管理者
    await user.click(screen.getByRole('button', { name: /70002 星辰-机构管理者/ }))
    await user.click(screen.getByRole('button', { name: '登录' }))

    expect(
      await screen.findByRole('heading', { name: '治理概览' }),
    ).toBeInTheDocument()

    const nav = screen.getByRole('navigation', { name: '主导航' })
    await user.click(within(nav).getByRole('link', { name: /用户/ }))
    expect(await screen.findByRole('heading', { name: '用户', level: 1 })).toBeInTheDocument()
  })

  it('带着失效身份进登录页 → 身份被清掉，表单照常可用', async () => {
    renderAt('/login', 70103)

    // AuthProvider 拿到 404 后清身份；页面留在登录页，不弹错误页
    expect(await screen.findByText('登录星辰教育')).toBeInTheDocument()
    expect(screen.queryByText('当前身份')).toBeNull()
  })
})
