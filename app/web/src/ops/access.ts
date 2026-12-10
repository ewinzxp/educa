/**
 * 运营控制台的入口判据。
 *
 * **这里有一个必须记住的缺口**：RBAC 的 54 个权限点里没有知识库域——
 * P004–P035 是自助域、P036–P045 是客服作业域、P046–P054 是管理域，
 * 没有任何一项能表达「可以改 FAQ / 知识库 / 流程话术」。
 *
 * 需求 2.3 明确要求运营维护这些东西，但权限模型表达不了。所以这里暂时
 * 按**角色编码**判定，而不是权限点。这是个权宜之计，不是设计上的选择：
 * 一旦后端补上 `kb:faq:write` / `kb:article:write` / `kb:flow:write` 这类权限点，
 * 只需要把 `canMaintainKb` 改成 `hasAny(['P055', 'P056', 'P057'])`，调用方不用动。
 *
 * 缺口编号 G-12，记录在 `docs/design/operations-console.md`。
 */
const KB_ROLES = ['operations', 'management', 'platform_admin']

export function canMaintainKb(roleCodes: readonly string[]): boolean {
  return roleCodes.some((code) => KB_ROLES.includes(code))
}

/** 当前身份是否持有打款权限（P043）——运营有，客服没有，用于解释职责分离 */
export const PAYOUT_PERMISSION = 'P043' as const
