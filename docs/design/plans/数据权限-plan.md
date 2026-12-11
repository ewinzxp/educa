# 数据权限 实施计划

> **⚠️ 已废止（2026-12-10）**：四档数据范围（self/campus/institution/all）属于 RBAC 权限体系，需求文档没有此概念，已整体删除。本文仅作历史归档。

> **文档状态**：基线 v1.0 · 2026-12-07 审核通过（AI 自审 + 负责人复核）。可作为实施依据；任何改动须重新走两段式复核。

> **给执行者**：本模块没有自己的端点，交付的是一组被模块 6 复用的查询构造器。验收靠直接调用与 SQL 断言，不靠 HTTP。执行前必须先完成 `鉴权执行引擎`（需要 `AuthContext` 与绑定表）。

**目标**：把「功能权限」的第二维——数据范围——做成可组合的 SQL 片段构造器，覆盖订单、支付、退款、工单、班次、学习记录六类资源的四档判定，且 `campus` 档不跨机构混算、聚合计数与明细同口径、归属断裂一律 404。

**架构**：`app/scope.py` 提供两件东西：一是 `resolve_scope_context()`，把用户的授权记录折叠成 `ScopeContext`（含生效范围档位、机构集合、校区集合）；二是每类资源一个 `*_scope_clause(scope, alias)`，返回 `(sql_fragment, params)`，由调用方拼进 `WHERE`。`self` 档不返回片段，改为强制追加 `user_id = 当前用户`（FR-IAM-19 的延伸：范围档位不能替代归属过滤）。所有片段以 `EXISTS` 子查询表达，不改变主查询的 `JOIN` 结构，避免影响既有查询的分页与计数。

**技术栈**：MySQL 8（`IN` + `EXISTS`，索引集中在 `series_cohort`、`order_item`）· PyMySQL 1.1（参数化）· Python 3.12 · pytest 8

**需求基线**：`docs/prd/PROJECT_PRD_V3.md` — 第 5.7 节（四档）、5.10 节（多机构歧义）、5.11 节（六条归属链路）、FR-IAM-21~24、AC-IAM-04、05、NFR-05

**上游依赖**：`权限数据模型`（`sys_user_role`）、`鉴权执行引擎`（`AuthContext`、机构上下文头）

**下游消费者**：`客服作业`（全部 11 个作业端点的范围过滤）

---

## 全局约束

- 越权对外表现为 **404**，复用原资源的「不存在」错误码，**不得**返回 403（D-05）。
- 归属无法判定（孤儿数据、中间对象缺失）→ 404，不得 500，不得放行（FR-IAM-24）。
- 片段必须参数化，`IN` 列表用占位符展开，不得字符串拼接 ID（NFR-09）。
- 聚合查询的 `COUNT` 与明细查询必须复用同一片段（FR-IAM-23）。
- 范围判定与主查询在同一次数据库往返内完成，不得「先查明细再回查权限」（NFR-05）。
- `campus` 档的校区集合必须由「授予记录 + 该校区所属机构」联合推导，不得按 `campus_code` 或「校区序号」匹配（FR-IAM-22）。

---

## 审查重点

| # | 失败模式 | 用户会看到什么 | 由谁钉住 |
| --- | --- | --- | --- |
| 1 | `campus` 档按 `campus_id` 直接比对，但两个机构的校区恰好同号 | A 机构客服看到 B 机构同号校区的退款，跨机构数据泄露 | Task 2 `test_campus_scope_not_mixed_across_institutions` |
| 2 | 列表过滤了明细但 `total` 仍按全量统计 | 页面显示「共 120 条」，翻到第 6 页却是空 | Task 6 `test_total_matches_filtered_list` |
| 3 | 订单的机构用自身列、退款却按链路推导，两者口径不一 | 同一笔业务在订单列表可见、在退款列表不可见 | Task 3 `test_self_institution_column_matches_chain` |
| 4 | 线上班次 `campus_id` 为空时直接判为范围外 | 线上班次相关的退款/工单，客服全部看不到，且无任何提示 | Task 7 `test_online_cohort_degrades_to_institution` |
| 5 | 孤儿数据（`order_item.cohort_id` 指向不存在的班次）触发 `KeyError` | 500 而非 404，且日志里没有可定位信息 | Task 5 `test_orphan_chain_returns_404` |

---

## 文件结构

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `app/scope.py` | 新建 | `ScopeContext`、四档枚举、六条归属链路片段、聚合口径 |
| `app/audit.py` | 修改 | 增加范围降级记录入口（`scope_downgrade`） |
| `tests/factories_rbac.py` | 新建 | 最小构造器：机构、校区、用户、职员档案、班次、订单、明细、退款 |
| `tests/conftest.py` | 修改 | 复用模块 2 夹具，追加范围相关夹具 |
| `tests/test_scope_resolution.py` | 新建 | 上下文折叠、最窄默认、机构集合 |
| `tests/test_scope_clauses.py` | 新建 | 六条链路的 SQL 片段行为 |
| `tests/test_scope_aggregates.py` | 新建 | 聚合口径、降级、孤儿数据 |

---

## 设计决定

| # | 决定 | 理由 |
| --- | --- | --- |
| D1 | 片段统一返回 `(fragment, params)` 二元组，片段内用调用方传入的表别名 | 调用方（模块 6）的表别名各不相同，写死别名会导致无法复用 |
| D2 | `institution` 档优先用资源自身的 `institution_id` 列（`order`/`payment_record`/`refund_request`/`service_ticket` 均有） | 该列有索引、已在生成时与链路对齐；用 `EXISTS` 子查询会退化为主键回表 + 子查询双重扫描 |
| D3 | `campus` 档只能走链路（`order_item → series_cohort.campus_id`），因为这些表没有 `campus_id` 列 | 没有更短路径 |
| D4 | `self` 档不产生片段，由调用方追加 `user_id = %s` | `self` 是归属过滤而非范围过滤；若也做成 `EXISTS`，会让既有 `WHERE user_id` 索引失效 |
| D5 | 校区集合在 `ScopeContext` 内是全局 ID 集合，但推导时强制按「授予 → 校区 → 所属机构 = 当前机构」过滤 | 校区 ID 全局唯一，混算风险发生在推导阶段而非比较阶段（FR-IAM-22） |
| D6 | 降级（线上班次无校区）在 `ScopeContext` 上标记 `degraded: bool` 与原因，由调用方决定是否写审计 | 降级是业务含义，写不写审计取决于端点重要程度，不能硬编码在片段里 |
| D7 | 孤儿数据判定放在片段内（`EXISTS` 天然把断链行排除），而不是查完再判 | 查完再判需要额外一次查询，且无法覆盖分页场景 |

---

### Task 1：`ScopeContext` 与四档

**交付物**：给定用户与机构上下文，得到可用于过滤的范围上下文。

**文件**：
- 新建 `app/scope.py`
- 新建 `tests/test_scope_resolution.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `AuthContext`、`available_institutions` | 来自 `app/authz.py` |
| 产出 | `class ScopeTier(StrEnum)`：`self` / `campus` / `institution` / `all` | 与 `sys_role.scope_type` 取值一致 |
| 产出 | `ScopeContext`（不可变结构）字段：`user_id: int`、`tier: ScopeTier`、`institution_ids: frozenset[int]`、`campus_ids: frozenset[int]`、`degraded: bool`、`degrade_reason: str \| None` | |
| 产出 | `resolve_scope_context(user_id: int, institution_id: int \| None) -> ScopeContext` | 内部复用 `get_cached_context` |
| 产出 | `tier_allows(scope, required: ScopeTier) -> bool` | 档位包含关系判定（`all` ⊇ `institution` ⊇ `campus` ⊇ `self`） |

**折叠规则**：

1. 从 `AuthContext.grants` 取实际授予的 `(role_code, scope_type, scope_id)`。
2. `tier` 取所有授予中最宽的档位（`all` > `institution` > `campus` > `self`），但不超 `AuthContext.scope_type`。
3. `institution_ids`：`scope_type = institution` 的 `scope_id`；`scope_type = campus` 的授予通过校区反查所属机构；`all` 档为空集合（表示不限）；`self` 档为空集合。
4. `campus_ids`：仅 `scope_type = campus` 的 `scope_id`，且该校区所属机构必须等于 `AuthContext.institution_id`（未指定上下文时用默认机构）。
5. `tier = all` 时 `institution_ids`、`campus_ids` 均为空且片段返回恒真。

- [ ] **步骤 1**：写 `tests/test_scope_resolution.py` 的 5 个测试：
  - `test_student_is_self_tier`：学生 → `tier = self`，机构与校区集合均为空。
  - `test_service_is_campus_tier`：客服（校区授予）→ `tier = campus`，`campus_ids` 恰为该校区。
  - `test_academic_is_institution_tier`：教务 → `tier = institution`，`institution_ids` 恰为该机构。
  - `test_admin_is_all_tier`：超管 → `tier = all`，两集合为空。
  - `test_tier_allows_ordering`：断言包含关系，`self` 只允许 `self`，`campus` 允许 `self` 与 `campus`。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_scope_resolution.py -v`。期望：5 项 FAIL。
- [ ] **步骤 3**：实现 `resolve_scope_context`。用一次 SQL 把授予与校区-机构关系取回，不要逐个机构循环查。
- [ ] **步骤 4**：运行同一命令。期望：5 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: 数据范围上下文与四档折叠`。

---

### Task 2：校区集合不跨机构混算

**交付物**：两个机构存在同编码（甚至同序号）校区时，范围判定不串。

**文件**：
- 修改 `app/scope.py`
- 新建 `tests/factories_rbac.py`
- 修改 `tests/test_scope_resolution.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `tests/factories_rbac.py: create_institution(name) -> int`、`create_campus(institution_id, campus_code) -> int`、`create_staff(user_id, institution_id, campus_id, role_code) -> int` | 返回主键；均在当前测试事务内写入，随回滚消失 |

- [ ] **步骤 1**：实现 `tests/factories_rbac.py` 的三个构造器与会话级的简单主键分配器（避免与既有生成数据撞号，用 `MAX(id) + n` 起算）。
- [ ] **步骤 2**：写 `test_campus_scope_not_mixed_across_institutions`：建机构 A、B，各建 `campus_code = 'C01'`，A 的客服授予 A 的校区。断言 `ScopeContext.campus_ids` 只含 A 的校区 ID，不含 B 的。
- [ ] **步骤 3**：写 `test_institution_scope_excludes_other_institution`：A 的教务授予机构 A，断言 `institution_ids` 恰为 `{A}`。
- [ ] **步骤 4**：运行 `uv run pytest tests/test_scope_resolution.py -k "mixed or excludes" -v`。期望：2 项 FAIL（实现尚未按机构过滤）。
- [ ] **步骤 5**：在 `resolve_scope_context` 中补机构过滤：校区授予必须 `JOIN org_campus ON org_campus.id = scope_id AND org_campus.institution_id = 当前机构`。
- [ ] **步骤 6**：运行同一命令。期望：2 项 PASS。
- [ ] **步骤 7**：提交，信息 `feat: 校区范围按机构隔离，防止跨机构混算`。

---

### Task 3：六条归属链路片段

**交付物**：订单、支付、退款、工单、班次、学习记录各一个片段构造器，`self` / `campus` / `institution` 三档行为符合 PRD 5.11。

**文件**：
- 修改 `app/scope.py`
- 新建 `tests/test_scope_clauses.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `order_scope_clause(scope, alias: str) -> tuple[str, list[Any]]` | `institution` 用 `alias.institution_id`；`campus` 经 `order_item → series_cohort` |
| 产出 | `payment_scope_clause(scope, alias: str) -> tuple[str, list[Any]]` | 同上，经 `order` |
| 产出 | `refund_scope_clause(scope, alias: str) -> tuple[str, list[Any]]` | `institution` 用自身列；`campus` 经 `order_item` |
| 产出 | `ticket_scope_clause(scope, alias: str) -> tuple[str, list[Any]]` | `institution` 用自身列，为空时回退经 `order_item`；`campus` 经 `order_item` |
| 产出 | `cohort_scope_clause(scope, alias: str) -> tuple[str, list[Any]]` | 直接 `alias.campus_id` / `alias.institution_id` |
| 产出 | `learning_scope_clause(scope, alias: str) -> tuple[str, list[Any]]` | 经 `session → series_cohort` |
| 产出 | `SCOPE_CLAUSES: dict[str, Callable]` | 资源名 → 构造器，供模块 6 按资源名取用 |

**`all` 档约定**：返回 `("1 = 1", [])`。调用方无需特判，但片段必须显式返回而不是 `None`，否则拼接处要写分支。

**门店级注意**：`institution` 档对 `order_item` 子查询不适用——`order_item.institution_id` 存在，可直接用。只有 `campus` 档必须走到 `series_cohort`。

- [ ] **步骤 1**：写 `tests/test_scope_clauses.py` 的 12 个测试（每资源三档）：如 `test_order_self_clause`、`test_order_campus_clause`、`test_order_institution_clause`，其余五种资源同理。断言两件事：片段包含预期的表名与列名；参数列表长度与占位符数一致。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_scope_clauses.py -v`。期望：12 项 FAIL。
- [ ] **步骤 3**：实现六个构造器。`campus` 档统一写成 `EXISTS (SELECT 1 FROM order_item ... JOIN series_cohort ... WHERE ... AND campus_id IN (...))`，`IN` 列表为空时返回恒假（`1 = 0`），避免生成 `IN ()` 语法错误。
- [ ] **步骤 4**：运行同一命令。期望：12 项 PASS。
- [ ] **步骤 5**：写 `test_self_institution_column_matches_chain`：抽样 50 条 `order`，断言 `order.institution_id` 等于经 `order_item → series_cohort.institution_id` 推导的值（数据质量断言，为 D2 的正确性兜底）。
- [ ] **步骤 6**：运行 `uv run pytest tests/test_scope_clauses.py -v`。期望：13 项 PASS。
- [ ] **步骤 7**：提交，信息 `feat: 六类资源的数据范围 SQL 片段`。

---

### Task 4：`self` 档强制归属过滤

**交付物**：`self` 档不因「有权限点」而放行他人数据（FR-IAM-19）。

**文件**：
- 修改 `app/scope.py`
- 修改 `tests/test_scope_clauses.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `self_clause(scope, alias: str, column: str = "user_id") -> tuple[str, list[Any]]` | 恒返回 `alias.column = %s` 与本用户 ID，**不因 `tier` 而改变** |
| 产出 | `require_self_ownership(scope, owner_user_id: int) -> None` | 详情类端点用：归属不符抛 404（复用 `not_found`） |

- [ ] **步骤 1**：写 3 个测试：`test_self_clause_always_filters_user`（即便 `tier = all`，`self_clause` 仍返回 `user_id = %s`）、`test_self_ownership_mismatch_raises_404`、`test_self_ownership_match_passes`。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_scope_clauses.py -k self -v`。期望：3 项 FAIL。
- [ ] **步骤 3**：实现。注意 `require_self_ownership` 的错误码必须由调用方传入（不同资源有不同的 `*_NOT_FOUND`），函数只决定「是否抛」与状态码。
- [ ] **步骤 4**：运行同一命令。期望：3 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: self 档强制归属过滤，不因授权而放行他人数据`。

---

### Task 5：孤儿数据与断链

**交付物**：归属链任一环缺失时判为范围外，返回 404 而非 500（FR-IAM-24）。

**文件**：
- 修改 `app/scope.py`
- 修改 `tests/test_scope_clauses.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `assert_visible(scope, resource: str, resource_id: int, not_found_code: str) -> None` | 直接以片段查询该资源是否在范围内；不在或链路断裂 → 抛 404 |
| 产出 | `visibility_exists_sql(resource: str, id_column: str) -> str` | 返回可用于 `EXISTS` 判定的骨架 SQL（不含参数） |

- [ ] **步骤 1**：写 3 个测试：`test_orphan_chain_returns_404`（构造 `order_item.cohort_id` 指向不存在班次，客服查询退款 → 404）、`test_missing_order_item_returns_404`（工单的 `order_item_id` 指向不存在明细）、`test_assert_visible_never_raises_500`（批量遍历 100 条随机 ID，断言抛出的永远是 `AppError` 而非其他异常）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_scope_clauses.py -k "orphan or missing or visible" -v`。期望：3 项 FAIL。
- [ ] **步骤 3**：实现 `assert_visible`。要点：查询用 `SELECT 1 ... LIMIT 1`，只判存在性不取字段；捕获 `pymysql` 异常转成 404 并记录 `scope_denied` 审计（`detail` 写明「归属链断裂」）。
- [ ] **步骤 4**：运行同一命令。期望：3 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: 归属链断裂判为范围外，统一 404`。

---

### Task 6：聚合口径

**交付物**：列表的 `total` 与 `list` 同口径（FR-IAM-23）。

**文件**：
- 修改 `app/scope.py`
- 新建 `tests/test_scope_aggregates.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `scope_count(scope, resource: str, base_sql: str, base_params: list[Any], alias: str) -> int` | 在 `base_sql` 外套 `SELECT COUNT(*)`，强制追加范围片段 |
| 产出 | `apply_scope(scope, resource: str, where: list[str], params: list[Any], alias: str) -> None` | 原地追加片段与参数，供列表与计数共用同一 `where` 列表 |

**要点**：`apply_scope` 必须**原地修改**传入的两个列表，而不是返回新列表——这是保证「列表与计数调用同一份条件」的最简手段；若返回副本，调用方很容易只用一份。

- [ ] **步骤 1**：写 3 个测试：`test_total_matches_filtered_list`（客服校区范围下，`total` 等于 `len(list)` 当页为全量时）、`test_apply_scope_mutates_in_place`（调用后原列表变长）、`test_all_tier_adds_only_tautology`（`all` 档 `total` 与无过滤一致）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_scope_aggregates.py -v`。期望：3 项 FAIL。
- [ ] **步骤 3**：实现两个函数。
- [ ] **步骤 4**：运行同一命令。期望：3 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: 聚合计数与明细同口径`。

---

### Task 7：线上班次降级

**交付物**：`series_cohort.campus_id` 为空时，`campus` 档退化为 `institution` 档，并在审计中记录降级原因（PRD 5.11 共性要求 3）。

**文件**：
- 修改 `app/scope.py`
- 修改 `app/audit.py`
- 修改 `tests/test_scope_aggregates.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `ScopeContext.degraded: bool` / `degrade_reason: str \| None` | 由片段构造时探测：若 `campus` 档且候选资源的班次 `campus_id` 为空，则置位 |
| 产出 | `audit.record_scope_downgrade(*, user_id, resource, resource_id, institution_id) -> None` | `deny_type = scope_denied`，`detail = "cohort_campus_null"` |

**探测方式**：片段本身无法预知某行是否降级。因此降级写入发生在「行级判定」处：`assert_visible` 在 `campus` 档查询到「机构命中但校区为空」时，追加一次 `institution` 档判定并记录降级。

- [ ] **步骤 1**：写 3 个测试：`test_online_cohort_degrades_to_institution`（班次 `campus_id = NULL`，客服校区档查询其退款 → 200/可见）、`test_degradation_writes_audit`（审计表新增一条 `detail = cohort_campus_null`）、`test_offline_cohort_not_degraded`（有校区时不写降级审计）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_scope_aggregates.py -k degrade -v`。期望：3 项 FAIL。
- [ ] **步骤 3**：实现二段判定：先按 `campus` 片段查，未命中时若资源所属班次 `campus_id IS NULL` 且 `institution` 档命中，则放行并记降级。
- [ ] **步骤 4**：运行同一命令。期望：3 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: 线上班次 campus 档降级为 institution 档并留痕`。

---

### Task 8：与模块 6 的接口演练

**交付物**：用一个临时测试路由验证「模块 6 只需三行调用」的接入形态，确认接口够用且不需要回头改 `app/scope.py`。

**文件**：
- 新建 `tests/test_scope_integration.py`
- 修改 `app/scope.py`（仅在演练暴露接口缺口时）

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `resolve_scope_context` + `apply_scope` + `assert_visible` 三件套 | 模块 6 的每个作业端点只调这三个 |

- [ ] **步骤 1**：写一个不注册进 `app` 的临时路由（仅测试内构造 `TestClient`），处理器做：解析上下文 → 拼条件 → 查询 → 返回 `{list, total}`。
- [ ] **步骤 2**：写 3 个测试：`test_campus_service_sees_only_own_campus`、`test_institution_manager_sees_whole_institution`、`test_cross_campus_detail_returns_404`。
- [ ] **步骤 3**：运行 `uv run pytest tests/test_scope_integration.py -v`。期望：3 项通过或暴露缺口。
- [ ] **步骤 4**：若暴露缺口（例如需要「按资源 ID 批量判范围」），在 `app/scope.py` 补函数并在此 Task 内一并提交，不留到模块 6。
- [ ] **步骤 5**：运行 `uv run pytest tests/ -q`。期望：全绿。
- [ ] **步骤 6**：提交，信息 `test: 数据范围与端点接入形态演练`。

---

## 完成定义

- [ ] `uv run pytest tests/test_scope_resolution.py tests/test_scope_clauses.py tests/test_scope_aggregates.py tests/test_scope_integration.py -q` 全绿（预计 35 项：上下文 7 + 片段 19 + 聚合 6 + 接入 3）。
- [ ] `uv run pytest tests/ -q` 全绿（确认未影响既有端点）。
- [ ] `git diff --stat` 显示 `app/routers/` 下无改动——本模块不新增端点。
- [ ] 手工验证：A 校区客服查 B 校区退款 → 404；A 机构管理者查本机构全部退款 → 200 且 `total` 与明细一致。

## 验收映射

| PRD 条目 | 证明 |
| --- | --- |
| FR-IAM-21 六条归属链路 | Task 3 十二个片段测试 + `SCOPE_CLAUSES` 覆盖六资源 |
| FR-IAM-22 不跨机构混算 | Task 2 `test_campus_scope_not_mixed_across_institutions`；AC-IAM-05 |
| FR-IAM-23 聚合同口径 | Task 6 `test_total_matches_filtered_list` |
| FR-IAM-24 断链 404 | Task 5 `test_orphan_chain_returns_404` |
| AC-IAM-04 跨校区阻断 | Task 8 `test_cross_campus_detail_returns_404` |
| NFR-05 单次往返 | Task 1 一次 SQL 折叠 + Task 3 片段内 `EXISTS`（不额外查询） |

**本模块不覆盖**：作业端点的注册与权限点（模块 6）。完成后系统具备「按范围查」的能力，但还没有任何端点使用它——因为 `_scope` 权限点对应的端点属 M5。这是与 PRD 5.5 节「P2 空转授权」一致的有意安排。
