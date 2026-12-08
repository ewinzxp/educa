import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderAt } from '@/test/utils'

/**
 * mock 种子镜像真实账号：70001 平台超管 / 70002 机构管理者 / 70004 客服 …
 * 701xx 是 mock 独有的边界对照组（跨机构、停用），真实库里没有。
 */
const MANAGER = 70002
const ADMIN = 70001

describe('用户列表的数据范围', () => {
  it('机构管理者只看得到本机构，跨机构用户不出现', async () => {
    renderAt('/users', MANAGER)
    const table = await screen.findByRole('table')
    expect(within(table).getByText('星辰-客服')).toBeInTheDocument()
    expect(within(table).queryByText('顾南（对照）')).toBeNull()
  })

  it('平台超管能看到另一家机构的用户', async () => {
    renderAt('/users', ADMIN)
    const table = await screen.findByRole('table')
    expect(await within(table).findByText('顾南（对照）')).toBeInTheDocument()
  })

  it('分页回显总数与页大小', async () => {
    renderAt('/users', MANAGER)
    await screen.findByRole('table')
    // 机构管理者：机构 1 的 8 个账号 + 停用对照账号
    expect(screen.getByText(/共 9 条/)).toBeInTheDocument()
  })
})

describe('筛选', () => {
  it('按关键词过滤到单条', async () => {
    const user = userEvent.setup()
    renderAt('/users', MANAGER)
    const table = await screen.findByRole('table')

    await user.type(screen.getByLabelText('搜索用户'), '星辰-客服')

    await waitFor(
      () => {
        const bodyRows = within(table).getAllByRole('row').slice(1)
        expect(bodyRows).toHaveLength(1)
      },
      { timeout: 3000 },
    )
    expect(within(table).getByText('星辰-客服')).toBeInTheDocument()
  })

  it('按状态筛选停用账号', async () => {
    const user = userEvent.setup()
    renderAt('/users', MANAGER)
    const table = await screen.findByRole('table')

    await user.selectOptions(screen.getByLabelText('按状态筛选'), 'disabled')

    await waitFor(
      () => {
        expect(within(table).getByText('孟迟（对照）')).toBeInTheDocument()
        expect(within(table).queryByText('星辰-客服')).toBeNull()
      },
      { timeout: 3000 },
    )
  })

  it('按角色筛选客服', async () => {
    const user = userEvent.setup()
    renderAt('/users', MANAGER)
    const table = await screen.findByRole('table')

    await user.selectOptions(screen.getByLabelText('按角色筛选'), 'service')

    await waitFor(
      () => {
        expect(within(table).getByText('星辰-客服')).toBeInTheDocument()
        expect(within(table).queryByText('星辰-教务')).toBeNull()
      },
      { timeout: 3000 },
    )
  })
})

describe('新建用户', () => {
  it('填昵称与手机号后创建成功，并提示初始角色', async () => {
    const user = userEvent.setup()
    renderAt('/users', MANAGER)
    await screen.findByRole('table')

    await user.click(screen.getByRole('button', { name: '新建用户' }))
    const dialog = await screen.findByRole('dialog')

    await user.type(within(dialog).getByLabelText('昵称'), '测试新用户')
    await user.type(within(dialog).getByLabelText('手机号'), '13900000001')
    await user.click(within(dialog).getByRole('button', { name: '创建' }))

    expect(await screen.findByText(/已创建 测试新用户/)).toBeInTheDocument()
    expect(await screen.findByText('测试新用户')).toBeInTheDocument()
  })

  it('手机号重复时把服务端错误码显示在弹窗内，不静默失败', async () => {
    const user = userEvent.setup()
    renderAt('/users', MANAGER)
    await screen.findByRole('table')

    await user.click(screen.getByRole('button', { name: '新建用户' }))
    const dialog = await screen.findByRole('dialog')

    await user.type(within(dialog).getByLabelText('昵称'), '重复号')
    await user.type(within(dialog).getByLabelText('手机号'), '13800000001')
    await user.click(within(dialog).getByRole('button', { name: '创建' }))

    expect(await within(dialog).findByText('USER_CONTACT_EXISTS')).toBeInTheDocument()
    expect(within(dialog).getByText('手机号已被占用')).toBeInTheDocument()
  })

  it('只填邮箱也可以创建', async () => {
    const user = userEvent.setup()
    renderAt('/users', MANAGER)
    await screen.findByRole('table')

    await user.click(screen.getByRole('button', { name: '新建用户' }))
    const dialog = await screen.findByRole('dialog')

    await user.type(within(dialog).getByLabelText('昵称'), '邮箱用户')
    await user.type(within(dialog).getByLabelText('邮箱'), 'only@edu.example')
    await user.click(within(dialog).getByRole('button', { name: '创建' }))

    expect(await screen.findByText(/已创建 邮箱用户/)).toBeInTheDocument()
  })
})

describe('用户详情与角色授予', () => {
  it('展示生效授予与历史授予两段', async () => {
    renderAt('/users/70004', MANAGER)

    expect(await screen.findByRole('heading', { name: '星辰-客服' })).toBeInTheDocument()
    expect(screen.getByText('生效中的授予')).toBeInTheDocument()
    expect(screen.getByText('历史授予')).toBeInTheDocument()
    // 70004 有一条被撤销的运营角色（真实种子数据里也有）
    expect(screen.getByText('岗位调整，转为客服')).toBeInTheDocument()
  })

  it('查看自己的账号时禁止自我授予', async () => {
    renderAt(`/users/${MANAGER}`, MANAGER)

    const btn = await screen.findByRole('button', { name: '授予角色' })
    expect(btn).toBeDisabled()
    expect(screen.getByText(/SELF_GRANT_FORBIDDEN/)).toBeInTheDocument()
  })

  it('授予角色时范围选项受角色上限约束', async () => {
    const user = userEvent.setup()
    renderAt('/users/70101', MANAGER)

    await user.click(await screen.findByRole('button', { name: '授予角色' }))
    const dialog = await screen.findByRole('dialog')

    await user.selectOptions(within(dialog).getByLabelText('角色'), 'student')
    const scopeSelect = within(dialog).getByLabelText('生效范围') as HTMLSelectElement
    // student 的 max_scope_type = self，因此只有一项可选
    expect(scopeSelect.options).toHaveLength(1)
    expect(scopeSelect.options[0].textContent).toBe('本人')
  })

  it('跨范围用户详情 → 404 提示，文案点明「存在但不在范围」', async () => {
    renderAt('/users/70102', MANAGER)

    expect(await screen.findByText('DATA_SCOPE_DENIED')).toBeInTheDocument()
    expect(screen.getByText(/不在你的数据范围内/)).toBeInTheDocument()
  })
})
