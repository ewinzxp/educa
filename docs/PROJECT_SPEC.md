# PROJECT_SPEC — edu-data 在线教育业务数据与接口平台

> **更新说明（2026-12-10）**：本文写于初版阶段，部分章节仍带 RBAC 权限点、数据范围、平台超管与权限治理后台口径。这些内容已整体删除，不再属于项目范围。与 `docs/education-need.md` 对齐的现行实现只保留学员、客服、运营三种身份；请以需求文档及 `docs/design/scope-boundary.md` 为准。

| 项目 | 内容 |
| --- | --- |
| 文档名称 | edu-data 项目说明书（Project Specification） |
| 文档版本 | v1.0 |
| 编写日期 | 2026-12-07 |
| 文档状态 | 基线版（基于当前仓库代码与 `docs/education-need.md` 需求说明编写） |
| 适用读者 | 后端开发、智能客服系统开发、测试、数据工程、项目管理者 |
| 需求来源 | `docs/education-need.md`《教育智能客服系统项目实战需求说明》 |
| 代码基线 | `app/`（4,556 行）、`generate/`（8,969 行）、`tests/`（1,529 行）、`sql/edu.sql`（1,541 行、66 张表） |

---

## 1. 项目概述

### 1.1 项目定位

`edu-data` 是一个面向在线教育行业的**业务数据底座 + 读写型业务 API 平台**。它由两个共享同一 MySQL 数据库的独立子系统组成：

1. **数据生成器（`generate/`）**：按 7 个有序层次，从种子维表出发，构造一条完整、自洽、可复现的在线教育业务链路数据（机构 → 课程 → 班次 → 线索 → 订单 → 支付 → 报名 → 学习 → 互动 → 售后 → 经营）。
2. **业务 API 服务（`app/`）**：基于 FastAPI，对外暴露 52 个业务端点，覆盖课程查询、交易支付、学习进度、售后工单等场景，是业务数据的唯一读取与写入通道。

### 1.2 与智能客服系统的关系

`docs/education-need.md` 描述的是一套**教育智能客服系统**（意图识别、多轮任务对话、槽位收集、会话持久化）。本项目**不包含对话引擎**，它在该系统中承担的是**下层支撑角色**：

```text
┌──────────────────────────────────────────────────────────────┐
│  L3  交互层    学员端 H5/小程序 · 客服工作台 · 运营配置后台      │  ← 不在本仓库
├──────────────────────────────────────────────────────────────┤
│  L2  对话层    意图识别 · 任务流程编排 · 槽位收集 · 会话状态     │  ← 不在本仓库（需求 3.x/5.x）
│                生成式回复 · FAQ/知识库检索 · 人工转接            │
├──────────────────────────────────────────────────────────────┤
│  L1  接口层    52 个业务 API（/api/v1/**）                      │  ← 本仓库 app/
│                统一响应包 · X-User-Id 身份 · 分页 · 状态机       │
├──────────────────────────────────────────────────────────────┤
│  L0  数据层    66 张业务表 · 一条完整业务主链路                  │  ← 本仓库 sql/ + generate/
└──────────────────────────────────────────────────────────────┘
```

换言之：**本项目为客服系统提供「可以查什么」和「可以改什么」的全部事实来源**。客服系统的「意图 → 动作」映射，本质上是「意图 → 本仓库 API 调用」的映射（见第 8 章需求映射、第 9 章差距分析）。

> **范围变更（2026-12-09，待负责人确认）**
>
> 上一句的分工成立，但上面这张图把 **L3 学员端** 整层划出去，是一个过窄的裁剪。直接后果是：
> 需求方第一眼要看的是「学员问、系统答」，而交付物里只有管理侧的权限后台——功能没做到，
> 反而做了一堆学员根本进不去的页面（学员登录后看到的是「授权画像」，导航里全是灰掉的 403 入口）。
>
> 本轮把 **L3 的学员端** 收回本仓库（仅前端，静态数据）：
> `app/web/src/chat/`（意图识别 + 流程编排 + 槽位收集 + 会话持久化）与 `/chat` 页面，
> 学员登录后按身份分流落地到这里，管理员仍进权限后台。
>
> **追加（2026-12-09）**：L3 的客服端也收回，形态是**工作台而非对话框**——`/desk` 三个队列
> （待接入会话 / 工单 / 退款）+ 处理面板，动作按 P036–P045 分别控制，每个动作留一条处理记录
> （需求 6.2）。上一版把「非后台」一律当学员，客服 70004 因此落进了学员对话页。
> 设计与权限映射见 `docs/design/service-desk.md`。
>
> **再追加（2026-12-09）**：L3 的运营端也收回，`/ops` 运营控制台维护 FAQ 条目、知识库文章、
> 流程追问话术，并把「学员问了但答不上来」的句子收成待补清单（需求 2.3 与 6.2/6.4）。
> 关键约束是**一份事实**：运营改的内容存在 `RUNTIME` 里，学员端下一次提问就用新的，
> 不经过后端也不重启。设计见 `docs/design/operations-console.md`。
> 该文档 §5 记录了权限模型的缺口 G-12：54 个权限点里没有知识库域，入口判据暂用角色。
>
> 仍然**不在本仓库**：生成式回复、真 SSE、向量检索、多端（H5/小程序）、对话与单据落库。
> 实现与需求的逐条对照见 `docs/design/student-chat.md`。

### 1.3 建设目标

| 编号 | 目标 | 达成载体 |
| --- | --- | --- |
| G1 | 提供一套结构完整、语义真实的在线教育业务样本数据 | `generate/` 七层生成器 + `seeds/` 种子数据 |
| G2 | 提供覆盖「查课程、查订单、查学习、办退款、提工单」的只读与写入 API | `app/routers/` 12 个路由模块 |
| G3 | 所有业务对象之间可通过 ID 逐级追溯完整链路，便于客服上下文补全 | 各接口返回的 `order` / `orderItems` / `myEnrollments` 穿透结构 |
| G4 | 数据可重复生成、可校验、可回归 | 固定 seed、分层依赖、`validate_layerN()` + `Layer7` 验收 |
| G5 | 接口契约稳定、可被前端与外部系统依赖 | `tests/test_api_route_coverage.py` 路由契约测试 |

### 1.4 范围与非目标

**范围内**

- 业务库表结构定义与初始化（`sql/edu.sql`、`init_db.py`）。
- 七层业务数据生成与数据质量校验。
- 52 个业务 API 的查询、创建、状态流转能力。
- 项目启动、配置、测试与开发命令。

**明确不在范围内（属于智能客服系统，需另行建设）**

- 意图识别、实体抽取、槽位填充、对话状态机。
- 多轮会话持久化与恢复、流程切换/恢复/取消。
- FAQ 与知识库的存储与检索（含向量检索）。
- 流式响应（SSE）、自然语言生成、闲聊兜底。
- 前端调试/演示页面、客服工作台 UI。
- 客服人员的审核、审批、工单流转操作接口（见 9.1 缺口 G-07/G-08）。

---

## 2. 术语、角色与业务对象

### 2.1 术语表

| 术语 | 英文/字段 | 说明 |
| --- | --- | --- |
| 课程系列 | `series` | 课程的抽象定义，如「Python 全栈工程师」，含授课方式、目标人群、上架状态 |
| 班次 | `series_cohort` | 课程系列下的一次具体开班，有开结日期、售价、容量、班主任，是**交易的最小单位** |
| 课程模块 | `series_cohort_course` | 班次内的教学阶段（stage_no），含课时数 |
| 课次 | `series_cohort_session` | 一次具体授课，挂在模块下，含教学日期、时段、考勤要求 |
| 报名关系 | `student_cohort_rel` | 学员与班次的履约关系，是**学习行为的唯一入口凭据** |
| 订单明细 | `order_item` | 一个班次对应一条明细，退款、工单均挂在此对象上 |
| 领券记录 | `coupon_receive_record` | 用户已领到手的券实例，下单时按此 ID 抵用 |
| 服务工单 | `service_ticket` | 售后/投诉/退款诉求的承载对象 |

### 2.2 系统角色

| 角色 | 对应实体 | 在本项目中的表达 | API 支撑度 |
| --- | --- | --- | --- |
| 学员 | `sys_user` + `student_profile` | 请求头 `X-User-Id` | 完整（全部 `/me/**` 接口） |
| 客服人员 | `staff_profile` + `org_staff_role.role_category = service` | 仅作为工单 `assignee_user_id` 被指派 | **弱**：只能被指派，无操作接口 |
| 运营人员 | `role_category = operations` | 仅存在于组织数据中 | **无**：无运营侧接口 |
| 教师 | `role_category = teacher` | `session_teacher_rel`、课酬账单 | 只读（课次详情返回教师姓名） |

> 说明：本项目**没有 RBAC 权限模型**。`X-User-Id` 只校验「用户存在且启用」，不校验角色与数据归属关系的合法性（除 `user_id = current_user_id` 这类硬编码归属校验外）。客服/运营角色无法通过 API 执行审批动作，详见 9.1。

---

## 3. 总体架构

### 3.1 逻辑架构

```text
                    ┌─────────────────────────────────────┐
   外部消费方        │ 智能客服系统 L2 对话层（另建）        │
   （前端/客服/AI）  │ 或 Postman / Swagger 调试            │
                    └───────────────┬─────────────────────┘
                                    │ HTTP  /api/v1/**
                                    │ Header: X-User-Id
                    ┌───────────────▼─────────────────────┐
                    │  FastAPI 应用  app/main.py           │
                    │  ├─ 异常处理器（AppError/422/ValueError）│
                    │  ├─ 12 个 Router（tags 分组）        │
                    │  └─ 依赖注入 get_current_user_id     │
                    └───────────────┬─────────────────────┘
                                    │ 同步调用，无 ORM
                    ┌───────────────▼─────────────────────┐
                    │  app/database.py                     │
                    │  fetch_one / fetch_all / execute     │
                    │  db_cursor（每查询独立连接 + 自动提交）│
                    └───────────────┬─────────────────────┘
                                    │ PyMySQL + DictCursor
                    ┌───────────────▼─────────────────────┐
                    │  MySQL 8.0  edu 库（66 张表）         │
                    └───────────────▲─────────────────────┘
                                    │ 批量 INSERT（分批流式）
                    ┌───────────────┴─────────────────────┐
                    │  generate/  七层生成器                │
                    │  Layer1 → … → Layer7（验收）          │
                    │  种子来源：seeds/**/*.csv（14 个）     │
                    └─────────────────────────────────────┘
```

### 3.2 技术栈

| 层次 | 选型 | 版本约束 | 说明 |
| --- | --- | --- | --- |
| 语言 | Python | `>= 3.12` | `pyproject.toml` |
| Web 框架 | FastAPI | `>= 0.115` | 同步 `def` 端点，由线程池执行 |
| ASGI 服务器 | Uvicorn | `>= 0.34` | `uv run -m app.main` |
| 数据校验 | Pydantic | `>= 2.12` | 仅请求体模型，无响应模型（响应为 dict） |
| 数据库驱动 | PyMySQL | `>= 1.1` | 同步，`DictCursor` |
| 数据库 | MySQL | 8.0（Docker 镜像） | `utf8mb4` / `utf8mb4_unicode_ci` |
| 配置 | python-dotenv | `>= 1.1` | `.env` |
| 控制台渲染 | Rich | `>= 14.2` | 生成过程进度条，带纯文本回退 |
| 时区 | tzdata + zoneinfo | — | 固定 `Asia/Shanghai` |
| 测试 | pytest + httpx | `>= 8.4` | `TestClient` + 事务回滚 |
| 质量 | ruff（含 isort）、pyright | — | `ruff check .` / `pyright`（basic） |
| 包管理 | uv | — | `uv sync` / `uv run` |
| 容器 | docker-compose | — | 仅 MySQL 一个服务 |

### 3.3 目录结构

```text
edu-data/
├── app/                        # 业务 API 服务
│   ├── main.py                 # 应用装配、异常处理器、/health
│   ├── config.py               # 环境变量 → DB_CONFIG / APP_PORT
│   ├── database.py             # 连接与游标上下文（无 ORM）
│   ├── dependencies.py         # X-User-Id 身份解析与用户有效性校验
│   ├── errors.py               # AppError + 语义化工厂函数
│   ├── response.py             # {code, message, data} 统一包装
│   ├── utils.py                # 分页、金额、时间、单号工具
│   └── routers/                # 12 个业务路由模块（52 个端点）
├── generate/                   # 数据生成子系统
│   ├── main.py                 # 命令行入口（--profile / --layers）
│   ├── config.py               # 分层定义 + 两套生成画像
│   ├── db.py                   # 长连接 Database 封装
│   ├── insert_support.py       # 字典行 → 分批流式批量插入
│   ├── progress.py             # Rich 进度渲染
│   └── layers/
│       ├── base.py             # 生成器基类
│       ├── layer1..layer7.py   # 七个层次生成器
│       ├── seed_importer.py    # seeds/*.csv 导入
│       └── validations.py      # 2,688 行分层数据校验断言
├── sql/
│   ├── edu.sql                 # 66 张表 DDL（含外键、唯一键、枚举注释）
│   └── .sqlfluff
├── seeds/                      # 14 个基础种子 CSV（按层分目录）
├── tests/                      # 6 个测试文件（含路由契约测试）
├── docs/                       # 需求文档 + 本说明书
├── init_db.py                  # 删库重建并执行 sql/*.sql
├── Makefile                    # init_db / gen / smoke / run / clean
├── docker/docker-compose.yaml  # MySQL 8.0
└── CLAUDE.md / README.md       # 开发指引 / 业务与接口全量文档（4,300+ 行）
```

### 3.4 请求生命周期

```text
HTTP 请求
  → FastAPI 路由匹配（prefix=/api/v1，tags 分组）
  → 依赖解析 get_current_user_id
       · 缺少/非数字 X-User-Id → 401 AppError
       · 查 sys_user（yn=1）不存在 → 404 AppError
  → 处理器内直接拼 SQL（fetch_one / fetch_all / 写操作走 db_cursor）
  → 组装 snake_case → camelCase 的 dict
  → ok(data) → {"code": 0, "message": "ok", "data": {...}}
```

- 所有端点均为**同步函数**，FastAPI 自动放入线程池执行，因此数据库驱动无需异步化。
- 每次 `fetch_*` 调用**独立开连接 → 执行 → 提交 → 关闭**，无连接池（见 7.2 性能风险）。
- 一个请求若串联多次查询（如订单详情 = 订单 + 明细 + 支付 + 退款），会产生多次建连开销。

---

## 4. 数据架构

### 4.1 设计原则

| 原则 | 具体约定 | 影响 |
| --- | --- | --- |
| 全表软删除 | 绝大多数表带 `yn TINYINT NOT NULL DEFAULT 1`；查询须带 `yn = 1` | 删除 = 置 0；日志类表（`*_log`、`*_event`、`*_record`）无 `yn`，只追加 |
| 无时区语义 | `DATETIME` 不带时区，语义固定为 `Asia/Shanghai` | 应用侧 `local_now()` 生成时间；禁止混用 UTC |
| 金额 DECIMAL | 金额统一 `DECIMAL(12,2)`，比率 `DECIMAL(8,4)` | 出参经 `money()` 转 `float`，保留两位小数语义 |
| JSON 列存多值 | `target_*_codes`、`review_tags`、`options_json`、`event_payload` | 通过 `JSON_CONTAINS` 过滤、`json_list()` 反序列化 |
| 编码可读 | `INS000001`、`SER000001`、`COH000001`、`ORD + 时间戳`、`PAY/RF/TK/SV/CR/RV` | 幂等重跑时便于排查；业务单号由 `make_no(prefix)` 生成 |
| 外键全量约束 | DDL 中显式 `FOREIGN KEY` | 生成顺序必须严格分层，否则插入失败 |
| 唯一键表达幂等 | 如 `uk_cohort_review_once (cohort_id, student_id)`、`uk_shopping_cart_item` | 重复提交由数据库兜底，业务层再前置校验 |
| 枚举用注释声明 | 字段用 `VARCHAR` + `COMMENT '枚举：a,b,c'`，不用 `ENUM` 类型 | 扩展值无需 DDL；但**无数据库级强约束**（见 9.1 Q-01） |

### 4.2 业务域与表清单（12 域 / 66 表）

| # | 业务域 | 表数 | 表名 |
| --- | --- | --- | --- |
| 1 | 基础维度 | 7 | `dim_channel`、`dim_course_category`、`dim_question_type`、`dim_learner_identity`、`dim_grade`、`dim_education_level`、`dim_learning_goal` |
| 2 | 用户与组织 | 11 | `sys_user`、`org_institution`、`org_campus`、`org_department`、`org_staff_role`、`staff_profile`、`org_institution_manager`、`org_campus_manager`、`org_department_manager`、`org_classroom`、`student_profile` |
| 3 | 课程供给 | 11 | `series`、`series_category_rel`、`series_cohort`、`series_cohort_course`、`series_cohort_session`、`session_teacher_rel`、`session_asset`、`session_video`、`session_video_chapter`、`session_homework`、`session_exam` |
| 4 | 题库 | 4 | `question_bank`、`question`、`session_homework_question_rel`、`session_exam_question_rel` |
| 5 | 营销与转化 | 10 | `coupon`、`coupon_category_rel`、`coupon_series_rel`、`series_exposure_log`、`series_visit_log`、`series_search_log`、`series_favorite`、`shopping_cart_item`、`consultation_record`、`coupon_receive_record` |
| 6 | 交易 | 4 | `order`、`order_item`、`payment_record`、`refund_request` |
| 7 | 履约 | 1 | `student_cohort_rel` |
| 8 | 学习过程 | 5 | `session_attendance`、`session_video_play`、`session_video_play_event`、`session_homework_submission`、`session_exam_submission` |
| 9 | 互动 | 3 | `cohort_discussion_topic`、`cohort_discussion_post`、`cohort_review` |
| 10 | 服务 | 3 | `service_ticket`、`service_ticket_follow_record`、`service_ticket_satisfaction_survey` |
| 11 | 经营衍生 | 4 | `teacher_compensation_bill`、`teacher_compensation_item`、`channel_commission_bill`、`channel_commission_item` |
| 12 | 风控与审核 | 3 | `risk_alert_event`、`risk_disposal_record`、`ugc_moderation_task` |

### 4.3 核心业务主链路

客服系统的每一次「业务追溯」，都沿着这条链路走：

```text
series（课程系列）
  └─ series_cohort（班次）
       ├─ series_cohort_course（模块 stage_no）
       │    └─ series_cohort_session（课次）
       │         ├─ session_asset → session_video → session_video_chapter
       │         ├─ session_homework → session_homework_submission
       │         └─ session_exam     → session_exam_submission
       ├─ shopping_cart_item                         （加购）
       ├─ consultation_record                        （咨询）
       └─ order_item ◄──── order（订单）
              │               ├─ payment_record      （支付）
              │               ├─ refund_request      （退款）
              │               └─ coupon_receive_record（券）
              ├─ student_cohort_rel（报名/履约）──► session_attendance / video_play
              ├─ service_ticket ──► follow_record / satisfaction_survey
              └─ cohort_review / cohort_discussion_*
```

**链路穿透规则（重要）**：为了让客服系统在拿到任意一个对象后都能继续向上追溯，接口在返回值中嵌套下游摘要：

- 课程/班次接口在带 `X-User-Id` 时返回 `myEnrollments` / `myEnrollment`（含 `orderNo`、`orderItemId`、`enrollStatusCode`）。
- 订单、支付、退款、工单接口统一返回 `order` 摘要与 `orderItems[]`（含 `cohortCode`、`seriesName`、`deliveryModeCode`）。
- 因此**订单号 → 明细 → 班次 → 系列**与**班次 → 订单 → 支付**均可单次请求完成。

### 4.4 关键表说明

**`series`（课程系列）**：`delivery_mode`（`online_live` / `online_recorded` / `offline_face_to_face`）、`sale_status`（`draft` / `on_sale` / `off_sale`）、`target_learner_identity_codes` / `target_learning_goal_codes` / `target_grade_codes`（JSON 数组，用于人群定向与检索过滤）。**只有 `on_sale` 才对学员可见**。

**`series_cohort`（班次）**：`sale_price`、`max_student_count`、`current_student_count`、`start_date` / `end_date`、`head_teacher_id`、`campus_id`（仅线下班次有意义）。班次列表接口默认过滤「已满班」（`current_student_count < max_student_count`）。

**`order` / `order_item`（订单）**：一单一明细（当前实现固定 1:1）。`total_amount` - `discount_amount` = `payable_amount`；`coupon_receive_record_id` 记录用券实例。订单归属同时冗余 `user_id` 与 `student_id`（一个账号可有多个学员档案）。

**`payment_record`（支付流水）**：`payment_no` 唯一；`payment_channel` 业务允许 6 种，但 API 创建支付时**只接受** `wechat_pay` / `alipay` / `bank_card`。支付回调通过 `POST /payment-notifications/mock` 模拟，校验「订单一致 + 渠道一致 + 金额一致 + 签名」。

**`refund_request`（退款申请）**：必挂在 `order_item` 与 `payment_record` 上；`refund_type` 四类：`personal_reason` / `course_unsatisfied` / `schedule_conflict` / `duplicate_purchase`。同一明细**不允许存在处理中（`pending` / `approved`）的重复申请**。

**`student_cohort_rel`（报名关系）**：`order_item_id` 与 `(student_id, cohort_id)` 双唯一。`enroll_status ∈ {active, completed, cancelled, refunded}`。**所有学习类接口都要求该表存在非取消/非退款记录**，这也是权限校验的事实依据。

**`service_ticket`（工单）**：`ticket_type ∈ {after_sales, complaint, refund}`；退款类工单**必须**关联 `refund_request_id` 且与 `order_item_id` 一致；创建时自动指派该机构第一个 `service` / `operations` / `management` 角色的职员为处理人。

### 4.5 核心状态机

```text
order.order_status
  pending ──支付成功──► paid ──► completed
     │                   │
     └──取消──► cancelled └──部分/全额退款──► partial_refunded / refunded

payment_record.payment_status
  pending ──回调 paid──► paid ──退款──► partial_refunded / refunded
     ├──回调 failed──► failed
     └──回调 closed / 用户关闭──► closed

refund_request.refund_status
  pending ──审批──► approved ──打款──► refunded
     └──驳回──► rejected                    （本仓库未实现审批端点，见 9.1）

service_ticket.ticket_status
  pending ──受理──► in_progress ──结案──► closed   （本仓库未实现流转端点）

student_cohort_rel.enroll_status
  active ──完课──► completed
     └──退课/退款──► cancelled / refunded

session_attendance.attendance_status
  pending / present / absent / leave / late

session_homework_submission.submit_status
  submitted / expired_unsubmitted（由 due_at 与是否提交在查询时动态推导）

session_exam_submission.attempt_status
  not_started / in_progress / submitted / absent / timeout

coupon_receive_record.receive_status
  unused ──下单支付成功──► used ；到期 ──► expired
```

### 4.6 数据规模画像

生成器内置两套画像（`generate/config.py`）：

| 参数 | `smoke`（快速验证） | `full`（全量演示） |
| --- | --- | --- |
| 随机种子 | 42 | 42 |
| 批插入大小 | 2,000 | 5,000 |
| 平台用户 | 800 | 50,000 |
| 每校区职员 | 8 | 14 |
| 课程系列上限 | 36 | 全量（种子 219） |
| 每系列班次 | 2 | 3 |
| 每班次模块 | 2 | 2 |
| 每模块课次 | 4 | 4 |
| 曝光/搜索/收藏/加购 | 3,000 / 1,200 / 1,200 / 1,200 | 80,000 / 30,000 / 30,000 / 30,000 |
| 咨询 / 领券 / 订单 | 600 / 1,800 / 900 | 12,000 / 50,000 / 50,000 |
| 视频播放覆盖率 | 35% | 40% |
| 评价覆盖率 | 30% | 28% |
| 工单覆盖率 | 16% | 12% |
| 内容审核 / 风险预警 | 180 / 220 | 6,000 / 9,000 |

> 按 `full` 画像与种子数据推算的规模量级：约 **50,000 用户、657 个班次、约 5,200 个课次、50,000 笔订单**，全库千万行级以下，单机 MySQL 可承载。实际行数取决于种子文件与随机分布。

---

## 5. 数据生成子系统

### 5.1 七层流水线

层与层之间是**严格的前置依赖**：后层只能引用前层已落库的数据，否则外键失败。

| 层 | 名称 | 关键表 | 产出含义 |
| --- | --- | --- | --- |
| L1 | 基础维度与组织主数据 | 7 张 `dim_*`、`sys_user`、5 张 `org_*`、`staff_profile`、`student_profile` | 谁在哪个机构/校区/部门，是什么角色 |
| L2 | 课程供给主数据 | `series` → `series_cohort` → `series_cohort_course` → `series_cohort_session` → `session_asset/video/homework/exam` | 卖什么、怎么排课、配什么教学资源 |
| L3 | 题库、营销与转化准备 | `question_bank`、`question`、`coupon`、`series_*_log`、`series_favorite`、`shopping_cart_item`、`consultation_record`、`coupon_receive_record` | 用户从哪来、看了什么、领了什么券 |
| L4 | 交易与履约闭环 | `order`、`order_item`、`payment_record`、`refund_request`、`student_cohort_rel` | 谁买了什么、付没付、退没退、有没有报名成功 |
| L5 | 学习、互动与服务过程 | `session_attendance`、`session_video_play(_event)`、`session_homework_submission`、`session_exam_submission`、`cohort_discussion_*`、`cohort_review`、`service_ticket*` | 学得怎么样、有没有投诉、售后怎么处理 |
| L6 | 经营衍生结果 | 教师课酬、渠道返佣、风险预警、内容审核 | 由前序行为反推的经营与风控结果 |
| L7 | 最终验收 | — | 跨层一致性断言，输出 `[OK] validation: ...` |

### 5.2 生成原则（决定数据是否「像真的」）

1. **固定随机种子**：`seed = 42`，同画像重复执行结果分布稳定，便于回归。
2. **编码稳定**：`INS000001`、`SER000001`、`COH000001`、`ORD0000000001`、`PAY0000000001` 等规则化编码，不随机。
3. **时间因果单调**：主表先于子表；`created_at ≤ updated_at`；业务发生时间不早于创建时间。
4. **链路必须可走通**：不生成「无法报名、无法支付、无法退费、无法学习」的孤立数据；学习/互动/服务数据必须挂在真实 `student_cohort_rel` 上。
5. **未来班次不产生历史学习行为**：`T+90` 内的班次只排课，不造考勤/视频/作业记录。

### 5.3 时间口径

- 基准日 `T` = 执行当天（本地时区 `Asia/Shanghai`），**不使用数据库服务器时间**。
- 组织与账号：创建时间落在 `[T-1460, T-180]`。
- 课程供给：`series` 落在 `[T-730, T]`；班次/课次/作业/考试落在 `[T-730, T+90]`，历史班、在办班、未来班共存。
- 其余业务域不设统一窗口，只要求与主链路事件自然衔接。

### 5.4 种子数据（14 个 CSV）

| 目录 | 文件 | 行数 | 用途 |
| --- | --- | --- | --- |
| `seeds/1_foundation/` | `dim_channel.csv` | 20 | 招生渠道（获客/转介绍两层） |
| | `dim_course_category.csv` | 96 | 课程分类树 |
| | `dim_education_level.csv` | 6 | 学历层次 |
| | `dim_grade.csv` | 26 | 学段/年级树 |
| | `dim_learner_identity.csv` | 4 | 学习者身份（K12/大学生/职场人等） |
| | `dim_learning_goal.csv` | 11 | 学习目标（升学/考证/技能/求职等） |
| | `dim_question_type.csv` | 28 | 题型 |
| | `org_institution.csv` | 6 | 机构 |
| | `org_campus.csv` | 20 | 校区 |
| | `org_department.csv` | 120 | 部门 |
| `seeds/2_course/` | `series.csv` | 219 | 课程系列模板 |
| | `series_course.csv` | 657 | 系列下的课程模块模板 |
| `seeds/3_question/` | `question_bank.csv` | 73 | 题库 |
| | `question.csv` | 1,950 | 题目 |

### 5.5 校验与验收

`generate/layers/validations.py`（2,688 行）为每层提供 `validate_layerN()`，逐项断言业务一致性，例如：

- 每张表行数大于 0 且满足最小规模阈值；
- 外键完整性、唯一键无冲突、枚举值合法；
- 金额恒等式（`total - discount = payable`、明细合计 = 订单合计）；
- 状态与时间的一致性（已支付必有 `paid_at`；已退款必有 `refunded_at`；考勤状态与课次日期匹配）；
- 分母非零（进度类指标不出现 `NaN`/除零）。

L7 汇总全部断言并输出，任一项失败即中断，保证「跑完即数据可用」。

### 5.6 执行方式

```bash
uv sync                                        # 安装依赖
uv run init_db.py                              # 删库重建 + 执行 sql/edu.sql
uv run -m generate.main --profile smoke        # 小规模快速验证（约 800 用户）
uv run -m generate.main --profile full         # 全量生成（约 5 万用户）
uv run -m generate.main --layers 4             # 仅重跑第 4 层（依赖前层已就绪）
uv run -m app.main                             # 启动 API（:8000）

make init_db      # = init_db.py
make gen          # = init_db + full 生成
make smoke        # = init_db + smoke 生成
make run          # = 启动服务
```

---

## 6. 接口子系统

### 6.1 公共约定

**统一响应包**（`app/response.py`）

```json
{ "code": 0, "message": "ok", "data": { } }
```

- 成功：`code` 为数字 `0`。
- 失败：`code` 为**字符串错误码**（如 `"INVALID_USER_ID"`），`data` 为 `null`，同时 HTTP 状态码为 400/401/403/404/409/422。
- 注意：`code` 字段类型在成功/失败间不一致（int / str），消费方须做类型兼容判断。

**鉴权约定**

- 业务端点通过请求头 `X-User-Id`（字符串数字）标识当前用户，值为 `sys_user.id`。
- 服务端校验：非空 → 必须为纯数字 → 用户存在且 `yn = 1`；任一失败即 401/404。
- **公共课程查询**允许不带该头：`GET /series`、`GET /series/{id}`、`GET /series/{id}/cohorts`、`GET /cohorts/{id}`、`GET /cohorts/{id}/reviews`。
- **支付回调**不读 `X-User-Id`，只校验 `X-Demo-Payment-Signature`（默认 `mock-payment-signature`，可用环境变量 `DEMO_PAYMENT_SIGNATURE` 覆盖）。

**分页约定**

- `pageNo` 从 1 开始（默认 1）；`pageSize` 默认 20，服务端强制夹逼到 `[1, 100]`。
- 服务端返回的 `pageNo` / `pageSize` 是**请求原值**，不是夹逼后的值（消费方不应据此推算偏移）。
- 分页响应体：`{ list, pageNo, pageSize, total }`。
- 例外：`GET /coupons/available` 虽名为「分页查询」，实际返回**裸数组**且硬编码 `LIMIT 50`（见 9.1 Q-02）。

**数据格式约定**

| 类型 | 格式 | 示例 |
| --- | --- | --- |
| 金额 | number（`DECIMAL` → `float`） | `3999.0` |
| 日期时间 | `YYYY-MM-DD HH:mm:ss` | `2026-01-01 10:00:00` |
| 日期 | `YYYY-MM-DD` | `2026-01-01` |
| 时间 | `HH:mm:ss` | `19:00:00` |
| 枚举 | snake_case 字符串 | `online_live` |
| 主键 | 数字 | `70001` |
| 业务单号 | 前缀 + 18 位时间戳 | `ORD20260101103000123456` |

### 6.2 接口分组总览（12 组 / 52 端点）

| # | Tag | 端点 | 主要能力 |
| --- | --- | --- | --- |
| 1 | `users` | 3 | 当前用户、学员档案、学习汇总 |
| 2 | `courses` | 4 | 系列列表/详情、班次列表/详情（含搜索埋点） |
| 3 | `favorites` | 3 | 收藏增删查（软删除 + 恢复） |
| 4 | `consultations` | 2 | 提交班次咨询（自动分配顾问）、我的咨询 |
| 5 | `coupons` | 3 | 可领券、领券（行锁防超发）、我的券 |
| 6 | `cart` | 3 | 加购、查车、移除（逻辑删除） |
| 7 | `orders` | 5 | 试算、创建、列表、详情、取消 |
| 8 | `payments` | 8 | 创建支付、查支付、关支付、模拟回调、退款申请（创建/列表/详情） |
| 9 | `enrollments` | 4 | 我的班次、班次详情、课次列表、学习进度 |
| 10 | `study` | 10 | 课次/视频/章节、视频记录、作业与提交、考试与提交 |
| 11 | `interactions` | 2 | 提交班次评价、评价列表 |
| 12 | `tickets` | 5 | 工单创建/列表/详情、跟进记录、满意度 |

完整路由清单见**附录 A**。

### 6.3 关键接口语义（客服系统必用）

| 业务诉求 | 端点 | 关键入参 | 关键出参 |
| --- | --- | --- | --- |
| 课程咨询 | `GET /series?keyword=&learningGoalCode=&deliveryModeCode=` | 关键字、目标、授课方式 | `seriesId/Name`、`avgScore`、`reviewCount` |
| 班次与价格 | `GET /series/{id}/cohorts` | 系列 ID | `cohortId/Name/Code`、`salePrice`、`startDate`、剩余容量 |
| 订单状态 | `GET /orders?status=` / `GET /orders/{order_id}` | 订单 ID（**非订单号**） | 状态、金额、`orderItems[]`、`paymentSummary`、`refundSummary` |
| 学习进度 | `GET /me/cohorts/{cohort_id}/progress` | 班次 ID | `attendance`（出勤/缺勤）、`video`、`homework`、`exam` 四组计数 |
| 课次明细 | `GET /me/cohorts/{cohort_id}/sessions` | 班次 ID | 每课次考勤状态、作业提交状态、考试作答状态 |
| 退款申请 | `POST /order-items/{order_item_id}/refund-requests` | 明细 ID + 退款类型/原因/金额 | `refundNo`、`refundStatusCode=pending` |
| 工单提交 | `POST /service-tickets` | 类型/优先级/标题/内容/学员 ID/明细 ID | `ticketNo`、`ticketStatus=pending`、被指派人 |
| 人工兜底依据 | `GET /service-tickets/{id}/follow-records` | 工单 ID | 跟进类型/渠道/结果/内容 |

> **重要**：目前**没有「按订单号查询」的端点**。需求 4.2 的场景是「学员报出 `ORD20240401005`」，而 `GET /orders/{order_id}` 只接受数据库主键 `id`。这是客服系统落地的**首要接口缺口**（见 G-01）。

### 6.4 交易闭环时序

```text
学员                     API                         MySQL
 │  POST /orders/quote     │                            │
 │────────────────────────►│ 校验班次 + 券适用性/门槛     │
 │◄──── total/discount ────│                            │
 │  POST /orders           │ INSERT order + order_item   │
 │────────────────────────►│ 状态 pending                │
 │  POST /orders/{id}/payments                         │
 │────────────────────────►│ INSERT payment_record       │
 │◄──── paymentNo + mockToken                          │
 │  POST /payment-notifications/mock（带签名）          │
 │────────────────────────►│ 校验 订单/渠道/金额 三方一致  │
 │                         │ UPDATE payment → paid       │
 │                         │ UPDATE order   → paid       │
 │                         │ UPDATE item    → paid       │
 │                         │ 用券 → used                 │
 │                         │ [缺口] 未建 student_cohort_rel│
 │◄──── processed = true ──│ 见 9.1 Q-03                  │
```

> 注意第 8 步：回调**只更新订单/支付/明细/券状态，不创建 `student_cohort_rel`**。因此「支付成功 → 进入学习中心」这条链在本仓库是断的（报名关系仅由数据生成器造数产生），新订单无法被 `/me/cohorts` 系列接口看到。这是端到端演示前必须修复的缺陷（Q-03）。

### 6.5 错误码清单（节选）

| HTTP | 错误码 | 触发场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 缺头 / 非数字 |
| 404 | `USER_NOT_FOUND_OR_DISABLED` | 用户不存在或已停用 |
| 404 | `SERIES_NOT_FOUND` / `COHORT_NOT_FOUND` | 课程/班次不存在或未上架 |
| 404 | `COHORT_REL_NOT_FOUND` | 无有效报名关系（学习类接口的统一拒绝原因） |
| 409 | `ORDER_NOT_CANCELABLE` | 非 `pending` 订单尝试取消 |
| 409 | `ORDER_NOT_CREATABLE_FOR_PAYMENT` | 非 `pending` 订单尝试创建支付 |
| 409 | `COUPON_UNAVAILABLE` / `COUPON_NOT_APPLICABLE` / `COUPON_THRESHOLD_NOT_MET` | 券不可用/不适用/未达门槛 |
| 409 | `COUPON_OUT_OF_STOCK` / `COUPON_RECEIVE_LIMIT_EXCEEDED` / `COUPON_EXPIRED` | 领取失败 |
| 409 | `REFUND_AMOUNT_EXCEEDED` / `REFUND_IN_PROGRESS` / `ORDER_ITEM_NOT_REFUNDABLE` | 退款校验失败 |
| 409 | `REVIEW_EXISTS` / `SURVEY_EXISTS` | 重复评价/重复满意度 |
| 409 | `TICKET_NOT_CLOSED` | 未结案工单提交满意度 |
| 400 | `INVALID_*`（渠道/类型/状态/金额/评分等） | 枚举或取值非法 |
| 422 | `VALIDATION_ERROR` | Pydantic 请求体校验失败 |
| 401 | `INVALID_PAYMENT_SIGNATURE` | 回调签名不匹配 |

---

## 7. 非功能设计

### 7.1 可靠性

| 措施 | 现状 | 评级 |
| --- | --- | --- |
| 统一异常出口 | `AppError` + `RequestValidationError` + `ValueError` 三类处理器，保证错误也返回统一包 | 已具备 |
| 写操作事务性 | `db_cursor` 内异常即 `rollback`，正常退出即 `commit` | 已具备 |
| 并发领取防护 | 领券使用 `SELECT ... FOR UPDATE` 行锁 + 计数校验 | 已具备 |
| 幂等 | 回调对已终态支付直接返回 `processed=false`；评价/满意度靠唯一键 + 前置查重 | 已具备 |
| 外部依赖超时 | 无外部 HTTP 调用（`httpx` 仅为测试依赖），暂无此风险 | 不适用 |
| 连接失败降级 | 无重试、无熔断、无连接池 | **缺失** |
| 状态保存失败降级 | 无会话状态，暂无 | 不适用 |

### 7.2 性能

- 已知瓶颈：`db_cursor` **每次查询新建连接**，一次请求可能建立 3~5 次连接（订单详情 = 4 次）。高并发下连接数与时延会快速上升。
- 单接口最重的查询是 `GET /me/cohorts/{id}/progress`（4 条聚合 SQL）。
- 索引情况：主键 + 唯一键 + 少量显式 `idx_`（如 `idx_coupon_receive_record_user_coupon`）；**高频过滤列 `user_id`、`cohort_id`、`status`、`created_at` 缺少组合索引**，50k 用户量级尚可，百万级需补索引。
- 改进建议：引入连接池（`DBUtils.PooledDB` 或 `SQLAlchemy` 引擎池）；为 `(user_id, created_at)`、`(cohort_id, student_id)` 等补组合索引；重接口改并行取数或合并为单条多结果集查询。

### 7.3 安全

- 身份基于请求头明文声明，**无签名、无令牌、无过期**，仅适用于内网/演示环境。
- 无 RBAC：任何合法用户 ID 都能调用自身范围的写接口；管理类动作（审批/结案）不存在端点，因此暂未暴露越权面。
- SQL 全部参数化（`%s` 占位），动态拼接仅用于条件子句，不含用户输入字面量。
- 支付回调签名是固定常量比对，属演示占位实现。

### 7.4 可观测性

| 维度 | 现状 |
| --- | --- |
| 业务埋点 | `series_exposure_log`、`series_visit_log`、`series_search_log`（搜索课程时自动写一条） |
| 应用日志 | 无结构化日志、无请求 ID、无耗时统计 |
| 追踪 | 无 trace/span，无中间件记录「意图 → 动作 → 回复」 |
| 审计 | 工单跟进、退款审批有表结构，但**无写入端点**，审计链在 API 层断裂 |

> 对照需求 6.2：本项目**只能提供业务事实表**，链路追踪与耗时统计需在客服系统侧补齐。

### 7.5 可扩展性

- 新增端点：在 `app/routers/` 新建模块 → `main.py` 注册 → **必须同步更新 `tests/test_api_route_coverage.py` 的 `EXPECTED_ROUTES`**（契约测试会失败，这是有意设计的护栏）。
- 新增枚举值：因字段是 `VARCHAR` + 注释，改 DDL 注释即可，但需同步更新处理器内的白名单集合（如 `PAYMENT_CHANNELS`、`REFUND_TYPES`）。
- 新增数据域：在 `generate/config.py` 的 `LAYERS` 中登记表 → 实现 `LayerNGenerator` → 补 `validate_layerN()`。
- 需求 6.4 的「任务流程配置化」在本仓库**不适用**——本仓库只提供原子业务动作，流程编排应由上层对话引擎实现（见 9.3）。

---

## 8. 需求映射（education-need.md → 本项目）

图例：**● 已覆盖**（本仓库直接满足）｜**◐ 部分覆盖**（有数据/原子接口，缺少面向场景的封装）｜**○ 未覆盖**（需新建）

### 8.1 功能需求

| 需求编号 | 需求要点 | 支撑度 | 本项目对应能力 | 结论/缺口 |
| --- | --- | --- | --- | --- |
| 3.1 | 实时业务数据检索（课程/班次/订单/学习记录） | ● | `courses` 4 端点、`orders` 列表/详情、`enrollments` 进度、`study` 10 端点 | 可直接作为 RAG 的事实检索源；建议上层将其封装为 tool |
| 3.1 | FAQ 检索（退款政策、开课政策） | ○ | 无 FAQ 表、无检索接口 | 需新增 `faq_entry` 表与检索端点（G-04） |
| 3.1 | 知识库检索（平台规则、使用指南） | ○ | 无文档表、无向量检索 | 需新增 `kb_document` / `kb_chunk` 与检索能力（G-05） |
| 3.2 | 订单状态查询：收集订单号 → 返回状态 | ◐ | `GET /orders/{order_id}` 可用，但**只接受主键 id** | 缺「按 `order_no` 查询」端点（G-01） |
| 3.2 | 学习进度查询：收集班次 → 返回考勤/视频/作业/考试 | ◐ | `GET /me/cohorts/{id}/progress` 一次返回四组指标 | 缺「按班次名称模糊匹配班次」的端点（G-02） |
| 3.2 | 退款申请：订单号 + 原因 + 类型 → 创建 | ◐ | `POST /order-items/{id}/refund-requests` | 缺「订单号 → orderItemId」解析端点；无审批端点（G-07） |
| 3.2 | 工单提交：类型 + 订单号 + 描述 → 工单号 | ◐ | `POST /service-tickets` 返回 `ticketNo` 与指派人 | 同样依赖 `orderItemId`；无结案/跟进写入（G-08） |
| 3.3 | 槽位收集、上下文保持、流程切换/恢复/取消 | ○ | 无会话与槽位模型 | 需新建 5 张会话域表（9.2） |
| 3.4 | 闲聊兜底 | ○ | 无 | 由上层对话引擎实现 |
| 4.1~4.5 | 五个典型场景 | ◐ | 原子接口齐备，场景编排缺失 | 需上层按 6.3 表格串联 |
| 5.1 | 文本消息 + 业务对象消息（班次/订单对象） | ○ | 无消息接口；但 `myEnrollment` / `orderItems` 结构可直接作为对象消息负载 | 结构已就绪，接口待建（G-06） |
| 5.2 | 非流式 + 流式（SSE） | ○ | 全部为一次性 JSON 响应 | 需新增 SSE 端点 |
| 5.3 | 创建会话、历史消息、会话状态、持久化恢复 | ○ | 无 | 同 3.3 |
| 5.4 | 意图澄清（多意图/模糊/缺槽/冲突） | ○ | 无 | 上层实现，需本仓库提供「候选集合」查询（如按名称返回多个班次） |

### 8.2 非功能需求

| 需求编号 | 需求要点 | 支撑度 | 说明 |
| --- | --- | --- | --- |
| 6.1 | 单次失败不影响整体可用 | ◐ | 无中间件级隔离；单请求异常不会拖垮进程 |
| 6.1 | 外部 API 超时与异常处理 | ○ | 无外部调用；上层调用本仓库时需自行设超时 |
| 6.1 | 状态保存失败降级 | ○ | 无会话状态 |
| 6.2 | 追踪每次对话轨迹 | ◐ | 有业务埋点表，无链路 trace（G-09） |
| 6.2 | 记录关键节点耗时 | ○ | 无 |
| 6.2 | 工单日志与审计 | ◐ | 表结构就绪，缺写入端点（G-08） |
| 6.3 | 查询基于实时数据 | ● | 全部直查 MySQL，无缓存无快照 |
| 6.3 | 槽位准确提取 | ○ | 属上层 NLP 职责 |
| 6.3 | FAQ/知识库优先返回最匹配 | ○ | 无 |
| 6.4 | 新增任务流程配置化 | ○ | 原子接口可复用，编排层待建 |
| 6.4 | 新增知识意图可扩展 | ◐ | 新增查询能力只需加路由 |
| 6.4 | 新增业务 API 易集成 | ● | 路由注册 + 契约测试机制清晰 |

### 8.3 覆盖率结论

| 分类 | 需求条目 | 已覆盖 | 部分覆盖 | 未覆盖 | 覆盖度 |
| --- | --- | --- | --- | --- | --- |
| 功能需求 | 16 | 3 | 6 | 7 | 37.5%（含部分覆盖计 56%） |
| 非功能需求 | 10 | 2 | 3 | 5 | 35% |

**核心判断**：本项目已完整承担了「业务事实层」与「业务动作层」，但**对话层的全部需求（3.3、3.4、5.1~5.4、6.2）均未实现**，这与仓库定位一致，不是缺陷，而是分工边界。

---

## 9. 差距分析与演进规划

### 9.1 缺口清单

**A 类：阻塞客服场景落地的接口缺口（优先级 P0/P1）**

| 编号 | 缺口 | 影响场景 | 建议方案 | 优先级 |
| --- | --- | --- | --- | --- |
| G-01 | 无「按订单号查询」端点 | 需求 4.2 学员报 `ORD...` 直接失败 | 新增 `GET /orders/by-no/{order_no}` 或 `GET /orders?orderNo=` | P0 |
| G-02 | 无「按班次名称/编码模糊查询」端点 | 需求 4.3「Python 全栈第 5 期」无法定位班次 | 新增 `GET /cohorts?keyword=` 返回候选列表（供意图澄清） | P0 |
| G-03 | 无「订单号/班次 → orderItemId」一步解析 | 退款、工单必须先拿明细 ID | 在订单详情响应中显式返回 `orderItemId`（已返回，需文档化）+ 提供 by-no 端点即可闭环 | P0 |
| G-04 | 无 FAQ 表与检索 | 需求 3.1 FAQ 检索 | 新增 `faq_entry` + `GET /faqs/search?q=` | P1 |
| G-05 | 无知识库表与检索 | 需求 3.1 知识库检索 | 新增 `kb_document` / `kb_chunk`，检索可先做关键词，再演进为向量 | P1 |
| G-06 | 无会话与消息接口 | 需求 5.3、5.1 | 见 9.2 表设计 + 9.3 端点设计 | P0 |
| G-07 | 退款无审批/打款端点 | 客服人工兜底（需求 2.2）断裂，退款永远 `pending` | 新增 `POST /refund-requests/{id}/approve|reject`，联动 `order`/`payment_record` 状态 | P1 |
| G-08 | 工单无结案与跟进写入端点 | 满意度接口要求 `closed` 状态，但**无任何端点能关闭工单** → 死路 | 新增 `POST /service-tickets/{id}/close`、`POST .../follow-records` | P0 |
| G-09 | 无对话轨迹记录 | 需求 6.2 可观测性 | 新增 `dialogue_trace` 表（意图/轨道/动作/耗时/结果） | P2 |
| G-10 | 无 SSE 端点 | 需求 5.2 流式响应 | 新增 `POST /chat/stream`（`StreamingResponse` + `text/event-stream`） | P1 |
| G-11 | 无角色鉴权 | 客服/运营动作无法安全开放 | 引入 `X-User-Id` → 角色解析依赖，按 `role_category` 授权 | P1 |

**B 类：代码与契约一致性问题（建议随迭代修正）**

| 编号 | 问题 | 位置 | 说明 |
| --- | --- | --- | --- |
| Q-01 | `receive_source` 写入值不在枚举注释内 | `app/routers/coupons.py:185` 写 `'user_receive'`；DDL 注释为 `coupon_center/activity_page/series_detail/order_settlement/consultation` | 因字段是 `VARCHAR` 未报错，但违反自定契约，统计口径会漏 |
| Q-02 | `GET /coupons/available` 名为分页、实为裸数组 | `app/routers/coupons.py:137` | 与「分页响应含 list/total」约定不一致，硬编码 `LIMIT 50` |
| Q-03 | 支付成功后未创建 `student_cohort_rel` | `app/routers/payments.py:479-520` | 回调只更新订单/支付/明细/券状态；报名关系仅由生成器造数产生。真实流程应由支付成功触发报名，否则新订单无法进入学习中心 |
| Q-04 | 响应 `code` 类型不一致（int/str） | `app/response.py` | 消费方需类型兼容，建议统一为字符串或统一为数字 |
| Q-05 | `pageNo`/`pageSize` 回显未夹逼 | 各列表接口 | 客户端传 `pageSize=500`，响应仍回显 500，实际只给了 100 条 |
| Q-06 | 退款列表条件拼接使用字符串前缀 hack | `app/routers/payments.py:660` | 依赖条件文本判定加表别名，新增条件易出错，建议显式维护 `(sql, params)` 列表 |
| Q-07 | 无连接池，每查询新建连接 | `app/database.py` | 并发与延迟风险 |
| Q-08 | `enrollments` 中 `serviceEndAt` 恒为 `None` | `app/routers/enrollments.py:193` | 占位字段，未实现服务期计算 |

### 9.2 建议新增数据模型（会话域）

为满足需求 3.3、5.1~5.4，建议新增 8 张表（与现有 66 张表并存，不破坏既有链路）：

| 表 | 关键字段 | 作用 |
| --- | --- | --- |
| `chat_session` | `id, user_id, channel, status(active/closed), started_at, last_active_at, closed_at` | 会话主体，支持恢复 |
| `chat_message` | `id, session_id, role(user/assistant/system/tool), content_type(text/object/event), content, object_type, object_id, created_at` | 消息流；`object_type/object_id` 承载「业务对象消息」（需求 5.1） |
| `chat_task_instance` | `id, session_id, flow_code, status(active/suspended/completed/cancelled), slots_json, suspended_at, resumed_at, current_step` | 任务流程实例，支持切换/暂存/恢复（需求 3.3） |
| `chat_slot_value` | `id, task_instance_id, slot_name, slot_value, source(user_input/object/business_data), confidence, filled_at` | 槽位明细，可审计（比 `slots_json` 更易查询） |
| `task_flow_def` | `flow_code, flow_name, steps_json, slot_schema_json, enabled` | **配置化任务流程**（需求 6.4） |
| `intent_def` | `intent_code, intent_name, samples_json, target_type(retrieval/task/chat), target_code` | 意图注册表（需求 6.4） |
| `faq_entry` | `id, category, question, answer, keywords, hit_count, enabled` | FAQ 检索（需求 3.1） |
| `kb_document` / `kb_chunk` | 文档元数据 + 切片文本 + `embedding` | 知识库检索（需求 3.1） |
| `dialogue_trace` | `id, session_id, message_id, intent_code, track, actions_json, latency_ms, result_status, created_at` | 轨迹与耗时（需求 6.2） |

### 9.3 建议新增接口（对话层契约草案）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/v1/chat` | 非流式：入参 `{sessionId?, userId, message:{type, content, object?}}`，返回 `{sessionId, reply, intent, slots, taskState}` |
| POST | `/api/v1/chat/stream` | 流式（SSE）：逐字返回 `delta`，结束帧返回结构化 `state` |
| POST | `/api/v1/sessions` | 创建会话 |
| GET | `/api/v1/sessions/{id}/messages` | 历史消息（分页） |
| GET | `/api/v1/sessions/{id}/state` | 当前激活流程 + 已收集槽位 |
| POST | `/api/v1/sessions/{id}/tasks/{taskId}/resume` \| `/cancel` | 流程恢复 / 取消 |
| GET | `/api/v1/faqs/search?q=` | FAQ 检索 |
| GET | `/api/v1/kb/search?q=` | 知识库检索 |
| POST | `/api/v1/refund-requests/{id}/approve` \| `/reject` | 退款审批（客服侧） |
| POST | `/api/v1/service-tickets/{id}/close` | 工单结案 |
| POST | `/api/v1/service-tickets/{id}/follow-records` | 追加跟进记录 |

### 9.4 分阶段实施路线

| 阶段 | 目标 | 交付物 | 验收标志 |
| --- | --- | --- | --- |
| **M1（当前）** | 业务数据底座与原子接口 | 66 表、7 层生成器、52 端点、契约测试 | `make gen` 通过 L7 校验；`uv run pytest` 全绿 |
| M2 | 补齐 P0 接口缺口 | G-01/G-02/G-03/G-08 + 会话域 4 张表 | 五大场景可人工串通（Swagger 演示） |
| M3 | 意图识别与检索（RAG） | `intent_def`、`faq_entry`、`kb_*`、检索端点、tool 封装 | 课程咨询/订单查询/进度查询三类问答准确率达标 |
| M4 | 任务型多轮对话 | `task_flow_def`、槽位、流程切换/恢复/取消 | 退款、工单两条流程端到端跑通（需求验收 3） |
| M5 | 管控、观测与前端 | `dialogue_trace`、SSE、调试页面 | 完成「提问 → 意图 → 查询/处理 → 回复 → 状态更新」闭环演示（需求验收 4） |

---

## 10. 部署与运维

### 10.1 环境要求

| 项 | 要求 |
| --- | --- |
| Python | 3.12+（`.python-version` 固定） |
| MySQL | 8.0，字符集 `utf8mb4` / `utf8mb4_unicode_ci` |
| 依赖管理 | uv（读取 `pyproject.toml` / `uv.lock`） |
| 操作系统 | 跨平台（开发环境为 Windows + Git Bash） |
| 时区 | 语义固定 `Asia/Shanghai`（`tzdata` 已内置，避免 Windows 缺时区库） |

### 10.2 配置项（`.env`）

| 变量 | 示例 | 必填 | 说明 |
| --- | --- | --- | --- |
| `DB_HOST` | `127.0.0.1` | 是 | 数据库地址 |
| `DB_PORT` | `3306` | 是 | 端口 |
| `DB_USER` | `root` | 是 | 用户名 |
| `DB_PASSWORD` | `123321` | 是 | 密码（**示例值，生产须替换并用密钥管理**） |
| `DB_NAME` | `edu` | 是 | 库名 |
| `APP_PORT` | `8000` | 否 | 服务端口，默认 8000 |
| `DEMO_PAYMENT_SIGNATURE` | `mock-payment-signature` | 否 | 模拟支付回调签名 |

> `.env` 已在 `.gitignore` 中；仓库内存在带明文密码的 `.env` 文件（当前为只读示例），**部署前应视为已泄露并轮换**。

### 10.3 启动步骤

```bash
# 1. 启动 MySQL（容器）
docker compose -f docker/docker-compose.yaml up -d

# 2. 安装依赖
uv sync

# 3. 配置 .env（数据库连接）

# 4. 初始化库表
uv run init_db.py

# 5. 生成样本数据（任选其一）
uv run -m generate.main --profile smoke   # 快
uv run -m generate.main --profile full    # 全

# 6. 启动服务
uv run -m app.main
# Swagger : http://127.0.0.1:8000/docs
# OpenAPI : http://127.0.0.1:8000/openapi.json
# 健康检查: http://127.0.0.1:8000/health
```

### 10.4 日常运维要点

- **重建数据是破坏性操作**：`init_db.py` 会 `DROP DATABASE` 后重建，仅适用于开发/演示环境。
- **部分重跑**：`--layers 4` 可只重跑某层，但要求前层数据仍在；重跑会追加而非覆盖，可能触发唯一键冲突，建议先清表。
- **契约测试是护栏**：任何路由增删都会使 `test_api_route_coverage.py` 失败，需同步更新期望集合。
- **CI 建议命令**：`uv run ruff check . && uv run pyright && uv run pytest`。

---

## 11. 测试与质量

### 11.1 测试体系

| 层次 | 文件 | 内容 |
| --- | --- | --- |
| 夹具与隔离 | `tests/conftest.py`（524 行） | `TestClient`（会话级）；`TransactionalConnection` 包装器让每个用例**自动回滚**；`SampleData` 从真实库中捞取有效用户/系列/班次/渠道/券作为夹具 |
| 契约测试 | `test_api_route_coverage.py` | 断言应用实际注册的 53 条路由与 `EXPECTED_ROUTES` **完全相等** |
| 用户与课程 | `test_users_and_courses.py` | 身份校验、用户信息、课程检索与详情 |
| 转化与交易 | `test_conversion.py` | 收藏、咨询、领券、购物车等前置链路 |
| 订单与支付 | `test_orders_and_payments.py`（389 行） | 试算、下单、支付创建、回调幂等、取消、退款校验 |
| 学习与互动 | `test_learning_and_interactions.py` | 我的班次、进度、课次、作业、考试、评价 |
| 工单 | `test_tickets.py` | 工单创建、归属校验、退款关联、满意度前置条件 |

### 11.2 质量保障机制

1. **数据库层兜底**：外键 + 唯一键 + 非空约束，使非法数据无法落库。
2. **生成后校验**：`validations.py` 2,688 行断言，覆盖跨表一致性、金额恒等、时间因果。
3. **契约测试**：路由集合强一致，防止「文档有、代码无」。
4. **静态检查**：ruff（含 import 排序）+ pyright（basic）。
5. **文档即契约**：`README.md` 4,300+ 行，逐表逐字段、逐接口逐字段说明，是本项目最完整的事实文档。

### 11.3 测试注意事项

- 测试**依赖已生成数据的真实库**（`SampleData` 会查库），空库直接跑会大面积失败。
- 事务回滚包装器拦截了 `commit`，因此测试中的写入不落库，但也意味着**无法验证跨连接的提交可见性**。

---

## 12. 验收标准对照

对照 `education-need.md` 第 8 章，本项目的支撑情况：

| # | 验收标准 | 本项目支撑 | 说明 |
| --- | --- | --- | --- |
| 1 | 完成课程咨询、订单查询、学习进度查询 | ◐ | 原子接口齐备；订单查询需先解决「按单号查」（G-01），班次需「按名称查」（G-02） |
| 2 | 多轮对话持续使用学员/订单/班次槽位 | ◐ | 所需业务数据可由接口获取；槽位存储需新建会话域表 |
| 3 | 完成退款、工单的完整多轮流程 | ◐ | 创建可完成；退款审批与工单结案缺失（G-07/G-08），流程止于 `pending` |
| 4 | 完成一次完整闭环演示 | ◐ | 「查」的闭环可演示；「处理 → 状态更新」部分依赖缺失端点 |
| 5 | 对话状态可持久化、支持恢复 | ○ | 需新建 `chat_session` / `chat_message` / `chat_task_instance` |

**结论**：本项目已达成「数据可用 + 查询可用 + 关键动作可创建」，可作为客服系统的稳定底座；但需求第 8 章的 5 条验收标准中，**仅第 1、3 条可在补齐 P0 接口后完全达标**，第 2、4、5 条取决于对话层建设进度。

---

## 13. 风险与待决事项

### 13.1 技术风险

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 无连接池 + 每查询建连 | 并发上升后连接耗尽、P95 延迟劣化 | 引入连接池；热点接口合并查询 |
| 枚举无数据库约束 | 非法值落库（已发生 Q-01），统计失真 | 应用层统一枚举常量模块；关键字段改 `ENUM` 或加 `CHECK` |
| 报名关系未由支付触发（Q-03） | 新订单无法进入学习中心，端到端演示断链 | 在回调事务内补建 `student_cohort_rel` |
| 身份仅靠请求头 | 任意伪造用户身份 | 内网部署；后续引入 JWT / 网关鉴权 |
| 测试依赖真实数据 | 空库/数据变更导致测试脆弱 | 提供最小种子数据脚本供 CI 使用 |

### 13.2 业务风险

| 风险 | 说明 |
| --- | --- |
| 工单只能创建不能关闭 | 满意度评价永远无法触发，售后闭环缺失 |
| 退款只能申请不能审批 | 客服「人工兜底」角色（需求 2.2）无落地路径 |
| 无 FAQ/知识库 | 需求 3.1 三类检索中的两类无数据支撑，退款政策类问答只能靠硬编码 |
| 一单一明细 | 若未来支持合并支付/多班次打包，`order_item` 与 `order` 的 1:1 假设需重构 |

### 13.3 待决事项

| 编号 | 事项 | 待定内容 |
| --- | --- | --- |
| D-01 | 订单号查询的接口形态 | 独立路径 `/orders/by-no/{order_no}` 还是列表接口加 `orderNo` 过滤参数 |
| D-02 | 会话域表是否入本仓库 | 放入 `edu-data`（贴近业务）还是独立服务库（解耦部署） |
| D-03 | FAQ/知识库检索实现 | 先关键词 + `LIKE`（快），还是直接上向量检索（准，需引入 embedding 服务） |
| D-04 | 客服侧鉴权模型 | 复用 `X-User-Id` + 角色表，还是独立管理端令牌 |
| D-05 | 枚举治理 | 是否将 30+ 个枚举集中到单一常量模块并从 DDL 注释自动生成文档 |

---

## 附录 A：完整路由清单（52 业务端点 + 1 健康检查）

> 前缀统一 `/api/v1`；「鉴权」列 `必需` = 必须带 `X-User-Id`，`可选` = 可匿名，带则增强返回。

| # | 方法 | 路径 | 说明 | 鉴权 | 分页 |
| --- | --- | --- | --- | --- | --- |
| — | GET | `/health` | 健康检查（无前缀） | 无 | — |
| 1 | GET | `/me` | 当前用户信息 | 必需 | — |
| 2 | GET | `/me/student-profile` | 学员档案（身份/目标/学历/年级） | 必需 | — |
| 3 | GET | `/me/learning-summary` | 学习汇总（在学/完课/关闭 + 最近 10 条记录） | 必需 | — |
| 4 | GET | `/series` | 课程系列列表（关键字/分类/目标/授课方式） | 可选 | 是 |
| 5 | GET | `/series/{series_id}` | 课程系列详情 | 可选 | — |
| 6 | GET | `/series/{series_id}/cohorts` | 系列下班次（排除满班） | 可选 | — |
| 7 | GET | `/cohorts/{cohort_id}` | 班次详情（含模块与课次） | 可选 | — |
| 8 | GET | `/me/favorites` | 我的收藏 | 必需 | 是 |
| 9 | POST | `/series/{series_id}/favorite` | 收藏课程系列 | 必需 | — |
| 10 | DELETE | `/series/{series_id}/favorite` | 取消收藏（软删） | 必需 | — |
| 11 | POST | `/cohorts/{cohort_id}/consultations` | 提交班次咨询（自动分配顾问） | 必需 | — |
| 12 | GET | `/me/consultations` | 我的咨询记录 | 必需 | 是 |
| 13 | GET | `/coupons/available` | 可领取优惠券（裸数组，LIMIT 50） | 必需 | 否 |
| 14 | POST | `/coupons/{coupon_id}/receive` | 领取优惠券（行锁防超发） | 必需 | — |
| 15 | GET | `/me/coupons` | 我的优惠券 | 必需 | 是 |
| 16 | GET | `/cart/items` | 购物车明细 | 必需 | — |
| 17 | POST | `/cart/items` | 加入购物车（幂等恢复） | 必需 | — |
| 18 | DELETE | `/cart/items/{item_id}` | 移除购物车项（逻辑删） | 必需 | — |
| 19 | POST | `/orders/quote` | 订单试算（含可用券列表） | 必需 | — |
| 20 | POST | `/orders` | 创建订单（含明细） | 必需 | — |
| 21 | GET | `/orders` | 我的订单列表（可按状态） | 必需 | 是 |
| 22 | GET | `/orders/{order_id}` | 订单详情（支付/退款摘要） | 必需 | — |
| 23 | POST | `/orders/{order_id}/cancel` | 取消未支付订单 | 必需 | — |
| 24 | POST | `/orders/{order_id}/payments` | 创建支付单 | 必需 | — |
| 25 | GET | `/orders/{order_id}/payments` | 订单支付记录 | 必需 | — |
| 26 | GET | `/payments/{payment_id}` | 支付记录详情 | 必需 | — |
| 27 | POST | `/payments/{payment_id}/close` | 关闭支付单 | 必需 | — |
| 28 | POST | `/payment-notifications/mock` | 模拟支付回调（签名校验） | 无 | — |
| 29 | POST | `/order-items/{order_item_id}/refund-requests` | 申请退款 | 必需 | — |
| 30 | GET | `/refund-requests` | 我的退款申请列表 | 必需 | 是 |
| 31 | GET | `/refund-requests/{refund_request_id}` | 退款申请详情 | 必需 | — |
| 32 | GET | `/me/cohorts` | 我的班次（学习中心） | 必需 | 是 |
| 33 | GET | `/me/cohorts/{cohort_id}` | 我的班次详情 | 必需 | — |
| 34 | GET | `/me/cohorts/{cohort_id}/sessions` | 我的课次（含考勤/作业/考试状态） | 必需 | — |
| 35 | GET | `/me/cohorts/{cohort_id}/progress` | 学习进度总览 | 必需 | — |
| 36 | GET | `/sessions/{session_id}` | 课次详情（含授课教师） | 必需 | — |
| 37 | GET | `/videos/{video_id}` | 视频详情（含播放地址） | 必需 | — |
| 38 | GET | `/videos/{video_id}/chapters` | 视频章节 | 必需 | — |
| 39 | GET | `/me/video-history` | 我的视频学习记录 | 必需 | 是 |
| 40 | GET | `/me/homeworks` | 我的作业（状态推导） | 必需 | 是 |
| 41 | GET | `/homeworks/{homework_id}` | 作业详情 | 必需 | — |
| 42 | GET | `/me/homework-submissions` | 我的作业提交记录 | 必需 | 是 |
| 43 | GET | `/me/exams` | 我的考试 | 必需 | 是 |
| 44 | GET | `/exams/{exam_id}` | 考试详情（总分/及格分/时长） | 必需 | — |
| 45 | GET | `/me/exam-submissions` | 我的考试作答记录 | 必需 | 是 |
| 46 | POST | `/cohorts/{cohort_id}/reviews` | 提交班次评价（四项评分） | 必需 | — |
| 47 | GET | `/cohorts/{cohort_id}/reviews` | 班次评价列表 | 可选 | 是 |
| 48 | GET | `/service-tickets` | 我的工单列表 | 必需 | 是 |
| 49 | POST | `/service-tickets` | 提交工单（退款类需关联退款单） | 必需 | — |
| 50 | GET | `/service-tickets/{ticket_id}` | 工单详情 | 必需 | — |
| 51 | GET | `/service-tickets/{ticket_id}/follow-records` | 工单跟进记录 | 必需 | — |
| 52 | POST | `/service-tickets/{ticket_id}/satisfaction-surveys` | 提交满意度（须已结案） | 必需 | — |

统计：GET 36 + 健康检查 1；POST 14；DELETE 2。

---

## 附录 B：66 张表速查

| 域 | 表 | 说明 |
| --- | --- | --- |
| 基础维度 | `dim_channel` | 招生渠道（获客/转介绍，两级） |
| | `dim_course_category` | 课程分类树（`parent_id` 自关联） |
| | `dim_question_type` | 题型（客观题/自动批改标记） |
| | `dim_learner_identity` | 学习者身份 |
| | `dim_grade` | 学段/年级树（`grade_type: stage/grade`） |
| | `dim_education_level` | 学历层次 |
| | `dim_learning_goal` | 学习目标 |
| 用户组织 | `sys_user` | 平台账号（mobile/email 唯一） |
| | `org_institution` | 机构 |
| | `org_campus` | 校区 |
| | `org_department` | 部门（树形） |
| | `org_staff_role` | 职员角色（teacher/academic/sales/operations/service/management） |
| | `staff_profile` | 职员档案（含教师简介） |
| | `org_institution_manager` | 机构负责人（一机构一人） |
| | `org_campus_manager` | 校区负责人 |
| | `org_department_manager` | 部门负责人 |
| | `org_classroom` | 教室（physical/live） |
| | `student_profile` | 学员档案（身份/目标/学历/年级/行业/岗位） |
| 课程供给 | `series` | 课程系列 |
| | `series_category_rel` | 系列-分类关系 |
| | `series_cohort` | 班次（售价/容量/班主任） |
| | `series_cohort_course` | 班次模块（stage_no 唯一） |
| | `series_cohort_session` | 课次（日期/时段/教学状态） |
| | `session_teacher_rel` | 课次-教师 |
| | `session_asset` | 课次资源（video/handout/exercise/reference/image） |
| | `session_video` | 视频（转码/审核状态） |
| | `session_video_chapter` | 视频章节 |
| | `session_homework` | 作业 |
| | `session_exam` | 考试（总分/及格分/时长/窗口） |
| 题库 | `question_bank` | 题库 |
| | `question` | 题目（选项 JSON / 答案 / 解析） |
| | `session_homework_question_rel` | 作业-题目（含分值） |
| | `session_exam_question_rel` | 考试-题目（含分值） |
| 营销转化 | `coupon` | 优惠券（cash/discount/trial/gift） |
| | `coupon_category_rel` | 券-分类适用范围 |
| | `coupon_series_rel` | 券-系列适用范围 |
| | `series_exposure_log` | 曝光日志（5 种场景） |
| | `series_visit_log` | 访问日志（停留时长/来源） |
| | `series_search_log` | 搜索日志（关键字/结果数/点击） |
| | `series_favorite` | 收藏（软删，可恢复） |
| | `shopping_cart_item` | 购物车（`removed_at` 逻辑删） |
| | `consultation_record` | 咨询记录（渠道/顾问/来源） |
| | `coupon_receive_record` | 领券记录（unused/used/expired） |
| 交易 | `order` | 订单（金额三元组/状态/时间） |
| | `order_item` | 订单明细（班次/服务期 90 天） |
| | `payment_record` | 支付流水（6 种渠道） |
| | `refund_request` | 退款申请（4 种类型） |
| 履约 | `student_cohort_rel` | 学员-班次报名关系（学习权限来源） |
| 学习过程 | `session_attendance` | 考勤（present/absent/leave/late） |
| | `session_video_play` | 播放会话（进度/设备/完成标记） |
| | `session_video_play_event` | 播放事件（play/pause/seek/…） |
| | `session_homework_submission` | 作业提交（含批改） |
| | `session_exam_submission` | 考试作答（含分数） |
| 互动 | `cohort_discussion_topic` | 讨论主题（置顶/关闭/浏览数） |
| | `cohort_discussion_post` | 讨论回复（支持嵌套） |
| | `cohort_review` | 班次评价（四项评分 + 标签） |
| 服务 | `service_ticket` | 服务工单（3 类型/4 优先级/3 状态） |
| | `service_ticket_follow_record` | 跟进记录（5 类型/5 结果） |
| | `service_ticket_satisfaction_survey` | 满意度（一单一评） |
| 经营衍生 | `teacher_compensation_bill` | 教师课酬账单 |
| | `teacher_compensation_item` | 课酬明细（课时费/奖金/扣款/调整） |
| | `channel_commission_bill` | 渠道返佣账单 |
| | `channel_commission_item` | 返佣明细（比例/基数/金额） |
| 风控审核 | `risk_alert_event` | 风险预警（5 类型/4 等级/4 来源） |
| | `risk_disposal_record` | 风险处置记录 |
| | `ugc_moderation_task` | 内容审核任务 |

---

## 附录 C：相关文档

| 文档 | 位置 | 说明 |
| --- | --- | --- |
| 需求说明 | `docs/education-need.md` | 智能客服系统需求（本项目的上层目标） |
| 项目说明书 | `docs/PROJECT_SPEC.md` | 本文档 |
| 业务与接口全量文档 | `README.md` | 逐表逐字段、逐接口逐字段（4,300+ 行），最完整的实现级参考 |
| 开发指引 | `CLAUDE.md` | 命令、架构、关键约定速查 |
| 表结构定义 | `sql/edu.sql` | 66 张表 DDL，含枚举注释与约束 |
| 数据校验规则 | `generate/layers/validations.py` | 数据质量的事实标准 |

---

_本文档基于当前仓库代码静态分析编写。若代码发生变更，第 6 章接口清单、第 4 章表清单与第 9 章差距分析需同步复核。_
