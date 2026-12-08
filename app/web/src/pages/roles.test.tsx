import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderAt } from '@/test/utils'

describe('角色详情：权限矩阵', () => {
  it('展示角色的 54 点刻度、默认范围与上限', async () => {
    renderAt('/roles/1', 70001)

    expect(await screen.findByRole('heading', { name: '学员', level: 1 })).toBeInTheDocument()
    expect(screen.getByText(/32\/54 权限点/)).toBeInTheDocument()
    expect(screen.getByText('默认 本人')).toBeInTheDocument()
    expect(screen.getByText('上限 本人')).toBeInTheDocument()
  })

  it('勾选未持有的权限点后出现差集提示，保存后生效', async () => {
    const user = userEvent.setup()
    renderAt('/roles/1', 70001)
    await screen.findByRole('heading', { name: '学员', level: 1 })

    const p001 = screen.getByRole('button', { name: /课程系列读取/ })
    expect(p001).toHaveAttribute('aria-pressed', 'false')

    await user.click(p001)
    expect(screen.getByRole('button', { name: /保存（\+1 \/ −0）/ })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: /保存（\+1 \/ −0）/ }))

    expect(await screen.findByText(/已保存：新增 1，移除 0，共 33/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText(/33\/54 权限点/)).toBeInTheDocument())
  })

  it('取消勾选已持有的权限点，保存后移除', async () => {
    const user = userEvent.setup()
    renderAt('/roles/1', 70001)
    await screen.findByRole('heading', { name: '学员', level: 1 })

    await user.click(screen.getByRole('button', { name: /个人资料/ }))
    await user.click(screen.getByRole('button', { name: /保存（\+0 \/ −1）/ }))

    expect(await screen.findByText(/已保存：新增 0，移除 1，共 31/)).toBeInTheDocument()
  })

  it('分组全选会一次勾上该组全部权限点', async () => {
    const user = userEvent.setup()
    renderAt('/roles/1', 70001)
    await screen.findByRole('heading', { name: '学员', level: 1 })

    // P0 组共 3 个，学员一个都没有
    const p0Group = screen.getByText('公共域').closest('div')?.parentElement as HTMLElement
    await user.click(within(p0Group).getByRole('button', { name: '全选' }))

    expect(screen.getByRole('button', { name: /保存（\+3 \/ −0）/ })).toBeInTheDocument()
  })

  it('平台超管的矩阵只读，并说明原因', async () => {
    renderAt('/roles/8', 70001)
    await screen.findByRole('heading', { name: '平台超管', level: 1 })

    expect(screen.getByText(/平台超管的权限集不可通过接口改写/)).toBeInTheDocument()
    const save = screen.getByRole('button', { name: '保存' })
    expect(save).toBeDisabled()
  })

  it('自己所属的角色只读，避免变相自我提权', async () => {
    renderAt('/roles/7', 70002)
    await screen.findByRole('heading', { name: '机构管理者', level: 1 })

    expect(screen.getByText(/变相自我提权/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()
  })

  it('全局对照表包含 8 个角色 × 54 列', async () => {
    renderAt('/roles/1', 70001)
    await screen.findByRole('heading', { name: '学员', level: 1 })

    const matrix = document.querySelector('table.mx') as HTMLTableElement
    expect(matrix).toBeTruthy()
    const bodyRows = matrix.querySelectorAll('tbody tr')
    expect(bodyRows).toHaveLength(8)
    expect(bodyRows[0].querySelectorAll('td')).toHaveLength(54)
  })

  it('编辑角色可改名，保存后标题变化', async () => {
    const user = userEvent.setup()
    renderAt('/roles/1', 70001)
    await screen.findByRole('heading', { name: '学员', level: 1 })

    await user.click(screen.getByRole('button', { name: '编辑角色' }))
    const dialog = await screen.findByRole('dialog')
    const nameInput = within(dialog).getByLabelText('角色名称')
    await user.clear(nameInput)
    await user.type(nameInput, '学员（改名）')
    await user.click(within(dialog).getByRole('button', { name: '保存' }))

    expect(await screen.findByRole('heading', { name: '学员（改名）', level: 1 })).toBeInTheDocument()
  })
})

describe('角色列表与新建', () => {
  it('列出 8 个内置角色，并显示权限点数与授权人数', async () => {
    renderAt('/roles', 70001)
    const table = await screen.findByRole('table')

    expect(within(table).getAllByRole('row')).toHaveLength(9) // 表头 + 8 个内置角色
    expect(within(table).getAllByText('内置')).toHaveLength(8)
    expect(within(table).getByText('platform_admin')).toBeInTheDocument()
    // 权限点数与授权人数是两列：学员 32 点，3 人持有 —— 70008 / 70009，
    // 外加 mock 独有的停用对照账号 70103（真实库里只有前两人）
    const studentRow = within(table).getByText('student').closest('tr') as HTMLElement
    expect(within(studentRow).getByText('32')).toBeInTheDocument()
    expect(within(studentRow).getByText('3')).toBeInTheDocument()
  })

  it('新建角色：最宽可授予范围只列出不低于默认范围的档位', async () => {
    const user = userEvent.setup()
    renderAt('/roles', 70001)
    await screen.findByRole('table')

    await user.click(screen.getByRole('button', { name: '新建角色' }))
    const dialog = await screen.findByRole('dialog')

    const maxSelect = within(dialog).getByLabelText('最宽可授予范围')
    // 默认范围是「本人」时，四档都不低于它，全部可选
    expect(within(maxSelect).getAllByRole('option')).toHaveLength(4)

    // 默认范围抬到「全部」后，上限只剩「全部」——约束是上限 ≥ 默认范围
    await user.selectOptions(within(dialog).getByLabelText('默认数据范围'), 'all')
    await waitFor(() =>
      expect(within(maxSelect).getAllByRole('option')).toHaveLength(1),
    )
  })

  it('新建角色编码重复 → 409 ROLE_CODE_EXISTS 留在弹窗内，不静默失败', async () => {
    const user = userEvent.setup()
    renderAt('/roles', 70001)
    await screen.findByRole('table')

    await user.click(screen.getByRole('button', { name: '新建角色' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('角色编码'), 'student')
    await user.type(within(dialog).getByLabelText('角色名称'), '重复编码')
    await user.click(within(dialog).getByRole('button', { name: '创建' }))

    expect(await within(dialog).findByText('ROLE_CODE_EXISTS')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('新建角色成功：提示权限集为空，并出现在列表里', async () => {
    const user = userEvent.setup()
    renderAt('/roles', 70001)
    await screen.findByRole('table')

    await user.click(screen.getByRole('button', { name: '新建角色' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('角色编码'), 'campus_auditor')
    await user.type(within(dialog).getByLabelText('角色名称'), '校区审核员')
    await user.click(within(dialog).getByRole('button', { name: '创建' }))

    expect(await screen.findByText(/已创建角色 校区审核员，权限集为空/)).toBeInTheDocument()
    expect(await screen.findByText('campus_auditor')).toBeInTheDocument()
    // 关闭走的是 AnimatePresence 的退场动画，节点消失要等一帧
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})
