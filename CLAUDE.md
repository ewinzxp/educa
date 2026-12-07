# CLAUDE.md

本文件为 Claude Code（claude.ai/code）在此仓库中工作时提供指引。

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