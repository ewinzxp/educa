# 工程护栏 实施计划

> **更新说明（2026-12-10）**：文中「权限判定 / 数据范围 / `鉴权执行引擎` 前置」属于已删除的 RBAC 体系，不再适用；连接池、结构化日志与 CI 门禁的工程目标仍有效。现行范围以 `docs/education-need.md` 为准。

> **文档状态**：基线 v1.0 · 2026-12-07 审核通过（AI 自审 + 负责人复核）。可作为实施依据；任何改动须重新走两段式复核。

> **给执行者**：本模块不实现业务能力，只保证前四个模块的成果不被自身实现方式拖垮。连接池任务必须在 `鉴权执行引擎` 的性能断言之前完成，否则 P95 基线不稳定、断言忽高忽低。

**目标**：补齐三项被 PRD 点名为「已知短板」的工程能力——连接池（Q-07 / NFR-04）、结构化日志与请求 ID（NFR-11）、CI 门禁（NFR-13/16、FR-IAM-30），使并发、排障、回归三件事各有确定手段。

**架构**：连接池放在 `app/database.py` 的 `get_connection()` 之下，不改任何调用方——`fetch_one` / `fetch_all` / `execute` / `db_cursor` 四个入口保持不变，测试通过 monkeypatch `get_connection` 的既有做法继续有效。日志以中间件形式挂在应用外层，产出「一行一请求」的结构化记录，并把 `X-Request-Id` 写进 `request.state` 供鉴权审计复用。CI 通过 Makefile 目标串联，不引入额外服务。

**技术栈**：`DBUtils`（`PooledDB`，PyMySQL 官方兼容的同步池）· Python `logging` + `contextvars` · FastAPI 中间件 · Makefile · pytest 8

**需求基线**：`docs/prd/PROJECT_PRD_V3.md` — NFR-04（连接管理）、NFR-11（结构化日志）、NFR-13（契约）、NFR-16（幂等）、Q-07、R-06、R-12

**上游依赖**：无（可与模块 1 并行）

**下游消费者**：`鉴权执行引擎`（性能断言）、全部模块（排障）

---

## 全局约束

- 不得改变 `app/database.py` 四个公开入口的函数签名（`fetch_one` / `fetch_all` / `execute` / `executemany` / `db_cursor`）。
- 测试依赖 `conftest.py` 对 `get_connection` 的 monkeypatch 做事务隔离，池必须在其**之下**，不得绕过该接缝。
- 日志中不得出现数据库连接参数（`DB_CONFIG` 含密码）与完整 SQL 参数值。
- 统一响应包与既有端点行为零变更（NFR-13）。
- 新增依赖须写入 `pyproject.toml` 的 `dependencies` 并用 `uv lock` 更新锁文件。

---

## 审查重点

| # | 失败模式 | 用户会看到什么 | 由谁钉住 |
| --- | --- | --- | --- |
| 1 | 连接池放在 `db_cursor` 之外新建，或 `close()` 被改成真正关闭 | 每个请求仍然新建连接，池形同虚设；或测试事务隔离失效、脏数据落库 | Task 1 `test_pool_reuses_connections`、`test_transaction_rollback_still_works` |
| 2 | 池上限大于 MySQL `max_connections` | 压测时数据库报 `Too many connections`，比无池更糟 | Task 1 `test_pool_size_within_db_limit` |
| 3 | 长事务未提交，连接不归还 | 池在 20 个慢请求后耗尽，全站请求排队 | Task 1 `test_connection_returned_after_exception` |
| 4 | 日志把 SQL 参数原样打出 | 手机号、邮箱进入日志文件，属数据泄露 | Task 2 `test_logs_exclude_sql_params` |
| 5 | 幂等测试只跑一次就下结论 | 二次执行产生重复授予（R-12），上线后才暴露 | Task 3 `test_rbac_idempotent_across_two_full_runs` |

---

## 文件结构

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `app/db_pool.py` | 新建 | 池的创建与生命周期；只被 `app/database.py` 引用 |
| `app/database.py` | 修改 | `get_connection` 改为从池取，其余入口不动 |
| `app/logging_config.py` | 新建 | 日志格式、级别、`contextvars` 中的请求 ID |
| `app/middleware.py` | 新建 | 请求 ID 注入、耗时统计、访问日志 |
| `app/main.py` | 修改 | 注册中间件 |
| `pyproject.toml` / `uv.lock` | 修改 | 新增 `DBUtils` 依赖 |
| `Makefile` | 修改 | `lint` / `typecheck` / `test` / `ci` 目标 |
| `.github/workflows/ci.yml` | 新建 | CI 流水线定义 |
| `tests/test_db_pool.py` | 新建 | 池行为与事务隔离 |
| `tests/test_logging.py` | 新建 | 请求 ID、耗时、脱敏 |
| `tests/test_idempotency_guard.py` | 新建 | 初始化与种子重复执行 |

---

## 设计决定

| # | 决定 | 理由 |
| --- | --- | --- |
| D1 | 用 `DBUtils.PooledDB` 而非自研池 | 同步 PyMySQL 场景下自研池要处理归还、超时、断线重连、连接有效性检测四件事，自研成本远高于引入成熟库 |
| D2 | `PooledDB` 的 `creator` 指向 `pymysql.connect`，参数取既有 `DB_CONFIG` | 保持单一配置来源，不新增环境变量 |
| D3 | 池大小 `mincached = 5`、`maxcached = 20`、`maxconnections = 30`、`blocking = True`、`ping = 1` | 30 与 MySQL 默认 `max_connections = 151` 相比留足余量；`ping` 解决空闲连接被服务端断开的问题 |
| D4 | `db_cursor` 保持「`yield` → commit/rollback → `finally` 关闭」的结构不变 | 池化连接的 `close()` 是归还而非断开，语义正好衔接；改结构会破坏事务边界 |
| D5 | 请求 ID 用 `contextvars` 传递，不用参数透传 | 审计、日志、错误处理三处都要用，透传会污染全部函数签名 |
| D6 | 访问日志级别 `INFO`，异常日志 `ERROR`，默认不输出 SQL 文本 | SQL 文本在本项目里常含手机号查询条件；需要排查时用 DEBUG 临时开启 |
| D7 | CI 分三档：`lint`（ruff）→ `typecheck`（pyright basic）→ `test`（pytest + check-authz） | 分档失败能让开发者立刻知道是风格、类型还是行为问题 |
| D8 | 幂等测试用「两次完整跑 `init_db` + `generate` + `rbac`」而非单元级重复调用 | R-12 的成因是脚本组合，不是单个函数；只测函数会漏掉组合问题 |

---

### Task 1：连接池

**交付物**：并发 50 时连接数不随请求线性增长；测试事务隔离仍有效（NFR-04、Q-07）。

**文件**：
- 新建 `app/db_pool.py`
- 修改 `app/database.py`
- 修改 `pyproject.toml`
- 新建 `tests/test_db_pool.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `get_pool() -> PooledDB` | 惰性单例；首次调用时按 `DB_CONFIG` 建池 |
| 产出 | `close_pool() -> None` | 应用关闭时释放；测试可用 |
| 修改 | `get_connection() -> Connection` | 改为 `get_pool().connection()`，签名不变 |
| 产出 | `pool_stats() -> dict[str, int]` | `created`、`cached`、`in_use`（诊断用） |

**实施要点**：

1. `PooledDB` 的 `creator=pymysql.connect`，`**DB_CONFIG` 中 `autocommit=False` 保留。
2. `get_pool()` 用模块级变量 + 锁做惰性初始化，避免多线程重复建池。
3. 测试中的 `TransactionalConnection` 包装依赖 `get_connection` 被 monkeypatch，需确认 `db_cursor` 仍调用模块级 `get_connection`（而不是直接 `get_pool().connection()`）——这是最容易出错的一处。

- [ ] **步骤 1**：写 5 个测试：
  - `test_pool_reuses_connections`：连续 20 次 `fetch_one`，`pool_stats()["created"]` 不随次数线性增长。
  - `test_connection_returned_after_exception`：在 `db_cursor` 内抛异常 20 次后，仍能正常取到连接（不耗尽）。
  - `test_transaction_rollback_still_works`：既有 `isolated_db_transaction` 夹具下写入不落库。
  - `test_pool_size_within_db_limit`：`maxconnections` 小于数据库 `max_connections` 的 1/4。
  - `test_get_connection_signature_unchanged`：`inspect.signature` 与改造前一致（空参数）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_db_pool.py -v`。期望：5 项 FAIL 或 import 失败。
- [ ] **步骤 3**：在 `pyproject.toml` 加 `DBUtils>=3.1.0`，执行 `uv lock && uv sync`。
- [ ] **步骤 4**：实现 `app/db_pool.py`，把 `app/database.py` 的 `get_connection` 改为从池取。其余四个入口一行不改。
- [ ] **步骤 5**：运行 `uv run pytest tests/test_db_pool.py -v`。期望：5 项 PASS。
- [ ] **步骤 6**：运行 `uv run pytest tests/ -q`。期望：全绿（这一步是验证池没有破坏事务隔离，若不绿立即回退）。
- [ ] **步骤 7**：提交，信息 `perf: 引入连接池，单请求不再新建连接（Q-07）`。

---

### Task 2：结构化日志与请求 ID

**交付物**：每个请求一行结构化日志，含请求 ID、方法、路径、状态码、耗时；审计记录可复用同一 ID（NFR-11）。

**文件**：
- 新建 `app/logging_config.py`、`app/middleware.py`
- 修改 `app/main.py`、`app/audit.py`（读 `request.state.request_id`）
- 新建 `tests/test_logging.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `setup_logging(level: str = "INFO") -> None` | 幂等；重复调用不重复挂 handler |
| 产出 | `current_request_id() -> str \| None` | 从 `contextvars` 读，供审计与业务代码使用 |
| 产出 | `RequestContextMiddleware` | ASGI 中间件：生成/透传 `X-Request-Id`，记耗时，写访问日志，异常时记 `ERROR` 并附带请求 ID |
| 产出 | 日志字段：`request_id`、`method`、`path`、`status`、`duration_ms`、`user_id`（若已解析） | 单行 JSON 或 `key=value`，二选一后全局统一 |

**脱敏要求**：日志中不得出现 `DB_CONFIG` 的任何值、不得出现完整 SQL 文本与参数列表、不得出现请求体原文。

- [ ] **步骤 1**：写 5 个测试：
  - `test_request_id_generated_and_echoed`：响应头含 `X-Request-Id`。
  - `test_request_id_passthrough`：请求带 `X-Request-Id` 时原样返回。
  - `test_access_log_contains_duration`：捕获日志，断言含 `request_id` 与 `duration_ms`。
  - `test_audit_row_uses_same_request_id`：触发一次拒绝，审计行的 `request_id` 等于响应头值。
  - `test_logs_exclude_sql_params`：搜索日志内容，断言不含手机号样例串。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_logging.py -v`。期望：5 项 FAIL。
- [ ] **步骤 3**：实现日志配置与中间件，在 `app/main.py` 注册；`app/audit.py` 改为读 `current_request_id()`。
- [ ] **步骤 4**：运行同一命令。期望：5 项 PASS。
- [ ] **步骤 5**：手工验证：`uv run -m app.main` 后请求任意端点，终端出现一行含请求 ID 与耗时的日志；同一 ID 能在审计表中检索到。
- [ ] **步骤 6**：提交，信息 `feat: 结构化访问日志与请求 ID 透传`。

---

### Task 3：幂等护栏（R-12）

**交付物**：两次完整初始化不产生重复授予、不覆盖人工调整。

**文件**：
- 新建 `tests/test_idempotency_guard.py`
- 修改 `Makefile`（`ci` 目标包含该项）

- [ ] **步骤 1**：写 3 个测试：
  - `test_rbac_idempotent_across_two_full_runs`：`init_db` + `generate smoke` + `make rbac` 连续两次，第二次后 `sys_user_role` 行数不变（R-12）。
  - `test_manual_grant_survives_rerun`：手工授予一个自定义角色后重跑 `make rbac`，该授予仍存在（NFR-16 的「不覆盖人工调整」）。
  - `test_permission_registry_stable`：`sys_permission` 与 `sys_role_permission` 两次运行后行数不变。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_idempotency_guard.py -v`。期望：3 项 PASS 或暴露真实幂等缺陷。
- [ ] **步骤 3**：若有失败，回改模块 1 的 `backfill_grants` / `seed_registry`（本模块不改业务逻辑，只暴露问题）。
- [ ] **步骤 4**：提交，信息 `test: 初始化与种子重复执行幂等护栏`。

---

### Task 4：CI 门禁

**交付物**：一条命令跑完风格、类型、行为三档；CI 配置文件就位。

**文件**：
- 修改 `Makefile`
- 新建 `.github/workflows/ci.yml`
- 修改 `CLAUDE.md`（补命令说明）

**Makefile 目标**：

| 目标 | 内容 | 失败含义 |
| --- | --- | --- |
| `lint` | `uv run ruff check .` + `uv run ruff format --check .` | 风格问题 |
| `typecheck` | `uv run pyright app/` | 类型问题 |
| `test` | `uv run pytest tests/ -q` | 行为回归 |
| `check-authz` | `uv run -m app.checks` | 权限绑定不一致（模块 2 交付） |
| `ci` | 依次执行上述四项 | 任一失败即中断 |

**CI 配置要求**（不写 YAML 内容，只定要求）：

1. 触发：`push` 到 `main` 与所有 `pull_request`。
2. 服务：MySQL 8 容器，健康检查后执行 `uv run init_db.py` 与 `uv run -m generate.main --profile smoke`。
3. 环境变量：从仓库 Secrets 读 `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME`；**不得**把 `.env` 提交进仓库（现已在 `.gitignore`）。
4. 步骤顺序：`uv sync` → `make lint` → `make typecheck` → `make test` → `make check-authz`。
5. 缓存：`uv` 缓存目录，避免每次全量安装。

- [ ] **步骤 1**：补 `Makefile` 五个目标，`help` 同步。
- [ ] **步骤 2**：新建 `.github/workflows/ci.yml`，按上述五点编写。
- [ ] **步骤 3**：本地运行 `make lint`。期望：通过；若既有代码有历史告警，先在 `pyproject.toml` 的 ruff 配置里按规则忽略并注明原因，不要批量改代码。
- [ ] **步骤 4**：本地运行 `make typecheck`。期望：`basic` 模式下通过。
- [ ] **步骤 5**：本地运行 `make ci`。期望：四档全绿。
- [ ] **步骤 6**：推送后确认 GitHub Actions 首次运行结果，把结论记入 PR 描述。
- [ ] **步骤 7**：提交，信息 `chore: 补齐 lint/typecheck/test/check-authz 四档 CI 门禁`。

---

### Task 5：文档与运维说明

**交付物**：池参数、日志字段、CI 门禁在三处文档可查。

**文件**：
- 修改 `README.md`（运维章节：连接池参数、日志字段、`X-Request-Id`）
- 修改 `CLAUDE.md`（命令与目录结构）
- 修改 `docker/docker-compose.yaml`（若 MySQL 容器设置了 `max_connections`，与池上限对齐）

- [ ] **步骤 1**：README 补「运行时配置」一小节，列池参数与调优建议（`maxconnections` ≤ 数据库上限的 1/4）。
- [ ] **步骤 2**：README 补「排障」一小节：如何用 `X-Request-Id` 串起访问日志与审计记录。
- [ ] **步骤 3**：核对 `docker-compose.yaml` 的 MySQL 参数，如有 `max_connections` 则确保 ≥ 120。
- [ ] **步骤 4**：`git diff --stat` 确认无源码变更。
- [ ] **步骤 5**：提交，信息 `docs: 补充连接池、日志与 CI 运维说明`。

---

## 完成定义

- [ ] 并发 50 场景下 `pool_stats()["created"]` 稳定在 `maxcached` 附近，不随请求数线性增长。
- [ ] 任一请求可通过 `X-Request-Id` 在访问日志与 `sys_auth_audit_log` 中双向定位。
- [ ] `make ci` 四档全绿；GitHub Actions 首次运行通过。
- [ ] `uv run pytest tests/ -q` 全绿。
- [ ] 连续两次 `make gen`（或 `smoke`）+ `make rbac` 后权限表行数不变。

## 验收映射

| PRD 条目 | 证明 |
| --- | --- |
| NFR-04 连接池 | Task 1 `test_pool_reuses_connections` |
| NFR-11 结构化日志 + 请求 ID | Task 2 五个测试 |
| NFR-13 契约零破坏 | Task 1 `test_get_connection_signature_unchanged` + 全量测试 |
| NFR-16 初始化幂等 | Task 3 |
| Q-07 无池化 | Task 1 |
| R-06 连接耗尽 | Task 1 `test_connection_returned_after_exception` |
| R-12 重复授予 | Task 3 `test_rbac_idempotent_across_two_full_runs` |
| FR-IAM-31 鉴权开销 | 池就位后由模块 2 的性能断言证明 |

**本模块不覆盖**：业务逻辑、权限判定、数据范围。它只保证这些能力在并发与排障场景下不掉链子。
