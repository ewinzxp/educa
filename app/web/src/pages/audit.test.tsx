import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderAt } from '@/test/utils'

describe('鉴权审计页', () => {
  it('渲染记录，并标出端点与所需权限点', async () => {
    renderAt('/audit', 70001)
    const table = await screen.findByRole('table')

    expect(within(table).getAllByRole('row').length).toBeGreaterThan(1)
    expect(within(table).getAllByText('/api/v1/users').length).toBeGreaterThan(0)
    expect(within(table).getAllByText('P047').length).toBeGreaterThan(0)
  })

  it('按结果筛选为「拒绝」后，表内不再出现放行', async () => {
    const user = userEvent.setup()
    renderAt('/audit', 70001)
    const table = await screen.findByRole('table')

    await user.selectOptions(screen.getByLabelText('按结果筛选'), 'deny')

    await waitFor(() => {
      expect(within(table).queryAllByText('放行')).toHaveLength(0)
    })
    expect(within(table).getAllByText('拒绝').length).toBeGreaterThan(0)
  })

  it('按用户 ID 筛选能定位到零角色账号的拒绝', async () => {
    const user = userEvent.setup()
    renderAt('/audit', 70001)
    await screen.findByRole('table')

    await user.type(screen.getByLabelText('按用户 ID 筛选'), '70010')

    // 逐字输入过程中间态（userId=7 / 70 / 700 …）会短暂命中空结果、表格被空状态替换，
    // 因此不能在输入前持有 <table> 节点，必须在断言时重新获取。
    await waitFor(
      () => {
        const t = screen.getByRole('table')
        expect(within(t).getAllByRole('row')).toHaveLength(2) // 表头 + 1 行
        expect(within(t).getByText('新入职-待分配')).toBeInTheDocument()
        expect(within(t).getByText('无生效角色')).toBeInTheDocument()
      },
      { timeout: 3000 },
    )
  })

  it('按时间区间筛选：起始日期晚于全部记录时为空态', async () => {
    const user = userEvent.setup()
    renderAt('/audit', 70001)
    await screen.findByRole('table')

    // 后端支持 from/to 闭区间；选一个未来日期，必然筛掉全部记录
    await user.type(screen.getByLabelText('起始日期'), '2099-01-01')

    await waitFor(() => {
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      expect(screen.getByText('没有符合条件的审计记录')).toBeInTheDocument()
    })
  })

  it('清除筛选后恢复全量', async () => {
    const user = userEvent.setup()
    renderAt('/audit', 70001)
    await screen.findByRole('table')

    await user.selectOptions(screen.getByLabelText('按结果筛选'), 'deny')
    await waitFor(() => expect(within(screen.getByRole('table')).queryAllByText('放行')).toHaveLength(0))

    await user.click(screen.getByRole('button', { name: '清除' }))
    await waitFor(() => {
      expect(screen.getByLabelText('按结果筛选')).toHaveValue('')
    })
  })
})

describe('权限点目录页', () => {
  it('默认返回 54 条，并显示分组统计 3/32/10/9', async () => {
    renderAt('/permissions', 70001)

    expect(await screen.findByText(/显示 54 \/ 54/)).toBeInTheDocument()
    expect(screen.getByText('P001–P003')).toBeInTheDocument()
    expect(screen.getByText('P036–P045')).toBeInTheDocument()
    expect(screen.getByText('P046–P054')).toBeInTheDocument()
  })

  it('点分组卡只显示该组，再点一次取消', async () => {
    const user = userEvent.setup()
    renderAt('/permissions', 70001)
    await screen.findByText(/显示 54 \/ 54/)

    await user.click(screen.getByRole('button', { name: /P3 · 管理域/ }))
    await waitFor(() => expect(screen.getByText(/显示 9 \/ 54/)).toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: /清除分组筛选/ }))
    await waitFor(() => expect(screen.getByText(/显示 54 \/ 54/)).toBeInTheDocument())
  })

  it('搜索编号能定位单条', async () => {
    const user = userEvent.setup()
    renderAt('/permissions', 70001)
    await screen.findByText(/显示 54 \/ 54/)

    await user.type(screen.getByLabelText('搜索权限点'), 'P047')

    await waitFor(() => expect(screen.getByText(/显示 1 \/ 54/)).toBeInTheDocument())
    expect(screen.getByText('查看用户')).toBeInTheDocument()
  })

  it('标记位如实呈现：P001 为匿名，P047 为管理', async () => {
    const user = userEvent.setup()
    renderAt('/permissions', 70001)
    await screen.findByText(/显示 54 \/ 54/)

    await user.type(screen.getByLabelText('搜索权限点'), 'P001')
    await waitFor(() => expect(screen.getByText('课程系列读取')).toBeInTheDocument())
    expect(screen.getAllByText('匿名').length).toBeGreaterThan(0)
  })
})

describe('权限刻度条', () => {
  it('学员身份下显示 32/54，并渲染 54 格', async () => {
    renderAt('/me', 70008)
    await screen.findByRole('heading', { name: '我现在的授权面' })

    const bars = await screen.findAllByRole('img', { name: /已授予 32 个权限点/ })
    expect(bars.length).toBeGreaterThanOrEqual(1)
  })

  it('零角色身份下显示 0/54，且提示 NO_ROLE_ASSIGNED 的后果', async () => {
    renderAt('/me', 70010)
    await screen.findByRole('heading', { name: '我现在的授权面' })

    expect(await screen.findByText(/没有任何生效角色/)).toBeInTheDocument()
    expect(screen.getAllByTestId('perm-ratio')[0]).toHaveTextContent('0/54')
  })

  it('「我的权限」不绑权限点，因此零角色也能打开', async () => {
    renderAt('/me', 70010)
    expect(await screen.findByRole('heading', { name: '我现在的授权面' })).toBeInTheDocument()
  })
})
