# 权限数据模型 实施计划

> **⚠️ 已废止（2026-12-10）**：本计划服务于 RBAC 权限体系（5 张权限表 / 54 权限点 / 8 角色）。需求文档 `docs/education-need.md` 只定义学员、客服、运营三类角色，没有权限点概念；该体系连同后端 `src/` 已整体删除。本文仅作历史归档，不得作为实施依据。

> **文档状态**：基线 v1.0 · 2026-12-07 审核通过（AI 自审 + 负责人复核）。可作为实施依据；任何改动须重新走两段式复核。

> **给执行者**：这是 M1 的第一个模块，也是全部授权能力的地基。本计划不含任何代码与 DDL 语句；表结构以「字段清单 + 约束要点」表达，接口以签名表表达。按 Task 顺序执行，每个 Task 一次提交。

**目标**：建立 5 张权限域表、54 个权限点与 8 个角色的唯一事实源，并提供可重复执行的初始化与回填迁移，使「生成器跑完即权限齐备」，不依赖手工 SQL。

**架构**：权限点与角色矩阵以 Python 常量定义（`app/permissions.py`、`app/role_matrix.py`），数据库表是它们的运行时投影，种子脚本从常量导入而非反向读取。5 张表追加进既有的单文件 `sql/edu.sql`（项目无迁移框架，`init_db.py` 整体加载一个文件，不引入增量迁移）。角色授予由 L1 生成器在用户与档案落库后写入，回填迁移与生成器共用同一套授予规则。

**技术栈**：MySQL 8（utf8mb4，无时区列，全表 `yn` 软删除）· PyMySQL 1.1（无 ORM，参数化 SQL）· Python 3.12 · pytest 8

**需求基线**：`docs/prd/PROJECT_PRD_V3.md` — 第 5.3~5.6 节（概念模型、编码规范、权限点分组、角色矩阵）、第 7.2~7.4 节（新增表、种子）、FR-IAM-01、02、05、29、30、FR-GEN-01、07、附录 C、附录 D

**上游依赖**：无（本模块是全链路起点）

**下游消费者**：`鉴权执行引擎`（读表与常量）、`数据权限`（读授予记录）、`管理接口`（写授予与角色权限）、`客服作业`（P2 权限点）

---

## 全局约束

以下约束对每个 Task 都成立，不再逐条重复：

- 全表软删除：新增表除 `sys_auth_audit_log` 外均带 `yn TINYINT NOT NULL DEFAULT 1`；查询一律带 `yn = 1`。
- 无时区语义：`DATETIME` 不带时区，语义固定 `Asia/Shanghai`；时间由应用侧 `local_now()` 生成，禁止混用 UTC。
- 金额无关：本模块不涉及金额列。
- 枚举用注释声明：`VARCHAR` + `COMMENT '枚举：a,b,c'`，不用 `ENUM` 类型（BR-06）。
- 外键全量约束：显式 `FOREIGN KEY`，禁止仅靠应用层保证引用完整性。
- 权限点编号 `P001`~`P054` **一旦发布不复用、不重排**。
- 业务代码中不得出现权限码字面量，一律引用枚举成员（NFR-15）。
- 所有 SQL 参数化，动态拼接仅用于条件子句（NFR-09）。
- 存量 66 张表的字段与约束**不得改动**（FR-IAM-28、PRD 7.3）。

---

## 审查重点

以下五类问题最可能在实现中被漏掉，每一条都在对应 Task 里有专门断言。

| # | 失败模式 | 用户会看到什么 | 由谁钉住 |
| --- | --- | --- | --- |
| 1 | 种子重复执行产生重复绑定行 | 角色权限数从 32 涨到 64，授权范围静默扩大 | Task 4 幂等断言 |
| 2 | 多机构任职被回填成多条同 scope 授予 | 同一人在同一机构出现两条角色，撤销一条后仍有权限 | Task 5 唯一键断言 |
| 3 | `role_category` 出现未预期值（VARCHAR 无约束） | 该职员静默无角色，登录后所有端点 403 且无解释 | Task 5 未知值报错断言 |
| 4 | L1 里角色授予早于 `student_profile` 落库 | 学员全部没有 `student` 角色，学习类接口全 403 | Task 6 顺序断言 |
| 5 | 权限点编码拼写错误（如 `readself` 少下划线） | 启动不报错，上线后该端点恒 403，排查成本高 | Task 1 编码规范断言 + Task 3 与端点绑定的一致性 |

---

## 文件结构

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `app/permissions.py` | 新建 | 54 个权限点枚举、标记位、编号映射。全系统唯一权限码定义处 |
| `app/role_matrix.py` | 新建 | 8 个角色定义、角色→权限集合、`role_category` 映射。唯一角色矩阵定义处 |
| `sql/edu.sql` | 修改（追加） | 5 张权限域表 DDL，追加在 `student_profile` 之后 |
| `generate/rbac_seed.py` | 新建 | 注册表导入、授予回填、校验、CLI 入口。四条能力都幂等 |
| `generate/layers/layer1.py` | 修改 | 在生成 `student_profile` 之后调用角色授予，新增 `generate_user_roles()` |
| `generate/config.py` | 修改 | `LAYERS[1]["tables"]` 追加 4 张表（审计表不入生成清单） |
| `generate/layers/validations.py` | 修改 | `validate_layer1` 增加权限域断言 |
| `Makefile` | 修改 | 新增 `rbac` 目标 |
| `tests/test_permission_registry.py` | 新建 | 权限点常量与角色矩阵的纯单元测试 |
| `tests/test_rbac_schema.py` | 新建 | 表结构与约束断言（依赖已初始化的库） |
| `tests/test_rbac_seed.py` | 新建 | 种子、回填、幂等、校验报告 |

---

## 数据模型决定

以下 6 项是 PRD 未细化、但实现必须先定的决定。执行时不得自行更改。

| # | 决定 | 理由 |
| --- | --- | --- |
| D1 | 权限点在 `app/permissions.py` 定义为 `StrEnum`，成员值即权限码；数据库由枚举导入 | 满足 NFR-15「业务代码无字面量」与 FR-IAM-01「DB 为注册表」两者：代码侧有符号，DB 侧有数据 |
| D2 | `sys_user_role.revoked_at` **NOT NULL**，默认哨兵值 `9999-12-31 23:59:59` 表示「未撤销」 | MySQL 唯一键对 NULL 不去重，用 NULL 表达「未撤销」会让 `(user, role, scope)` 唯一约束失效 |
| D3 | `sys_user_role.scope_id` **NOT NULL DEFAULT 0**，0 表示无组织节点（`self` 与 `all` 档） | 同上，避免 NULL 破坏唯一键 |
| D4 | `sys_role` 增列 `max_scope_type`，与 `scope_type` 分开 | PRD 附录 D.2 区分「默认范围」与「可被授予的最宽范围」；FR-IAM-07 授予校验需要上限，FR-IAM-08「不超各角色上限」也依赖它 |
| D5 | 5 张表 DDL 追加进 `sql/edu.sql`，不引入增量迁移文件 | 项目无迁移框架，`init_db.py` 整体加载单文件并 DROP 重建；引入迁移体系超出本期范围 |
| D6 | 角色授予规则集中在 `generate/rbac_seed.py` 的单一函数，生成器与回填迁移都调用它 | 两条路径若各写一份规则，必然漂移；这是 FR-IAM-29「可重复执行」的前提 |

### 表 1：`sys_role`（角色定义）

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | BIGINT | PK, AUTO_INCREMENT | |
| `role_code` | VARCHAR(64) | NOT NULL, UNIQUE | `student` / `teacher` / … / `platform_admin` |
| `role_name` | VARCHAR(64) | NOT NULL | 中文名 |
| `scope_type` | VARCHAR(16) | NOT NULL, 注释枚举 `self,campus,institution,all` | 默认数据范围 |
| `max_scope_type` | VARCHAR(16) | NOT NULL, 同上枚举 | 可被授予的最宽范围 |
| `is_builtin` | TINYINT | NOT NULL DEFAULT 0 | 8 个预置为 1，不可物理删除 |
| `sort_no` | INT | NOT NULL DEFAULT 0 | 列表排序 |
| `remark` | VARCHAR(255) | NULL | |
| `yn` | TINYINT | NOT NULL DEFAULT 1 | 停用即置 0（FR-IAM-02） |
| `created_at` / `updated_at` | DATETIME | NOT NULL | |

### 表 2：`sys_permission`（权限点注册表）

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | BIGINT | PK | |
| `permission_no` | VARCHAR(8) | NOT NULL, UNIQUE | `P001`~`P054` |
| `permission_code` | VARCHAR(128) | NOT NULL, UNIQUE | `trade:order:read_self` |
| `permission_name` | VARCHAR(128) | NOT NULL | 中文名 |
| `domain` | VARCHAR(32) | NOT NULL | `course`/`marketing`/`trade`/`learning`/`interaction`/`service`/`user`/`system` |
| `resource` | VARCHAR(64) | NOT NULL | `order`/`payment`/`refund`/`ticket`/… |
| `action` | VARCHAR(64) | NOT NULL | `read`/`read_self`/`create_self`/`approve`/… |
| `flag_anonymous` / `flag_self` / `flag_scope` / `flag_admin` | TINYINT | NOT NULL DEFAULT 0 | 标记位决定鉴权分支 |
| `is_builtin` | TINYINT | NOT NULL DEFAULT 1 | |
| `sort_no` | INT | NOT NULL DEFAULT 0 | 按 `permission_no` 排序 |
| `yn` | TINYINT | NOT NULL DEFAULT 1 | |
| `created_at` / `updated_at` | DATETIME | NOT NULL | |

### 表 3：`sys_role_permission`（角色-权限绑定）

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | BIGINT | PK |
| `role_id` | BIGINT | NOT NULL, FK → `sys_role.id` |
| `permission_id` | BIGINT | NOT NULL, FK → `sys_permission.id` |
| `created_at` | DATETIME | NOT NULL |

唯一键 `(role_id, permission_id)`，天然保证幂等。

### 表 4：`sys_user_role`（用户角色授予）

| 字段 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | BIGINT | PK | |
| `user_id` | BIGINT | NOT NULL, FK → `sys_user.id` | |
| `role_id` | BIGINT | NOT NULL, FK → `sys_role.id` | |
| `scope_type` | VARCHAR(16) | NOT NULL, 枚举同上 | 本次授予的实际范围 |
| `scope_id` | BIGINT | NOT NULL DEFAULT 0 | 机构/校区 ID；0 表示无节点（D3） |
| `granted_by` | BIGINT | NULL, FK → `sys_user.id` | 系统回填时为 NULL |
| `granted_at` | DATETIME | NOT NULL | |
| `revoked_at` | DATETIME | NOT NULL DEFAULT 哨兵 | 撤销用时间戳（D2） |
| `revoke_reason` | VARCHAR(255) | NULL | |
| `created_at` / `updated_at` | DATETIME | NOT NULL | |

唯一键 `(user_id, role_id, scope_id, revoked_at)`；索引 `(user_id, revoked_at)`、`(role_id, revoked_at)`。

### 表 5：`sys_auth_audit_log`（鉴权审计，只追加）

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | BIGINT | PK |
| `user_id` | BIGINT | NULL（匿名拒绝时为 NULL） |
| `institution_id` | BIGINT | NULL |
| `request_id` | VARCHAR(64) | NULL |
| `http_method` / `path_template` | VARCHAR(16) / VARCHAR(255) | NOT NULL |
| `required_permission` | VARCHAR(128) | NULL |
| `result` | VARCHAR(16) | NOT NULL, 枚举 `allow,deny` |
| `deny_type` | VARCHAR(32) | NULL, 枚举 `no_role,missing_permission,scope_denied,invalid_context` |
| `detail` | VARCHAR(512) | NULL |
| `client_ip` | VARCHAR(64) | NULL |
| `created_at` | DATETIME | NOT NULL |

无 `yn`（日志只追加，PRD 7.1）；索引 `(user_id, created_at)`、`(path_template, created_at)`、`(result, created_at)`。

---

### Task 1：权限点常量注册表

**交付物**：54 个权限点的代码侧定义，可被导入、可枚举、可校验编码规范。

**文件**：
- 新建 `app/permissions.py`
- 新建 `tests/test_permission_registry.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `class Permission(StrEnum)`，54 个成员，成员值为权限码 | 成员名大写蛇形，如 `TRADE_ORDER_READ_SELF` |
| 产出 | `PERMISSION_ORDER: tuple[Permission, ...]` | 按 P001→P054 的顺序，编号由下标 +1 推导 |
| 产出 | `permission_no(p: Permission) -> str` | 返回 `P001` 形式 |
| 产出 | `FLAGS: dict[Permission, frozenset[str]]` | 取值集合 `{"anonymous","self","scope","admin"}` |
| 产出 | `ANONYMOUS_PERMISSIONS` / `SELF_PERMISSIONS` / `SCOPE_PERMISSIONS` / `ADMIN_PERMISSIONS` | 四个 `frozenset[Permission]`，从 `FLAGS` 派生 |

- [ ] **步骤 1**：按 PRD 附录 C 逐条抄录 54 个权限点，写入 `Permission` 与 `PERMISSION_ORDER`。抄录时保持 P001~P054 原序，不合并同编码多端点（如 P008 覆盖 `POST`/`DELETE` 两个端点）。
- [ ] **步骤 2**：写 `tests/test_permission_registry.py`，包含 6 个测试函数：
  - `test_member_count_is_54`：断言成员数 54。
  - `test_codes_unique_and_lowercase_snake`：断言编码唯一、全小写、形如 `域:资源:动作` 三段、无连续下划线。
  - `test_numbering_continuous`：断言 `PERMISSION_ORDER` 长度 54 且 `permission_no` 从 P001 连续到 P054 无跳号。
  - `test_suffix_matches_flags`：断言编码以 `_self` 结尾 ⇔ `self` 标记存在；以 `_scope` 结尾 ⇔ `scope` 标记存在。
  - `test_group_ranges`：断言 P001~P003 为 anonymous、P004~P035 为 self、P036~P045 为 scope、P046~P054 为 admin。
  - `test_domain_vocabulary`：断言语义域只取 PRD 5.4 列出的 8 个值。
- [ ] **步骤 3**：运行 `uv run pytest tests/test_permission_registry.py -v`。期望：6 项 FAIL，原因是 `app.permissions` 不存在。
- [ ] **步骤 4**：实现 `app/permissions.py`，只放常量与派生集合，不含任何函数逻辑（除 `permission_no` 的下标查找）。
- [ ] **步骤 5**：再运行同一命令。期望：6 项 PASS。
- [ ] **步骤 6**：运行 `uv run ruff check app/permissions.py tests/test_permission_registry.py`。期望：无告警。
- [ ] **步骤 7**：提交，信息 `feat: 新增 54 个权限点常量注册表`。

---

### Task 2：角色矩阵

**交付物**：8 个角色定义、角色→权限集、`role_category` 映射，与 PRD 附录 D 逐项一致。

**文件**：
- 新建 `app/role_matrix.py`
- 新建 `tests/test_role_matrix.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `Permission`、`ANONYMOUS_PERMISSIONS` | 来自 Task 1 |
| 产出 | `RoleDef`（不可变结构）：字段 `role_code: str`、`role_name: str`、`scope_type: str`、`max_scope_type: str`、`is_builtin: bool`、`sort_no: int` | |
| 产出 | `ROLE_DEFS: tuple[RoleDef, ...]`，长度 8 | 顺序即 `sort_no` |
| 产出 | `ROLE_PERMISSIONS: dict[str, frozenset[Permission]]` | 键为 `role_code` |
| 产出 | `ROLE_CATEGORY_MAPPING: dict[str, str]`，6 项 | `org_staff_role.role_category` → `role_code` |
| 产出 | `effective_permissions(role_codes: Iterable[str]) -> frozenset[Permission]` | 多角色取并集（FR-IAM-08） |
| 产出 | `max_scope_of(role_codes: Iterable[str]) -> str` | 取最宽但不超各角色 `max_scope_type`（FR-IAM-08） |

- [ ] **步骤 1**：写 `tests/test_role_matrix.py`，6 个测试函数：
  - `test_eight_roles`：断言 8 个角色，编码与 PRD 2.1 一致。
  - `test_permission_counts_match_appendix_d`：逐角色断言 32 / 33 / 35 / 34 / 41 / 40 / 49 / 54。
  - `test_student_is_subset_of_every_role`：断言 `student` 的 32 点包含于其余 7 个角色的权限集。
  - `test_platform_admin_holds_all`：断言 `platform_admin` 权限数 = 54 且等于全体权限点集合。
  - `test_anonymous_points_not_in_any_role`：断言 P001~P003 不出现在任何角色的权限集中（PRD 5.6 说明：匿名点不计入角色合计）。
  - `test_category_mapping_covers_six_values`：断言映射键恰为 `teacher`/`academic`/`sales`/`operations`/`service`/`management`，且值全部存在于 `ROLE_DEFS`。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_role_matrix.py -v`。期望：全部 FAIL（模块不存在）。
- [ ] **步骤 3**：实现 `app/role_matrix.py`。权限集合用区间 + 显式补集写法时，必须在文件内注明对应的 PRD 附录 D 行号，便于核对。
- [ ] **步骤 4**：运行同一命令。期望：6 项 PASS。
- [ ] **步骤 5**：补充两个派生函数测试：`test_union_of_roles`（`sales`+`service` → 并集且范围仍为 `campus`）、`test_max_scope_respects_ceiling`（`service` 的默认 `campus` 可被授到 `institution`，但不得超过）。
- [ ] **步骤 6**：运行 `uv run pytest tests/test_role_matrix.py -v`。期望：8 项 PASS。
- [ ] **步骤 7**：提交，信息 `feat: 新增 8 个预置角色与角色权限矩阵`。

---

### Task 3：5 张表的 DDL

**交付物**：`sql/edu.sql` 追加 5 张表，初始化后全库 71 张表。

**文件**：
- 修改 `sql/edu.sql`（追加到文件末尾）
- 新建 `tests/test_rbac_schema.py`

**接口**：

| 方向 | 名称 | 说明 |
| --- | --- | --- |
| 产出 | `sys_role`、`sys_permission`、`sys_role_permission`、`sys_user_role`、`sys_auth_audit_log` | 字段与约束见上文「数据模型决定」五张表 |

- [ ] **步骤 1**：按上文五张表字段清单追加 DDL。注意三点：`revoked_at` 的默认哨兵值、`scope_id` 的默认 0、`sys_auth_audit_log` 无 `yn`。
- [ ] **步骤 2**：写 `tests/test_rbac_schema.py`，5 个测试函数（直接查 `information_schema`）：
  - `test_table_count_is_71`：断言当前库表数 71。
  - `test_unique_keys_present`：断言 `sys_user_role` 有 `(user_id, role_id, scope_id, revoked_at)` 唯一键，`sys_role_permission` 有 `(role_id, permission_id)` 唯一键。
  - `test_foreign_keys_present`：断言 5 张表的外键数量与指向正确（`sys_user_role` 3 条、`sys_role_permission` 2 条）。
  - `test_revoked_at_not_null_with_sentinel`：断言 `revoked_at` 为 NOT NULL 且默认值为哨兵。
  - `test_audit_log_has_no_yn`：断言 `sys_auth_audit_log` 无 `yn` 列，其余 4 张表有。
- [ ] **步骤 3**：运行 `uv run init_db.py`。期望：日志显示初始化完成，无 SQL 错误。
- [ ] **步骤 4**：运行 `uv run pytest tests/test_rbac_schema.py -v`。期望：5 项 PASS。
- [ ] **步骤 5**：运行 `uv run pytest tests/test_api_route_coverage.py -v`。期望：PASS（确认新增表未影响既有契约）。
- [ ] **步骤 6**：提交，信息 `feat: 新增 5 张权限域表，全库 66 → 71`。

---

### Task 4：权限点与角色种子（幂等）

**交付物**：`seed_registry()` 与 CLI 子命令，连续执行两次结果不变。

**文件**：
- 新建 `generate/rbac_seed.py`
- 新建 `tests/test_rbac_seed.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `PERMISSION_ORDER`、`permission_no`、`FLAGS`、`ROLE_DEFS`、`ROLE_PERMISSIONS` | 来自 Task 1、2 |
| 产出 | `seed_registry(conn) -> RegistryCounts` | `RegistryCounts` 字段：`permissions: int`、`roles: int`、`role_permissions: int` |
| 产出 | `verify_registry(conn) -> VerifyReport` | `VerifyReport` 字段：`permission_count`、`role_count`、`bind_count`、`unknown_categories: list[str]`、`problems: list[str]` |
| 产出 | `main(argv: list[str]) -> int` | 子命令 `--registry` / `--backfill` / `--verify` / `--all` |

**幂等实现要求**（不写代码，但必须做到）：

1. 权限点按 `permission_no` 定位，存在则更新可变字段（名称、编码、域名、标记位、排序），不存在则插入。**不删除**库中多余行，而是记入 `problems`。
2. 角色按 `role_code` 定位，同样「存在则更新、不存在则插入」，`is_builtin` 只升不降。
3. 角色权限绑定按 `(role_id, permission_id)` 唯一键做「插入或忽略」，不先删后插——先删后插会在并发与中断时留下半成品。
4. `platform_admin` 的权限集为全量，允许随权限点增加而增长；其余 7 个角色的集合变更须记入 `problems` 提示人工确认（防止误改内置矩阵）。

- [ ] **步骤 1**：写 `tests/test_rbac_seed.py` 的前 4 个测试：
  - `test_seed_creates_54_permissions`：断言 `sys_permission` 行数 54，`permission_no` 连续。
  - `test_seed_creates_8_roles`：断言 `sys_role` 行数 8，全部 `is_builtin = 1`。
  - `test_seed_binds_318_rows`：断言 `sys_role_permission` 行数 318（32+33+35+34+41+40+49+54）。
  - `test_seed_is_idempotent`：连续执行两次，断言三次计数完全相同且 `problems` 为空。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_rbac_seed.py -v`。期望：FAIL（模块不存在）。
- [ ] **步骤 3**：实现 `seed_registry`。所有写操作在调用方传入的连接上执行，不在函数内自行提交（与 `generate/` 现有约定一致：连接由上层管理）。
- [ ] **步骤 4**：运行同一命令。期望：4 项 PASS。
- [ ] **步骤 5**：补充两个测试：`test_unknown_permission_reported`（库中手工插入一条 P099 后，`verify_registry` 的 `problems` 非空且指出该编号）、`test_role_permission_never_shrinks_silently`（手工删掉 `service` 的两个绑定后重跑，断言 `problems` 指出缺失而非静默补齐）。
- [ ] **步骤 6**：运行 `uv run pytest tests/test_rbac_seed.py -v`。期望：6 项 PASS。
- [ ] **步骤 7**：提交，信息 `feat: 权限点与角色种子导入，幂等可重跑`。

---

### Task 5：角色授予回填迁移

**交付物**：从既有 `staff_profile` / `student_profile` 回填角色授予，可重复执行不产生重复授予（FR-IAM-29、AC-IAM-13）。

**文件**：
- 修改 `generate/rbac_seed.py`（新增 `backfill_grants`）
- 修改 `tests/test_rbac_seed.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `ROLE_CATEGORY_MAPPING`、`ROLE_DEFS` | 来自 Task 2 |
| 产出 | `backfill_grants(conn, *, bootstrap_admin_user_id: int \| None = None) -> GrantCounts` | `GrantCounts` 字段：`staff_grants`、`student_grants`、`admin_grants`、`skipped`、`unknown_categories` |
| 产出 | `resolve_grant_scope(staff_row: Mapping[str, Any], role: RoleDef) -> tuple[str, int]` | 返回 `(scope_type, scope_id)` |

**授予规则**（必须逐条实现，顺序即优先级）：

1. `staff_profile.yn = 1` 且 `role_category` 在映射表中 → 授予同名角色。`scope_type` 取角色 `max_scope_type` 与「有 `campus_id` 则 `campus`、否则 `institution`」的交集下限；`scope_id` 取 `campus_id` 或 `institution_id`。
2. `teacher` 角色的 `max_scope_type` 是 `campus`（附录 D.2），但有 `campus_id` 为空的教师 → 退化为 `institution` 档，`scope_id` 取 `institution_id`。**这与 `max_scope_type` 冲突，必须在 `problems` 中记录降级次数**，不得静默。
3. `student_profile.yn = 1` 且该用户无 `staff_profile` → 授予 `student`，`scope_type = self`、`scope_id = 0`。有 `staff_profile` 且同时有 `student_profile` 的用户，两者都授予（一人可既是职员又是学员）。
4. `bootstrap_admin_user_id` 非空 → 授予 `platform_admin`，`scope_type = all`、`scope_id = 0`。
5. `role_category` 不在映射表 → 记入 `unknown_categories` 并在 CLI 中以非零退出码报告，**不猜测**映射。
6. 授予前先查同 `(user_id, role_id, scope_id)` 且 `revoked_at` 为哨兵的有效记录，存在则跳过。这是幂等的唯一手段（不能靠 `INSERT IGNORE`，因为唯一键含 `revoked_at`，每次撤销时间戳不同）。

- [ ] **步骤 1**：在 `tests/test_rbac_seed.py` 追加 5 个测试：
  - `test_every_staff_profile_has_one_grant`：断言 `staff_profile` 中 `yn=1` 的行数等于对应角色的有效授予数。
  - `test_every_student_has_student_role`：断言有 `student_profile` 且无 `staff_profile` 的用户全部持 `student`。
  - `test_backfill_idempotent`：连续执行两次，断言第二次 `staff_grants + student_grants = 0` 且总授予数不变。
  - `test_unknown_role_category_reported`：把某个 `staff_profile` 的 `role_category` 改成 `intern`，断言 `unknown_categories` 含该值且该用户未获得任何授予。
  - `test_teacher_without_campus_degrades`：构造 `campus_id` 为空的教师，断言获得 `institution` 档授予且 `problems` 记录降级。
- [ ] **步骤 2**：运行 `uv run init_db.py && uv run -m generate.main --profile smoke` 准备数据，再运行 `uv run pytest tests/test_rbac_seed.py -v`。期望：新增 5 项 FAIL。
- [ ] **步骤 3**：实现 `resolve_grant_scope` 与 `backfill_grants`。降级与未知值都通过返回值上报，不用日志代替返回值——CLI 与测试都要读它。
- [ ] **步骤 4**：运行同一命令。期望：11 项 PASS。
- [ ] **步骤 5**：手工验证幂等：执行 `uv run -m generate.rbac_seed --backfill` 两次，比较 `SELECT COUNT(*) FROM sys_user_role` 两次输出。期望：数值相同。
- [ ] **步骤 6**：提交，信息 `feat: 角色授予回填迁移，幂等可重跑`。

---

### Task 6：接入 L1 生成器

**交付物**：数据生成完毕后权限即齐备，L7 校验覆盖权限域（FR-GEN-01、07；PRD 7.4 末段）。

**文件**：
- 修改 `generate/layers/layer1.py`
- 修改 `generate/config.py`
- 修改 `generate/layers/validations.py`
- 修改 `tests/test_rbac_seed.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `seed_registry`、`backfill_grants` | 来自 Task 4、5 |
| 产出 | `Layer1Generator.generate_user_roles() -> int` | 返回写入的授予行数 |
| 产出 | `validate_layer1(conn) -> list[str]` 新增 5 条断言 | 返回问题列表，空列表表示通过 |

**执行顺序（不可调整）**：`sys_user` → `org_*` → `org_staff_role` → `staff_profile` → `student_profile` → `seed_registry` → `backfill_grants`。角色授予必须排在两个档案之后，因为授予依据来自档案。

- [ ] **步骤 1**：在 `generate/config.py` 的 `LAYERS[1]["tables"]` 末尾追加 `sys_role`、`sys_permission`、`sys_role_permission`、`sys_user_role`（`sys_auth_audit_log` 是运行期写入，不进生成清单）。
- [ ] **步骤 2**：在 `layer1.py` 的 `run()` 中，于 `student_profile` 生成之后调用 `generate_user_roles()`，并把返回值计入 `counts`。
- [ ] **步骤 3**：在 `validations.py` 的 `validate_layer1` 追加 5 条断言：
  - `sys_permission` 恰 54 行且编号连续；
  - `sys_role` 恰 8 行且全部 `is_builtin = 1`；
  - `sys_role_permission` 行数 = 各角色权限数之和；
  - 每个 `staff_profile.yn = 1` 的用户至少 1 条有效授予；
  - 不存在「有 `student_profile` 但无 `student` 角色」的用户。
- [ ] **步骤 4**：运行 `uv run init_db.py && uv run -m generate.main --profile smoke`。期望：L1 段落输出中 4 张权限表各有行数，L7 输出 `[OK] validation` 且无失败项。
- [ ] **步骤 5**：写 `test_l1_generates_roles_in_correct_order`：断言任意 `sys_user_role.granted_at` 不早于对应 `student_profile.created_at`（顺序断言的间接验证）。
- [ ] **步骤 6**：运行 `uv run pytest tests/test_rbac_seed.py -v`。期望：12 项 PASS。
- [ ] **步骤 7**：提交，信息 `feat: L1 生成器接入角色授予，L7 校验覆盖权限域`。

---

### Task 7：CLI 与 Makefile

**交付物**：一条命令完成「建表后导入注册表 + 回填授予 + 校验」。

**文件**：
- 修改 `generate/rbac_seed.py`（补 `main`）
- 修改 `Makefile`
- 修改 `tests/test_rbac_seed.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `main(argv) -> int` | `--registry`、`--backfill`、`--verify`、`--all`；`--verify` 有问题时返回 1 |
| 产出 | `make rbac` | 等价于 `uv run -m generate.rbac_seed --all` |

- [ ] **步骤 1**：实现 `main`，使用 `argparse`，输出三段摘要（注册表计数、授予计数、校验问题）。退出码约定：全部通过 0，`problems` 非空 1，参数错误 2。
- [ ] **步骤 2**：在 `Makefile` 增加 `rbac` 目标与 `help` 文案。
- [ ] **步骤 3**：写 3 个测试：`test_cli_all_returns_zero`、`test_cli_verify_returns_one_when_problem`、`test_cli_unknown_flag_returns_two`。
- [ ] **步骤 4**：运行 `make rbac`。期望：退出码 0，摘要显示 54 / 8 / 318。
- [ ] **步骤 5**：运行 `uv run pytest tests/test_rbac_seed.py -v`。期望：15 项 PASS。
- [ ] **步骤 6**：提交，信息 `feat: 新增 make rbac 一条命令完成注册表与授予初始化`。

---

### Task 8：文档同步

**交付物**：表清单与命令在两处开发文档中同步，避免后来者按 66 表或旧命令操作。

**文件**：
- 修改 `README.md`（表清单章节追加 5 张权限表）
- 修改 `CLAUDE.md`（命令区追加 `make rbac`，架构区注明权限域在 `app/permissions.py` 与 `app/role_matrix.py`）

- [ ] **步骤 1**：在 `README.md` 的表清单末尾追加 5 张表，标注「权限治理（V3 新增）」。
- [ ] **步骤 2**：在 `CLAUDE.md` 补充三条：`make rbac` 的用途、权限点定义位置、角色矩阵定义位置，并注明「不得在业务代码写权限码字面量」。
- [ ] **步骤 3**：运行 `git diff --stat`。期望：仅两个 Markdown 文件变更，无源码变更。
- [ ] **步骤 4**：提交，信息 `docs: 同步权限域表清单与 rbac 命令`。

---

## 完成定义

模块 1 视为完成，需同时满足：

- [ ] `uv run init_db.py && uv run -m generate.main --profile smoke` 全流程无失败，L7 输出 `[OK] validation`。
- [ ] `uv run pytest tests/test_permission_registry.py tests/test_role_matrix.py tests/test_rbac_schema.py tests/test_rbac_seed.py -v` 全绿（预计 34 项：注册表 6 + 角色 8 + 表结构 5 + 种子与迁移 15）。
- [ ] `uv run pytest tests/ -x` 全绿（既有 6 个测试文件未被破坏）。
- [ ] `make rbac` 可重复执行，第二次执行后 `SELECT COUNT(*) FROM sys_user_role` 与第一次相同。
- [ ] `uv run ruff check app/ generate/ tests/` 无告警。

## 验收映射

| PRD 条目 | 本模块的证明 |
| --- | --- |
| FR-IAM-01 权限点注册表 | Task 4 `test_seed_creates_54_permissions` |
| FR-IAM-02 角色须声明 `scope_type` | Task 2 `test_permission_counts_match_appendix_d` + 表 `sys_role.scope_type` |
| FR-IAM-05 内置 8 角色、权限数与附录 D 一致 | Task 2、Task 4 |
| FR-IAM-29 迁移可重复执行 | Task 5 `test_backfill_idempotent`、AC-IAM-13 |
| FR-IAM-30 一致性校验（数据侧） | Task 4 `verify_registry`、Task 7 CLI |
| FR-GEN-01/07 分层与校验 | Task 6 五条 `validate_layer1` 断言 |
| NFR-16 初始化与迁移幂等 | Task 4、5 的幂等测试 |

**本模块不覆盖**：端点的权限判定（模块 2）、数据范围判定（模块 3）、角色与授予的在线管理（模块 4）。模块 1 完成后系统授权行为**没有任何变化**——数据库里有权限数据，但还没有代码去读它。这是有意的分段，避免「表建了但判定错了」无法定位。
