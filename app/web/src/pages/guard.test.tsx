import { describe, expect, it } from 'vitest'
import { screen, within } from '@testing-library/react'
import { renderAt } from '@/test/utils'

/**
 * 路由守卫：缺权限不跳转、不弹窗，而是就地渲染 403。
 * 这两种成因必须能区分——「没权限点」和「没角色」是不同的问题。
 */
describe('页面级授权守卫', () => {
  it('学员访问用户管理 → 403 FORBIDDEN_PERMISSION，并指出缺哪个权限点', async () => {
    renderAt('/users', 70001)

    expect(await screen.findByRole('heading', { name: '这一步没有通过授权判定' })).toBeInTheDocument()
    expect(screen.getByText('FORBIDDEN_PERMISSION')).toBeInTheDocument()
    expect(screen.getByText('P047')).toBeInTheDocument()
    expect(screen.getByText('system:user:read')).toBeInTheDocument()
  })

  it('零角色账号 → NO_ROLE_ASSIGNED，而不是笼统的 403', async () => {
    renderAt('/users', 70015)

    expect(await screen.findByRole('heading', { name: '这一步没有通过授权判定' })).toBeInTheDocument()
    expect(screen.getByText('NO_ROLE_ASSIGNED')).toBeInTheDocument()
    expect(screen.getByText('无任何角色')).toBeInTheDocument()
  })

  it('机构管理者能进入用户页并看到列表', async () => {
    renderAt('/users', 70003)
    expect(await screen.findByRole('heading', { name: '用户', level: 1 })).toBeInTheDocument()
    expect(await screen.findByRole('table')).toBeInTheDocument()
  })

  it('客服进入角色管理 → 403，因为角色读权限只给管理与超管', async () => {
    renderAt('/roles', 70002)
    expect(await screen.findByRole('heading', { name: '这一步没有通过授权判定' })).toBeInTheDocument()
    expect(screen.getByText('system:role:read')).toBeInTheDocument()
  })

  it('未选身份访问受保护页面 → 回登录页', async () => {
    renderAt('/users', null)
    expect(await screen.findByText('以哪个身份进入')).toBeInTheDocument()
  })
})

describe('导航加锁', () => {
  it('低权限身份的导航项仍然可点（点了看到真实 403，而不是被藏起来）', async () => {
    renderAt('/', 70001)
    const nav = await screen.findByRole('navigation', { name: '主导航' })
    const users = within(nav).getByRole('link', { name: /用户/ })
    expect(users).toBeInTheDocument()
    expect(users.getAttribute('href')).toBe('/users')
  })
})
