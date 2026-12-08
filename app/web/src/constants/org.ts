/**
 * 组织架构：与 `docs/design/db/init_data.sql` 的 org_institution / org_campus 对齐的只读镜像。
 *
 * 为什么是硬编码而不是接口：后端没有「机构/校区字典」端点（PRD 附录 A 未定义），
 * 而新建用户与授予范围都要选节点。这里如实镜像演示数据；**id 必须与库里一致**，
 * 否则 `_assert_target_org_in_scope` 会以 ROLE_SCOPE_INVALID 拒绝。
 * 若后续加了字典端点，把这份常量换成 useAsync 拉取即可，调用方形状不变。
 */
export interface CampusNode {
  campusId: number
  name: string
}

export interface InstitutionNode {
  institutionId: number
  name: string
  campuses: CampusNode[]
}

export const ORG_TREE: readonly InstitutionNode[] = [
  {
    institutionId: 1,
    name: '星辰教育',
    campuses: [
      { campusId: 1, name: '望京校区' },
      { campusId: 2, name: '中关村校区' },
    ],
  },
  {
    institutionId: 2,
    name: '辰光教育',
    campuses: [{ campusId: 3, name: '海淀校区' }],
  },
]

export function institutionOf(id: number | null | undefined): InstitutionNode | undefined {
  if (!id) return undefined
  return ORG_TREE.find((i) => i.institutionId === id)
}

export function campusOf(id: number | null | undefined): CampusNode | undefined {
  if (!id) return undefined
  for (const inst of ORG_TREE) {
    const c = inst.campuses.find((x) => x.campusId === id)
    if (c) return c
  }
  return undefined
}

/** 授予记录里的节点名：`self`/`all` 无节点，返回 null 由页面显示「—」 */
export function scopeNodeName(scopeType: string, scopeId: number): string | null {
  if (scopeType === 'campus') return campusOf(scopeId)?.name ?? null
  if (scopeType === 'institution') return institutionOf(scopeId)?.name ?? null
  return null
}
