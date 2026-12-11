# RBAC 模块单元测试报告

> **⚠️ 已废止（2026-12-10）**：本报告针对 `src/rbac/` 的 RBAC 单元测试。该模块与 11 个测试文件已整体删除，报告仅作历史归档。

| 项目 | 内容 |
|---|---|
| 被测模块 | `src/rbac`（RBAC 权限域） |
| 后端根目录 | `src/`（`rbac`、`core`、`db`、`main` 均为顶层包） |
| 技术栈 | Python 3.13.14 · FastAPI 0.165.2 · SQLAlchemy 2.1.10 · Pydantic 2.14.4 |
| 测试框架 | pytest 9.2.0 + pytest-cov 7.1.0 |
| 数据库 | SQLite 3（MVP）；上线切 MySQL 8，见第 7 章 |
| 用例总数 | **213**（通过 213 / 失败 0 / 跳过 0） |
| 语句覆盖率 | **93%**（1812 语句 / 未覆盖 119） |
| 执行耗时 | 8.48 s |
| 执行日期 | 2026-12-08 |
| 运行平台 | Windows 11 (10.0.26100) |

## 1. 结论

RBAC 模块的单元测试全部通过，`guard`（鉴权守卫）、`deps`（依赖注入）、`permissions`（权限点注册表）、
`main`（应用装配）等关键路径达到或接近 100% 覆盖。测试过程中发现并修复了 **6 处实现缺陷**，
其中 2 处属于越权或数据污染级别（详见第 6 章），均已补充回归用例。

未覆盖的 7% 集中在 CLI 入口（`db/bootstrap.py`、`rbac/checks.py` 的 `main()`）与日志/时区工具，
与授权判定无关，逐项说明见第 5.2 节。

## 2. 运行方式

```bash
# 全量
src/.venv/Scripts/python.exe -m pytest src/rbac/tests

# 带覆盖率（配置见 pyproject.toml 的 [tool.coverage.*]）
src/.venv/Scripts/python.exe -m pytest src/rbac/tests --cov --cov-report=term-missing

# 单文件
src/.venv/Scripts/python.exe -m pytest src/rbac/tests/test_guard_branches.py
```

`pyproject.toml` 已配置 `pythonpath = ["src"]`、`testpaths = ["src/rbac/tests"]`，
且 `[tool.coverage.run]` 排除 `*/rbac/tests/*`，因此覆盖率统计的是被测源码而非测试自身。

实际输出（末尾摘要）：

```
TOTAL                            1812    119    93%
213 passed, 1 warning in 8.48s
```

唯一告警是 `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated`，
来自框架自身，不影响结果。

## 3. 测试隔离策略

**每个用例一份独立的数据库文件**，不是事务回滚、不是 mock。

理由：`init_data.sql` 自带 10 个演示账号、8 个角色、318 条绑定，测试直接复用这份数据，
"测试用的角色矩阵"与"生产用的角色矩阵"因此不可能漂移。但写操作会污染库，
而事务回滚要求全部查询共用同一个 Session，与 FastAPI 的请求级会话冲突。
文件级复制最笨也最可靠：模板库只建一次（session 级 fixture），每个用例 `copyfile` 一份。

| 夹具 | 作用 |
|---|---|
| `template_db` | session 级，建一次模板库 |
| `db_path` | 每用例复制模板 → 设 `EDU_DATABASE_URL` → 清缓存 → 释放引擎 |
| `db` | 直连会话，用于造数据与断言落库 |
| `client` | `TestClient(app)`，走完整 ASGI 栈（含中间件与守卫） |
| `*_headers` | 预置身份的请求头 |
| `sql_counter` | 监听 `before_cursor_execute`，断言 SQL 条数 |

**不使用 mock 替换数据库层**。授权逻辑的错都错在 SQL 的 JOIN 与条件上，
mock 掉数据库等于把被测对象替换掉了。

## 4. 用例分布

| 测试文件 | 用例数 | 覆盖内容 |
|---|---:|---|
| `test_permissions_registry.py` | 8 | 54 个权限点常量、编号↔编码映射、标记位集合 |
| `test_role_matrix.py` | 10 | 8 角色权限矩阵，按 PRD 附录 D.1 编号区间逐角色展开比对 |
| `test_binding_consistency.py` | 11 | 路由↔权限点绑定表、三张覆盖表（实际/待办/延迟）的并集与互斥 |
| `test_authz_core.py` | 24 | 权限集解析、机构上下文、缓存命中与失效 |
| `test_authz_guard.py` | 16 | 经 HTTP 的 401/403/404/400 语义、审计落库 |
| `test_guard_branches.py` | 19 | 守卫六个分支的单元级验证（含 anonymous/signature） |
| `test_deps.py` | 22 | 请求头解析、`get_auth`/`get_scope_context`/`get_current_user_id` |
| `test_me_permissions.py` | 5 | `/me/permissions` 的身份分支与零角色返回空数组 |
| `test_scope.py` | 30 | 四档折叠、七个归属片段 × 四档、聚合口径、孤儿链、线上班次降级 |
| `test_rbac_rules.py` | 16 | 五条安全规则 |
| `test_admin_roles.py` | 14 | 角色 CRUD 与权限覆写 |
| `test_admin_users.py` | 20 | 账号 CRUD、状态变更、角色授予与撤销 |
| `test_admin_catalog_audit.py` | 9 | 权限目录分组、审计日志多维筛选与分页 |
| `test_checks.py` | 9 | 启动自检的 fail-fast 行为、双导入路径护栏 |
| **合计** | **213** | |

## 5. 覆盖率

### 5.1 按文件

| 文件 | 语句 | 未覆盖 | 覆盖率 | 未覆盖行 |
|---|---:|---:|---:|---|
| `core/error_codes.py` | 29 | 0 | 100% | — |
| `core/errors.py` | 20 | 0 | 100% | — |
| `core/log.py` | 31 | 0 | 100% | — |
| `core/pagination.py` | 23 | 0 | 100% | — |
| `core/response.py` | 8 | 0 | 100% | — |
| `core/middleware.py` | 31 | 5 | 84% | 44–54 |
| `core/timeutil.py` | 20 | 5 | 75% | 31, 39–41, 45 |
| `db/base.py` | 3 | 0 | 100% | — |
| `db/bootstrap.py` | 44 | 18 | 59% | 22–27, 33, 64–77, 81 |
| `db/models.py` | 140 | 0 | 100% | — |
| `db/session.py` | 78 | 3 | 96% | 31, 34, 71 |
| `main.py` | 49 | 5 | 90% | 75, 81–82, 94–96 |
| `rbac/api/__init__.py` | 8 | 0 | 100% | — |
| `rbac/api/admin_audit.py` | 40 | 4 | 90% | 50–51, 56–57 |
| `rbac/api/admin_catalog.py` | 15 | 0 | 100% | — |
| `rbac/api/admin_roles.py` | 122 | 3 | 98% | 145, 153, 187 |
| `rbac/api/admin_users.py` | 190 | 19 | 90% | 60, 62, 64, 88–89, 114, 131, 143, 152, 154, 172–176, 178, 249, 253, 255, 261, 337 |
| `rbac/api/auth.py` | 20 | 0 | 100% | — |
| `rbac/audit.py` | 38 | 2 | 95% | 49–50 |
| `rbac/authz.py` | 156 | 4 | 97% | 67, 202, 275, 390 |
| `rbac/binding.py` | 51 | 1 | 98% | 111 |
| `rbac/checks.py` | 111 | 35 | 68% | 43, 61–62, 64, 83, 87, 89, 104–105, 116, 146–171, 175 |
| **`rbac/deps.py`** | 59 | 0 | **100%** | — |
| **`rbac/guard.py`** | 70 | 0 | **100%** | — |
| `rbac/permissions.py` | 85 | 0 | 100% | — |
| `rbac/role_matrix.py` | 32 | 4 | 88% | 438–441 |
| `rbac/rules.py` | 74 | 5 | 93% | 55, 113–114, 149, 167 |
| `rbac/schemas.py` | 42 | 0 | 100% | — |
| `rbac/scope.py` | 180 | 4 | 98% | 112, 385–386, 485 |
| `rbac/serializers.py` | 43 | 2 | 95% | 47, 63 |
| **合计** | **1812** | **119** | **93%** | |

### 5.2 未覆盖项逐条说明

| 位置 | 未覆盖原因 | 是否风险 |
|---|---|---|
| `db/bootstrap.py` 22–27, 64–77, 81 | CLI `main()` 的参数解析与打印分支。实际执行靠命令跑通（`python -m db.bootstrap --reset` 已验：71 表 / 54 权限点 / 318 绑定），未写成用例 | 低。已在交付验收中手动执行 |
| `rbac/checks.py` 146–171 | CLI `main()` 的打印与退出码分支；其调用的 `check_app`/`registry_problems` 已被 `test_checks.py` 覆盖 | 低 |
| `core/middleware.py` 44–54 | 未捕获异常的兜底日志分支。触发它需要构造一个必然抛 `RuntimeError` 且已绑定权限的端点，与授权正确性无关 | 低 |
| `core/timeutil.py` 31, 39–41, 45 | `next_day_end_str` 的跨月/跨年边界、`parse_datetime` 的非法输入分支 | 中。后续涉及「按日截止」的业务模块接入时应补 |
| `rbac/api/admin_users.py` 多处 | 输入校验失败分支（422）与部分筛选组合 | 低。422 由 Pydantic 统一处理，已有代表性用例 |
| `rbac/api/admin_audit.py` 50–51, 56–57 | 非法 `result` 取值与空结果的早退分支（已有 400 用例覆盖主路径） | 低 |
| `rbac/scope.py` 112, 385–386, 485 | 校区集合为空时的退化日志、MySQL 占位符分支（`%s`）、`RESOURCE_TABLES` 的 KeyError | 低。`%s` 分支需真实 MySQL 才走到 |

## 6. 测试发现并修复的缺陷

这是本报告最重要的部分：以下 6 项不是"写测试时顺手改的"，而是**测试失败暴露出来的真实缺陷**。

### 6.1 越权：校区档客服可给自己授予机构级角色（严重）

- **用例**：`test_rbac_rules.py::test_campus_operator_scoped_to_own_campus`
- **现象**：期望抛 400 `ROLE_SCOPE_INVALID`，实际未抛异常。
- **根因**：`assert_grant_scope_manageable` 在判断"能否授予机构级角色"时，用的是
  "能否反查到校区所属机构"。校区客服的校区属于机构 1，因此反查成功 → 放行。
- **后果**：校区级客服可以给自己授一个机构级角色，权限直接升档。
- **修复**：可管理范围由**档位**决定，不由"能反查到哪个机构"决定：

```python
if scope_type == "institution":
    if operator_scope.tier is not ScopeTier.INSTITUTION:
        raise bad_request(ErrorCode.ROLE_SCOPE_INVALID, f"{operator_scope.tier} 档不能授予机构级角色")
```

### 6.2 数据污染：平台超管可传入任意机构号（含不存在的机构）

- **用例**：`test_authz_core.py::test_admin_cannot_target_nonexistent_institution`
- **现象**：`X-Institution-Id: 999`（该机构不存在）返回 200。
- **根因**：`if membership and institution_id not in membership` —— 超管属 `all` 档、无任职范围，
  `membership` 为空元组，条件整体短路，机构校验被完全跳过。
- **后果**：审计表会记下一个虚构的机构号；数据权限按该机构切片永远命中不了，
  用户只看到一个无法解释的空列表。
- **修复**：无任职范围时改为校验机构**存在且启用**（`_assert_institution_exists`）。

### 6.3 守卫未生效：全局依赖在 `include_router` 之后追加无效

- **用例**：`test_authz_guard.py` 全部 401/403 用例（守卫没挂上时全返回 200）
- **现象**：所有需要鉴权的端点在无头部访问时返回 200。
- **根因**：在 `include_router` 之后执行 `app.router.dependencies.append(...)` 不生效。
- **修复**：改为在 `FastAPI(dependencies=[Depends(authorize_request)])` 构造参数中登记。

### 6.4 自检失效：`collect_routes` 只收集到 5 条路由且 `path` 全为 `None`

- **用例**：`test_checks.py::test_route_collection_covers_rbac_endpoints`（断言 16 条）
- **根因**：FastAPI 0.165 起 `include_router` 是惰性的，`app.routes` 里装的是 5 个
  `_IncludedRouter` 容器，没有 `path`/`methods`。
- **后果**：启动自检形同虚设——它以为只有 5 条路由，15 条业务路由全部逃过绑定校验。
- **修复**：改从 `app.openapi()["paths"]` 抽取 `(method, path)`。

### 6.5 并发自锁：`session_scope()` 首次调用即挂死

- **现象**：`import main` 后任何一次 `session_scope()` 永久阻塞。
- **根因**：`get_sessionmaker()` 持 `_lock` 期间调用 `get_engine()`，后者再次 `with _lock`，
  普通 `Lock` 在同一线程不可重入。
- **修复**：改 `threading.RLock()`，并在注释中写明原因。

### 6.6 可诊断性：超管改写自身角色时返回了错误的错误码

- **用例**：`test_admin_roles.py::test_platform_admin_permissions_immutable_over_http`
- **现象**：期望 `PLATFORM_ADMIN_REQUIRED`，实得 `SELF_GRANT_FORBIDDEN`。
- **分析**：两条规则同时成立，只是判定顺序不同。对超管而言"超管角色不可改写"是更根本的原因。
- **修复**：先判超管不可改写，再调 `assert_cannot_modify_self`。

## 7. 数据库：MVP 用 SQLite，上线切 MySQL

### 7.1 已做到的（代码层零改动即可切换）

| 机制 | 实现位置 | 说明 |
|---|---|---|
| 连接串全部来自环境变量 | `config.database_url()` | 无硬编码，改 `EDU_DATABASE_URL` 即可 |
| 引擎按方言分支 | `db/session.py::_create_engine` | `PRAGMA foreign_keys` 只在 SQLite 下注册（MySQL 无需） |
| 占位符随方言 | `rbac/scope.py::_placeholder` | SQLite `?` / MySQL `%s` |
| SQLite 目录自动创建 | `db/session.py::get_engine` | 仅对 `sqlite:///` 生效 |

### 7.2 切 MySQL 前必须完成的事项

1. **DDL 需要重新生成**。`docs/design/db/script.sql` 是 **SQLite 3 方言**
   （`INTEGER PRIMARY KEY AUTOINCREMENT`、`TEXT` 存时间、`PRAGMA` 语句等）。
   移植矩阵见 `docs/design/db/database-design.md` 第 9 章：`utf8mb4` / `InnoDB`、
   `BIGINT AUTO_INCREMENT`、`DATETIME`、`DECIMAL(12,2)`。
2. **`db/bootstrap.py` 只支持 SQLite**，用 `sqlite3` 模块直接执行脚本。MySQL 需改用
   `pymysql` 或 `mysql` CLI 执行。依赖 `pymysql` 已在 `pyproject.toml` 中声明。
3. **「最后一个超管」保护必须换成行锁**。当前用进程级 `admin_guard_lock`，
   仅在同进程内有效；多进程部署（uvicorn 多 worker、gunicorn）下保护失效，
   必须改用 `SELECT ... FOR UPDATE`。
4. **时区**。SQLite 的 `TEXT` 时间列在 MySQL 上是 `DATETIME`，需确认应用层写入的
   `Asia/Shanghai` 字符串与库的 `time_zone` 设置一致，否则 `9999-12-31 23:59:59`
   这个"未撤销"哨兵会与服务器时区换算产生偏差。

### 7.3 本轮的验证边界

单元测试全部跑在 SQLite 上。**MySQL 分支（`%s` 占位符、`DATETIME` 读写、行锁）
未被任何用例覆盖**，这属于已知盲区，需在部署到 MySQL 后单独做一轮集成验证。

## 8. 覆盖的需求

| 需求 | 验证方式 |
|---|---|
| FR-IAM-14~19 权限体系（54 点 / 8 角色 / 四档） | `test_permissions_registry`、`test_role_matrix`、`test_scope` |
| FR-IAM-18 多机构未指定上下文时取最窄 | `test_authz_core.py::test_campus_grant_is_narrower_than_institution_grant` |
| FR-IAM-25/26 鉴权审计 | `test_authz_guard`、`test_admin_catalog_audit`、`test_guard_branches` |
| FR-IAM-30 每个权限点必须有承载 | `test_binding_consistency`、`test_checks` |
| NFR-14 单一判定入口（业务路由零授权代码） | `test_binding_consistency.py` 断言 15 条路由全部有绑定；`test_checks` 反向验证 |
| PRD 6.3 的 15 个端点 | 按端点分文件覆盖（roles / users / catalog / audit / me） |
| AC-IAM-06 新用户仅得 student 角色 | `test_admin_users.py::test_new_user_gets_only_student` |
| D-05 越权不泄露资源存在性（404 而非 403） | `test_scope`、`test_admin_users` |

## 9. 局限与后续

1. **没有集成测试**。全部用例跑在 TestClient（进程内 ASGI），没有真实网络栈、
   没有并发、没有 MySQL。上线前需补一轮。
2. **并发安全未测**。「最后一个超管」的进程级锁、缓存失效的竞态，只有一个进程内的
   串行用例，没有真正的并发压测。
3. **`DEFERRED_PERMISSIONS`（P001–P035）对应的端点尚未实现**，这 35 个权限点当前
   只有"已登记"的断言，没有行为测试。随业务模块交付补齐。
4. **学员可见性放开的临时方案**（`_scope_filter` 把 `student_profile` 用户并入可见集合）
   有专门注释与测试，但属权宜之计，应随 `student_cohort_rel` 的机构归属建立而收紧。
5. **`src` 的命名空间包特性**。`src/` 已去掉 `__init__.py`，但 Python 3 的 PEP 420
   使 `import src.rbac` 依然可用。若有人这么写，同一文件会被加载成两个模块对象，
   模块级缓存与常量各存一份。已加静态护栏 `test_no_dual_import_paths`
   扫描全部源码禁止该写法，但这是约定层面的防护，不是语言层面的强约束。

---

**报告状态**：AI 自审通过（数据均可由第 2 章命令复现）。待负责人审核确认后定稿。
