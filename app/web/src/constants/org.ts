/** 组织架构：与 sql/edu.sql 的 org_institution / org_campus 对齐的只读镜像 */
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
    institutionId: 1001,
    name: '星辰教育',
    campuses: [
      { campusId: 2001, name: '望京校区' },
      { campusId: 2002, name: '中关村校区' },
    ],
  },
  {
    institutionId: 1002,
    name: '辰光教育',
    campuses: [{ campusId: 2003, name: '海淀校区' }],
  },
]

export function institutionOf(id: number | null): InstitutionNode | undefined {
  if (!id) return undefined
  return ORG_TREE.find((i) => i.institutionId === id)
}

export function campusOf(id: number | null): CampusNode | undefined {
  if (!id) return undefined
  for (const inst of ORG_TREE) {
    const c = inst.campuses.find((x) => x.campusId === id)
    if (c) return c
  }
  return undefined
}
