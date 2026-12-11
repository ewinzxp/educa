# 管理接口 实施计划

> **⚠️ 已废止（2026-12-10）**：用户 / 角色 / 权限点 / 审计四个管理端点属于 RBAC 治理后台，需求文档没有此功能，前端页面与后端 `src/` 已整体删除。本文仅作历史归档。

> **文档状态**：基线 v1.0 · 2026-12-07 审核通过（AI 自审 + 负责人复核）。可作为实施依据；任何改动须重新走两段式复核。

> **给执行者**：本模块交付 14 个管理端点，使「建用户 → 授角色 → 改角色权限 → 查审计」形成闭环（PRD PG-7）。执行前必须完成 `权限数据模型`、`鉴权执行引擎`、`数据权限`。本计划不含代码，接口以签名与字段表表达。

**目标**：账号、角色、权限点、审计的在线管理能力全部可用，且四条安全规则（不可自提权、超管不可自锁、授予不越范围、内置矩阵不被静默篡改）有专测。

**架构**：按资源拆四个路由文件（角色 / 用户 / 权限目录 / 审计），共享一个规则库 `app/rbac_rules.py`。所有写操作在同一事务内完成「校验 → 写入 → 失效缓存 → 写审计」，顺序不可调换：先校验后写、写完立即失效，否则同一秒内的下一个请求会读到旧权限。读操作全部走标准分页，且 `total` 受调用者数据范围约束。

**技术栈**：FastAPI ≥0.115（`APIRouter`、`PATCH`）· PyMySQL 1.1（`SELECT ... FOR UPDATE` 保证管理员数量校验的并发安全）· Python 3.12 · pytest 8

**需求基线**：`docs/prd/PROJECT_PRD_V3.md` — 第 6.3 节（15 个端点清单）、FR-IAM-03、04、06~12、25~27、第 6.5 节（错误码）、AC-IAM-09、10、11

**上游依赖**：`权限数据模型`（表与枚举）、`鉴权执行引擎`（`invalidate_all`、审计函数）、`数据权限`（用户列表的范围过滤）

**下游消费者**：无（终端能力）；但 `客服作业` 的授权前提由本模块建立

---

## 全局约束

- 统一响应包 `{code, message, data}`；失败时 `code` 为字符串（Q-04 本期不修）。
- 分页：`pageNo` 从 1 起，`pageSize` 默认 20、强制夹逼 `[1,100]`；响应 `{list, pageNo, pageSize, total}`。
- 时间格式 `YYYY-MM-DD HH:mm:ss`；金额无关本模块。
- 所有 SQL 参数化（NFR-09）。
- 新端点必须在 `app/binding.py` 声明权限点；未声明不会被启动自检放行（FR-IAM-14）。
- 新端点不得在路由内写角色判断（FR-IAM-13）；权限判定由全局守卫完成。
- 写操作必须留痕（FR-IAM-26），且留痕不得因失败而回滚业务写入。
- 授权变更后必须调用 `invalidate_all()`（FR-IAM-27）。

---

## 审查重点

| # | 失败模式 | 用户会看到什么 | 由谁钉住 |
| --- | --- | --- | --- |
| 1 | 只拦「给自己授角色」，没拦「修改自己所持角色的权限集」 | 机构管理者把自己的角色加上退款打款权限，绕过全部限制 | Task 1 `test_cannot_modify_own_role_permissions` |
| 2 | 最后一个超管的判定没有加锁 | 两个并发撤销请求都通过校验，系统失去唯一超管 | Task 1 `test_last_admin_check_is_serialized` |
| 3 | 建用户时顺手授予了 `student` 之外的角色 | 新建账号即刻拥有跨范围读权限（S5 的翻版） | Task 3 `test_new_user_gets_only_student` |
| 4 | 授予只校验 `scope_id` 存在，不校验是否属于可管理范围 | A 机构管理者给用户授 B 机构校区的角色 | Task 1 `test_grant_scope_outside_management` |
| 5 | 用户列表的 `total` 未受范围约束 | 机构管理者看到「共 2,340 人」，但列表只有本机构 180 人 | Task 3 `test_user_list_total_scoped` |

---

## 文件结构

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `app/rbac_rules.py` | 新建 | 五条安全规则的唯一实现，路由只调用不判断 |
| `app/routers/admin_roles.py` | 新建 | 角色 CRUD 与权限覆盖（5 端点） |
| `app/routers/admin_users.py` | 新建 | 用户创建/查询/停用与角色授予（7 端点） |
| `app/routers/admin_catalog.py` | 新建 | 权限点清单（1 端点） |
| `app/routers/admin_audit.py` | 新建 | 鉴权审计查询（1 端点） |
| `app/binding.py` | 修改 | 追加 14 条绑定（`PENDING_ACTIONS` 保持不动，P2 十点由模块 6 转为真实承载） |
| `app/main.py` | 修改 | 挂载 4 个路由，`OPENAPI_TAGS` 追加 `admin` |
| `tests/test_api_route_coverage.py` | 修改 | 期望集合 54 → 68 条 |
| `tests/test_rbac_rules.py` | 新建 | 五条规则的单元测试 |
| `tests/test_admin_roles.py` | 新建 | 角色端点端到端 |
| `tests/test_admin_users.py` | 新建 | 用户与授予端点端到端 |
| `tests/test_admin_audit.py` | 新建 | 审计端点与留痕内容 |

---

## 端点清单与契约

所有路径前缀 `/api/v1`，标签 `admin`。

### 角色（`admin_roles.py`）

| # | 方法 | 路径 | 权限点 | 关键校验 |
| --- | --- | --- | --- | --- |
| 1 | POST | `/roles` | P053 | `role_code` 全局唯一；`scope_type` 必须是四档之一且 ≤ `max_scope_type`；新建角色权限集为空 |
| 2 | PUT | `/roles/{role_id}` | P053 | 内置角色可改名与范围但不可改 `role_code`；`platform_admin` 不可停用 |
| 3 | GET | `/roles` | P050 | 分页；返回授权人数（有效授予去重计数） |
| 4 | GET | `/roles/{role_id}` | P050 | 含权限点编码数组 |
| 5 | PUT | `/roles/{role_id}/permissions` | P051 | 全量覆盖，差集解除；幂等；`platform_admin` 拒绝（403 `PLATFORM_ADMIN_REQUIRED`） |

**请求/响应字段约定**（不写代码，只定契约）：

| 端点 | 请求体字段 | 响应 `data` 字段 |
| --- | --- | --- |
| POST `/roles` | `roleCode`(必填)、`roleName`(必填)、`scopeType`(必填)、`maxScopeType`(可选，默认同 `scopeType`)、`remark` | `roleId`、`roleCode`、`scopeType`、`maxScopeType` |
| PUT `/roles/{id}` | `roleName`、`scopeType`、`maxScopeType`、`enabled`(bool) | 同上 |
| GET `/roles` | 查询参数 `pageNo`、`pageSize`、`keyword`、`enabled` | `{list: [{roleId, roleCode, roleName, scopeType, grantCount}], pageNo, pageSize, total}` |
| GET `/roles/{id}` | — | 角色字段 + `permissions: [{permissionNo, permissionCode}]` |
| PUT `/roles/{id}/permissions` | `permissionCodes: string[]` | `added: string[]`、`removed: string[]`、`total: int` |

### 用户（`admin_users.py`）

| # | 方法 | 路径 | 权限点 | 关键校验 |
| --- | --- | --- | --- | --- |
| 6 | POST | `/users` | P046 | 昵称必填；手机/邮箱至少一项且全局唯一；**只授予 `student`**；创建目标须在调用者范围内，否则 404 |
| 7 | GET | `/users` | P047 | 分页；按机构/角色/状态过滤；结果与 `total` 均受范围约束 |
| 8 | GET | `/users/{user_id}` | P047 | 含角色授予列表（含已撤销）；范围外 404 |
| 9 | PATCH | `/users/{id}/status` | P048 | 停用后该用户所有请求 401/404；授予记录保留 |
| 10 | GET | `/users/{id}/roles` | P049 | 返回有效授予与历史授予（`revokedAt` 非空即历史） |
| 11 | POST | `/users/{id}/roles` | P049 | 不可自我授予；`scope_id` 须在可管理范围；角色 `yn = 1` |
| 12 | DELETE | `/users/{id}/roles/{grant_id}` | P049 | 撤销写时间戳不删行；最后一个超管 → 409 |

| 端点 | 请求体字段 | 响应 `data` 字段 |
| --- | --- | --- |
| POST `/users` | `nickname`(必填)、`mobile`、`email`、`realName`、`gender` | `userId`、`nickname`、`roles: [{roleCode, scopeType, scopeId}]` |
| PATCH `/users/{id}/status` | `enabled`(bool)、`reason` | `userId`、`enabled` |
| POST `/users/{id}/roles` | `roleCode`(必填)、`scopeType`(可选)、`scopeId`(可选) | `grantId`、`roleCode`、`scopeType`、`scopeId` |
| DELETE `/users/{id}/roles/{grant_id}` | — | `grantId`、`revokedAt` |

### 目录与审计

| # | 方法 | 路径 | 权限点 | 说明 |
| --- | --- | --- | --- | --- |
| 13 | GET | `/permissions` | P052 | 按 `domain` 分组返回 54 点，含标记位 |
| 14 | GET | `/auth-audit-logs` | P054 | 分页；按 `userId`、`result`、`from`、`to` 过滤 |

---

## 设计决定

| # | 决定 | 理由 |
| --- | --- | --- |
| D1 | 五条安全规则集中在 `app/rbac_rules.py`，每个函数只做「判定 + 抛错」，不做写操作 | 规则散落在 14 个端点里必然出现「某个端点漏了一条」；集中后可用单元测试全覆盖 |
| D2 | 最后一个超管校验用 `SELECT ... FOR UPDATE` 锁 `sys_user_role` 中 `platform_admin` 的有效授予集 | 无锁时两个并发撤销都能读到「还有 2 个」，都能通过（TOCTOU） |
| D3 | 「不可自提权」同时覆盖两条路径：给自己授角色、修改自己所持角色的权限集 | 只堵前者时，机构管理者改自己角色的权限即可达成同样效果 |
| D4 | 建用户与授角色分两个端点，建用户时**硬编码**只授 `student` | 合并会让「建账号」携带任意授权，违反 NFR-07 最小权限；分开则可审计「谁在何时授了什么」 |
| D5 | 撤销用 `revoked_at` 时间戳，唯一键含该列（模块 1 的 D2） | 允许「撤销后重新授予」，同时保留完整历史 |
| D6 | 角色权限全量覆盖用「差集删除 + 缺失插入」两步，在同一事务内 | 先删后插会让中间态被并发读看到；事务内两步仍可能被读到，因此写完立即 `invalidate_all()` |
| D7 | 用户列表的范围过滤复用 `app/scope.py` 的 `apply_scope` | 避免管理接口自成一套口径，与模块 3 的判定不一致 |
| D8 | 内置角色的权限矩阵允许 `platform_admin` 修改内容但拒绝改其权限集 | 超管权限集恒为全量（模块 1 的种子保证），改它会导致「超管缺某点」进而自锁 |

---

### Task 1：安全规则库

**交付物**：五条规则可独立测试，不依赖 HTTP。

**文件**：
- 新建 `app/rbac_rules.py`
- 新建 `tests/test_rbac_rules.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `AuthContext`、`ScopeContext`、`ROLE_DEFS` | 来自模块 2、3 与 `app/role_matrix.py` |
| 产出 | `assert_not_self_grant(operator_id: int, target_user_id: int, *, role_id: int \| None = None) -> None` | 为目标等于自己 → 403 `SELF_GRANT_FORBIDDEN` |
| 产出 | `assert_can_modify_role(operator_ctx: AuthContext, role: Mapping[str, Any]) -> None` | 修改自己所持角色的权限 → 403；改 `platform_admin` 权限集且非超管 → 403 `PLATFORM_ADMIN_REQUIRED` |
| 产出 | `assert_last_admin_protected(cursor, grant: Mapping[str, Any]) -> None` | 该授予为 `platform_admin` 且为最后一个有效超管 → 409 `LAST_ADMIN_PROTECTED` |
| 产出 | `assert_grant_scope_manageable(operator_scope: ScopeContext, role: Mapping[str, Any], scope_type: str, scope_id: int) -> None` | `scope_type` 超角色上限或 `scope_id` 不在可管理范围 → 400 `ROLE_SCOPE_INVALID` |
| 产出 | `assert_role_scope_valid(role: Mapping[str, Any], scope_type: str) -> None` | 新建/修改角色时 `scope_type` 必须 ≤ `max_scope_type`，否则 400 |
| 产出 | `assert_role_not_in_use(cursor, role_id: int) -> None` | 仍有有效授予 → 409 `ROLE_IN_USE` |

**关于「可管理范围」**：机构管理者可管理「本机构及下属校区」；运营（`operations`）可管理本机构；超管不限。判定依据 `ScopeContext.tier`：`all` 不限、`institution` 限本机构、`campus` 限本校区、`self` 一律拒绝（400）。

- [ ] **步骤 1**：写 `tests/test_rbac_rules.py` 的 8 个测试：
  - `test_cannot_grant_self`：机构管理者给自己授 `platform_admin` → 403 `SELF_GRANT_FORBIDDEN`（AC-IAM-09）。
  - `test_cannot_modify_own_role_permissions`：管理者修改自己所持角色的权限集 → 403。
  - `test_platform_admin_permissions_immutable`：非超管改超管权限集 → 403 `PLATFORM_ADMIN_REQUIRED`。
  - `test_last_admin_protected`：仅 1 个超管时撤销其授予 → 409（AC-IAM-10）。
  - `test_last_admin_check_is_serialized`：两个线程并发撤销同一超管的两个授予，断言恰一个成功、一个 409（用 `FOR UPDATE` 后此测试才可能稳定通过）。
  - `test_grant_scope_outside_management`：A 机构管理者授予 B 机构校区 → 400 `ROLE_SCOPE_INVALID`。
  - `test_role_scope_above_ceiling_rejected`：给 `sales`（上限 `campus`）授 `institution` → 400。
  - `test_role_in_use_rejected`：删除仍有授予的角色 → 409 `ROLE_IN_USE`。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_rbac_rules.py -v`。期望：8 项 FAIL。
- [ ] **步骤 3**：实现五条规则。`assert_last_admin_protected` 必须接收 cursor 而非自行开连接——它要在调用方的事务与锁内运行。
- [ ] **步骤 4**：运行同一命令。期望：8 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: RBAC 安全规则库（自提权/超管保护/范围校验）`。

---

### Task 2：角色管理端点

**交付物**：5 个角色端点可用，全量覆盖权限幂等。

**文件**：
- 新建 `app/routers/admin_roles.py`
- 修改 `app/binding.py`、`app/main.py`
- 新建 `tests/test_admin_roles.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `assert_role_scope_valid`、`assert_can_modify_role`、`assert_role_not_in_use` | Task 1 |
| 消费 | `invalidate_all()`、`audit.record_grant_change` | 模块 2 |
| 产出 | 5 条路由，回调签名按上文「端点清单与契约」 | |

- [ ] **步骤 1**：写 `tests/test_admin_roles.py` 的 9 个测试：
  - `test_create_role_with_empty_permissions`：新建角色权限集为空（NFR-07）。
  - `test_create_duplicate_role_code_conflict`：重复编码 → 409。
  - `test_role_scope_above_ceiling_rejected`：`scopeType` 超上限 → 400。
  - `test_update_role_name_and_scope`：改名与改范围成功，`roleCode` 不变。
  - `test_disable_role_removes_permissions_immediately`：停用后持有者请求受控端点 → 403（FR-IAM-02 + AC-IAM-11 的变体）。
  - `test_overwrite_permissions_returns_diff`：提交 20 点覆盖原 30 点，断言 `removed` 10 条、`total` 20。
  - `test_overwrite_permissions_idempotent`：同样请求提交两次，第二次 `added`/`removed` 均为空。
  - `test_role_list_includes_grant_count`：`grantCount` 等于有效授予去重人数。
  - `test_role_detail_lists_permission_codes`：54 点的角色返回 54 条。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_admin_roles.py -v`。期望：9 项 FAIL（404）。
- [ ] **步骤 3**：实现 5 个端点。写操作顺序固定：校验 → 事务写入 → `invalidate_all()` → 审计。
- [ ] **步骤 4**：在 `app/binding.py` 追加 5 条绑定；`app/main.py` 挂载路由并在 `OPENAPI_TAGS` 追加 `admin`。
- [ ] **步骤 5**：运行 `uv run pytest tests/test_admin_roles.py tests/test_binding_consistency.py -v`。期望：全部 PASS。
- [ ] **步骤 6**：提交，信息 `feat: 角色管理端点（创建/修改/列表/详情/权限覆盖）`。

---

### Task 3：用户与授予端点

**交付物**：7 个用户端点，`total` 与明细同受范围约束。

**文件**：
- 新建 `app/routers/admin_users.py`
- 修改 `app/binding.py`、`app/main.py`
- 新建 `tests/test_admin_users.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `assert_not_self_grant`、`assert_grant_scope_manageable`、`assert_last_admin_protected` | Task 1 |
| 消费 | `resolve_scope_context`、`apply_scope`、`scope_count` | 模块 3 |
| 产出 | 7 条路由，契约按上文 | |

**建用户的实现要点**：

1. 昵称必填且去空白后非空；手机与邮箱至少一项，均做全局唯一预检（唯一键兜底，预检用于给出可读错误）。
2. 事务内：插 `sys_user` → 插一条 `sys_user_role`（`student`、`self`、`scope_id = 0`、`granted_by = 操作人`）。
3. **不得**接受 `roleCodes` 等入参——授予是独立端点（D4）。
4. 若调用者 `tier = campus`，新建用户默认归属该校区：通过 `student_profile` 暂不建（学员档案由业务侧建立），但若请求带 `institutionId`/`campusId`，须校验在范围内，否则 404。
5. 写完 `invalidate_all()`，审计记录「创建用户 + 初始授予 student」。

- [ ] **步骤 1**：写 `tests/test_admin_users.py` 的 11 个测试：
  - `test_create_user_requires_nickname`：缺昵称 → 422。
  - `test_create_user_requires_contact`：手机与邮箱都缺 → 400。
  - `test_create_user_duplicate_mobile_conflict`：重复手机 → 409。
  - `test_new_user_gets_only_student`：响应 `roles` 恰 1 条 `student`，且该用户调 `GET /users` → 403（AC-IAM-06）。
  - `test_create_user_outside_scope_returns_404`：跨机构建用户 → 404。
  - `test_user_list_filters_by_role_and_status`：按 `roleCode` 与 `enabled` 过滤生效。
  - `test_user_list_total_scoped`：机构管理者的 `total` 等于本机构人数，不等于全库人数。
  - `test_user_detail_includes_grants`：含有效与已撤销授予。
  - `test_disable_user_blocks_all_requests`：停用后该用户请求 → 401/404。
  - `test_grant_role_then_request_succeeds`：授予 `service` 后立刻调客服端点 → 通过（验证缓存失效生效）。
  - `test_revoke_role_takes_effect_immediately`：撤销后立刻调用 → 403。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_admin_users.py -v`。期望：11 项 FAIL。
- [ ] **步骤 3**：实现 7 个端点。注意 PATCH 与 DELETE 的方法绑定要单独登记到 `binding.py`。
- [ ] **步骤 4**：运行同一命令。期望：11 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: 用户与角色授予端点`。

---

### Task 4：权限点目录端点

**交付物**：`GET /permissions` 按域分组返回 54 点。

**文件**：
- 新建 `app/routers/admin_catalog.py`
- 修改 `app/binding.py`、`app/main.py`
- 新建 `tests/test_admin_catalog.py`

- [ ] **步骤 1**：写 3 个测试：`test_returns_54_permissions`、`test_grouped_by_domain`（8 个域，顺序稳定）、`test_includes_flags`（每条含 `anonymous`/`self`/`scope`/`admin` 四个布尔）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_admin_catalog.py -v`。期望：3 项 FAIL。
- [ ] **步骤 3**：实现。数据源读 `sys_permission` 表而非枚举——本端点是对外的注册表视图，须反映库中真实状态（若库与代码不一致，应由启动自检报错，而不是在本端点掩盖）。
- [ ] **步骤 4**：运行同一命令。期望：3 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: 权限点目录端点`。

---

### Task 5：审计查询端点

**交付物**：`GET /auth-audit-logs` 可按用户、结果、时间区间检索（FR-IAM-25）。

**文件**：
- 新建 `app/routers/admin_audit.py`
- 修改 `app/binding.py`、`app/main.py`
- 新建 `tests/test_admin_audit.py`

- [ ] **步骤 1**：写 5 个测试：`test_filter_by_user`、`test_filter_by_result`、`test_filter_by_time_range`、`test_pagination_standard`（响应含 `list/pageNo/pageSize/total`）、`test_admin_change_written_with_diff`（改角色权限后，审计表出现一条含 `added`/`removed` 的记录）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_admin_audit.py -v`。期望：5 项 FAIL。
- [ ] **步骤 3**：实现。时间区间参数为 `from` / `to`，格式 `YYYY-MM-DD HH:mm:ss`，`to` 为闭区间。审计表无 `yn`，查询不带软删条件。
- [ ] **步骤 4**：运行同一命令。期望：5 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: 鉴权审计查询端点`。

---

### Task 6：契约与全量回归

**交付物**：68 条路由的期望集合与绑定完全一致；全量测试通过。

**文件**：
- 修改 `tests/test_api_route_coverage.py`
- 修改 `app/binding.py`（核对 14 条）
- 修改 `tests/test_binding_consistency.py`（把「46 条受控」的断言改为 60 条）

- [ ] **步骤 1**：把 `EXPECTED_ROUTES` 补 14 条，注释条数改为 68。
- [ ] **步骤 2**：修改一致性测试中关于绑定数量的断言：匿名 5 + 签名 1 + 仅身份 1 + 权限点 60 = 67 业务端点，加 `/health` 共 68 条路由。
- [ ] **步骤 3**：运行 `uv run pytest tests/test_api_route_coverage.py tests/test_binding_consistency.py -v`。期望：全部 PASS。
- [ ] **步骤 4**：运行 `make check-authz`。期望：输出「未绑定端点 0 / 未声明路由 0 / 未承载权限点 0」。
- [ ] **步骤 5**：运行 `uv run pytest tests/ -q`。期望：全绿。
- [ ] **步骤 6**：提交，信息 `test: 契约测试扩充至 68 条路由`。

---

### Task 7：文档同步

**交付物**：管理端点与安全规则在两处开发文档可见。

**文件**：
- 修改 `README.md`（接口章节追加 `admin` 分组 14 个端点）
- 修改 `CLAUDE.md`（补 `app/rbac_rules.py` 的位置与「写操作顺序：校验→写入→失效→审计」约定）

- [ ] **步骤 1**：README 追加分组，逐端点评权限点与主要错误码。
- [ ] **步骤 2**：CLAUDE.md 补约定与目录结构。
- [ ] **步骤 3**：`git diff --stat` 确认仅两个 Markdown 变更。
- [ ] **步骤 4**：提交，信息 `docs: 同步管理端点与 RBAC 规则约定`。

---

## 完成定义

- [ ] 14 个端点全部可用，`/api/v1` 下业务端点 67 个、路由 68 条。
- [ ] `uv run pytest tests/test_rbac_rules.py tests/test_admin_roles.py tests/test_admin_users.py tests/test_admin_catalog.py tests/test_admin_audit.py -q` 全绿（预计 36 项）。
- [ ] `make check-authz` 零问题；`uv run pytest tests/ -q` 全绿。
- [ ] 手工跑通闭环：建角色（只读）→ 建用户 → 授该角色 → 该用户登录后只能查不能写 → 改角色权限 → 60 秒内生效。

## 验收映射

| PRD 条目 | 证明 |
| --- | --- |
| FR-IAM-03 全量覆盖幂等 | Task 2 `test_overwrite_permissions_idempotent` |
| FR-IAM-04 角色列表与明细 | Task 2 `test_role_list_includes_grant_count`、`test_role_detail_lists_permission_codes` |
| FR-IAM-06 建用户默认 student | Task 3 `test_new_user_gets_only_student`；AC-IAM-06 |
| FR-IAM-07 授予须带组织节点 | Task 1 `test_grant_scope_outside_management` |
| FR-IAM-09 用户筛选与范围 | Task 3 `test_user_list_total_scoped` |
| FR-IAM-10 停用即时生效 | Task 3 `test_disable_user_blocks_all_requests` |
| FR-IAM-11 不可自提权 | Task 1 两条测试；AC-IAM-09 |
| FR-IAM-12 超管保护 | Task 1 `test_last_admin_protected`、`test_last_admin_check_is_serialized`；AC-IAM-10 |
| FR-IAM-25 拒绝可检索 | Task 5 `test_filter_by_user` 等 |
| FR-IAM-26 变更留痕含差异 | Task 5 `test_admin_change_written_with_diff` |
| FR-IAM-27 60 秒生效 | Task 3 `test_revoke_role_takes_effect_immediately`；AC-IAM-11 |

**本模块不覆盖**：客服作业端点（模块 6）、`X-Institution-Id` 的范围语义（模块 3）。完成后「谁能做什么」完全可在线配置，但「跨范围的作业动作」仍无端点可用——那属 M5。
