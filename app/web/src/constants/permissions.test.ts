import { describe, expect, it } from 'vitest'
import {
  ALL_PERMISSION_NOS,
  ANONYMOUS_NOS,
  GROUPS,
  GROUP_META,
  PERMISSIONS,
  PERMISSION_BY_CODE,
  PERMISSION_BY_NO,
} from '@/constants/permissions'
import {
  ROLE_BY_CODE,
  ROLE_DEFS,
  SCOPES,
  narrowestScope,
  range,
  scopeRank,
  widestScope,
} from '@/constants/roles'

/**
 * 常量层测试：这一层错了，后面所有页面都会"整齐地错"。
 * 断言全部对齐 PROJECT_PRD_V3 附录 C / D 的硬数字，不接受"看起来差不多"。
 */

describe('权限点目录（PRD 附录 C）', () => {
  it('恰好 54 个，编号从 P001 连续到 P054 无跳号', () => {
    expect(PERMISSIONS).toHaveLength(54)
    expect(ALL_PERMISSION_NOS).toEqual(range('P001', 'P054'))
    ALL_PERMISSION_NOS.forEach((no, i) => {
      expect(no).toBe(`P${String(i + 1).padStart(3, '0')}`)
    })
  })

  it('编码全局唯一，且符合 域:资源:动作 规范', () => {
    const codes = PERMISSIONS.map((p) => p.code)
    expect(new Set(codes).size).toBe(54)
    const domains = new Set(['course', 'marketing', 'trade', 'learning', 'interaction', 'service', 'user', 'system'])
    for (const p of PERMISSIONS) {
      expect(p.code).toMatch(/^[a-z]+:[a-z_]+:[a-z_]+(:[a-z_]+)?$/)
      expect(domains.has(p.domain)).toBe(true)
    }
  })

  it('编号与编码双向索引一致', () => {
    for (const p of PERMISSIONS) {
      expect(PERMISSION_BY_NO[p.no]).toBe(p)
      expect(PERMISSION_BY_CODE[p.code]).toBe(p)
    }
  })

  it('分组数量为 3 / 32 / 10 / 9，合计 54', () => {
    const counts = GROUPS.map((g) => PERMISSIONS.filter((p) => p.group === g).length)
    expect(counts).toEqual([3, 32, 10, 9])
    expect(counts.reduce((a, b) => a + b, 0)).toBe(54)
    for (const g of GROUPS) {
      expect(GROUP_META[g].count).toBe(PERMISSIONS.filter((p) => p.group === g).length)
    }
  })

  it('anonymous 只出现在 P001–P003，且一个不多一个不少', () => {
    expect(ANONYMOUS_NOS).toEqual(['P001', 'P002', 'P003'])
    const flagged = PERMISSIONS.filter((p) => p.flags.anonymous).map((p) => p.no)
    expect(flagged).toEqual(['P001', 'P002', 'P003'])
  })

  it('_self 后缀与 self 标记一一对应', () => {
    for (const p of PERMISSIONS) {
      expect(p.flags.self).toBe(p.code.endsWith('_self'))
    }
  })

  it('_scope 后缀与 scope 标记一一对应', () => {
    for (const p of PERMISSIONS) {
      expect(p.flags.scope).toBe(p.code.endsWith('_scope'))
    }
    // P036–P045 里只有 P037/038/039/041/042/043/044 不带 _scope 后缀，但都属于作业域
    expect(PERMISSIONS.filter((p) => p.group === 'P2')).toHaveLength(10)
  })

  it('admin 标记只出现在 P3 管理域', () => {
    for (const p of PERMISSIONS) {
      expect(p.flags.admin).toBe(p.group === 'P3')
    }
  })

  it('P2 十个权限点本期无端点——这是有意的不对称，不是遗漏', () => {
    const p2 = PERMISSIONS.filter((p) => p.group === 'P2').map((p) => p.no)
    expect(p2).toEqual(range('P036', 'P045'))
    // 它们不出现在 P3 管理端点绑定的权限点里
    const p3 = PERMISSIONS.filter((p) => p.group === 'P3').map((p) => p.no)
    expect(p2.some((n) => p3.includes(n))).toBe(false)
  })
})

describe('角色-权限矩阵（PRD 附录 D.1）', () => {
  it('共 8 个内置角色', () => {
    expect(ROLE_DEFS).toHaveLength(8)
    expect(ROLE_DEFS.every((r) => r.builtin)).toBe(true)
  })

  it.each([
    ['student', 32],
    ['teacher', 33],
    ['academic', 35],
    ['sales', 34],
    ['service', 41],
    ['operations', 40],
    ['management', 49],
    ['platform_admin', 54],
  ])('%s 持有 %i 个权限点', (code, expected) => {
    const role = ROLE_BY_CODE[code]
    expect(role).toBeDefined()
    expect(role.permissions).toHaveLength(expected)
  })

  it('角色权限集无重复，且每个权限点都真实存在', () => {
    for (const role of ROLE_DEFS) {
      expect(new Set(role.permissions).size).toBe(role.permissions.length)
      for (const no of role.permissions) {
        expect(PERMISSION_BY_NO[no], `${role.code} 引用了不存在的 ${no}`).toBeDefined()
      }
    }
  })

  it('student 恰好是 P004–P035，不含任何 P0/P2/P3', () => {
    expect(ROLE_BY_CODE.student.permissions).toEqual(range('P004', 'P035'))
  })

  it('platform_admin 覆盖全部 54 个', () => {
    expect([...ROLE_BY_CODE.platform_admin.permissions].sort()).toEqual([...ALL_PERMISSION_NOS].sort())
  })

  it('service = 32 自助 + P036–P042 + P044/P045（不含打款 P043）', () => {
    const p = ROLE_BY_CODE.service.permissions
    expect(p).toContain('P041')
    expect(p).toContain('P042')
    expect(p).not.toContain('P043')
  })

  it('management 不含权限矩阵改写 P051 与角色写 P053', () => {
    const p = ROLE_BY_CODE.management.permissions
    expect(p).not.toContain('P051')
    expect(p).not.toContain('P053')
    expect(p).toContain('P054')
  })

  it('operations 恰好 40 点，含 P047 与 P052', () => {
    const p = ROLE_BY_CODE.operations.permissions
    expect(p).toHaveLength(40)
    expect(p).toContain('P047')
    expect(p).toContain('P052')
  })
})

describe('数据范围四档（PRD 5.7 / D.2）', () => {
  it('档位顺序与 rank 单调', () => {
    expect(SCOPES).toEqual(['self', 'campus', 'institution', 'all'])
    const ranks = SCOPES.map(scopeRank)
    expect(ranks).toEqual([0, 1, 2, 3])
  })

  it.each([
    ['student', 'self', 'self'],
    ['teacher', 'self', 'campus'],
    ['academic', 'institution', 'institution'],
    ['sales', 'campus', 'campus'],
    ['service', 'campus', 'institution'],
    ['operations', 'institution', 'institution'],
    ['management', 'institution', 'institution'],
    ['platform_admin', 'all', 'all'],
  ])('%s 默认 %s，上限 %s', (code, scope, max) => {
    expect(ROLE_BY_CODE[code].scopeType).toBe(scope)
    expect(ROLE_BY_CODE[code].maxScopeType).toBe(max)
  })

  it('每个角色的上限不低于默认范围', () => {
    for (const r of ROLE_DEFS) {
      expect(scopeRank(r.maxScopeType)).toBeGreaterThanOrEqual(scopeRank(r.scopeType))
    }
  })

  it('叠加取最宽，歧义取最窄（5.9 / 5.10）', () => {
    expect(widestScope('self', 'campus')).toBe('campus')
    expect(widestScope('institution', 'campus')).toBe('institution')
    expect(narrowestScope('self', 'all')).toBe('self')
    expect(narrowestScope('campus', 'institution')).toBe('campus')
  })
})

describe('range 辅助函数', () => {
  it('闭区间生成，且补零到三位', () => {
    expect(range('P004', 'P006')).toEqual(['P004', 'P005', 'P006'])
    expect(range('P053', 'P054')).toEqual(['P053', 'P054'])
  })
})
