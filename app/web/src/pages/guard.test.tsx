import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import { renderAt } from '@/test/utils'

/**
 * 路由守卫：缺权限不跳转、不弹窗，而是就地渲染 403。
 * 这两种成因必须能区分——「没权限点」和「没角色」是不同的问题。
 */
describe('页面级授权守卫', () => {
  it('学员访问用户管理 → 403 FORBIDDEN_PERMISSION，并指出缺哪个权限点', async () => {
    renderAt('/users', 70008)

    expect(await screen.findByRole('heading', { name: '这一步没有通过授权判定' })).toBeInTheDocument()
    expect(screen.getByText('FORBIDDEN_PERMISSION')).toBeInTheDocument()
    expect(screen.getByText('P047')).toBeInTheDocument()
    expect(screen.getByText('system:user:read')).toBeInTheDocument()
  })

  it('零角色账号 → NO_ROLE_ASSIGNED，而不是笼统的 403', async () => {
    renderAt('/users', 70010)

    expect(await screen.findByRole('heading', { name: '这一步没有通过授权判定' })).toBeInTheDocument()
    expect(screen.getByText('NO_ROLE_ASSIGNED')).toBeInTheDocument()
    expect(screen.getByText('无任何角色')).toBeInTheDocument()
  })

  it('机构管理者能进入用户页并看到列表', async () => {
    renderAt('/users', 70002)
    expect(await screen.findByRole('heading', { name: '用户', level: 1 })).toBeInTheDocument()
    expect(await screen.findByRole('table')).toBeInTheDocument()
  })

  it('客服进入角色管理 → 403，因为角色读权限只给管理与超管', async () => {
    renderAt('/roles', 70004)
    expect(await screen.findByRole('heading', { name: '这一步没有通过授权判定' })).toBeInTheDocument()
    expect(screen.getByText('system:role:read')).toBeInTheDocument()
  })

  it('未选身份访问受保护页面 → 回登录页', async () => {
    renderAt('/users', null)
    expect(await screen.findByText('登录星辰教育')).toBeInTheDocument()
  })
})

describe('导航裁剪', () => {
  /**
   * 之前这里断言的是「低权限身份也能看到并点击，点了看到真实 403」。
   * 那个设计把「演示拦截」凌驾于产品体验之上了：真实用户点不进去的入口挂在
   * 导航里只是噪音。现在学员压根看不到后台导航；越权判定仍由后端与
   * RequirePermission 兜住——直接输入 URL 依然 403，不靠隐藏菜单。
   */
  it('学员进的是客服对话，页面上没有后台导航', async () => {
    renderAt('/', 70008)

    expect(
      await screen.findByText(/我是星辰教育的智能客服/, {}, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/这是你当前的授权面/)).toBeNull()
    expect(screen.queryByRole('navigation', { name: '主导航' })).toBeNull()
  })

  it('超管能看到全部 6 个后台入口', async () => {
    renderAt('/', 70001)

    const nav = await screen.findByRole('navigation', { name: '主导航' })
    for (const label of ['概览', '用户', '角色与权限', '权限点目录', '鉴权审计', '我的账户']) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument()
    }
  })

  it('学员直接输入后台 URL 仍看到 403 —— 菜单藏起来不等于后端放行', async () => {
    renderAt('/permissions', 70008)

    expect(await screen.findByRole('heading', { name: '这一步没有通过授权判定' })).toBeInTheDocument()
    expect(screen.getByText('FORBIDDEN_PERMISSION')).toBeInTheDocument()
  })
})
