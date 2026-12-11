/**
 * 运营控制台入口判据（需求 2.3）：只认运营身份。
 *
 * 学员与客服进运营台会看到明确的身份说明，不是空面板；删除记录见
 * docs/design/scope-boundary.md §2。
 */
export function canMaintainKb(roles: readonly string[]): boolean {
  return roles.includes('operations')
}
