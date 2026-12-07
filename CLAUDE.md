# CLAUDE.md

本文件为 Claude Code（claude.ai/code）在此仓库中工作时提供指引。

> 以下「个人工作习惯」为本项目负责人定下的硬性约定，任何 AI 助手在本仓库协作时都必须遵守，优先级高于具体任务的默认流程。

## 项目概述

这是 `edu-data`：一个在线教育平台的 FastAPI 后端。它既是一个数据生成器（用真实的模拟数据填充 MySQL 数据库），也是一个暴露该数据 CRUD/读取端点的 API 服务器。数据库结构定义在 `sql/edu.sql` 中。

## 命令

```bash
uv sync                          # 安装依赖
uv run init_db.py                # 从 sql/edu.sql 创建数据库（删除并重建）
uv run -m generate.main --profile full   # 填充全部 7 层数据（约 5 万用户）
uv run -m generate.main --profile smoke  # 小规模数据集（800 用户，快速）
uv run -m app.main               # 在 :8000 启动 FastAPI 服务器
uv run pytest                    # 运行所有测试
uv run pytest tests/test_users_and_courses.py  # 运行单个测试文件
uv run pytest -k test_get_me     # 按名称运行单个测试
uv run ruff check .              # 代码检查
uv run pyright                   # 类型检查
make init_db gen smoke run clean # 也可以通过 Makefile 使用
```

## 架构

**两个独立的子系统共享同一个数据库：**

1. **数据生成器**（`generate/`）—— 按顺序层填充数据库
2. **API 服务器**（`app/`）—— 从数据库读取数据并提供 JSON 响应

### API 服务器（`app/`）

- **入口点**：`app/main.py` —— 创建 FastAPI 应用，挂载所有路由，注册异常处理器。
- **数据库访问**：`app/database.py` —— 一个轻量级的同步 PyMySQL 封装（`fetch_one`、`fetch_all`、`execute`、`executemany`），使用 `DictCursor`。每个处理器通过 `db_cursor` 上下文管理器自行打开和关闭连接。没有使用 ORM。
- **认证**：`app/dependencies.py` —— 用户身份来自 `X-User-Id` 请求头（整数）。`get_current_user_id` 验证请求头并检查用户存在且已启用（`yn = 1`）。部分端点使用 `get_optional_current_user_id`。
- **响应格式**：所有端点通过 `app/response.py` 返回 `{code, message, data}`。错误会抛出 `AppError` 子类（定义在 `app/errors.py`），由 `main.py` 中的异常处理器捕获。
- **路由**（全部位于 `app/routers/`，挂载在 `/api/v1` 下）：
  - `users.py` —— `/me`、`/me/student-profile`、`/me/learning-summary`
  - `courses.py` —— 课程系列目录、班次列表、班次详情（含搜索日志记录）
  - `favorites.py` —— 课程系列收藏
  - `consultations.py` —— 咨询记录
  - `coupons.py` —— 优惠券列表和领取
  - `cart.py` —— 购物车
  - `orders.py` —— 订单试算、创建、列表、详情、取消
  - `payments.py` —— 支付创建、模拟回调、退款申请
  - `enrollments.py` —— 学习中心：我的班次、进度、课次
  - `study.py` —— 课次/视频/作业/考试详情及我的提交记录
  - `interactions.py` —— 班次评价
  - `tickets.py` —— 服务工单及满意度调查

### 数据生成器（`generate/`）

按 7 个有序层生成数据。每层在 `generate/layers/layerN.py` 中有一个生成器类，共享基类在 `base.py`，验证逻辑在 `validations.py`。

| 层 | 名称 | 关键表 |
|-------|------|-----------|
| 1 | 基础维度与组织主数据 | `dim_*`、`sys_user`、`org_*`、`staff_profile`、`student_profile` |
| 2 | 课程供给主数据 | `series`、`series_cohort`、`series_cohort_course/session`、`session_video` |
| 3 | 题库、营销与转化准备 | `question_bank`、`coupon`、`shopping_cart_item`、`consultation_record` |
| 4 | 交易与履约闭环 | `order`、`order_item`、`payment_record`、`refund_request`、`student_cohort_rel` |
| 5 | 学习、互动与服务过程 | `session_attendance`、`session_video_play`、`cohort_discussion_topic`、`service_ticket` |
| 6 | 经营衍生结果 | `teacher_compensation_bill`、`channel_commission_bill`、`risk_alert_event` |
| 7 | 最终验收 | 运行 `validate_layer7()` 对数据库进行验证 |

生成器使用 `generate/db.py`（带有持久连接的 `Database` 类）和 `generate/insert_support.py`（批量插入支持）。进度通过 `generate/progress.py` 显示（基于 Rich，带纯文本回退）。

第 1 层维度表的种子数据位于 `seeds/1_foundation/*.csv`，由 `generate/layers/seed_importer.py` 加载。

### 测试（`tests/`）

- `tests/conftest.py` —— 会话级别的 `TestClient`、一个 `TransactionalConnection` 包装器（用于自动回滚）、以及一个 `SampleData` 类（从数据库查询有效的测试夹具数据：用户、课程系列、班次、渠道、优惠券等）。
- `test_api_route_coverage.py` —— 断言应用中注册的每个路由都与显式定义的 `EXPECTED_ROUTES` 集合匹配。这是项目的一个契约测试：添加新端点需要更新此集合。
- 其他测试文件涵盖用户/课程、订单/支付、学习/互动和工单。

## 关键约定

- **全局软删除**：每个表都有 `yn TINYINT NOT NULL DEFAULT 1`。查询必须包含 `AND yn = 1`（或对已删除状态使用 NOT IN）。
- **惯用分页**：`pageNo`/`pageSize` 查询参数；`app/utils.py` 中的 `offset_limit()` 进行规范化处理。
- **金额**：数据库中以 `DECIMAL` 存储，通过 `money()` 辅助函数序列化为 `float`。
- **时区**：所有日期时间均为无时区标记，但语义上为 Asia/Shanghai。`app/utils.py` 和 `generate/layers/base.py` 中的 `local_now()` 和 `LOCAL_TZ`。
- **模拟支付回调**（`POST /api/v1/payment-notifications/mock`）需要请求头 `X-Demo-Payment-Signature`（默认值：`mock-payment-signature`，可通过 `DEMO_PAYMENT_SIGNATURE` 环境变量配置）。

## 个人工作习惯（项目负责人约定）

### 一、文档必须两段式复核（AI 自审 → 人工审核）

**任何文档生成后都必须复核，不允许「生成完就算完成」。** 适用范围包括但不限于：PRD、需求说明书、项目说明书（SPEC）、模块计划书、技术设计、审计/分析报告、README、提交信息里的事实性描述。

**第 1 段：AI 自动审核（不允许只是通读一遍说「没问题」）**

必须是可验证的机械检查，并把检查手段写出来。最低检查项：

| 检查项 | 做法 |
| --- | --- |
| 编号连续性 | 脚本抽出全部编号（`FR-*`、`AC-*`、`P0xx`、`D-*`、`G-*`、`Q-*`、`R-*`），验证无跳号、无重号 |
| 数量口径一致 | 章内声明数 = 附录明细累加 = 合计行；跨文档引用的人数/端点数/表数必须同源 |
| 交叉引用存在 | 每处「见 5.11」「见附录 C」「见 FR-xx」都打开对应位置确认**语义相符**，不是「标题存在」 |
| 表格结构 | 按表格块校验列数一致；代码片段里的 `\|` 必须转义为 `\\|`，否则整张表错列 |
| 事实比对 | 文档里引用的文件路径、函数名、表名、字段名、端点，逐一在代码或 `sql/edu.sql` 中确认存在 |
| 前后自洽 | 同一概念在全文的口径不漂移（例如端点总数在摘要、正文、附录三处必须一致） |

自审发现的问题**必须留痕**——写进文档的「自审记录」小节，或写进提交信息。禁止静默修正；已修正的旧口径若可能被人按旧语义改回去，保留一句历史说明。

**第 2 段：人工审核（负责人）**

- 自审结束后，回复里要显式列出「发现了几处问题、分别是什么、改了什么」，然后把文档交给负责人审。
- **负责人明确表示「通过 / 可以提交」之前，文档不算定稿**，不得视为已交付，也不得在后续文档中把它当作基线引用。
- 需要修改时，改完必须**重新走一遍 AI 自审**再提交复核，不能只改那一处就交。
- 审核结论只有三种：通过 / 需修改 / 暂不提交。含糊的「看着还行」按「未通过」处理。

### 二、每次会话结束必须提交并推送

**一个交付单元完成或会话结束时，所有属于本项目的产物都必须提交到本地 git 仓库，并 push 到远程。**

- 远程：`origin` → `https://github.com/ewinzxp/educa.git`，分支 `main`（已建立 `main...origin/main` 跟踪）。
- **纳入版本库**：`docs/` 下全部文档、`app/`、`generate/`、`tests/`、`sql/`、`seeds/`、`docker/`、`init_db.py`、`pyproject.toml`、`uv.lock`、`Makefile`、`README.md`、`CLAUDE.md` 本身。
- **禁止入库**：`.env`（含明文数据库口令）、`.venv/`（约 88M）、`__pycache__/`、`*.py[cod]`、`.pytest_cache/`、`.ruff_cache/`、`.pyright/`、`*.log`、`logs/`、`.idea/`、`.workbuddy/`。前两类已由 `.gitignore` 排除，最后两类由 `.git/info/exclude` 排除。
- **只读保护文件**：`.gitignore` 与 `.env` 权限为 `444`，不要改写它们来加忽略规则；需要仓库级排除时写入 `.git/info/exclude`（只对本仓库生效、不随代码分发）。
- **提交信息**：中文；首行 `<类型>: <一句话>`，类型用 `docs` / `feat` / `fix` / `refactor` / `test` / `chore`；正文写清「做了什么 + 为什么这么做 + 自审/排查发现的问题」；修复类必须写根因，不能只写「修复 bug」。
- **提交纪律**：不 `--amend` 已推送的提交；不 `push --force`；不 `--no-verify` 跳过钩子。
- **推送后必须核验**并如实汇报：`git rev-parse HEAD` 与远程一致、`git ls-tree -r origin/main | wc -l` 文件数、`git status` 干净。
- **网络已知问题**：沙箱出口经代理访问 github.com 是**间歇性**可用（`CONNECT tunnel failed 502` / `schannel: server closed abruptly` / `Empty reply from server`）。仓库已设 `http.version=HTTP/1.1`、`http.postBuffer=524288000`。推送失败先循环重试（间隔 5s，3~5 次），**不要**因此改认证方式或换协议。`git ls-remote` 能返回引用即说明地址与权限正确。

### 三、文档落位约定

| 内容 | 路径 |
| --- | --- |
| 上层产品需求（原始输入） | `docs/education-need.md` |
| 项目说明书（架构与接口事实） | `docs/PROJECT_SPEC.md` |
| 需求文档（PRD） | `docs/prd/PROJECT_PRD_V*.md`，主版本号递增，不覆盖旧版 |
| 模块实施计划 | `docs/design/plans/<模块名称>-plan.md` |
| 技术设计（DDL、索引、缓存等） | `docs/design/` 下，与 `plans/` 平级 |

文档内引用其他文档时**写相对路径 + 章节号**（如 `docs/prd/PROJECT_PRD_V3.md` 第 5.11 节），不要写「见上一版文档」这类无法定位的表述。