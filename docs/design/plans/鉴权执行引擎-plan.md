# 鉴权执行引擎 实施计划

> **⚠️ 已废止（2026-12-10）**：本计划的「身份 → 角色 → 权限点」授权引擎随 RBAC 体系整体删除。现在身份只按需求文档三角色（学员 / 客服 / 运营）派生，落点按角色分流。本文仅作历史归档。

> **文档状态**：基线 v1.0 · 2026-12-07 审核通过（AI 自审 + 负责人复核）。可作为实施依据；任何改动须重新走两段式复核。

> **给执行者**：这是 M1 的第二个模块，也是全系统唯一做授权决策的地方。本计划不含任何代码；接口以签名表表达，测试以函数名与断言目标表达。执行前必须先完成 `权限数据模型` 模块并跑通初始化。

**目标**：在进入业务逻辑之前完成「身份 → 角色 → 权限点」判定，对 46 个存量端点与 1 个新增端点挂载权限点，越权返回 403（功能权限）并留痕，且**不改动 12 个路由文件的任何一行**。

**架构**：采用「全局守卫 + 声明式绑定表」。`FastAPI(dependencies=[authorize_request])` 使守卫在每个请求上先于端点执行；守卫从 `request.scope["route"].path` 取路由模板、从 `app/binding.py` 查出该端点所需权限点，再比对已解析的权限集。权限集在请求级缓存（进程内，TTL 60 秒，版本号失效）。业务路由文件只声明「我用得到什么数据」，不声明「谁能用我」——这是 P5「单一判定入口」与 NFR-14「新增端点改动文件数 ≤ 3」的唯一可行结构。

**技术栈**：FastAPI ≥0.115（`dependencies` 全局依赖、`request.scope["route"]`）· PyMySQL 1.1（一次 JOIN 查询取权限集）· Python 3.12 · pytest 8 + `TestClient`

**需求基线**：`docs/prd/PROJECT_PRD_V3.md` — 第 5.1、5.2、5.8、5.9 节（原则、现状、判定流程、叠加规则）、第 6.4 节（绑定要求）、第 6.5 节（错误码）、FR-IAM-13~20、25、27、28、31，AC-IAM-01~03、06~08、12、14

**上游依赖**：`权限数据模型`（表、`Permission`、`ROLE_PERMISSIONS`、`backfill_grants`）

**下游消费者**：`数据权限`（消费 `AuthContext`）、`管理接口`（调用缓存失效与审计）、`客服作业`（新增端点只需加绑定）

---

## 全局约束

- **12 个既有路由文件零改动**：`app/routers/*.py` 中除新增 `auth.py` 外不得修改。这是 NFR-14 的硬指标，也是本方案的核心收益。
- 越权语义固定：无角色 → 403 `NO_ROLE_ASSIGNED`；缺权限点 → 403 `FORBIDDEN_PERMISSION`；数据范围外 → 404（属模块 3，本模块不得提前返回 403）。
- 身份语义不变：缺头 401 `MISSING_USER_ID`、非数字 401 `INVALID_USER_ID`、用户不存在或停用 404 `USER_NOT_FOUND_OR_DISABLED`。
- 统一响应包不变：`{code, message, data}`，失败时 `code` 为字符串（Q-04 本期不修）。
- 存量 52 端点的路径、入参、出参结构零变更（FR-IAM-28）。
- 业务代码中不得出现权限码字面量（NFR-15）；守卫、绑定表、测试三处之外均通过 `Permission` 枚举引用。
- 鉴权额外数据库往返 ≤ 1 次（除缓存未命中），P95 增幅 < 5ms（FR-IAM-31、NFR-05）。
- 所有 SQL 参数化（NFR-09）。

---

## 审查重点

| # | 失败模式 | 用户会看到什么 | 由谁钉住 |
| --- | --- | --- | --- |
| 1 | 守卫与端点各自的 `Depends` 各查一次用户 | 每请求 2~3 次建连，P95 明显劣化，NFR-05 失守 | Task 1 `test_single_user_lookup_per_request`、Task 5 `test_guard_reuses_resolved_context` |
| 2 | 匿名端点被守卫拦成 401 | 5 个公共查询端点（含课程列表）全线不可用，整个产品首页打不开 | Task 5 `test_anonymous_endpoints_pass_without_header` |
| 3 | 未匹配路由（404）或方法不允许（405）时取不到 route | 守卫抛属性错误，返回 500 而非 404/405 | Task 5 `test_unknown_path_returns_404_not_500` |
| 4 | 角色撤销后缓存未失效 | 离职客服 60 秒内仍可审批退款（R-04） | Task 3 `test_version_bump_invalidates_all`、Task 8 管理写操作钩子 |
| 5 | 审计写入失败连带业务请求失败 | 本该 403 的请求变成 500，且日志噪音掩盖真实问题 | Task 6 `test_audit_failure_does_not_break_response` |

---

## 文件结构

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `app/authz.py` | 新建 | 权限集解析、缓存、`AuthContext`。全系统唯一判定实现 |
| `app/binding.py` | 新建 | 路由 → 权限点的声明表与一致性校验 |
| `app/audit.py` | 新建 | 拒绝与授权变更留痕，写失败不影响主流程 |
| `app/routers/auth.py` | 新建 | `GET /api/v1/me/permissions` |
| `app/dependencies.py` | 修改 | 复用守卫已解析的上下文；新增机构上下文头 |
| `app/main.py` | 修改 | 注册全局守卫、启动自检、挂载 `auth` 路由与 tag |
| `tests/conftest.py` | 修改 | 授权夹具（模块 3、4、6 复用） |
| `tests/test_api_route_coverage.py` | 修改 | 期望集合 53 → 54 条 |
| `tests/test_authz_core.py` | 新建 | 解析、缓存、并集、最窄默认 |
| `tests/test_authz_guard.py` | 新建 | 403/401/404 语义、匿名白名单、零角色兜底 |
| `tests/test_binding_consistency.py` | 新建 | 路由与权限点双向一致（FR-IAM-30） |
| `tests/test_permission_literals.py` | 新建 | 业务代码无权限码字面量（NFR-15） |
| `tests/test_me_permissions.py` | 新建 | 当前用户权限与范围输出 |

---

## 设计决定

| # | 决定 | 理由 |
| --- | --- | --- |
| D1 | 用 `FastAPI(dependencies=[...])` 全局依赖做守卫，不在每个路由加 `Depends` | 12 个路由文件零改动；新增端点只加一条绑定，满足 NFR-14 与 P5 |
| D2 | 绑定表键为 `(HTTP 方法, 路由模板)`，值是 `Permission` 或三种特殊标记 | 路由模板（含 `{id}`）稳定，不受具体 ID 影响；方法区分同一路径的读写 |
| D3 | 守卫把解析结果写入 `request.state.auth`，`get_current_user_id` 优先读它 | 避免重复查库，这是 NFR-05 的唯一实现方式 |
| D4 | 缓存键为 `(user_id, institution_id)`，TTL 60 秒，配合全局版本号 | 多机构用户同一账号在两机构下的权限集不同，不能只按 `user_id` 缓存 |
| D5 | 失效策略用「全局版本号自增」，不做精确失效 | 授权变更频率极低（每天几次），全量失效的代价远小于维护反向索引的复杂度 |
| D6 | 拒绝审计异步性：同步写但吞掉异常 | 拒绝必须可追溯（FR-IAM-25），但审计不是业务前置条件；写失败只记标准日志 |
| D7 | `platform_admin` 的权限集仍从表读，不硬编码为「全通过」 | 否则会出现「代码里绕过表」的第二套判定，破坏单一事实源；超管的能力应体现为它持有全部 54 点 |
| D8 | 机构上下文头（`X-Institution-Id`）的**解析与合法性校验**在本模块，**范围语义**在模块 3 | 「以哪个机构身份行事」决定生效角色集，属功能权限；「能看到多大范围」属数据权限 |

---

## 端点与绑定的分布（本模块交付部分）

| 类别 | 数量 | 绑定值 | 说明 |
| --- | --- | --- | --- |
| 匿名可用 | 5 | `ANONYMOUS` | 课程列表/详情、班次列表/详情、评价列表；对应 P001~P003 |
| 回调签名 | 1 | `SIGNATURE` | `POST /api/v1/payment-notifications/mock`，不读 `X-User-Id` |
| 仅需身份 | 1 | `IDENTITY_ONLY` | `GET /api/v1/me/permissions`，不绑权限点（否则死锁） |
| 权限点受控 | 46 | `Permission` 成员 | 存量自助域端点 |
| 合计 | 53 | | 加 `/health` 共 54 条路由 |

模块 4 完成后追加 14 条权限点绑定，届时为 60 条受控端点、68 条路由。

---

### Task 1：权限集解析与 `AuthContext`

**交付物**：给定用户与机构上下文，一次 SQL 得到角色、权限点、范围上限。

**文件**：
- 新建 `app/authz.py`
- 新建 `tests/test_authz_core.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `effective_permissions`、`max_scope_of` | 来自 `app/role_matrix.py` |
| 产出 | `AuthContext`（不可变结构）字段：`user_id: int`、`institution_id: int \| None`、`role_codes: tuple[str, ...]`、`permissions: frozenset[Permission]`、`scope_type: str`、`grants: tuple[GrantRef, ...]`、`version: int` | `GrantRef` 字段 `role_code` / `scope_type` / `scope_id` / `institution_id` |
| 产出 | `resolve_auth_context(user_id: int, institution_id: int \| None) -> AuthContext` | 无任何有效授予时抛 `AppError(403, "NO_ROLE_ASSIGNED")` |
| 产出 | `available_institutions(user_id: int) -> tuple[int, ...]` | 该用户可切换的机构集合，供模块 3 与 `/me/permissions` 使用 |
| 产出 | `pick_default_institution(grants) -> int \| None` | 未指定上下文时取**最窄**（FR-IAM-18） |

**解析规则**：

1. 一条 SQL 连接 `sys_user_role` → `sys_role` → `sys_role_permission` → `sys_permission`，条件含 `sys_user_role.revoked_at = 哨兵`、`sys_role.yn = 1`、`sys_permission.yn = 1`、`sys_user.yn = 1`。
2. `campus` 档授予的所属机构通过 `LEFT JOIN org_campus` 得到；`self` / `all` 档机构为 NULL（视为「不限机构」，任何上下文下都生效）。
3. 指定 `institution_id` 时，只保留「所属机构等于该值」与「所属机构为 NULL」的授予。
4. 未指定时，按 `pick_default_institution` 选定，并只保留该机构与 NULL 的授予。
5. 权限集为保留授予的并集；`scope_type` 取 `max_scope_of(role_codes)` 但不超过所选授予实际范围的上限——**当且仅当**存在 `all` 档授予时为 `all`。
6. 结果为空 → `NO_ROLE_ASSIGNED`。

- [ ] **步骤 1**：写 `tests/test_authz_core.py` 的前 6 个测试：
  - `test_resolves_student_permissions`：学生用户 → 权限数 32、`scope_type = self`、`institution_id` 为 `None`。
  - `test_resolves_service_permissions`：客服用户 → 权限数 41、`scope_type` 为 `campus` 或 `institution`（依授予而定）。
  - `test_platform_admin_has_all_54`：超管 → 54 点、`scope_type = all`。
  - `test_multi_role_union`：同一用户授予 `sales` + `service` → 权限并集、范围仍 `campus`（FR-IAM-08）。
  - `test_roleless_user_raises_no_role`：零角色用户 → 抛 403 `NO_ROLE_ASSIGNED`。
  - `test_single_query_per_resolution`：统计 `get_connection` 调用次数，断言解析一次只建连 1 次。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_authz_core.py -v`。期望：6 项 FAIL（模块不存在）。
- [ ] **步骤 3**：实现 `resolve_auth_context`。注意：不要用「先查角色，再逐个查权限」的循环，那是 N 次往返；也不要依赖 `app/role_matrix.ROLE_PERMISSIONS` 替代 SQL——权限集必须以库中授予为准，矩阵只用于种子导入与测试断言。
- [ ] **步骤 4**：运行同一命令。期望：6 项 PASS。
- [ ] **步骤 5**：补 3 个测试：`test_multi_institution_defaults_to_narrowest`（双机构用户不传上下文 → 取窄侧）、`test_disabled_role_excluded`（`sys_role.yn = 0` → 该角色权限不计入）、`test_revoked_grant_excluded`（撤销后的授予不生效）。
- [ ] **步骤 6**：运行 `uv run pytest tests/test_authz_core.py -v`。期望：9 项 PASS。
- [ ] **步骤 7**：提交，信息 `feat: 权限集解析，一次查询得到角色与权限点`。

---

### Task 2：机构上下文与合法性校验

**交付物**：`X-Institution-Id` 头的解析、校验与错误语义。

**文件**：
- 修改 `app/dependencies.py`
- 修改 `app/authz.py`
- 修改 `tests/test_authz_core.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `get_institution_id(x_institution_id: OptionalInstitutionHeader = None) -> int \| None` | 缺失返回 `None`；非数字 → 400 `INVALID_INSTITUTION_CONTEXT` |
| 产出 | `OptionalInstitutionHeader` | `Header(alias="X-Institution-Id")` 的类型别名，与既有 `RequiredUserIdHeader` 并列 |
| 产出 | `assert_institution_allowed(user_id, institution_id)` | 该机构不在用户任职集合内 → 403 `INVALID_INSTITUTION_CONTEXT` |

**关于错误码**：PRD 附录 E 缺请求期错误码，本计划新增 403 `INVALID_INSTITUTION_CONTEXT`（见模块总览第五节）。实现时同步在 PRD 附录 E 登记为「新增」，不擅自改 PRD 正文。

- [ ] **步骤 1**：写 3 个测试：`test_institution_header_optional`（不传 → `None`，行为与今日一致）、`test_institution_header_non_numeric`（`abc` → 400）、`test_institution_outside_membership`（传一个该用户不任职的机构 → 403）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_authz_core.py -k institution -v`。期望：3 项 FAIL。
- [ ] **步骤 3**：实现头解析与校验。校验放在 `resolve_auth_context` 内部而非依赖函数里，因为守卫不走依赖注入。
- [ ] **步骤 4**：运行同一命令。期望：3 项 PASS。
- [ ] **步骤 5**：运行 `uv run pytest tests/ -x`。期望：全绿（确认新增可选头未影响既有请求）。
- [ ] **步骤 6**：提交，信息 `feat: 支持 X-Institution-Id 机构上下文`。

---

### Task 3：权限缓存与版本失效

**交付物**：单请求鉴权不重复查库；角色权限变更后 60 秒内生效（FR-IAM-27、AC-IAM-11 的前置）。

**文件**：
- 修改 `app/authz.py`
- 修改 `tests/test_authz_core.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `get_cached_context(user_id, institution_id) -> AuthContext` | 命中返回缓存，未命中解析并写入 |
| 产出 | `invalidate_all() -> None` | 版本号 +1，等价于全量失效 |
| 产出 | `invalidate_user(user_id: int) -> None` | 精确失效单用户（管理接口用得到） |
| 产出 | `current_version() -> int` | 供测试断言 |
| 产出 | `_now() -> float` | 单调时钟，测试可 monkeypatch |

**缓存要求**：

1. 条目含 `(version, expires_at, context)`；读取时若 `entry.version != current_version()` 或已过期，视为未命中。
2. TTL 常量 `CACHE_TTL_SECONDS = 60`，可在测试中覆盖模块级常量。
3. 进程内字典必须线程安全（`threading.Lock`），FastAPI 同步端点跑在线程池，不是单线程。
4. 缓存容量不设上限但需在条目数超过阈值（如 5,000）时整体清空，避免无界增长。

- [ ] **步骤 1**：写 4 个测试：`test_cache_hit_avoids_query`（连续两次解析，建连次数仍为 1）、`test_ttl_expiry_refetches`（把 TTL 设为 0，第二次必查库）、`test_version_bump_invalidates_all`（`invalidate_all()` 后必查库）、`test_version_change_on_invalidate_user`（精确失效只影响该用户）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_authz_core.py -k cache -v`。期望：4 项 FAIL。
- [ ] **步骤 3**：实现缓存。不要在 `resolve_auth_context` 内部隐式加缓存——解析与缓存分成两个函数，否则测试无法验证「一次解析一次查询」。
- [ ] **步骤 4**：运行同一命令。期望：4 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: 权限上下文缓存，TTL 60 秒 + 版本失效`。

---

### Task 4：路由绑定表

**交付物**：53 条 `(方法, 路径模板) → 绑定值` 的声明，与 PRD 附录 A 逐条对应。

**文件**：
- 新建 `app/binding.py`
- 新建 `tests/test_binding_consistency.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `Permission` | 来自 `app/permissions.py` |
| 产出 | `class BindingKind(StrEnum)`：`anonymous` / `signature` / `identity` | 三种特殊标记 |
| 产出 | `Binding = Permission \| BindingKind` | 联合类型别名 |
| 产出 | `ROUTE_BINDINGS: dict[tuple[str, str], Binding]` | 键为 `(METHOD, 路由模板)` |
| 产出 | `PENDING_ACTIONS: dict[Permission, str]` | P2 的 10 个权限点 → 作业动作说明（M5 前的一致性依据） |
| 产出 | `verify_bindings(routes) -> BindingReport` | `BindingReport` 字段：`unbound_routes`、`stale_bindings`、`unbound_permissions`、`problems` |
| 产出 | `binding_for(method: str, path: str) -> Binding \| None` | 守卫的查询入口 |

**填写要求**：

1. 逐条照 PRD 附录 A 的「权限点」列填写，编号与编码不得自行调整。
2. 5 条匿名：`GET /api/v1/series`、`GET /api/v1/series/{series_id}`、`GET /api/v1/series/{series_id}/cohorts`、`GET /api/v1/cohorts/{cohort_id}`、`GET /api/v1/cohorts/{cohort_id}/reviews`。
3. 1 条签名：`POST /api/v1/payment-notifications/mock`。
4. 1 条仅身份：`GET /api/v1/me/permissions`。
5. `PENDING_ACTIONS` 填 P036~P045 的十个作业动作（如 P038 → `工单结案，端点属 M5`）。这使 FR-IAM-30 在 M1 阶段就能校验通过，而不会因为「P2 还没端点」而失败。

- [ ] **步骤 1**：写 `ROUTE_BINDINGS` 全量 53 条。建议先按 PRD 附录 A 的顺序写完，再用测试核对，不要边写边想。
- [ ] **步骤 2**：写 `tests/test_binding_consistency.py` 的 5 个测试：
  - `test_every_registered_route_has_binding`：遍历 `app.routes`（排除 `/docs`、`/redoc`、`/openapi*`），断言每条 `(方法, 路径)` 都在绑定表中。
  - `test_no_stale_binding`：断言绑定表中每条都对应一条真实注册路由。
  - `test_every_permission_is_bound`：断言 54 个权限点中，除 P2 十点（由 `PENDING_ACTIONS` 承载）外，每个都至少被一条绑定引用。
  - `test_pending_actions_cover_p2_exactly`：断言 `PENDING_ACTIONS` 的键恰为 P036~P045。
  - `test_binding_count_matches_prd`：断言绑定表 53 条，其中匿名 5、签名 1、仅身份 1、权限点 46（`test` 中用集合运算统计，不硬编码到实现里）。
- [ ] **步骤 3**：运行 `uv run pytest tests/test_binding_consistency.py -v`。期望：5 项 PASS（绑定表已先写好）。
- [ ] **步骤 4**：故意注释掉一条绑定，重跑。期望：`test_every_registered_route_has_binding` FAIL 并指出缺失的路由；恢复后 PASS。这一步是验证测试真的有效，不是走过场。
- [ ] **步骤 5**：提交，信息 `feat: 新增路由权限绑定表与一致性校验`。

---

### Task 5：全局守卫接入

**交付物**：所有端点在进入业务逻辑前完成判定；匿名、签名、仅身份三类分支行为正确。

**文件**：
- 修改 `app/main.py`
- 修改 `app/dependencies.py`
- 修改 `app/authz.py`
- 新建 `tests/test_authz_guard.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `authorize_request(request: Request) -> None` | 全局守卫；不通过时抛 `AppError` |
| 产出 | `request.state.auth: AuthContext \| None` | 守卫写入，下游读取（D3） |
| 修改 | `get_current_user_id` | 先读 `request.state.auth`，命中则直接返回 `user_id` |
| 修改 | `get_optional_current_user_id` | 同上；匿名端点无头时返回 `None` |

**守卫执行顺序**：

1. 取 `request.scope.get("route")`；为 `None`（未匹配）或路径属于 `/docs`、`/redoc`、`/openapi.json`、`/health` 时**直接放行**，交由框架返回 404/405。
2. 查 `binding_for(method, route.path)`；未找到 → 抛 500 `ENDPOINT_NOT_AUTHORIZED_DECLARED`（这是配置错误，不是用户错误；启动自检本应拦住它）。
3. `anonymous` 分支：有 `X-User-Id` 则尝试解析（解析失败按原样抛 401/404），无则放行且 `request.state.auth = None`。
4. `signature` 分支：放行，不做身份解析（签名校验留在端点内，FR-IAM-20）。
5. `identity` 分支：必须有身份，无角色不阻断（`/me/permissions` 需返回空列表而非 403）。
6. 其余：必须有身份 → 解析上下文 → 判定权限点 → 通过则写入 `request.state.auth`。

- [ ] **步骤 1**：写 `tests/test_authz_guard.py` 的 8 个测试：
  - `test_anonymous_endpoints_pass_without_header`：5 个匿名端点无头 → 200（AC-IAM-08）。
  - `test_anonymous_endpoint_with_identity_enriches`：带合法身份 → 200 且响应含 `myEnrollments` 类增强字段。
  - `test_signature_endpoint_ignores_user_header`：回调端点不带身份 → 正常处理。
  - `test_missing_header_returns_401`：受控端点无头 → 401 `MISSING_USER_ID`（FR-IAM-17）。
  - `test_roleless_user_returns_403_no_role`：零角色用户调受控端点 → 403 `NO_ROLE_ASSIGNED`（AC-IAM-07）。
  - `test_student_calling_admin_endpoint_returns_403`：此测试在模块 4 前用「绑定一个不存在的权限点」的临时路由验证，模块 4 后改为真实路径。
  - `test_unknown_path_returns_404_not_500`：`GET /api/v1/not-exists` → 404。
  - `test_wrong_method_returns_405_not_500`：对只支持 GET 的路径发 POST → 405。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_authz_guard.py -v`。期望：全部 FAIL 或大量 FAIL。
- [ ] **步骤 3**：实现守卫并在 `app/main.py` 的 `FastAPI(...)` 构造参数中登记。同时修改 `app/dependencies.py` 使其复用上下文。
- [ ] **步骤 4**：运行同一命令。期望：8 项 PASS。
- [ ] **步骤 5**：写 `test_guard_reuses_resolved_context`：对受控端点发一次请求，统计 `get_connection` 调用次数 ≤ 3（守卫 1 次 + 业务查询），且**不因端点自身的 `Depends` 而额外增加 1 次**。
- [ ] **步骤 6**：运行 `uv run pytest tests/ -x`。期望：全绿。若出现大面积 403，先检查 `backfill_grants` 是否已执行，而不是改守卫。
- [ ] **步骤 7**：提交，信息 `feat: 全局鉴权守卫上线，46 个存量端点挂载权限点`。

---

### Task 6：拒绝审计

**交付物**：每次拒绝可追溯「谁、何时、哪个端点、缺哪个点、哪个机构」（FR-IAM-25、NFR-12）。

**文件**：
- 新建 `app/audit.py`
- 修改 `app/authz.py`
- 新建 `tests/test_audit.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `record_denial(*, user_id, institution_id, method, path_template, required, deny_type, detail, request_id) -> None` | 写 `sys_auth_audit_log`，`result = 'deny'` |
| 产出 | `record_grant_change(*, operator_id, target_user_id, role_code, before, after) -> None` | 管理变更留痕，`result = 'allow'`，`deny_type` 为 NULL；本模块只提供函数，调用方是模块 4 |
| 产出 | `attach_request_id(request) -> str` | 生成或透传 `X-Request-Id`，写入 `request.state.request_id` |

**要求**：

1. 写审计使用独立短事务，不复用业务连接（业务事务可能因异常回滚，审计不能跟着消失）。
2. 任何异常（表不存在、连接失败、字段超长）都被捕获并降级为标准错误日志，**不得向上抛**。
3. `detail` 截断到 512 字符。
4. `deny_type` 四值：`no_role`、`missing_permission`、`scope_denied`（模块 3 使用）、`invalid_context`。

- [ ] **步骤 1**：写 4 个测试：`test_denial_writes_row`（零角色用户请求 → 审计表新增 1 行，`deny_type = no_role`）、`test_missing_permission_recorded_with_code`（`required_permission` 为对应权限码）、`test_audit_failure_does_not_break_response`（把审计表改名后请求仍返回 403 而非 500）、`test_request_id_propagated`（响应头回显 `X-Request-Id`）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_audit.py -v`。期望：4 项 FAIL。
- [ ] **步骤 3**：实现 `app/audit.py` 与守卫内的调用点。
- [ ] **步骤 4**：运行同一命令。期望：4 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: 鉴权拒绝审计与请求 ID`。

---

### Task 7：`GET /me/permissions`

**交付物**：前端菜单与按钮的权限依据；不绑权限点，避免死锁（PRD 6.3 注）。

**文件**：
- 新建 `app/routers/auth.py`
- 修改 `app/main.py`（挂载路由 + `OPENAPI_TAGS` 追加一项）
- 修改 `app/binding.py`（加 1 条 `identity` 绑定）
- 新建 `tests/test_me_permissions.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `get_cached_context`、`available_institutions` | 来自 Task 1、3 |
| 产出 | `GET /api/v1/me/permissions` 响应 `data` 字段：`userId`、`institutionId`、`institutionContexts[]`、`roles[]`（含 `roleCode`/`roleName`/`scopeType`/`scopeId`）、`permissions[]`（权限码字符串）、`scopeType` | 无角色用户返回空数组而非 403 |

- [ ] **步骤 1**：写 3 个测试：`test_returns_permission_codes`（学生 → 32 个码，含 `trade:order:read_self`）、`test_roleless_user_gets_empty_lists`（200，`permissions` 为空数组，不 403）、`test_lists_available_institutions`（双机构用户 → 两个上下文）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_me_permissions.py -v`。期望：3 项 FAIL（路由不存在，返回 404）。
- [ ] **步骤 3**：实现路由。注意：本端点走 `identity` 分支，**不能**在守卫里因「无权限点」而拒绝。
- [ ] **步骤 4**：运行同一命令。期望：3 项 PASS。
- [ ] **步骤 5**：更新 `tests/test_api_route_coverage.py` 的 `EXPECTED_ROUTES`，加入 `("GET", "/api/v1/me/permissions")`，并把注释中的条数改为 54。
- [ ] **步骤 6**：运行 `uv run pytest tests/test_api_route_coverage.py tests/test_binding_consistency.py -v`。期望：全部 PASS。
- [ ] **步骤 7**：提交，信息 `feat: 新增 GET /me/permissions 输出权限与数据范围`。

---

### Task 8：测试夹具改造（R-01）

**交付物**：测试可声明式地造出「某角色、某范围」的用户；既有 6 个测试文件在鉴权开启后仍全绿。

**文件**：
- 修改 `tests/conftest.py`
- 修改 `tests/test_users_and_courses.py`、`test_orders_and_payments.py`、`test_learning_and_interactions.py`、`test_tickets.py`、`test_conversion.py`（仅在必要时）

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `grant_role(user_id: int, role_code: str, scope_type: str \| None = None, scope_id: int = 0) -> int` | 返回 `sys_user_role.id`；`scope_type` 缺省取角色默认 |
| 产出 | `revoke_role(grant_id: int) -> None` | 写撤销时间戳并 `invalidate_all()` |
| 产出 | `user_with_roles(*role_codes: str, scope_type: str \| None = None, scope_id: int = 0) -> int` | 工厂，建用户 + 授予 |
| 产出 | `roleless_user`（夹具） | 启用态、零角色的用户 ID |
| 产出 | `admin_headers`（夹具） | 超管请求头 |
| 产出 | `service_user_in_campus(campus_id: int) -> int` | 指定校区的客服用户 |
| 修改 | `headers(user_id)` | 保持不变，供既有测试继续使用 |

**改造策略**（这是本模块最容易低估的工作量）：

1. 先跑一遍 `uv run pytest tests/ -x`，列出所有 403 的测试。
2. 对每一条 403 判断根因：是「夹具用户缺角色」还是「测试本就在验证越权」。前者补授予，后者改成断言 403 并加注释说明这是新语义。
3. 授予必须通过 `grant_role` 写入，**不要**在测试里直接 `INSERT`——将来表结构变更时只需改一处。
4. 授予写在 `isolated_db_transaction` 的连接上，随测试回滚，不污染库。

- [ ] **步骤 1**：在 `conftest.py` 实现上表夹具。所有夹具内部调用 `app.authz.invalidate_all()`，否则同一测试内先授权后请求会读到旧缓存。
- [ ] **步骤 2**：运行 `uv run pytest tests/ -x -q`，记录失败清单到临时笔记（不提交）。
- [ ] **步骤 3**：逐条修复。对「学员访问自己的数据仍 403」这类现象，先确认 `backfill_grants` 是否已为测试用户授予 `student`。
- [ ] **步骤 4**：运行 `uv run pytest tests/ -q`。期望：全绿。
- [ ] **步骤 5**：新增 `tests/test_authz_regression.py`，包含 3 条「越权必须拒绝」的回归用例：学员访问他人订单 → 404；零角色用户调受控端点 → 403；匿名调用受控端点 → 401。这三条是 M1 的存在意义，不能只靠 AC 文档。
- [ ] **步骤 6**：运行 `uv run pytest tests/ -q`。期望：全绿。
- [ ] **步骤 7**：提交，信息 `test: 授权夹具改造，既有测试适配 RBAC`。

---

### Task 9：启动自检与 fail-fast

**交付物**：绑定缺失或权限点悬空时，服务**启动即失败**，而不是运行期 500（FR-IAM-14、FR-IAM-30）。

**文件**：
- 修改 `app/main.py`
- 新建 `app/checks.py`
- 修改 `Makefile`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `verify_bindings`、`verify_registry` | 来自 Task 4 与模块 1 |
| 产出 | `run_startup_checks(app) -> BindingReport` | 绑定校验 + 注册表校验，汇总问题 |
| 产出 | `python -m app.checks` | CI 与本地可单独执行的校验入口，退出码 0/1 |

**自检项**：

1. 每条注册路由都有绑定（否则 M1 阶段就等于漏挂了端点）。
2. 每条绑定都对应真实路由（防止重命名后残留死条目）。
3. 54 个权限点全部有承载（端点或作业动作）。
4. `sys_permission` 行数与 `Permission` 成员数一致（防止代码加了点但没导入）。
5. 上述任一项失败 → 启动抛异常并打印全部问题清单，不是只报第一条。

- [ ] **步骤 1**：实现 `app/checks.py`，把 Task 4 的校验函数与模块 1 的 `verify_registry` 组合成一份报告。
- [ ] **步骤 2**：在 `app/main.py` 增加启动钩子调用它；失败时抛 `RuntimeError` 并输出问题清单。
- [ ] **步骤 3**：写 3 个测试：`test_startup_passes_with_complete_bindings`、`test_cli_returns_nonzero_on_unbound_permission`（临时移除一个权限点的绑定）、`test_cli_lists_all_problems_not_first_only`（构造两个问题，断言输出含两条）。
- [ ] **步骤 4**：运行 `uv run pytest tests/ -q -k "startup or checks"`。期望：3 项 PASS。
- [ ] **步骤 5**：在 `Makefile` 增加 `check-authz` 目标（`uv run -m app.checks`），并加入 `help`。
- [ ] **步骤 6**：运行 `make check-authz`。期望：退出码 0，输出「未绑定端点 0 / 未声明路由 0 / 未承载权限点 0」。
- [ ] **步骤 7**：提交，信息 `feat: 鉴权启动自检，绑定缺失即失败`。

---

### Task 10：字面量检查与契约测试扩充

**交付物**：静态拦住「业务代码写权限码字面量」；契约测试同时覆盖路由集合与绑定集合。

**文件**：
- 新建 `tests/test_permission_literals.py`
- 修改 `tests/test_api_route_coverage.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `test_no_permission_literal_in_routers` | 扫描 `app/routers/*.py`，断言不出现形如 `域:资源:动作` 的字符串 |
| 产出 | `test_no_role_name_literal_in_routers` | 断言不出现 `role_category`、`role_code` 与角色名的比较（FR-IAM-13） |
| 产出 | `test_route_and_binding_sets_agree` | 路由期望集合与绑定表双向一致（NFR-13、AC-IAM-12） |

**扫描范围**：`app/routers/`、`app/authz.py`（只允许 `app/permissions.py`、`app/binding.py`、`tests/` 出现字面量）。

- [ ] **步骤 1**：写 `test_permission_literals.py`。用正则匹配 `"[a-z_]+:[a-z_]+:[a-z_]+"` 形态的字符串常量，命中即失败并打印文件名与行号。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_permission_literals.py -v`。期望：PASS（守卫方案下路由文件未改，天然无字面量）。若 FAIL，说明某处实现走了捷径，回头改。
- [ ] **步骤 3**：在 `test_api_route_coverage.py` 增加 `test_binding_matches_expected_routes`，直接复用 `app/binding.ROUTE_BINDINGS` 与 `EXPECTED_ROUTES` 做集合比较。
- [ ] **步骤 4**：运行 `uv run pytest tests/test_api_route_coverage.py -v`。期望：2 项 PASS。
- [ ] **步骤 5**：运行 `uv run ruff check app/ tests/` 与 `uv run pyright app/`。期望：无新增告警。
- [ ] **步骤 6**：提交，信息 `test: 权限字面量静态检查与契约双向校验`。

---

## 完成定义

- [ ] `uv run pytest tests/ -q` 全绿。
- [ ] `make check-authz` 输出零问题。
- [ ] `git diff --stat` 显示 `app/routers/` 下仅新增 `auth.py`，其余 12 个文件无改动。
- [ ] 手工验证三条线：匿名访问课程列表 200；学员访问他人订单 404；零角色用户访问任意受控端点 403。
- [ ] 单请求鉴权额外往返 ≤ 1（用测试统计 `get_connection` 次数证明，不靠人工观察）。

## 验收映射

| PRD 条目 | 证明 |
| --- | --- |
| FR-IAM-13 无角色判断 | Task 10 `test_no_role_name_literal_in_routers` |
| FR-IAM-14 未声明端点不得运行 | Task 9 启动自检 |
| FR-IAM-15 越权分级 | Task 5 401/403/404 三类断言 |
| FR-IAM-16 零角色兜底 | Task 5 `test_roleless_user_returns_403_no_role`；AC-IAM-07 |
| FR-IAM-17 匿名白名单 | Task 5 `test_anonymous_endpoints_pass_without_header`；AC-IAM-08 |
| FR-IAM-18 机构上下文取最窄 | Task 1 `test_multi_institution_defaults_to_narrowest` |
| FR-IAM-19 `_self` 叠加用户过滤 | 既有 SQL 已满足；Task 8 回归用例加断言 |
| FR-IAM-20 回调不接 RBAC | Task 5 `test_signature_endpoint_ignores_user_header` |
| FR-IAM-25 拒绝留痕 | Task 6 |
| FR-IAM-27 60 秒生效 | Task 3 TTL + Task 8 `revoke_role` 触发的版本失效 |
| FR-IAM-28/30 一致性与零破坏 | Task 4、Task 9、Task 10 |
| FR-IAM-31 鉴权开销 | Task 1 `test_single_query_per_resolution`、Task 5 `test_guard_reuses_resolved_context` |

**本模块不覆盖**：`campus` / `institution` 两档的实际判定（模块 3）；管理端点（模块 4）。完成后 46 个端点有了「能不能调」的答案，但还没有「能看多少」的答案——客服调退款详情仍会因为 `_scope` 权限点缺失而 403，这是正确行为，因为那些端点本就属 M5。
