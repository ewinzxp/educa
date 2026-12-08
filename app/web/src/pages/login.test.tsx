import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderAt } from '@/test/utils'

describe('登录（选身份）', () => {
  it('列出 10 个种子身份，并显示各自权限点数', async () => {
    renderAt('/login')

    expect(await screen.findByText('以哪个身份进入')).toBeInTheDocument()
    const items = screen.getAllByRole('button', { name: /#70/ })
    expect(items).toHaveLength(10)
    expect(screen.getByText('54 点')).toBeInTheDocument()
    // 70008 与 70009 都是 student，各 32 点
    expect(screen.getAllByText('32 点')).toHaveLength(2)
  })

  it('选客服进入后，概览写着他的名字并显示 41 个权限点', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    await user.click(await screen.findByRole('button', { name: /星辰-客服/ }))

    expect(
      await screen.findByRole('heading', { name: /星辰-客服，这是你当前的授权面/ }),
    ).toBeInTheDocument()
    expect(screen.getAllByTestId('perm-ratio')[0]).toHaveTextContent('41/54')
  })

  it('自定义 ID 非数字时给出可读的错误，不发请求', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    await user.type(await screen.findByLabelText('或用任意用户 ID 登录'), 'abc')
    await user.click(screen.getByRole('button', { name: '进入' }))

    expect(await screen.findByText(/用户 ID 必须是数字/)).toBeInTheDocument()
  })

  it('用停用账号的自定义 ID 进入 → 身份被清空并回到登录页', async () => {
    const user = userEvent.setup()
    renderAt('/login')

    await user.type(await screen.findByLabelText('或用任意用户 ID 登录'), '70103')
    await user.click(screen.getByRole('button', { name: '进入' }))

    // AuthProvider 收到 404 后清身份，受保护页面把用户送回登录页
    await waitFor(() => {
      expect(screen.getByText('以哪个身份进入')).toBeInTheDocument()
    })
  })
})

describe('身份切换', () => {
  it('从学员切到机构管理者后，导航解锁并且能进用户页', async () => {
    const user = userEvent.setup()
    renderAt('/login', 70008)
    await user.click(await screen.findByRole('button', { name: /星辰-机构管理者/ }))

    await screen.findByRole('heading', { name: /星辰-机构管理者，这是你当前的授权面/ })

    const nav = screen.getByRole('navigation', { name: '主导航' })
    await user.click(within(nav).getByRole('link', { name: /用户/ }))

    expect(await screen.findByRole('heading', { name: '用户', level: 1 })).toBeInTheDocument()
  })
})
