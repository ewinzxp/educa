/** 错误码与拒绝类型的中文标签。集中放，避免散落在各页面的字符串里 */
export const DENY_LABEL: Record<string, string> = {
  no_role: '无生效角色',
  missing_permission: '缺权限点',
  scope_denied: '超出数据范围',
  invalid_context: '机构上下文无效',
}

export const ERROR_HINT: Record<string, string> = {
  FORBIDDEN_PERMISSION: '角色集合里没有这个权限点',
  NO_ROLE_ASSIGNED: '账号没有任何生效角色',
  SELF_GRANT_FORBIDDEN: '不能给自己授权或改自己角色的权限',
  PLATFORM_ADMIN_REQUIRED: '该操作仅平台超管可执行',
  DATA_SCOPE_DENIED: '资源存在但不在你的数据范围内',
  LAST_ADMIN_PROTECTED: '平台上必须保留至少一名超管',
  ROLE_SCOPE_INVALID: '授予范围超出角色上限或可管理范围',
  GRANT_EXISTS: '同一角色与范围已授予',
  ROLE_CODE_EXISTS: '角色编码已存在',
  USER_CONTACT_EXISTS: '手机号或邮箱已被占用',
  INVALID_PERMISSION_CODE: '存在未知的权限码',
  USER_NOT_FOUND_OR_DISABLED: '用户不存在或已停用',
  INVALID_INSTITUTION_CONTEXT: '机构上下文不属于该用户',
}
