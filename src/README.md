# `src/` —— V3 后端（FastAPI + SQLAlchemy 2.0 + Pydantic v2）

本目录是 **V3 后端的源码根**。`src/` 本身不是包，其下的 `rbac`、`core`、`db`、`main`
都是**顶层模块**——因此导入写 `from rbac.authz import ...`，而不是 `from src.rbac...`。

当前交付范围是 **RBAC 域**（身份、权限、数据范围），已独立成 `rbac` 包，自带测试；
其余业务域随各自模块接入时在同一套骨架上追加，各建各的包。

## 与根 `app/` 的关系

| | 根 `app/` | `src/`（本目录） |
|---|---|---|
| 数据访问 | PyMySQL 直查，手写 SQL | SQLAlchemy 2.0 ORM + `select()` |
| 入参校验 | 基本不校验 | Pydantic v2（camelCase 别名、`extra="forbid"`） |
| 授权 | 无 | 全局守卫 + 声明式绑定表 |
| 状态 | 旧实现，前端页面的既有基线 | V3 后端，新模块在此生长 |

**对齐而非重写**：响应包 `{code, message, data}`、错误码、`X-User-Id` 请求头语义、
分页回显规则（`pageNo`/`pageSize` 回显请求原值）全部沿用旧 `app/`，
前端不需要为迁移做二次适配。

## 包边界

```
src/                  ← 源码根（不是包，没有 __init__.py）
├── rbac/             ← RBAC 模块，独立包，含自己的测试
│   └── tests/
├── core/             ← 与业务无关的基础设施（响应包、错误码、日志、分页）
├── db/               ← ORM 映射、连接管理、建库脚本执行
├── config.py         ← 环境变量
└── main.py           ← 应用装配
```

`rbac` 依赖 `core` 与 `db`，反向不依赖。`core`、`db` 不知道 RBAC 的存在——
这样新增业务模块时不必改它们。

## 三张表 = 三个事实源

权限体系不靠代码里的 `if role == "admin"`，靠三份可机械核对的声明：

1. `rbac/permissions.py` —— 54 个权限点（P001–P054）及其标记位。从 `init_data.sql` 机械生成，禁止手改。
2. `rbac/role_matrix.py` —— 8 个角色 × 权限点矩阵（318 条绑定）。同上。
3. `rbac/binding.py` —— 路由 → 权限点。**全系统只有这一处**回答「这个端点要什么权限」。

三者的覆盖关系被 `verify_bindings()` 与启动自检强制：路由没绑权限、绑定指向不存在的路由、
权限点无人承载，任一条都在启动时 fail-fast。

`binding.py` 里的 `DEFERRED_PERMISSIONS`（P001–P035）是**已登记的技术债**：
它们的端点在后续业务模块交付，此处先登记以通过「每个权限点都必须有承载」的检查。

## 常用命令

所有命令都在**仓库根**执行，用 `src/.venv` 的解释器
（仓库根的 `.venv` 是 uv 建的且已损坏，不要用）。

因为 `src/` 是源码根而不是当前目录，`python -m` 需要 `PYTHONPATH=src`：

```bash
# 1) 建库：执行 script.sql + init_data.sql，落到 var/edu.db
PYTHONPATH=src src/.venv/Scripts/python.exe -m db.bootstrap --reset

# 2) 启动自检：校验路由绑定、权限点、角色矩阵三方一致
PYTHONPATH=src src/.venv/Scripts/python.exe -m rbac.checks

# 3) 起服务（默认 8001，可用 APP_PORT 覆盖）
src/.venv/Scripts/python.exe -m uvicorn --app-dir src main:app --port 8001

# 4) 测试（213 个用例）
src/.venv/Scripts/python.exe -m pytest src/rbac/tests

# 4b) 带覆盖率
src/.venv/Scripts/python.exe -m pytest src/rbac/tests --cov --cov-report=term-missing

# 5) 静态检查
src/.venv/Scripts/ruff.exe check src/
src/.venv/Scripts/pyright.exe
```

`pyproject.toml` 里已配 `pythonpath = ["src"]` 与 `testpaths = ["src/rbac/tests"]`，
所以 pytest 不需要 `PYTHONPATH`。

首次搭建环境：

```bash
python -m venv src/.venv
src/.venv/Scripts/python.exe -m pip install fastapi sqlalchemy uvicorn pydantic tzdata \
    pytest pytest-cov httpx ruff pyright
```

## 目录结构

```
src/
├── config.py            环境变量读取（不读 .env，由部署层注入）
├── main.py              app 装配：全局守卫、中间件、异常处理器
├── core/                与业务无关的基础设施
│   ├── error_codes.py   ErrorCode 全表
│   ├── errors.py        AppError(status_code, code, message)
│   ├── response.py      ok() / fail() / page()
│   ├── pagination.py    PageParams + page_params 依赖
│   ├── timeutil.py      Asia/Shanghai 时间字符串工具
│   ├── log.py           单行结构化日志 + request_id contextvar
│   └── middleware.py    X-Request-Id 生成/透传、访问日志
├── db/
│   ├── models.py        12 张表的 ORM 映射
│   ├── session.py       引擎缓存 + PRAGMA foreign_keys（每连接必开）
│   └── bootstrap.py     执行 SQL 脚本落库
└── rbac/                ← RBAC 独立包
    ├── permissions.py   [事实源 1] 54 权限点
    ├── role_matrix.py   [事实源 2] 8 角色矩阵
    ├── binding.py       [事实源 3] 路由 → 权限点
    ├── authz.py         权限集解析 + 缓存（唯一做授权决策的地方）
    ├── scope.py         数据权限四档 + 七类归属链路
    ├── rules.py         五条 RBAC 安全规则
    ├── guard.py         全局守卫 authorize_request
    ├── audit.py         鉴权审计（独立事务、写失败不抛）
    ├── deps.py          请求头解析 + 依赖注入入口
    ├── schemas.py       入参模型（camelCase 别名）
    ├── serializers.py   出参序列化（字段名 = 前后端契约）
    ├── checks.py        启动自检 + CLI
    ├── api/             15 个端点
    └── tests/           213 个用例（每个用例一份独立库文件）
```

## 鉴权怎么工作

```
请求 → 中间件（生成 request_id）
     → authorize_request（全局守卫，唯一判定入口）
        ① 路由模板查 binding.py
        ② anonymous  → 直接放行
        ③ signature  → 验签
        ④ identity   → 只验身份（/me/permissions 走这条，否则会死锁）
        ⑤ 其余       → 解析权限集 → 判权限点 → 判数据范围
     → 业务路由（零授权代码）
```

业务路由**不写** `Depends(require(...))`，也不判角色。新增端点只需在 `binding.py` 加一行，
这是 NFR-14「新增端点改动文件数 ≤ 3」的落地方式。

### 越权语义

| 情况 | 状态码 | 错误码 |
|---|---|---|
| 缺 `X-User-Id` / 非数字 | 401 | `MISSING_USER_ID` / `INVALID_USER_ID` |
| 用户不存在 / 已停用 | 404 | `USER_NOT_FOUND_OR_DISABLED` |
| 没有任何生效角色 | 403 | `NO_ROLE_ASSIGNED` |
| 缺所需权限点 | 403 | `FORBIDDEN_PERMISSION` |
| 资源在数据范围外 | 404 | 资源自身的 `*_NOT_FOUND` |
| `X-Institution-Id` 非数字 | 400 | `INVALID_INSTITUTION_CONTEXT` |
| 机构不存在 / 停用 / 不在任职范围 | 403 | `INVALID_INSTITUTION_CONTEXT` |

**数据范围外一律 404 而不是 403**（D-05）：403 等于告诉对方「这个 ID 存在，只是你看不到」，
可被用来枚举资源。

## 数据库：SQLite（MVP）→ MySQL（上线）

MVP 阶段用 SQLite（`var/edu.db`），上线切 MySQL，靠 `EDU_DATABASE_URL` 一个环境变量切换。

**代码层已就绪**：连接串无硬编码、引擎按方言分支（`PRAGMA` 只在 SQLite 注册）、
占位符随方言返回 `?` / `%s`。

**切 MySQL 前必须完成四件事**（详见 `docs/test/backend/rbac-unit-test-report.md` 第 7 章）：

1. `docs/design/db/script.sql` 是 **SQLite 3 方言**，需按 `database-design.md` 第 9 章的
   移植矩阵重新生成 MySQL 8 版（`utf8mb4` / `InnoDB` / `BIGINT AUTO_INCREMENT` / `DATETIME`）。
2. `db/bootstrap.py` 只支持 SQLite，MySQL 需改用 `pymysql` 或 `mysql` CLI 执行脚本。
3. **「最后一个超管」保护必须换行锁**。当前是进程级 `admin_guard_lock`，
   仅在单进程内有效；多 worker 部署必须改 `SELECT ... FOR UPDATE`。
4. 时区：`TEXT` 时间列在 MySQL 上是 `DATETIME`，需确认应用写入的 `Asia/Shanghai`
   与库的 `time_zone` 一致，否则 `9999-12-31 23:59:59` 哨兵会因换算产生偏差。

其他与库相关的事实：

- **DDL 不写在 Python 里**：71 张表直接执行 `docs/design/db/script.sql`，
  避免出现第二份事实源。`db/bootstrap.py` 只负责执行脚本。
- 时间列在库里是 `TEXT`（`YYYY-MM-DD HH:mm:ss`），ORM 映射为 `String` 而非 `DateTime`。
  用 `DateTime` 会被 SQLAlchemy 写成 `.000000` 后缀，与 `9999-12-31 23:59:59`
  这个「未撤销」哨兵值比较时失配。
- `PRAGMA foreign_keys` 是**连接级**设置，每条连接都要开，见 `db/session.py` 的
  `connect` 事件。
- `order` 是 SQL 关键字，原始 SQL 里必须写成 `"order"`。

## 已知偏离与风险

以下偏离均已写在对应代码的 docstring 里，此处汇总供审核：

1. **`self` 档直接返回归属片段**。计划书写「不返回片段」，实现改为返回。
   理由是漏调用即越权，多一层默认保护成本为零。
2. **`scope_count` 入参形态改变**。计划书假设全局连接与字符串拼接，
   实现改为 `(session, scope, resource, from_sql, where, params, alias)` 显式传参。
3. **「最后一个超管」用进程级锁**。SQLite 无行锁，无法 `SELECT ... FOR UPDATE`，
   改用 `admin_guard_lock`。**多进程部署必须切 MySQL**，否则保护失效。
4. **`_scope_filter` 对学员整体放开**。`student_profile` 无 `institution_id` 列，
   严格按机构过滤会让机构管理者无法给学员授角色（PRD 6.3 #11 走不通）。
   学员只持 `self` 档权限，跨机构可见不带来数据越权；学员的机构归属应随
   `student_cohort_rel` 建立，属后续模块。
5. **P001–P035 的端点为技术债**。`DEFERRED_PERMISSIONS` 登记，随业务模块交付。

## 测试

213 个用例，93% 语句覆盖率，明细见
[`docs/test/backend/rbac-unit-test-report.md`](../docs/test/backend/rbac-unit-test-report.md)。

**每个用例一份独立的数据库文件**（session 级建模板，用例级 `copyfile`），
不用事务回滚也不用 mock：授权逻辑的错都错在 SQL 的 JOIN 与条件上，
mock 掉数据库等于把被测对象替换掉。
