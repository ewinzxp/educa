# edu-data 平台 API 文档

> **归档说明（2026-12-10）**：本文是初版 V3 RBAC 体系的 HTTP 契约，描述 54 权限点 / 8 角色 / 数据范围 / 68 端点及治理后台接口。该权限体系已整体删除，前端演示不再请求 HTTP 接口；本文**仅作历史归档，不作为现行接口或验收依据**。现行范围以 `docs/education-need.md` 与 `docs/design/scope-boundary.md` 为准。

> 在线教育业务平台的 HTTP 接口契约。格式对齐 Swagger / OpenAPI 3 的呈现方式：每个端点给出**鉴权要求、参数、请求体、响应字段、错误码、示例**，可直接作为前后端联调与契约测试的依据。

| 项 | 值 |
| --- | --- |
| 文档版本 | 1.0.0 |
| 对应产品版本 | PROJECT_PRD_V3 |
| 对外协议 | HTTP/1.1 · JSON（`application/json; charset=utf-8`） |
| 路由总数 | **68**（67 个业务端点 + 1 个健康检查） |
| HTTP 方法分布 | GET 44 · POST 17 · DELETE 3 · PUT 2 · PATCH 1 · 健康检查 1 |
| 鉴权分布 | 匿名 5 · 回调签名 1 · 仅身份 1 · 权限点 60 |
| 后端技术栈 | Python 3.12 · FastAPI · SQLAlchemy 2.0 · Pydantic v2 |
| 数据库 | MVP：SQLite 3；上线：MySQL 8 |
| 文档落位 | `docs/api/edu-data-api.md` |

## 目录

- [1. 范围与阅读方式](#1-范围与阅读方式)
- [2. 快速开始](#2-快速开始)
- [3. 通用约定](#3-通用约定)
- [4. 鉴权与数据权限](#4-鉴权与数据权限)
- [5. 错误码总表](#5-错误码总表)
- [6. 端点索引](#6-端点索引)
- [7. 端点详情](#7-端点详情)
  - [7.1 账号自助 `users`](#71-账号自助-users)
  - [7.2 课程供给 `courses`](#72-课程供给-courses)
  - [7.3 营销转化 `favorites` / `consultations` / `coupons` / `cart`](#73-营销转化)
  - [7.4 交易履约 `orders`](#74-交易履约-orders)
  - [7.5 交易履约 `payments`](#75-交易履约-payments)
  - [7.6 学习中心 `enrollments`](#76-学习中心-enrollments)
  - [7.7 学习过程 `study`](#77-学习过程-study)
  - [7.8 互动与服务 `interactions` / `tickets`](#78-互动与服务)
  - [7.9 权限治理 `admin` / `auth`](#79-权限治理)
  - [7.10 健康检查](#710-健康检查)
- [8. 数据模型（复用对象）](#8-数据模型复用对象)
- [9. 枚举与状态机](#9-枚举与状态机)
- [10. 已知问题与实现偏离](#10-已知问题与实现偏离)
- [11. 契约一致性校验](#11-契约一致性校验)
- [12. 变更记录](#12-变更记录)

---

## 1. 范围与阅读方式

### 1.1 覆盖范围

本文档覆盖 PRD 附录 A 定义的**全部 68 条路由**，不漏不增。每条端点标注实现状态：

| 标记 | 含义 | 说明 |
| --- | --- | --- |
| ✅ `src` | **新栈已就绪** | 位于 `src/`，FastAPI + SQLAlchemy，**已接入 RBAC 全局守卫**（权限点、数据范围、审计） |
| ◐ `app` | **旧栈在跑、待迁移** | 位于 `app/`，PyMySQL 直查，**尚未接入 RBAC 守卫**，当前靠 `X-User-Id` 自证身份 |

> **两套服务当前并存，不能假设它们在同一个进程里。**
> - 新栈（`src/`）只注册了 16 条路由：15 个 RBAC 管理端点 + `/health`，默认端口 **8001**。
> - 旧栈（`app/`）注册了 52 条业务端点，默认端口 **8000**。
> - 因此同一份 `X-User-Id` 在旧栈上**不会**经过权限点校验——这是迁移期的已知缺口，见 [10. 已知问题](#10-已知问题与实现偏离)。

### 1.2 每个端点条目的字段含义

| 小节 | 内容 |
| --- | --- |
| 标题 `METHOD /path` | 完整路径含 `/api/v1` 前缀（`/health` 除外） |
| 元信息表 | 所需权限点、鉴权方式、实现位置 |
| 请求头 / 查询参数 / 路径参数 | 名称、类型、必填、默认值、说明 |
| 请求体 | 字段表 + 示例（仅 POST/PUT/PATCH） |
| 响应字段 | 字段、类型、说明；分页端点给出 `list/pageNo/pageSize/total` 外壳 |
| 示例 | **真实响应**（已实现端点）或按实现推导的响应（旧栈端点） |
| 错误 | 该端点会返回的 HTTP 状态码与业务错误码 |

### 1.3 类型记法

| 记法 | 含义 |
| --- | --- |
| `int` / `string` / `bool` / `number` | JSON 原始类型 |
| `T \| null` | 可为 `null` |
| `T[]` | 数组 |
| `YYYY-MM-DD HH:mm:ss` | 字符串形式的时间，非 ISO 8601 |
| 「必填 = 是」 | 缺失或为 `null` 时返回 422 或 400 |

---

## 2. 快速开始

### 2.1 基础地址

```text
新栈（RBAC 管理）  http://127.0.0.1:8001
旧栈（存量业务）    http://127.0.0.1:8000
业务前缀            /api/v1
健康检查            /health        （无 /api/v1 前缀）
```

端口由环境变量 `APP_PORT` 覆盖，两套服务共用同名变量。

### 2.2 最小调用（curl）

```bash
# 1) 健康检查
curl http://127.0.0.1:8001/health

# 2) 查自己的权限点与数据范围（不绑权限点，零角色也返回 200）
curl -H "X-User-Id: 70001" \
     http://127.0.0.1:8001/api/v1/me/permissions

# 3) 查角色列表（需 P050 system:role:read）
curl -H "X-User-Id: 70001" \
     "http://127.0.0.1:8001/api/v1/roles?pageNo=1&pageSize=20"

# 4) 创建角色（需 P053 system:role:write）
curl -X POST http://127.0.0.1:8001/api/v1/roles \
     -H "X-User-Id: 70001" \
     -H "Content-Type: application/json" \
     -d '{"roleCode":"auditor","roleName":"审计员","scopeType":"institution"}'
```

### 2.3 一次典型响应

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "roleId": 9,
    "roleCode": "auditor",
    "roleName": "审计员",
    "scopeType": "institution",
    "maxScopeType": "institution"
  }
}
```

响应头会回写 `X-Request-Id`，与访问日志、鉴权审计中的 `requestId` 同值，可用于追踪。

---

## 3. 通用约定

### 3.1 统一响应包

**所有端点**（含错误）都返回同一外壳：

```json
{ "code": 0, "message": "ok", "data": {} }
```

| 字段 | 成功 | 失败 |
| --- | --- | --- |
| `code` | 数字 `0` | **字符串**错误码，如 `"FORBIDDEN_PERMISSION"` |
| `message` | `"ok"` | 人类可读的说明（中文） |
| `data` | 业务数据 | `null` |

> **类型不一致（Q-04，本期不修）**：`code` 在成功时是 `int`、失败时是 `str`。
> 消费方必须先判断 HTTP 状态码，或对 `code` 做类型兼容，**不要**用 `code === "0"` 之类的严格比较。

### 3.2 HTTP 状态码使用

| 状态码 | 本系统的含义 |
| --- | --- |
| `200` | 成功。**包括**「查询结果为空」「零角色用户查自己的权限」 |
| `400` | 请求可解析但取值非法：枚举越界、表达式不合法、参数语义冲突 |
| `401` | 身份缺失或格式错误（`X-User-Id` 缺失/非数字），回调签名不匹配 |
| `403` | 身份有效但**功能权限不足**，或机构上下文不在任职范围 |
| `404` | 资源不存在，**或资源存在但不在调用者数据范围内**（不泄露存在性） |
| `409` | 状态冲突：重复创建、状态机不允许该动作、最后一个超管保护 |
| `422` | 请求体未通过 Pydantic 校验（字段缺失、类型错误、正则不匹配） |
| `500` | 未预期异常。响应体不含 SQL 文本与堆栈 |

### 3.3 分页

**请求**（所有列表端点）：

| 参数 | 类型 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| `pageNo` | int | 否 | `1` | 页码，从 1 起 |
| `pageSize` | int | 否 | `20` | 每页条数，服务端夹逼到 `[1, 100]` |

**响应**：

```json
{ "list": [], "pageNo": 1, "pageSize": 20, "total": 0 }
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `list` | array | 当前页数据 |
| `pageNo` | int | **请求原值**，非夹逼后的值（Q-05） |
| `pageSize` | int | **请求原值**，非夹逼后的值（Q-05） |
| `total` | int | 满足条件的**总数**，与 `list` 共用同一套过滤条件 |

> **Q-05 的含义**：传 `pageSize=1000` 时实际只返回 100 条，但响应里 `pageSize` 仍回显 `1000`。
> 消费方**不要**用 `pageNo × pageSize` 反推偏移量或总页数。
>
> **例外**：`GET /coupons/available` 名为列表、实为裸数组且硬编码 `LIMIT 50`（Q-02），见该端点说明。

### 3.4 数据格式

| 类型 | 格式 | 示例 |
| --- | --- | --- |
| 金额 | `number`（两位小数的数值，非字符串） | `3999.0` |
| 日期时间 | `YYYY-MM-DD HH:mm:ss`（**非** ISO 8601，无 `T`、无时区后缀） | `2026-01-01 10:00:00` |
| 日期 | `YYYY-MM-DD` | `2026-01-01` |
| 时间 | `HH:mm:ss` | `19:00:00` |
| 枚举 | `snake_case` 字符串 | `online_live` |
| 主键 | 数字 | `70001` |
| 业务单号 | 前缀 + 18 位时间戳 | `ORD20260101103000123456` |
| 布尔 | JSON `true` / `false`（**不是** `0` / `1`） | `true` |

> 时间统一按 `Asia/Shanghai` 解释。库内以 `TEXT` 存储，因此**不要**依赖时区换算——原样透传即可。

### 3.5 请求头

| 头 | 必填 | 适用 | 说明 |
| --- | --- | --- | --- |
| `X-User-Id` | 视端点 | 除匿名端点与支付回调外全部 | 当前用户 ID，字符串数字，值为 `sys_user.id` |
| `X-Institution-Id` | 否 | 多机构任职用户 | 指定本次请求的机构上下文；缺失时取**最窄**范围 |
| `X-Demo-Payment-Signature` | 是 | 仅 `POST /payment-notifications/mock` | 演示用回调签名，默认 `mock-payment-signature`，可用环境变量 `DEMO_PAYMENT_SIGNATURE` 覆盖 |
| `Content-Type` | POST/PUT/PATCH 必填 | 写操作 | `application/json` |

### 3.6 响应头

| 头 | 说明 |
| --- | --- |
| `X-Request-Id` | 请求追踪 ID。客户端可自带，服务端原样回写；未带则自动生成 32 位十六进制串 |

---

## 4. 鉴权与数据权限

### 4.1 判定顺序

服务端按固定顺序判定，任一环节失败即终止：

```text
1. 路由豁免？         → /health、/docs、/redoc、/openapi.json 直接放行
2. 查绑定表           → 该 (方法, 路由模板) 声明了什么权限要求
3. 匿名绑定？         → 放行，不解析身份
4. 回调签名绑定？     → 只校验签名，不解析身份
5. 仅身份绑定？       → 解析身份（不存在/停用 → 404），不校验权限点
6. 权限点绑定？       → 解析身份 → 角色 → 权限点 → 数据范围，逐层校验
```

拒绝时**必然**写一条鉴权审计（`sys_auth_audit_log`），记录用户、端点、所需权限点、拒绝类型、时间、机构上下文。

> **当前生效范围（不要误读）**：上述 6 步是 `src/` 中守卫的实际实现，但目前**只保护 16 条路由**。
> 绑定表里暂时没有任何 `anonymous` 或 `signature` 绑定——那 5 条匿名端点与 1 条回调端点都还在旧栈，
> 由各自的依赖函数处理。守卫的豁免路径只有 `/health`、`/docs`、`/redoc`、`/openapi.json`。
> 迁移期真实分布见 [10.3](#103-迁移期缺口旧栈未接入-rbac)。

### 4.2 越权语义（三档，语义不可混用）

| 场景 | HTTP | 错误码 | 是否泄露资源存在性 |
| --- | --- | --- | --- |
| 缺 `X-User-Id` | 401 | `MISSING_USER_ID` | 不适用 |
| `X-User-Id` 非数字 | 401 | `INVALID_USER_ID` | 不适用 |
| 用户不存在或已停用 | 404 | `USER_NOT_FOUND_OR_DISABLED` | 否 |
| 用户无任何生效角色 | 403 | `NO_ROLE_ASSIGNED` | 不适用 |
| 有角色但缺权限点 | 403 | `FORBIDDEN_PERMISSION` | 不适用 |
| 有权限点但资源在数据范围外 | **404** | 该资源自身的「不存在」码 | **不泄露**（D-05） |
| `X-Institution-Id` 非数字 | 400 | `INVALID_INSTITUTION_CONTEXT` | 不适用 |
| `X-Institution-Id` 不在任职范围 | 403 | `INVALID_INSTITUTION_CONTEXT` | 不适用 |
| `X-Institution-Id` 指向不存在/停用机构 | 403 | `INVALID_INSTITUTION_CONTEXT` | 不适用 |

> **为什么「范围外」返回 404 而不是 403**：403 等于告诉攻击者「这个 ID 确实存在，只是不给你看」。
> 统一用 404，使「不存在」与「无权访问」在响应上不可区分。

### 4.3 数据范围四档

每个角色声明一个数据范围（`scope_type`），用户的生效范围取**各角色上限的交集**，再与实际授予的 `scope_id` 求交：

| 档位 | 代号 | 可访问范围 | 典型角色 |
| --- | --- | --- | --- |
| 本人 | `self` | 仅 `user_id = 当前用户` 的数据 | 学员 |
| 校区 | `campus` | 本校区及其下属数据 | 校区客服、销售 |
| 机构 | `institution` | 本机构全部数据 | 机构管理者 |
| 全平台 | `all` | 不限 | 平台超管 |

多机构任职用户未指定 `X-Institution-Id` 时，按 **FR-IAM-18 取最窄**：只在较窄的那个机构上下文里生效，避免「切机构即放大权限」。

### 4.4 管理端点额外的五条安全规则

| 规则 | 触发 | 响应 |
| --- | --- | --- |
| 不可自我授权 | 给自己授角色，或撤销自己的角色 | 403 `SELF_GRANT_FORBIDDEN` |
| 不可改自己所持角色的权限集 | `PUT /roles/{id}/permissions` 目标角色是自己持有的 | 403 `SELF_GRANT_FORBIDDEN` |
| 超管集合由内置矩阵保证 | 改写 `platform_admin` 的权限集，或停用该角色 | 403 `PLATFORM_ADMIN_REQUIRED` |
| 授予范围须可管理 | `scope_id` 不在调用者可管理范围 | 400 `ROLE_SCOPE_INVALID` |
| 最后一个超管保护 | 撤销/停用后启用态超管数将变为 0 | 409 `LAST_ADMIN_PROTECTED` |

---

## 5. 错误码总表

`code` 字段的全部取值。标 **新增** 的是 V3 引入 RBAC 后出现的码。

### 5.1 通用与身份

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | 请求可解析但语义非法（如停用自己的账号、审计查询时间格式错） |
| 400 | `INVALID_INSTITUTION_CONTEXT` | `X-Institution-Id` 非数字 |
| 401 | `MISSING_USER_ID` | 缺 `X-User-Id` |
| 401 | `INVALID_USER_ID` | `X-User-Id` 非数字 |
| 401 | `INVALID_PAYMENT_SIGNATURE` | 回调签名不匹配 |
| 404 | `USER_NOT_FOUND_OR_DISABLED` | 用户不存在或已停用 |
| 422 | `VALIDATION_ERROR` | 请求体未通过校验 |
| 500 | `INTERNAL_ERROR` | 未预期异常（不回 SQL 文本、不回堆栈） |

### 5.2 授权（V3 新增）

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 403 | `FORBIDDEN_PERMISSION` | 缺少所需权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |
| 403 | `INVALID_INSTITUTION_CONTEXT` | 机构不在任职范围，或机构不存在/已停用 |
| 403 | `SELF_GRANT_FORBIDDEN` | 自我授权、改自己所持角色的权限集 |
| 403 | `PLATFORM_ADMIN_REQUIRED` | 非超管执行超管专属操作 |
| 400 | `ROLE_SCOPE_INVALID` | 授予的组织节点不在可管理范围 |
| 409 | `LAST_ADMIN_PROTECTED` | 移除/停用最后一个启用态超管 |
| 409 | `ROLE_IN_USE` | 删除仍有授予记录的角色；或授予已停用角色 |
| 404 | `DATA_SCOPE_DENIED` | 资源存在但不在数据范围内（**实现上复用资源自身错误码**，此码保留给显式场景） |

### 5.3 权限治理管理动作

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `ROLE_NOT_FOUND` | 角色不存在 |
| 409 | `ROLE_CODE_EXISTS` | 角色编码重复 |
| 400 | `PERMISSION_NOT_FOUND` | 提交了不存在的权限码 |
| 404 | `USER_NOT_FOUND` | 用户不存在或不在可见范围 |
| 400 | `USER_CONTACT_REQUIRED` | 手机号与邮箱都未提供 |
| 409 | `USER_CONTACT_EXISTS` | 手机号或邮箱已被占用 |
| 404 | `GRANT_NOT_FOUND` | 授予记录不存在或已撤销 |
| 409 | `GRANT_ALREADY_EXISTS` | 同一用户已持有同范围角色 |
| 404 | `NOT_FOUND` | 组织节点不存在或不在可管理范围 |

### 5.4 业务（存量端点）

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `INVALID_*` | 枚举或取值非法，见下方细分 |
| 404 | `SERIES_NOT_FOUND` / `COHORT_NOT_FOUND` | 课程系列 / 班次不存在或未上架 |
| 404 | `COHORT_REL_NOT_FOUND` | 无有效报名关系（学习类接口的统一拒绝原因） |
| 404 | `STUDENT_PROFILE_NOT_FOUND` | 无学员档案 |
| 404 | `SESSION_NOT_FOUND` / `VIDEO_NOT_FOUND` | 课次 / 视频不存在或无权访问 |
| 404 | `HOMEWORK_NOT_FOUND` / `EXAM_NOT_FOUND` | 作业 / 考试不存在 |
| 404 | `TICKET_NOT_FOUND` / `REFUND_REQUEST_NOT_FOUND` | 工单 / 退款申请不存在 |
| 404 | `COUPON_NOT_FOUND` / `CHANNEL_NOT_FOUND` | 优惠券 / 渠道不存在 |
| 404 | `ORDER_NOT_FOUND` / `ORDER_ITEM_NOT_FOUND` / `PAYMENT_NOT_FOUND` | 订单 / 明细 / 支付单不存在或不属于本人 |
| 409 | `ORDER_NOT_CANCELABLE` | 非 `pending` 订单执行取消 |
| 409 | `ORDER_NOT_CREATABLE_FOR_PAYMENT` | 非 `pending` 订单创建支付 |
| 409 | `COUPON_UNAVAILABLE` / `COUPON_NOT_APPLICABLE` / `COUPON_THRESHOLD_NOT_MET` | 券不可用 / 不适用该班次 / 未达门槛 |
| 409 | `COUPON_OUT_OF_STOCK` / `COUPON_RECEIVE_LIMIT_EXCEEDED` / `COUPON_EXPIRED` | 领券失败 |
| 409 | `REFUND_AMOUNT_EXCEEDED` / `REFUND_IN_PROGRESS` / `ORDER_ITEM_NOT_REFUNDABLE` | 退款校验失败 |
| 409 | `REVIEW_EXISTS` / `SURVEY_EXISTS` | 重复评价 / 重复满意度 |
| 409 | `TICKET_NOT_CLOSED` | 未结案工单提交满意度 |
| 409 | `NO_CONSULTANT` | 该机构下没有可分配的顾问 |
| 409 | `PAYMENT_AMOUNT_MISMATCH` / `PAYMENT_CHANNEL_MISMATCH` / `PAYMENT_ORDER_MISMATCH` | 回调三方一致性校验失败 |

`INVALID_*` 细分：

| 错误码 | 场景 |
| --- | --- |
| `INVALID_CART_SOURCE` | 加购来源不在 `series_detail` / `search_result` / `recommendation` / `activity_page` |
| `INVALID_FAVORITE_SOURCE` | 收藏来源同上四值 |
| `INVALID_CONSULT_CHANNEL` | 咨询渠道不在 `phone` / `online_chat` / `wechat` / `offline_visit` |
| `INVALID_PAYMENT_CHANNEL` | 支付渠道不在 `wechat_pay` / `alipay` / `bank_card` |
| `INVALID_TRADE_STATUS` | 回调交易状态不在 `paid` / `failed` / `closed` |
| `INVALID_REFUND_TYPE` | 退款类型不在 `personal_reason` / `course_unsatisfied` / `schedule_conflict` / `duplicate_purchase` |
| `INVALID_REFUND_AMOUNT` | 退款金额非正数或格式非法 |
| `INVALID_SCORE` | 评分不在 1~5 |
| `INVALID_TICKET_TYPE` | 工单类型不在 `after_sales` / `complaint` / `refund` |
| `INVALID_PRIORITY_LEVEL` | 优先级不在 `low` / `medium` / `high` / `urgent` |
| `INVALID_TICKET_SOURCE` | 工单来源不在 `user_app` / `customer_service` |
| `INVALID_TITLE` / `INVALID_CONTENT` | 标题 / 内容为空或超长 |
| `INVALID_CLOSE_REASON` | 关闭支付的 `closeReason` 为空 |
| `INVALID_ANONYMOUS_FLAG` | 匿名标记不在 `0` / `1` |
| `INVALID_REFUND_LINK` | 退款类工单缺少 `refundRequestId` |
| `REFUND_MISMATCH` | 工单关联的退款与明细不一致（BR-04） |
| `STUDENT_MISMATCH` | 传入的 `studentId` 不属于当前用户 |
| `MISSING_REFUND_REQUEST` | 应关联退款申请但未提供 |
| `ORDER_SOURCE_CHANNEL_MISMATCH` | 订单来源渠道非法 |
| `CHANNEL_NOT_FOUND` | 渠道 ID 不存在 |

> **两处历史不一致，消费方需兼容**：
> 1. `MISSING_USER_ID` 在 `GET /cohorts/{cohort_id}/reviews` 上以 **400** 返回，其余端点为 401。
> 2. `PAYMENT_NOT_FOUND` 在回调处理中以 **409** 返回，在支付查询中以 **404** 返回。

### 5.5 错误响应示例

```json
{ "code": "MISSING_USER_ID", "message": "缺少请求头 X-User-Id", "data": null }
```

```json
{ "code": "FORBIDDEN_PERMISSION", "message": "缺少所需权限点 system:role:read", "data": null }
```

```json
{ "code": "NO_ROLE_ASSIGNED", "message": "当前用户没有任何生效角色", "data": null }
```

```json
{ "code": "ROLE_NOT_FOUND", "message": "角色 999999 不存在", "data": null }
```

```json
{ "code": "ROLE_CODE_EXISTS", "message": "角色编码 student 已存在", "data": null }
```

---

## 6. 端点索引

前缀统一 `/api/v1`。**鉴权**列：`匿名` = 可无身份；`签名` = 只校验回调签名；`仅身份` = 需身份但不需要权限点；`必需` = 身份 + 权限点 + 数据范围。

| # | 方法 | 路径 | 摘要 | 权限点 | 鉴权 | 实现 |
| --- | --- | --- | --- | --- | --- | --- |
| — | GET | `/health` | 健康检查（无前缀） | — | 无 | ✅ src |
| 1 | GET | `/me` | 当前用户信息 | P004 | 必需 | ◐ app |
| 2 | GET | `/me/student-profile` | 学员档案 | P005 | 必需 | ◐ app |
| 3 | GET | `/me/learning-summary` | 学习汇总 | P006 | 必需 | ◐ app |
| 4 | GET | `/series` | 课程系列列表（含搜索埋点） | P001 | 匿名 | ◐ app |
| 5 | GET | `/series/{series_id}` | 系列详情 | P001 | 匿名 | ◐ app |
| 6 | GET | `/series/{series_id}/cohorts` | 系列下班次（排除满班） | P002 | 匿名 | ◐ app |
| 7 | GET | `/cohorts/{cohort_id}` | 班次详情（含模块与课次） | P002 | 匿名 | ◐ app |
| 8 | GET | `/me/favorites` | 我的收藏 | P007 | 必需 | ◐ app |
| 9 | POST | `/series/{series_id}/favorite` | 收藏系列 | P008 | 必需 | ◐ app |
| 10 | DELETE | `/series/{series_id}/favorite` | 取消收藏（软删） | P008 | 必需 | ◐ app |
| 11 | POST | `/cohorts/{cohort_id}/consultations` | 提交咨询（自动分配顾问） | P009 | 必需 | ◐ app |
| 12 | GET | `/me/consultations` | 我的咨询 | P010 | 必需 | ◐ app |
| 13 | GET | `/coupons/available` | 可领券（裸数组，LIMIT 50） | P011 | 必需 | ◐ app |
| 14 | POST | `/coupons/{coupon_id}/receive` | 领券（行锁防超发） | P012 | 必需 | ◐ app |
| 15 | GET | `/me/coupons` | 我的优惠券 | P013 | 必需 | ◐ app |
| 16 | GET | `/cart/items` | 购物车明细 | P014 | 必需 | ◐ app |
| 17 | POST | `/cart/items` | 加入购物车（幂等恢复） | P015 | 必需 | ◐ app |
| 18 | DELETE | `/cart/items/{item_id}` | 移除购物车项（逻辑删） | P015 | 必需 | ◐ app |
| 19 | POST | `/orders/quote` | 订单试算（含可用券） | P016 | 必需 | ◐ app |
| 20 | POST | `/orders` | 创建订单 | P017 | 必需 | ◐ app |
| 21 | GET | `/orders` | 我的订单列表 | P018 | 必需 | ◐ app |
| 22 | GET | `/orders/{order_id}` | 订单详情（支付/退款摘要） | P018 | 必需 | ◐ app |
| 23 | POST | `/orders/{order_id}/cancel` | 取消未支付订单 | P019 | 必需 | ◐ app |
| 24 | POST | `/orders/{order_id}/payments` | 创建支付单 | P020 | 必需 | ◐ app |
| 25 | GET | `/orders/{order_id}/payments` | 订单支付记录 | P021 | 必需 | ◐ app |
| 26 | GET | `/payments/{payment_id}` | 支付详情 | P021 | 必需 | ◐ app |
| 27 | POST | `/payments/{payment_id}/close` | 关闭支付单 | P022 | 必需 | ◐ app |
| 28 | POST | `/payment-notifications/mock` | 模拟支付回调 | — | 签名 | ◐ app |
| 29 | POST | `/order-items/{order_item_id}/refund-requests` | 申请退款 | P023 | 必需 | ◐ app |
| 30 | GET | `/refund-requests` | 我的退款列表 | P024 | 必需 | ◐ app |
| 31 | GET | `/refund-requests/{refund_request_id}` | 退款详情 | P024 | 必需 | ◐ app |
| 32 | GET | `/me/cohorts` | 我的班次（学习中心） | P025 | 必需 | ◐ app |
| 33 | GET | `/me/cohorts/{cohort_id}` | 我的班次详情 | P025 | 必需 | ◐ app |
| 34 | GET | `/me/cohorts/{cohort_id}/sessions` | 我的课次（含考勤/作业/考试状态） | P026 | 必需 | ◐ app |
| 35 | GET | `/me/cohorts/{cohort_id}/progress` | 学习进度总览 | P027 | 必需 | ◐ app |
| 36 | GET | `/sessions/{session_id}` | 课次详情（含教师） | P026 | 必需 | ◐ app |
| 37 | GET | `/videos/{video_id}` | 视频详情 | P028 | 必需 | ◐ app |
| 38 | GET | `/videos/{video_id}/chapters` | 视频章节 | P028 | 必需 | ◐ app |
| 39 | GET | `/me/video-history` | 我的视频记录 | P029 | 必需 | ◐ app |
| 40 | GET | `/me/homeworks` | 我的作业（状态推导） | P030 | 必需 | ◐ app |
| 41 | GET | `/homeworks/{homework_id}` | 作业详情 | P030 | 必需 | ◐ app |
| 42 | GET | `/me/homework-submissions` | 我的作业提交 | P030 | 必需 | ◐ app |
| 43 | GET | `/me/exams` | 我的考试 | P031 | 必需 | ◐ app |
| 44 | GET | `/exams/{exam_id}` | 考试详情 | P031 | 必需 | ◐ app |
| 45 | GET | `/me/exam-submissions` | 我的考试作答 | P031 | 必需 | ◐ app |
| 46 | POST | `/cohorts/{cohort_id}/reviews` | 提交班次评价 | P032 | 必需 | ◐ app |
| 47 | GET | `/cohorts/{cohort_id}/reviews` | 评价列表 | P003 | 匿名 | ◐ app |
| 48 | GET | `/service-tickets` | 我的工单列表 | P034 | 必需 | ◐ app |
| 49 | POST | `/service-tickets` | 提交工单 | P033 | 必需 | ◐ app |
| 50 | GET | `/service-tickets/{ticket_id}` | 工单详情 | P034 | 必需 | ◐ app |
| 51 | GET | `/service-tickets/{ticket_id}/follow-records` | 跟进记录 | P034 | 必需 | ◐ app |
| 52 | POST | `/service-tickets/{ticket_id}/satisfaction-surveys` | 提交满意度（须已结案） | P035 | 必需 | ◐ app |
| 53 | POST | `/roles` | 创建角色 | P053 | 必需 | ✅ src |
| 54 | PUT | `/roles/{role_id}` | 修改角色名称/范围/启停 | P053 | 必需 | ✅ src |
| 55 | GET | `/roles` | 角色列表 | P050 | 必需 | ✅ src |
| 56 | GET | `/roles/{role_id}` | 角色详情（含权限点） | P050 | 必需 | ✅ src |
| 57 | PUT | `/roles/{role_id}/permissions` | 全量覆盖角色权限 | P051 | 必需 | ✅ src |
| 58 | POST | `/users` | 创建用户（默认 student） | P046 | 必需 | ✅ src |
| 59 | GET | `/users` | 用户列表 | P047 | 必需 | ✅ src |
| 60 | GET | `/users/{user_id}` | 用户详情（含角色） | P047 | 必需 | ✅ src |
| 61 | PATCH | `/users/{user_id}/status` | 启用/停用 | P048 | 必需 | ✅ src |
| 62 | GET | `/users/{user_id}/roles` | 用户角色（含已撤销） | P049 | 必需 | ✅ src |
| 63 | POST | `/users/{user_id}/roles` | 授予角色 | P049 | 必需 | ✅ src |
| 64 | DELETE | `/users/{user_id}/roles/{grant_id}` | 撤销角色 | P049 | 必需 | ✅ src |
| 65 | GET | `/permissions` | 权限点清单（按域分组） | P052 | 必需 | ✅ src |
| 66 | GET | `/me/permissions` | 我的权限与数据范围 | — | 仅身份 | ✅ src |
| 67 | GET | `/auth-audit-logs` | 鉴权审计 | P054 | 必需 | ✅ src |

**匿名白名单（仅此 5 条）**：`GET /series`、`GET /series/{id}`、`GET /series/{id}/cohorts`、`GET /cohorts/{id}`、`GET /cohorts/{id}/reviews`。
白名单之外的端点缺 `X-User-Id` 一律 401。

---

## 7. 端点详情

### 7.1 账号自助 `users`

#### `GET /api/v1/me`

查询当前登录用户的基础信息。只返回本人，不含可枚举字段。

| 项 | 值 |
| --- | --- |
| 权限点 | P004 `user:profile:read_self` |
| 鉴权 | 必需（`self` 档，服务端强制 `user_id = 当前用户`） |
| 实现 | ◐ `app/routers/users.py` |

**请求头**

| 名称 | 必填 | 说明 |
| --- | --- | --- |
| `X-User-Id` | 是 | 当前用户 ID |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `userId` | int | 用户 ID |
| `nickname` | string | 昵称 |
| `realName` | string \| null | 真实姓名 |
| `mobile` | string \| null | 手机号 |
| `email` | string \| null | 邮箱 |
| `gender` | string \| null | `male` / `female` / `unknown` |
| `avatarUrl` | string \| null | 头像地址 |
| `birthday` | `YYYY-MM-DD` \| null | 生日 |

**示例**

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "userId": 70004,
    "nickname": "客服小周",
    "realName": "周晓",
    "mobile": "13800000004",
    "email": "zhou@demo.local",
    "gender": "female",
    "avatarUrl": null,
    "birthday": "1994-03-12"
  }
}
```

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` | 缺 `X-User-Id` |
| 401 | `INVALID_USER_ID` | 非数字 |
| 404 | `USER_NOT_FOUND_OR_DISABLED` | 用户不存在或已停用 |

---

#### `GET /api/v1/me/student-profile`

查询当前用户的**生效**学员档案。一个账号可有多个档案，只返回 `yn=1` 的那条。

| 项 | 值 |
| --- | --- |
| 权限点 | P005 `user:student_profile:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/users.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `studentId` | int | 学员档案 ID（下单、工单的必需入参） |
| `learnerIdentity` | object | `{ code, name }` 学习者身份 |
| `learningGoal` | object | `{ code, name }` 学习目标 |
| `educationLevel` | object \| null | `{ code, name }` 学历 |
| `grade` | object \| null | `{ code, name }` 年级 |
| `schoolName` | string \| null | 学校名称 |
| `profileNote` | string \| null | 档案备注 |

**示例**

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "studentId": 301,
    "learnerIdentity": { "code": "working_adult", "name": "职场人士" },
    "learningGoal": { "code": "skill_upgrade", "name": "技能提升" },
    "educationLevel": { "code": "bachelor", "name": "本科" },
    "grade": null,
    "schoolName": null,
    "profileNote": "在职备考"
  }
}
```

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `STUDENT_PROFILE_NOT_FOUND` | 当前用户没有生效的学员档案 |

---

#### `GET /api/v1/me/learning-summary`

查询学习汇总：三类班次计数 + 最近 10 条学习行为。

| 项 | 值 |
| --- | --- |
| 权限点 | P006 `user:learning_summary:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/users.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `activeCohortCount` | int | 在学班次数（`enroll_status='active'`） |
| `completedCohortCount` | int | 已完课班次数（`completed`） |
| `cancelledOrRefundedCohortCount` | int | 已取消或已退款班次数（`cancelled` / `refunded`） |
| `recentLearningRecords` | array | 最近 10 条学习记录，按时间倒序 |

`recentLearningRecords[]` 元素：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `type` | string | `video` / `homework` / `exam` |
| `title` | string | 视频标题 / 作业名 / 考试名 |
| `occurredAt` | `YYYY-MM-DD HH:mm:ss` | 发生时间 |

**示例**

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "activeCohortCount": 2,
    "completedCohortCount": 1,
    "cancelledOrRefundedCohortCount": 0,
    "recentLearningRecords": [
      { "type": "video", "title": "第一讲 函数与极限", "occurredAt": "2026-11-28 21:14:03" },
      { "type": "homework", "title": "第一章课后作业", "occurredAt": "2026-11-27 19:02:51" }
    ]
  }
}
```

> **口径提醒（FR-USR-03）**：计数与 `recentLearningRecords` 是两套统计，前者按 `student_cohort_rel` 全量计数，后者按 `LIMIT 10` 取样。
> 计数**不是**「只统计已完课」——三个字段并列给出，消费方自行求和。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `STUDENT_PROFILE_NOT_FOUND` | 无学员档案（非学员账号） |

---

### 7.2 课程供给 `courses`

本节 4 个端点**全部允许匿名访问**（不传 `X-User-Id` 也可调用）。带上身份时会额外返回 `myEnrollments` / `myEnrollment`，用于「我已报名」标记与链路穿透。

#### `GET /api/v1/series`

课程系列列表。**仅 `on_sale` 对学员可见**；带 `keyword` 时落搜索埋点。

| 项 | 值 |
| --- | --- |
| 权限点 | P001 `course:series:read` |
| 鉴权 | 匿名 |
| 实现 | ◐ `app/routers/courses.py` |

**查询参数**

| 名称 | 类型 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| `keyword` | string | 否 | — | 按系列名模糊搜索；命中时写 `series_search_log` 埋点 |
| `categoryId` | int | 否 | — | 分类 ID |
| `learningGoalCode` | string | 否 | — | 学习目标编码 |
| `deliveryModeCode` | string | 否 | — | 授课方式：`online_live` / `offline_face_to_face` / `online_recorded` |
| `pageNo` | int | 否 | `1` | 页码 |
| `pageSize` | int | 否 | `20` | 每页条数 |

**响应字段（`data`）**

标准分页外壳，`list[]` 元素：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `seriesId` | int | 系列 ID |
| `seriesName` | string | 系列名称 |
| `coverUrl` | string \| null | 封面图 |
| `deliveryModeCode` | string | 授课方式 |
| `saleStatusCode` | string | 上架状态，学员视角恒为 `on_sale` |
| `avgScore` | number | 平均评分，无评价时为 `0` |
| `reviewCount` | int | 评价数 |
| `myEnrollments` | array | 当前用户在该系列的报名记录；匿名调用时为 `[]` |

`myEnrollments[]` 元素（**链路穿透用**，见 [8.2](#82-myenrollment-报名链路)）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `cohortId` / `cohortName` / `cohortCode` | int / string / string | 班次标识 |
| `orderId` / `orderNo` / `orderStatusCode` | int / string / string | 订单标识与状态 |
| `orderItemId` / `orderItemStatusCode` | int / string | 订单明细标识与状态 |
| `itemName` | string | 明细名称 |
| `payableAmount` | number | 明细应付金额 |
| `enrollStatusCode` | string | 报名状态 `active` / `completed` / `cancelled` / `refunded` |
| `enrollAt` | `YYYY-MM-DD HH:mm:ss` | 报名时间 |

**示例**

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "list": [
      {
        "seriesId": 11,
        "seriesName": "考研数学全程班",
        "coverUrl": "https://cdn.demo.local/series/11.jpg",
        "deliveryModeCode": "online_live",
        "saleStatusCode": "on_sale",
        "avgScore": 4.6,
        "reviewCount": 128,
        "myEnrollments": [
          {
            "cohortId": 205,
            "cohortName": "2026 春季全程班",
            "cohortCode": "COH000205",
            "orderId": 5012,
            "orderNo": "ORD20260101103000123456",
            "orderStatusCode": "paid",
            "orderItemId": 6012,
            "orderItemStatusCode": "paid",
            "itemName": "2026 春季全程班",
            "payableAmount": 3999.0,
            "enrollStatusCode": "active",
            "enrollAt": "2026-01-01 10:35:00"
          }
        ]
      }
    ],
    "pageNo": 1,
    "pageSize": 20,
    "total": 1
  }
}
```

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 500 | `INTERNAL_ERROR` | 埋点写入失败不影响主查询（埋点异常被吞掉） |

> **埋点要求（FR-CRS-06）**：一次搜索写一条 `series_search_log`，记录关键字、结果数、来源页 `course_list_page`。
> 埋点失败**不得**导致主查询失败。

---

#### `GET /api/v1/series/{series_id}`

课程系列详情。下架系列对学员返回 **404**，不返回「已下架」状态。

| 项 | 值 |
| --- | --- |
| 权限点 | P001 `course:series:read` |
| 鉴权 | 匿名 |
| 实现 | ◐ `app/routers/courses.py` |

**路径参数**

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `series_id` | int | 是 | 课程系列 ID |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `seriesId` | int | 系列 ID |
| `seriesName` | string | 系列名称 |
| `description` | string \| null | 简介 |
| `deliveryModeCode` | string | 授课方式 |
| `targetLearnerIdentityCodes` | string[] | 适用学习者身份编码 |
| `targetLearningGoalCodes` | string[] | 适用学习目标编码 |
| `targetGradeCodes` | string[] | 适用年级编码 |
| `saleStatusCode` | string | 上架状态 |
| `avgScore` | number | 平均评分 |
| `reviewCount` | int | 评价数 |
| `myEnrollments` | array | 同上，匿名时为 `[]` |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `SERIES_NOT_FOUND` | 系列不存在或已下架 |

---

#### `GET /api/v1/series/{series_id}/cohorts`

系列下的班次列表。**排除已满班**（`current_student_count >= max_student_count`）。响应为**裸数组**，不分页。

| 项 | 值 |
| --- | --- |
| 权限点 | P002 `course:cohort:read` |
| 鉴权 | 匿名 |
| 实现 | ◐ `app/routers/courses.py` |

**路径参数**

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `series_id` | int | 是 | 课程系列 ID |

**响应字段（`data` 为数组）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `cohortId` | int | 班次 ID |
| `cohortName` / `cohortCode` | string | 班次名称 / 编码 |
| `seriesId` / `seriesName` | int / string | 所属系列 |
| `deliveryModeCode` | string | 授课方式 |
| `coverUrl` | string \| null | 封面 |
| `salePrice` | number | 售价 |
| `campusName` | string \| null | 校区名。**仅 `offline_face_to_face` 返回**，线上班次为 `null` |
| `headTeacherName` | string \| null | 班主任姓名 |
| `startDate` / `endDate` | `YYYY-MM-DD` | 开班 / 结班日期 |
| `maxStudentCount` | int | 容量上限 |
| `currentStudentCount` | int | 当前人数 |
| `myEnrollment` | object \| null | 当前用户在该班次的报名记录，结构同 `myEnrollments[]` 元素 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `SERIES_NOT_FOUND` | 系列不存在或已下架 |

> **满班语义**：满班不返回「已满」标记，而是**整条不出现**。前端不要指望靠字段判断满班。

---

#### `GET /api/v1/cohorts/{cohort_id}`

班次详情，含模块列表与课次结构。

| 项 | 值 |
| --- | --- |
| 权限点 | P002 `course:cohort:read` |
| 鉴权 | 匿名 |
| 实现 | ◐ `app/routers/courses.py` |

**路径参数**

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `cohort_id` | int | 是 | 班次 ID |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `cohortId` / `cohortName` / `cohortCode` | int / string / string | 班次标识 |
| `seriesId` / `seriesName` | int / string | 所属系列 |
| `deliveryModeCode` / `coverUrl` | string / string \| null | 授课方式 / 封面 |
| `salePrice` | number | 售价 |
| `startDate` / `endDate` | `YYYY-MM-DD` | 开结班日期 |
| `headTeacherName` | string \| null | 班主任 |
| `currentStudentCount` | int | 当前人数 |
| `myEnrollment` | object \| null | 我的报名记录 |
| `modules` | array | 模块（阶段）列表 |
| `sessions` | array | 课次列表 |

`modules[]` 元素：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `cohortCourseId` | int | 班次课程（模块）ID |
| `moduleName` | string | 模块名 |
| `stageNo` | int | 阶段序号 |
| `lessonCount` | int | 该模块课次数 |

`sessions[]` 元素：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `sessionId` | int | 课次 ID |
| `sessionTitle` | string | 课次标题 |
| `teachingDate` | `YYYY-MM-DD` | 教学日期 |
| `startTime` / `endTime` | `HH:mm:ss` | 起止时间 |

> **排序**：`sessions` 按 `stage_no` + `teaching_date` 有序返回（FR-CRS-04），前端不要重排。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `COHORT_NOT_FOUND` | 班次不存在或未上架 |

---

### 7.3 营销转化

`favorites`（3）· `consultations`（2）· `coupons`（3）· `cart`（3），共 11 个端点，全部为 `self` 档：服务端强制 `user_id = 当前用户`，**仅凭权限点不放行**（FR-IAM-19）。

#### `GET /api/v1/me/favorites`

我的收藏列表，只返回未删除记录。

| 项 | 值 |
| --- | --- |
| 权限点 | P007 `marketing:favorite:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/favorites.py` |

**查询参数**：`pageNo`、`pageSize`。

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `seriesId` | int | 系列 ID |
| `seriesName` | string | 系列名称 |
| `favoriteCreatedAt` | `YYYY-MM-DD HH:mm:ss` | 收藏时间 |

**示例**

```json
{ "code": 0, "message": "ok", "data": { "list": [ { "seriesId": 11, "seriesName": "考研数学全程班", "favoriteCreatedAt": "2026-11-20 15:22:31" } ], "pageNo": 1, "pageSize": 20, "total": 1 } }
```

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

#### `POST /api/v1/series/{series_id}/favorite`

收藏课程系列。软删后重新收藏**恢复原记录**，不新增。

| 项 | 值 |
| --- | --- |
| 权限点 | P008 `marketing:favorite:write_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/favorites.py` |

**路径参数**：`series_id`（int，必填）。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `favoriteSource` | string | 是 | 来源，枚举：`series_detail` / `search_result` / `recommendation` / `activity_page` |

```json
{ "favoriteSource": "series_detail" }
```

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `favoriteId` | int | 收藏记录 ID（恢复时是原记录的 ID） |
| `favorited` | bool | 恒为 `true` |
| `created` | bool | `true` 表示本次新建，`false` 表示恢复原记录 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `INVALID_FAVORITE_SOURCE` | 来源不在枚举内 |
| 404 | `SERIES_NOT_FOUND` | 系列不存在或已下架 |

> **幂等性**：重复收藏不报错，返回原 `favoriteId` 且 `created=false`。

---

#### `DELETE /api/v1/series/{series_id}/favorite`

取消收藏（软删除，置 `yn=0`）。

| 项 | 值 |
| --- | --- |
| 权限点 | P008 `marketing:favorite:write_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/favorites.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `favorited` | bool | 恒为 `false` |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `SERIES_NOT_FOUND` | 系列不存在 |

> 取消一个本来就没收藏的系列不报错，直接返回 `{"favorited": false}`。

---

#### `POST /api/v1/cohorts/{cohort_id}/consultations`

提交班次咨询，服务端**自动分配顾问**。

| 项 | 值 |
| --- | --- |
| 权限点 | P009 `marketing:consultation:create_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/consultations.py` |

**路径参数**：`cohort_id`（int，必填）。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `consultChannel` | string | 是 | 咨询渠道：`phone` / `online_chat` / `wechat` / `offline_visit` |
| `contactMobile` | string | 是 | 联系电话，用于顾问回访 |
| `consultContent` | string \| null | 否 | 咨询内容 |
| `sourceChannelId` | int | 是 | 来源渠道 ID，对应 `dim_channel.id` |

```json
{ "consultChannel": "wechat", "contactMobile": "13800000009", "consultContent": "想了解春季班的排课", "sourceChannelId": 3 }
```

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `consultationId` | int | 咨询记录 ID |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `INVALID_CONSULT_CHANNEL` | 渠道不在枚举内 |
| 404 | `COHORT_NOT_FOUND` | 班次不存在 |
| 404 | `CHANNEL_NOT_FOUND` | `sourceChannelId` 不存在 |
| 409 | `NO_CONSULTANT` | 该机构下没有 `sales` / `service` 角色的职员可分配 |

> **分配规则（FR-MKT-03）**：在该班次所属机构下找 `sales` 或 `service` 角色的职员。
> 找不到人时**直接 409**，不会创建「无顾问」的咨询记录。

---

#### `GET /api/v1/me/consultations`

我的咨询记录（分页）。

| 项 | 值 |
| --- | --- |
| 权限点 | P010 `marketing:consultation:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/consultations.py` |

**查询参数**：`pageNo`、`pageSize`。

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `consultationId` | int | 咨询 ID |
| `cohortId` | int | 关联班次 ID |
| `consultChannel` | string | 咨询渠道 |
| `consultContent` | string \| null | 咨询内容 |
| `consultedAt` | `YYYY-MM-DD HH:mm:ss` | 提交时间 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

#### `GET /api/v1/coupons/available`

可领取的优惠券列表。

| 项 | 值 |
| --- | --- |
| 权限点 | P011 `marketing:coupon:read` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/coupons.py` |

**查询参数**

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `seriesId` | int | 否 | 限定该系列可用的券 |
| `categoryId` | int | 否 | 限定该分类可用的券 |

**响应字段（`data` 为裸数组）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `couponId` | int | 券 ID |
| `couponName` | string | 券名称 |
| `issuerScope` | string | 发放方范围 |
| `couponType` | string | `discount`（折扣） / `amount`（满减） |
| `thresholdAmount` | number | 使用门槛金额 |
| `discountAmount` | number | 优惠金额 |
| `discountRate` | number \| null | 折扣率（`couponType=discount` 时有值） |
| `validFrom` / `validTo` | `YYYY-MM-DD HH:mm:ss` | 有效期 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失 |

> **Q-02（已知缺陷，M4 修正）**：本端点名为分页、实为**裸数组**且硬编码 `LIMIT 50`。
> 响应里既没有 `list/pageNo/pageSize/total`，也不会返回第 51 条之后的券。前端不要套用分页组件。

---

#### `POST /api/v1/coupons/{coupon_id}/receive`

领取优惠券。**行锁防超发**，每人每券限领一次。

| 项 | 值 |
| --- | --- |
| 权限点 | P012 `marketing:coupon:receive_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/coupons.py` |

**路径参数**：`coupon_id`（int，必填）。无请求体。

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `receiveId` | int | 领券记录 ID（下单时作为 `couponReceiveRecordId`） |
| `receiveNo` | string | 领券单号 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `COUPON_NOT_FOUND` | 券不存在 |
| 409 | `COUPON_OUT_OF_STOCK` | 库存已发完 |
| 409 | `COUPON_RECEIVE_LIMIT_EXCEEDED` | 已领过该券 |
| 409 | `COUPON_EXPIRED` | 券已过期 |

---

#### `GET /api/v1/me/coupons`

我的优惠券（分页）。

| 项 | 值 |
| --- | --- |
| 权限点 | P013 `marketing:coupon:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/coupons.py` |

**查询参数**

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `status` | string | 否 | `unused` / `used` / `expired` |
| `pageNo` / `pageSize` | int | 否 | 分页 |

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `receiveId` | int | 领券记录 ID |
| `couponName` | string | 券名称 |
| `receiveStatusCode` | string | `unused` / `used` / `expired` |
| `receivedAt` | `YYYY-MM-DD HH:mm:ss` | 领取时间 |
| `usedAt` | `YYYY-MM-DD HH:mm:ss` \| null | 使用时间 |
| `expiredAt` | `YYYY-MM-DD HH:mm:ss` | 过期时间 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

#### `GET /api/v1/cart/items`

购物车明细。**响应为裸数组**，不分页。

| 项 | 值 |
| --- | --- |
| 权限点 | P014 `trade:cart:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/cart.py` |

**响应字段（`data` 为数组）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `itemId` | int | 购物车项 ID（移除时用） |
| `cohortId` | int | 班次 ID |
| `cohortName` | string | 班次名称 |
| `unitPrice` | number | 单价（加购时的快照价） |
| `addedAt` | `YYYY-MM-DD HH:mm:ss` | 加购时间 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

#### `POST /api/v1/cart/items`

加入购物车。同班次唯一，重复加购**幂等恢复**原记录。

| 项 | 值 |
| --- | --- |
| 权限点 | P015 `trade:cart:write_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/cart.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `cohortId` | int | 是 | 班次 ID |
| `cartSource` | string | 是 | 加购来源：`series_detail` / `search_result` / `recommendation` / `activity_page` |

```json
{ "cohortId": 205, "cartSource": "series_detail" }
```

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `itemId` | int | 购物车项 ID |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `INVALID_CART_SOURCE` | 来源不在枚举内 |
| 404 | `COHORT_NOT_FOUND` | 班次不存在或未上架 |

> 单价取**加购当时**的班次售价并落库快照，之后班次调价不影响购物车显示。

---

#### `DELETE /api/v1/cart/items/{item_id}`

移除购物车项（逻辑删除，写 `removed_at`）。

| 项 | 值 |
| --- | --- |
| 权限点 | P015 `trade:cart:write_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/cart.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `removed` | bool | 恒为 `true` |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

### 7.4 交易履约 `orders`

5 个端点。金额遵守 **BR-01 恒等式**：`totalAmount - discountAmount = payableAmount`，且明细合计 = 订单合计。

#### `POST /api/v1/orders/quote`

订单试算。**不落库**，返回应付金额与可用券列表。

| 项 | 值 |
| --- | --- |
| 权限点 | P016 `trade:order:quote_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/orders.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `cohortId` | int | 是 | 班次 ID |
| `couponReceiveRecordId` | int \| null | 否 | 领券记录 ID；不传表示不用券 |

```json
{ "cohortId": 205, "couponReceiveRecordId": 9001 }
```

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `cohortId` / `cohortName` | int / string | 班次 |
| `seriesId` / `seriesName` | int / string | 系列 |
| `deliveryModeCode` | string | 授课方式 |
| `totalAmount` | number | 原价合计 |
| `discountAmount` | number | 优惠合计 |
| `payableAmount` | number | 应付金额 = `totalAmount - discountAmount` |
| `availableCoupons` | array | 本单可用的券 |

`availableCoupons[]` 元素：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `couponReceiveRecordId` | int | 领券记录 ID（下单时回传） |
| `couponName` | string | 券名称 |
| `couponType` | string | `discount` / `amount` |
| `discountAmount` | number | 使用该券在本单可减的金额 |
| `expiredAt` | `YYYY-MM-DD HH:mm:ss` | 过期时间 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `COHORT_NOT_FOUND` | 班次不存在或未上架 |
| 409 | `COUPON_UNAVAILABLE` | 券不属于本人 / 已使用 / 已过期 |
| 409 | `COUPON_NOT_APPLICABLE` | 券不适用于该班次或其分类 |
| 409 | `COUPON_THRESHOLD_NOT_MET` | 订单金额未达券门槛 |

> **券适用性三要素（FR-TRD-01）**：适用班次/分类 + 门槛金额 + 有效期，三者同时满足才算可用。
> `availableCoupons` 只列出**已通过三要素**的券，前端不需要二次过滤。

---

#### `POST /api/v1/orders`

创建订单。状态为 `pending`。

| 项 | 值 |
| --- | --- |
| 权限点 | P017 `trade:order:create_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/orders.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `studentId` | int | 是 | 学员档案 ID，**必须属于当前用户** |
| `cohortId` | int | 是 | 班次 ID |
| `couponReceiveRecordId` | int \| null | 否 | 使用的领券记录 |
| `orderSourceChannelId` | int \| null | 否 | 订单来源渠道；不传用系统默认渠道 |
| `remark` | string \| null | 否 | 下单备注 |

```json
{ "studentId": 301, "cohortId": 205, "couponReceiveRecordId": 9001, "orderSourceChannelId": 3, "remark": "希望安排周末班" }
```

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `orderId` | int | 订单 ID |
| `orderNo` | string | 订单号（前缀 `ORD` + 18 位时间戳） |
| `orderStatusCode` | string | 恒为 `pending` |
| `payableAmount` | number | 应付金额 |
| `orderItems` | array | 订单明细（当前实现恒为 1 条，BR-05） |

`orderItems[]` 元素（**完整字段见 [8.3](#83-orderitem-订单明细)**）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `cohortId` / `cohortName` / `seriesId` / `seriesName` | 混合 | 班次与系列标识 |
| `deliveryModeCode` | string | 授课方式 |
| `itemName` | string | 明细名称 |
| `payableAmount` | number | 明细应付金额 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `STUDENT_PROFILE_NOT_FOUND` | 学员档案不存在或不属于本人 |
| 404 | `COHORT_NOT_FOUND` | 班次不存在 / 未上架 / 已满班 |
| 404 | `CHANNEL_NOT_FOUND` | 来源渠道不存在 |
| 400 | `ORDER_SOURCE_CHANNEL_MISMATCH` | 来源渠道非法 |
| 409 | `COUPON_UNAVAILABLE` / `COUPON_NOT_APPLICABLE` / `COUPON_THRESHOLD_NOT_MET` | 券校验失败 |

> **校验链（FR-TRD-02）**：班次在售 → 未满班 → 未重复购买 → 券适用 → 落库。
> 重复购买同一班次会被拦下（报名关系已存在时不再允许下单）。

---

#### `GET /api/v1/orders`

我的订单列表，按创建时间倒序。

| 项 | 值 |
| --- | --- |
| 权限点 | P018 `trade:order:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/orders.py` |

**查询参数**

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `status` | string | 否 | `pending` / `paid` / `completed` / `cancelled` / `partial_refunded` / `refunded` |
| `pageNo` / `pageSize` | int | 否 | 分页 |

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `orderId` | int | 订单 ID |
| `orderNo` | string | 订单号 |
| `orderStatusCode` | string | 订单状态 |
| `studentId` | int | 学员档案 ID |
| `payableAmount` | number | 应付金额 |
| `paidAmount` | number | 已付金额 |
| `createdAt` | `YYYY-MM-DD HH:mm:ss` | 创建时间 |
| `orderItems` | array | 明细数组，结构同 [8.3](#83-orderitem-订单明细) |

**示例**

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "list": [
      {
        "orderId": 5012,
        "orderNo": "ORD20260101103000123456",
        "orderStatusCode": "paid",
        "studentId": 301,
        "payableAmount": 3799.0,
        "paidAmount": 3799.0,
        "createdAt": "2026-01-01 10:30:00",
        "orderItems": [
          {
            "orderItemId": 6012,
            "orderId": 5012,
            "studentId": 301,
            "cohortId": 205,
            "cohortName": "2026 春季全程班",
            "cohortCode": "COH000205",
            "seriesId": 11,
            "seriesName": "考研数学全程班",
            "deliveryModeCode": "online_live",
            "coverUrl": "https://cdn.demo.local/series/11.jpg",
            "orderItemStatusCode": "paid",
            "itemName": "2026 春季全程班",
            "unitPrice": 3999.0,
            "discountAmount": 200.0,
            "payableAmount": 3799.0
          }
        ]
      }
    ],
    "pageNo": 1,
    "pageSize": 20,
    "total": 1
  }
}
```

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

#### `GET /api/v1/orders/{order_id}`

订单详情，含支付摘要与退款摘要。

| 项 | 值 |
| --- | --- |
| 权限点 | P018 `trade:order:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/orders.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `orderId` / `orderNo` / `orderStatusCode` | int / string / string | 订单标识与状态 |
| `totalAmount` | number | 原价合计 |
| `discountAmount` | number | 优惠合计 |
| `payableAmount` | number | 应付金额 |
| `paidAmount` | number | 已付金额 |
| `orderItems` | array | 明细数组（含 `orderItemId`，退款与工单的必需入参） |
| `paymentSummary` | object | 支付摘要 |
| `refundSummary` | object | 退款摘要 |

`paymentSummary`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `paymentStatusCode` | string \| null | 最近一笔支付的状态；无支付时为 `null` |
| `paidAt` | `YYYY-MM-DD HH:mm:ss` \| null | 支付成功时间 |

`refundSummary`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `refundRequestCount` | int | 退款申请笔数 |
| `refundAmount` | number | 退款累计金额 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `ORDER_NOT_FOUND` | 订单不存在或不属于本人 |

---

#### `POST /api/v1/orders/{order_id}/cancel`

取消未支付订单。**仅 `pending` 可取消**。

| 项 | 值 |
| --- | --- |
| 权限点 | P019 `trade:order:cancel_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/orders.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `reason` | string | 是 | 取消原因，写入订单取消记录 |

```json
{ "reason": "临时改变计划" }
```

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `orderId` | int | 订单 ID |
| `orderStatusCode` | string | 恒为 `cancelled` |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `ORDER_NOT_FOUND` | 订单不存在或不属于本人 |
| 409 | `ORDER_NOT_CANCELABLE` | 订单非 `pending` 状态 |

---

### 7.5 交易履约 `payments`

8 个端点，含退款申请与模拟支付回调。

#### `POST /api/v1/orders/{order_id}/payments`

创建支付单。**仅 `pending` 订单可创建**。

| 项 | 值 |
| --- | --- |
| 权限点 | P020 `trade:payment:create_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/payments.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `paymentChannelCode` | string | 是 | `wechat_pay` / `alipay` / `bank_card` |

```json
{ "paymentChannelCode": "wechat_pay" }
```

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `paymentId` | int | 支付单 ID |
| `paymentNo` | string | 支付流水号（回调时用于对账） |
| `order` | object | 订单摘要，结构见 [8.4](#84-ordercontext-订单上下文) |
| `paymentChannelCode` | string | 支付渠道 |
| `paymentStatusCode` | string | 支付状态，初始 `pending` |
| `amount` | number | 支付金额 |
| `paymentParams` | object | 渠道支付参数；演示环境为 `{"mockToken": "MOCK_PAY_TOKEN_<paymentId>"}` |
| `createdAt` | `YYYY-MM-DD HH:mm:ss` | 创建时间 |

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "paymentId": 8001,
    "paymentNo": "PAY20260101103000123456",
    "order": {
      "orderId": 5012,
      "orderNo": "ORD20260101103000123456",
      "orderStatusCode": "pending",
      "studentId": 301,
      "payableAmount": 3799.0,
      "paidAmount": 0.0,
      "orderItems": [
        {
          "orderItemId": 6012,
          "cohortId": 205,
          "cohortCode": "COH000205",
          "cohortName": "2026 春季全程班",
          "seriesId": 11,
          "seriesName": "考研数学全程班",
          "deliveryModeCode": "online_live",
          "itemName": "2026 春季全程班",
          "unitPrice": 3999.0,
          "discountAmount": 200.0,
          "payableAmount": 3799.0
        }
      ]
    },
    "paymentChannelCode": "wechat_pay",
    "paymentStatusCode": "pending",
    "amount": 3799.0,
    "paymentParams": { "mockToken": "MOCK_PAY_TOKEN_8001" },
    "createdAt": "2026-01-01 10:31:00"
  }
}
```

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `INVALID_PAYMENT_CHANNEL` | 渠道不在枚举内 |
| 404 | `ORDER_NOT_FOUND` | 订单不存在或不属于本人 |
| 409 | `ORDER_NOT_CREATABLE_FOR_PAYMENT` | 订单非 `pending` |

---

#### `GET /api/v1/orders/{order_id}/payments`

订单的支付记录列表。响应外壳只有 `list`，**没有分页字段**。

| 项 | 值 |
| --- | --- |
| 权限点 | P021 `trade:payment:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/payments.py` |

**响应字段（`data.list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `paymentId` / `paymentNo` | int / string | 支付单标识 |
| `orderId` | int | 所属订单 |
| `paymentChannelCode` | string | 渠道 |
| `paymentStatusCode` | string | `pending` / `paid` / `failed` / `closed` / `partial_refunded` / `refunded` |
| `amount` | number | 金额 |
| `thirdPartyTradeNo` | string \| null | 三方交易号 |
| `paidAt` | `YYYY-MM-DD HH:mm:ss` \| null | 支付成功时间 |
| `createdAt` | `YYYY-MM-DD HH:mm:ss` | 创建时间 |
| `order` | object | 订单摘要（仅当 `orderNo` 可查时出现） |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `ORDER_NOT_FOUND` | 订单不存在或不属于本人 |

---

#### `GET /api/v1/payments/{payment_id}`

支付单详情。字段与 `GET /orders/{order_id}/payments` 的列表项一致。

| 项 | 值 |
| --- | --- |
| 权限点 | P021 `trade:payment:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/payments.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `paymentId` / `paymentNo` | int / string | 支付单标识 |
| `orderId` | int | 所属订单 |
| `paymentChannelCode` | string | 支付渠道 |
| `paymentStatusCode` | string | 支付状态 |
| `amount` | number | 支付金额 |
| `thirdPartyTradeNo` | string \| null | 三方交易号 |
| `paidAt` | `YYYY-MM-DD HH:mm:ss` \| null | 支付成功时间 |
| `createdAt` | `YYYY-MM-DD HH:mm:ss` | 创建时间 |
| `order` | object | 订单上下文，结构见 [8.4](#84-ordercontext-订单上下文) |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `PAYMENT_NOT_FOUND` | 支付单不存在或不属于本人 |

---

#### `POST /api/v1/payments/{payment_id}/close`

关闭支付单。**仅 `pending` 可关闭**，关闭后不可再回调为成功。

| 项 | 值 |
| --- | --- |
| 权限点 | P022 `trade:payment:close_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/payments.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `closeReason` | string | 是 | 关闭原因（仅入参表达，不单独落库） |

```json
{ "closeReason": "用户主动放弃支付" }
```

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `paymentId` / `paymentNo` / `orderId` | int / string / int | 支付单与订单标识 |
| `order` | object | 订单摘要 |
| `paymentStatusCode` | string | 关闭后为 `closed` |
| `updatedAt` | `YYYY-MM-DD HH:mm:ss` | 更新时间 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `INVALID_CLOSE_REASON` | `closeReason` 为空 |
| 404 | `PAYMENT_NOT_FOUND` | 支付单不存在或不属于本人 |

---

#### `POST /api/v1/payment-notifications/mock`

模拟支付回调。**不读 `X-User-Id`**，只校验回调签名。

| 项 | 值 |
| --- | --- |
| 权限点 | — |
| 鉴权 | **回调签名**（`X-Demo-Payment-Signature`） |
| 实现 | ◐ `app/routers/payments.py` |

**请求头**

| 名称 | 必填 | 说明 |
| --- | --- | --- |
| `X-Demo-Payment-Signature` | 是 | 默认 `mock-payment-signature`，可由环境变量 `DEMO_PAYMENT_SIGNATURE` 覆盖 |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `paymentNo` | string | 是 | 支付流水号 |
| `orderId` | int | 是 | 订单 ID，**必须与支付流水所属订单一致** |
| `paymentChannelCode` | string | 是 | 渠道，**必须与支付流水一致** |
| `amount` | number \| string | 是 | 金额，**必须与支付流水一致** |
| `tradeStatus` | string | 是 | `paid` / `failed` / `closed` |
| `thirdPartyTradeNo` | string \| null | 否 | 三方交易号 |

```json
{
  "paymentNo": "PAY20260101103000123456",
  "orderId": 5012,
  "paymentChannelCode": "wechat_pay",
  "amount": 3799.0,
  "tradeStatus": "paid",
  "thirdPartyTradeNo": "MOCK_WX_90001"
}
```

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `paymentId` | int | 支付单 ID |
| `paymentStatusCode` | string | 支付单当前状态 |
| `orderId` | int | 订单 ID |
| `orderStatusCode` | string | 订单当前状态 |
| `processed` | bool | `false` 表示该支付单已是终态、本次回调未重复处理（**幂等**） |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `INVALID_PAYMENT_SIGNATURE` | 签名不匹配 |
| 400 | `INVALID_PAYMENT_CHANNEL` | 渠道不在枚举内 |
| 400 | `INVALID_TRADE_STATUS` | 交易状态不在枚举内 |
| 404 | `PAYMENT_NOT_FOUND` | 流水号不存在 |
| 404 | `ORDER_NOT_FOUND` | 订单不存在 |
| 409 | `PAYMENT_ORDER_MISMATCH` | `orderId` 与流水所属订单不一致 |
| 409 | `PAYMENT_CHANNEL_MISMATCH` | 渠道不一致 |
| 409 | `PAYMENT_AMOUNT_MISMATCH` | 金额不一致 |

> **三方一致性校验（FR-TRD-09）**：订单一致 + 渠道一致 + 金额一致 + 签名，四者全过才置为成功。
> 已终态时返回 `processed=false` 且 **200**，三方重试是常态，不要用 4xx 表达「已处理」。
>
> ⚠️ **Q-03（已知缺陷）**：当前实现**未在回调事务内建立报名关系**（`student_cohort_rel`）。
> 支付成功后不会自动产生学习权限，需等 M2 修复。联调时若发现「付了款但学不了」，即由此引起。

---

#### `POST /api/v1/order-items/{order_item_id}/refund-requests`

申请订单明细退款。

| 项 | 值 |
| --- | --- |
| 权限点 | P023 `trade:refund:create_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/payments.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `refundType` | string | 是 | `personal_reason` / `course_unsatisfied` / `schedule_conflict` / `duplicate_purchase` |
| `refundReason` | string | 是 | 退款原因，用于审核 |
| `applyAmount` | number \| string | 是 | 申请金额，**不得超过可退额** |
| `remark` | string \| null | 否 | 备注 |

```json
{ "refundType": "schedule_conflict", "refundReason": "与工作时间冲突", "applyAmount": 3799.0, "remark": "" }
```

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `refundRequestId` | int | 退款申请 ID |
| `refundNo` | string | 退款单号 |
| `orderId` / `orderItemId` / `studentId` | int | 关联标识 |
| `refundStatusCode` | string | `pending` / `approved` / `refunded` / `rejected` |
| `applyAmount` / `approvedAmount` | number | 申请金额 / 已批金额 |
| `appliedAt` / `approvedAt` / `refundedAt` | `YYYY-MM-DD HH:mm:ss` \| null | 三个时间点 |
| `order` | object | 订单摘要 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `INVALID_REFUND_TYPE` | 类型不在枚举内 |
| 400 | `INVALID_REFUND_AMOUNT` | 金额非正数或格式非法 |
| 404 | `ORDER_ITEM_NOT_FOUND` | 明细不存在或不属于本人 |
| 404 | `PAYMENT_NOT_FOUND` | 该明细没有成功的支付记录（BR-03 要求必挂支付） |
| 409 | `REFUND_AMOUNT_EXCEEDED` | 申请金额超过可退额 |
| 409 | `REFUND_IN_PROGRESS` | 同一明细已有处理中的申请（BR-03） |
| 409 | `ORDER_ITEM_NOT_REFUNDABLE` | 明细状态不允许退款 |

---

#### `GET /api/v1/refund-requests`

我的退款申请列表（分页）。

| 项 | 值 |
| --- | --- |
| 权限点 | P024 `trade:refund:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/payments.py` |

**查询参数**：`status`（退款状态）、`pageNo`、`pageSize`。

**响应字段（`list[]`）**：与上一端点的 `data` 同构（`refundRequestId` … `order`）。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

#### `GET /api/v1/refund-requests/{refund_request_id}`

退款申请详情。响应结构与列表项完全一致，字段定义见 [8.5 RefundRequest](#85-refundrequest-退款申请)。

| 项 | 值 |
| --- | --- |
| 权限点 | P024 `trade:refund:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/payments.py` |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `REFUND_REQUEST_NOT_FOUND` | 退款申请不存在或不属于本人 |

> **审批与打款端点属 M5**（G-07）：当前只能创建与查询退款，`approve` / `reject` / `refund` 无接口。
> 因此退款单会一直停在 `pending`。

---

### 7.6 学习中心 `enrollments`

4 个端点。**准入凭据是 `student_cohort_rel`**（且状态非 `cancelled` / `refunded`），不是订单状态（BR-02）。无有效报名关系一律 404 `COHORT_REL_NOT_FOUND`。

#### `GET /api/v1/me/cohorts`

我的班次列表（学习中心入口）。

| 项 | 值 |
| --- | --- |
| 权限点 | P025 `learning:enrollment:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/enrollments.py` |

**查询参数**：`status`（报名状态）、`pageNo`、`pageSize`。

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `cohortId` / `cohortCode` / `cohortName` | int / string / string | 班次标识 |
| `seriesId` / `seriesName` | int / string | 系列 |
| `deliveryModeCode` / `coverUrl` | string / string \| null | 授课方式 / 封面 |
| `studentId` | int | 学员档案 ID |
| `orderId` / `orderNo` / `orderStatusCode` | int / string / string | 订单标识与状态 |
| `orderItemId` / `orderItemStatusCode` | int / string | 明细标识与状态 |
| `itemName` | string | 明细名称 |
| `unitPrice` / `discountAmount` / `payableAmount` | number | 明细金额三件套 |
| `orderPayableAmount` / `orderPaidAmount` | number | 订单应付 / 已付 |
| `enrollStatusCode` | string | `active` / `completed` / `cancelled` / `refunded` |
| `enrollAt` | `YYYY-MM-DD HH:mm:ss` | 报名时间 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

#### `GET /api/v1/me/cohorts/{cohort_id}`

我的班次详情。字段与列表项一致，另加两个时间字段。

| 项 | 值 |
| --- | --- |
| 权限点 | P025 `learning:enrollment:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/enrollments.py` |

**额外字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `serviceEndAt` | `YYYY-MM-DD HH:mm:ss` \| null | 服务期结束时间。**当前恒为 `null`（Q-08，M4 补齐）** |
| `completedAt` | `YYYY-MM-DD HH:mm:ss` \| null | 完课时间 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `COHORT_REL_NOT_FOUND` | 无有效报名关系 |
| 404 | `ORDER_ITEM_NOT_FOUND` | 报名关联的订单明细已被删除（归属链断裂，FR-IAM-24） |

---

#### `GET /api/v1/me/cohorts/{cohort_id}/sessions`

我的课次列表，含每个课次的考勤、作业、考试状态。**响应为裸数组**。

| 项 | 值 |
| --- | --- |
| 权限点 | P026 `learning:session:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/enrollments.py` |

**响应字段（`data` 为数组）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `sessionId` | int | 课次 ID |
| `sessionTitle` | string | 课次标题 |
| `teachingDate` | `YYYY-MM-DD` | 教学日期 |
| `attendanceStatusCode` | string \| null | `pending` / `present` / `absent` / `leave` / `late` |
| `homeworkSubmitStatus` | string \| null | `submitted` / `expired_unsubmitted` |
| `examAttemptStatus` | string \| null | `not_started` / `in_progress` / `submitted` / `absent` / `timeout` |

> **状态是推导出来的（FR-LRN-03）**：作业是否逾期由 `due_at` 与提交记录**实时比对**得出，
> 不依赖定时任务刷新。因此到期后无需等批处理，接口立刻返回 `expired_unsubmitted`。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |
| 404 | `COHORT_REL_NOT_FOUND` | 无有效报名关系 |


---

#### `GET /api/v1/me/cohorts/{cohort_id}/progress`

学习进度总览。四组指标，**分母为 0 时返回 0 而不是报错**（FR-LRN-04）。

| 项 | 值 |
| --- | --- |
| 权限点 | P027 `learning:progress:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/enrollments.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `enrollStatusCode` | string | 报名状态 |
| `attendance` | object | 考勤组 |
| `video` | object | 视频组 |
| `homework` | object | 作业组 |
| `exam` | object | 考试组 |

`attendance`：`totalSessions`（应出勤课次数）、`presentCount`（出勤）、`absentCount`（缺勤）。
`video`：`totalVideos`、`completedVideos`、`watchedSeconds`（累计观看秒数）。
`homework`：`totalHomeworks`、`submittedCount`、`correctedCount`、`expiredUnsubmittedCount`。
`exam`：`totalExams`、`submittedCount`、`absentCount`。

**示例**

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "enrollStatusCode": "active",
    "attendance": { "totalSessions": 24, "presentCount": 18, "absentCount": 2 },
    "video": { "totalVideos": 36, "completedVideos": 21, "watchedSeconds": 41250 },
    "homework": { "totalHomeworks": 12, "submittedCount": 9, "correctedCount": 7, "expiredUnsubmittedCount": 1 },
    "exam": { "totalExams": 3, "submittedCount": 2, "absentCount": 0 }
  }
}
```

> **四组指标口径不同**：`attendance` 的分母是**已结束**的课次，`video` 的分母是该班次全部视频，
> 二者不相等是正常的。前端不要用同一套分母做百分比。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |
| 404 | `COHORT_REL_NOT_FOUND` | 无有效报名关系 |


---

### 7.7 学习过程 `study`

10 个端点。全部需校验「该资源所属课次/班次在本人报名范围内」，越界返回资源本身的 404 码。

#### `GET /api/v1/sessions/{session_id}`

课次详情，含授课教师。

| 项 | 值 |
| --- | --- |
| 权限点 | P026 `learning:session:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/study.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `sessionId` / `sessionTitle` | int / string | 课次标识 |
| `teachingDate` | `YYYY-MM-DD` | 教学日期 |
| `startTime` / `endTime` | `HH:mm:ss` | 起止时间 |
| `teachingStatusCode` | string | 教学状态 |
| `teachers` | array | 授课教师，元素为 `{ staffId, teacherName }` |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `SESSION_NOT_FOUND` | 课次不存在，或所属班次不在本人报名范围 |

---

#### `GET /api/v1/videos/{video_id}`

视频详情。

| 项 | 值 |
| --- | --- |
| 权限点 | P028 `learning:video:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/study.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `videoId` / `videoTitle` | int / string | 视频标识 |
| `durationSeconds` | int | 时长（秒） |
| `resolutionLabel` | string | 分辨率标签，如 `1080p` |
| `fileUrl` | string \| null | 播放地址 |

> **转码未完成时 `fileUrl` 为 `null`**（FR-CRS-05）。前端应据此显示「转码中」而不是报错。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `VIDEO_NOT_FOUND` | 视频不存在，或不在本人报名范围内 |

---

#### `GET /api/v1/videos/{video_id}/chapters`

视频章节列表。**响应为裸数组**，按 `chapter_no` 升序。

| 项 | 值 |
| --- | --- |
| 权限点 | P028 `learning:video:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/study.py` |

**响应字段（`data` 为数组）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `chapterNo` | int | 章节序号 |
| `chapterTitle` | string | 章节标题 |
| `startSecond` / `endSecond` | int | 起止秒 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |
| 404 | `VIDEO_NOT_FOUND` | 视频不存在，或不在本人报名范围内 |


---

#### `GET /api/v1/me/video-history`

我的视频学习记录（分页）。

| 项 | 值 |
| --- | --- |
| 权限点 | P029 `learning:video:history_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/study.py` |

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `videoId` / `videoTitle` | int / string | 视频标识 |
| `lastPositionSeconds` | int | 上次播放位置 |
| `progressPercent` | number | 进度百分比（`0~100`） |
| `updatedAt` | `YYYY-MM-DD HH:mm:ss` | 最近观看时间 |

> **进度只增不减（FR-LRN-07）**：`lastPositionSeconds` 与 `progressPercent` 取历史最大值，
> 用户回看开头不会把进度打回去。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

#### `GET /api/v1/me/homeworks`

我的作业列表。状态由 `due_at` 与提交记录推导。

| 项 | 值 |
| --- | --- |
| 权限点 | P030 `learning:homework:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/study.py` |

**查询参数**

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `status` | string | 否 | 作业状态筛选 |
| `cohortId` | int | 否 | 限定班次 |
| `dueBefore` | string | 否 | 截止时间上界，`YYYY-MM-DD HH:mm:ss` |
| `pageNo` / `pageSize` | int | 否 | 分页 |

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `homeworkId` / `homeworkName` | int / string | 作业标识 |
| `cohortId` / `sessionId` | int | 所属班次与课次 |
| `dueAt` | `YYYY-MM-DD HH:mm:ss` | 截止时间 |
| `homeworkStatus` | string | `submitted` / `expired_unsubmitted` 等 |
| `submissionId` | int \| null | 我的提交 ID；未提交为 `null` |
| `submittedAt` / `correctedAt` | `YYYY-MM-DD HH:mm:ss` \| null | 提交 / 批改时间 |
| `totalScore` | number \| null | 得分，**仅在已批改时有值** |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

#### `GET /api/v1/homeworks/{homework_id}`

作业详情。

| 项 | 值 |
| --- | --- |
| 权限点 | P030 `learning:homework:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/study.py` |

**响应字段（`data`）**：`homeworkId`、`homeworkName`、`dueAt`、`createdAt`。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `HOMEWORK_NOT_FOUND` | 作业不存在或不在本人报名范围 |

---

#### `GET /api/v1/me/homework-submissions`

我的作业提交记录（分页）。

| 项 | 值 |
| --- | --- |
| 权限点 | P030 `learning:homework:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/study.py` |

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `submissionId` | int | 提交记录 ID |
| `homeworkId` / `homeworkName` | int / string | 作业标识 |
| `submitStatus` | string | 提交状态 |
| `correctionStatus` | string | 批改状态 |
| `totalScore` | number \| null | 得分 |
| `submittedAt` / `correctedAt` | `YYYY-MM-DD HH:mm:ss` \| null | 时间点 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

#### `GET /api/v1/me/exams`

我的考试列表。

| 项 | 值 |
| --- | --- |
| 权限点 | P031 `learning:exam:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/study.py` |

**查询参数**：`status`、`cohortId`、`deadlineBefore`、`pageNo`、`pageSize`。

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `examId` / `examName` | int / string | 考试标识 |
| `cohortId` / `sessionId` | int | 所属班次与课次 |
| `windowStartAt` | `YYYY-MM-DD HH:mm:ss` | 作答开始时间 |
| `deadlineAt` | `YYYY-MM-DD HH:mm:ss` | 截止时间 |
| `durationMinutes` | int | 时长（分钟） |
| `attemptStatus` | string | `not_started` / `in_progress` / `submitted` / `absent` / `timeout` |
| `submissionId` | int \| null | 我的作答 ID |
| `scoreValue` | number \| null | 得分 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

#### `GET /api/v1/exams/{exam_id}`

考试详情。

| 项 | 值 |
| --- | --- |
| 权限点 | P031 `learning:exam:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/study.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `examId` / `examName` | int / string | 考试标识 |
| `totalScore` / `passScore` | number | 总分 / 及格分 |
| `durationMinutes` | int | 时长 |
| `windowStartAt` / `deadlineAt` | `YYYY-MM-DD HH:mm:ss` | 作答窗口 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `EXAM_NOT_FOUND` | 考试不存在或不在本人报名范围 |

---

#### `GET /api/v1/me/exam-submissions`

我的考试作答记录（分页）。

| 项 | 值 |
| --- | --- |
| 权限点 | P031 `learning:exam:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/study.py` |

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `submissionId` | int | 作答记录 ID |
| `examId` / `examName` | int / string | 考试标识 |
| `attemptStatus` | string | 作答状态 |
| `scoreValue` | number \| null | 得分 |
| `startAt` / `submitAt` | `YYYY-MM-DD HH:mm:ss` \| null | 开始 / 交卷时间 |

> **题目与答案解析不对学员暴露**（FR-CRS-07）：「考试详情」只返回考试元信息，不含题目。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

### 7.8 互动与服务

`interactions`（2）· `tickets`（5）。

#### `POST /api/v1/cohorts/{cohort_id}/reviews`

提交班次评价。四项评分 + 标签 + 内容。

| 项 | 值 |
| --- | --- |
| 权限点 | P032 `interaction:review:create_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/interactions.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `scoreOverall` | int | 是 | 综合评分，`1~5` |
| `scoreTeacher` | int | 是 | 教师评分，`1~5` |
| `scoreContent` | int | 是 | 内容评分，`1~5` |
| `scoreService` | int | 是 | 服务评分，`1~5` |
| `reviewTags` | array | 否 | 标签数组 |
| `reviewContent` | string \| null | 否 | 评价内容 |
| `anonymousFlag` | int | 否 | 是否匿名：`0` 否（默认）/ `1` 是 |

```json
{
  "scoreOverall": 5,
  "scoreTeacher": 5,
  "scoreContent": 4,
  "scoreService": 5,
  "reviewTags": ["讲解清晰", "答疑及时"],
  "reviewContent": "老师很负责，节奏合适。",
  "anonymousFlag": 0
}
```

**响应字段（`data`）**：`reviewId`（int）、`reviewNo`（string \| null）。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `INVALID_SCORE` | 任一评分不在 `1~5` |
| 400 | `INVALID_ANONYMOUS_FLAG` | 匿名标记不在 `0` / `1` |
| 404 | `COHORT_REL_NOT_FOUND` | 无有效报名关系（未上过课不能评价） |
| 409 | `REVIEW_EXISTS` | 同班次已评价过（每人一次） |

---

#### `GET /api/v1/cohorts/{cohort_id}/reviews`

班次评价列表，**允许匿名**。

| 项 | 值 |
| --- | --- |
| 权限点 | P003 `interaction:review:read` |
| 鉴权 | 匿名 |
| 实现 | ◐ `app/routers/interactions.py` |

**查询参数**

| 名称 | 类型 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- | --- |
| `onlyMine` | bool | 否 | `false` | 只看我的评价。**为 `true` 时必须带 `X-User-Id`**，否则 400 |
| `pageNo` / `pageSize` | int | 否 | `1` / `20` | 分页 |

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `reviewId` | int | 评价 ID |
| `scoreOverall` | int | 综合评分 |
| `reviewTags` | array | 标签数组（已反序列化） |
| `reviewContent` | string \| null | 评价内容 |
| `reviewedAt` | `YYYY-MM-DD HH:mm:ss` | 评价时间 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `MISSING_USER_ID` | `onlyMine=true` 但缺 `X-User-Id`（**注意：此处是 400，不是 401**） |

> 评分分布与均分不在此端点返回，需从 `GET /series/{id}` 的 `avgScore` / `reviewCount` 获取。

---

#### `GET /api/v1/service-tickets`

我的工单列表（分页）。

| 项 | 值 |
| --- | --- |
| 权限点 | P034 `service:ticket:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/tickets.py` |

**查询参数**：`ticketType`、`ticketStatus`、`pageNo`、`pageSize`。

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ticketId` | int | 工单 ID |
| `ticketNo` | string | 工单号 |
| `ticketType` | string | `after_sales` / `complaint` / `refund` |
| `ticketStatus` | string | `pending` / `in_progress` / `closed` |
| `title` | string | 标题 |
| `openedAt` | `YYYY-MM-DD HH:mm:ss` | 提交时间 |
| `order` | object | 关联订单摘要（含单条明细），仅当工单挂了订单时出现 |
| `refundRequest` | object | 关联退款摘要，仅退款类工单出现 |

`refundRequest`：`refundRequestId`、`refundNo`、`refundStatusCode`、`applyAmount`。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

#### `POST /api/v1/service-tickets`

提交工单。三类型，退款类**必须**关联退款申请且与明细一致（BR-04）。

| 项 | 值 |
| --- | --- |
| 权限点 | P033 `service:ticket:create_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/tickets.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `ticketType` | string | 是 | `after_sales` / `complaint` / `refund` |
| `priorityLevel` | string | 是 | `low` / `medium` / `high` / `urgent` |
| `ticketSource` | string | 是 | `user_app` / `customer_service` |
| `title` | string | 是 | 标题 |
| `ticketContent` | string | 是 | 问题描述 |
| `studentId` | int | 是 | 学员档案 ID，须属于当前用户 |
| `orderItemId` | int | 是 | 订单明细 ID，须属于当前用户 |
| `refundRequestId` | int \| null | 条件 | 退款类工单**必填**，且其 `orderItemId` 必须与上字段一致 |

```json
{
  "ticketType": "refund",
  "priorityLevel": "high",
  "ticketSource": "user_app",
  "title": "退款迟迟未到账",
  "ticketContent": "1 月 2 日提交的退款至今未处理",
  "studentId": 301,
  "orderItemId": 6012,
  "refundRequestId": 7001
}
```

**响应字段（`data`）**：与列表项同构（`ticketId` … `openedAt`，可能含 `order` / `refundRequest`）。
兜底形态为 `{"ticketId": <int>}`。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `INVALID_TICKET_TYPE` / `INVALID_PRIORITY_LEVEL` / `INVALID_TICKET_SOURCE` | 枚举越界 |
| 400 | `INVALID_TITLE` / `INVALID_CONTENT` | 标题或内容为空/超长 |
| 400 | `INVALID_REFUND_LINK` | 退款类工单缺 `refundRequestId` |
| 404 | `STUDENT_PROFILE_NOT_FOUND` | 学员档案不存在或不属于本人 |
| 404 | `ORDER_ITEM_NOT_FOUND` | 明细不存在或不属于本人 |
| 404 | `REFUND_REQUEST_NOT_FOUND` | 退款申请不存在或不属于本人 |
| 400 | `STUDENT_MISMATCH` | `studentId` 不属于当前用户 |
| 400 | `REFUND_MISMATCH` | 退款申请的明细与 `orderItemId` 不一致 |

> **自动指派（FR-SRV-03）**：提交后系统指派该机构下首个 `service` / `operations` / `management` 职员，
> 派不上也不报错，工单保持 `pending` 等待人工受理。

---

#### `GET /api/v1/service-tickets/{ticket_id}`

工单详情。在列表项字段之上追加内容与结案时间。

| 项 | 值 |
| --- | --- |
| 权限点 | P034 `service:ticket:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/tickets.py` |

**额外字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ticketContent` | string | 工单内容 |
| `refundRequestId` | int \| null | 关联退款申请 ID |
| `closedAt` | `YYYY-MM-DD HH:mm:ss` \| null | 结案时间 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `TICKET_NOT_FOUND` | 工单不存在或不属于本人 |

---

#### `GET /api/v1/service-tickets/{ticket_id}/follow-records`

工单跟进记录。**响应为裸数组**。

| 项 | 值 |
| --- | --- |
| 权限点 | P034 `service:ticket:read_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/tickets.py` |

**响应字段（`data` 为数组）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `followRecordId` | int | 跟进记录 ID |
| `followType` | string | 跟进类型 |
| `followChannel` | string | 跟进渠道 |
| `followResult` | string | 跟进结果 |
| `followContent` | string | 跟进内容 |
| `followedAt` | `YYYY-MM-DD HH:mm:ss` | 跟进时间 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |
| 404 | `TICKET_NOT_FOUND` | 工单不存在或不属于本人 |


---

#### `POST /api/v1/service-tickets/{ticket_id}/satisfaction-surveys`

提交满意度评价。**仅 `closed` 工单可评**，一单一评。

| 项 | 值 |
| --- | --- |
| 权限点 | P035 `service:survey:create_self` |
| 鉴权 | 必需（`self` 档） |
| 实现 | ◐ `app/routers/tickets.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `scoreValue` | int | 是 | 满意度，`1~5` |
| `commentText` | string \| null | 否 | 反馈内容 |

```json
{ "scoreValue": 5, "commentText": "处理很快，态度好。" }
```

**响应字段（`data`）**：`surveyId`（int）。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `INVALID_SCORE` | 评分不在 `1~5` |
| 404 | `TICKET_NOT_FOUND` | 工单不存在或不属于本人 |
| 409 | `TICKET_NOT_CLOSED` | 工单未结案 |
| 409 | `SURVEY_EXISTS` | 已评价过 |

> **G-08（已知死路）**：当前**没有任何端点能关闭工单**（客服侧流转属 M5）。
> 因此本端点在生产链路中暂时无法成功调用——只能对初始化数据里已是 `closed` 的工单生效。

---

### 7.9 权限治理

15 个端点，**全部在 `src/` 新栈**，已接入 RBAC 全局守卫。业务代码内没有任何角色判断——权限要求只声明在 `rbac/binding.py` 的绑定表里。

#### 7.9.1 当前用户权限（`auth`）

#### `GET /api/v1/me/permissions`

查自己的权限点与数据范围。**前端菜单与按钮的唯一依据。**

| 项 | 值 |
| --- | --- |
| 权限点 | —（**不绑权限点**） |
| 鉴权 | 仅身份 |
| 实现 | ✅ `src/rbac/api/auth.py` |

> **为什么不绑权限点**：查自己的权限若还要求先有权限，就形成死锁（PRD 6.3 #14 注）。
> **零角色用户返回 200 + 空数组**，而不是 403 —— 前端需要据此渲染「无任何功能」的空态。

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `userId` | int | 当前用户 ID |
| `nickname` | string \| null | 昵称，顶栏与「当前身份」直接用 |
| `institutionId` | int \| null | 本次请求生效的机构上下文；未指定且无任职机构时为 `null` |
| `institutionName` | string \| null | 生效机构名称 |
| `campusName` | string \| null | 任职校区名称（来自 `staff_profile`；无校区、或学员无职员档案时为 `null`） |
| `institutionContexts` | array | 我可切换的机构列表 |
| `roleCodes` | string[] | 生效角色编码，去重后排序 |
| `roleNames` | string[] | 与 `roleCodes` 同序的角色名 |
| `roles` | array | 生效的角色授予（**含 `scopeId`**，不含节点名 / 授予人） |
| `permissions` | string[] | **生效权限码全集**，已排序去重 |
| `permissionNos` | string[] | 同一批权限的编号（`P001`…），按编号升序 |
| `anonymousPermissions` | string[] | 匿名（未登录）也放行的权限码，恒为 3 条 |
| `anonymousPermissionNos` | string[] | 同上，编号形式 |
| `scopeType` | string | 聚合后的数据范围档位：`self` / `campus` / `institution` / `all` |

> **为什么码与编号都返回**：`permissions` 适合写日志、做鉴权断言（可读）；`permissionNos` 是前端菜单与按钮的索引键（稳定、短）。
> 两者同源同序（都来自同一批 `Permission` 枚举），不会漂移。

`institutionContexts[]`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `institutionId` | int | 机构 ID |
| `institutionName` | string \| null | 机构名称 |
| `active` | bool | 是否为本次请求的生效机构 |

`roles[]`：`grantId`、`roleCode`、`roleName`、`scopeType`、`scopeId`。
与 [8.1 Grant](#81-grant-角色授予) 的完整行相比**少了** `scopeName` / `grantedByName` / `grantedAt` / `revokedAt`：
`/me` 只回答「我持有什么」，展示用的名称与时间由需要列表的端点解析。

**示例（平台超管，节选）**

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "userId": 70001,
    "nickname": "平台超管",
    "institutionId": null,
    "institutionName": null,
    "campusName": "望京校区",
    "institutionContexts": [],
    "roleCodes": ["platform_admin"],
    "roleNames": ["平台超管"],
    "roles": [
      { "grantId": 1, "roleCode": "platform_admin", "roleName": "平台超管", "scopeType": "all", "scopeId": 0 }
    ],
    "permissions": ["course:cohort:read", "course:series:read", "interaction:review:create_self", "..."],
    "permissionNos": ["P001", "P002", "P003", "..."],
    "anonymousPermissions": ["course:cohort:read", "course:series:read", "interaction:review:read"],
    "anonymousPermissionNos": ["P001", "P002", "P003"],
    "scopeType": "all"
  }
}
```

**示例（校区客服）**

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "userId": 70004,
    "nickname": "星辰-客服",
    "institutionId": 1,
    "institutionName": "星辰教育",
    "campusName": "望京校区",
    "institutionContexts": [
      { "institutionId": 1, "institutionName": "星辰教育", "active": true }
    ],
    "roleCodes": ["service"],
    "roleNames": ["客服"],
    "roles": [
      { "grantId": 4, "roleCode": "service", "roleName": "客服", "scopeType": "campus", "scopeId": 1 }
    ],
    "permissions": ["course:cohort:read", "..."],
    "permissionNos": ["P001", "..."],
    "anonymousPermissions": ["course:cohort:read", "course:series:read", "interaction:review:read"],
    "anonymousPermissionNos": ["P001", "P002", "P003"],
    "scopeType": "campus"
  }
}
```

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 404 | `USER_NOT_FOUND_OR_DISABLED` | 用户不存在或已停用 |
| 400 | `INVALID_INSTITUTION_CONTEXT` | `X-Institution-Id` 非数字 |
| 403 | `INVALID_INSTITUTION_CONTEXT` | 机构不在任职范围 / 不存在 / 已停用 |

---

#### 7.9.2 角色管理

#### `POST /api/v1/roles`

创建角色，须声明数据范围。

| 项 | 值 |
| --- | --- |
| 权限点 | P053 `system:role:write` |
| 鉴权 | 必需（`admin` 标记位） |
| 实现 | ✅ `src/rbac/api/admin_roles.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `roleCode` | string | 是 | 角色编码，唯一，≤64 字符。自定义角色建议用业务语义名 |
| `roleName` | string | 是 | 角色名称，≤64 字符 |
| `scopeType` | string | 是 | 该角色的数据范围：`self` / `campus` / `institution` / `all` |
| `maxScopeType` | string \| null | 否 | 数据范围上限，默认等于 `scopeType` |
| `remark` | string \| null | 否 | 备注，≤255 字符 |

```json
{ "roleCode": "auditor", "roleName": "审计员", "scopeType": "institution", "remark": "只读审计" }
```

**响应字段（`data`）**

与 `GET /roles` 的 `list[]` 逐字段一致（`grantCount` 为 `0`、`permissions` 为空数组），
前端拿到就能直接插进表格，不需要再查一次。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `roleId` | int | 角色 ID |
| `roleCode` / `roleName` | string | 编码 / 名称 |
| `scopeType` / `maxScopeType` | string | 数据范围 / 范围上限 |
| `builtin` / `enabled` | bool | 恒为 `false` / `true` |
| `remark` | string \| null | 备注 |
| `grantCount` | int | 恒为 `0`（新建角色还没人持有） |
| `sortNo` | int | 排序号，默认 `100` |
| `permissions` | array | **恒为 `[]`**；元素为 `{ permissionNo, permissionCode }` |
| `permissionCount` | int | 恒为 `0` |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `ROLE_SCOPE_INVALID` | `scopeType` / `maxScopeType` 组合非法，或超出调用者可管理范围 |
| 403 | `FORBIDDEN_PERMISSION` | 缺 P053 |
| 409 | `ROLE_CODE_EXISTS` | 编码已存在 |
| 422 | `VALIDATION_ERROR` | 字段缺失或正则不匹配 |

> 新建角色的 `scopeType` 不能超过操作者自身的可管理档位（校验规则同 `assert_grant_scope_manageable`）。
> `builtin` 恒为 `false`，`sortNo` 默认 `100`。

---

#### `PUT /api/v1/roles/{role_id}`

修改角色名称、数据范围、启停、备注。**编码不可改。**

| 项 | 值 |
| --- | --- |
| 权限点 | P053 `system:role:write` |
| 鉴权 | 必需 |
| 实现 | ✅ `src/rbac/api/admin_roles.py` |

**路径参数**：`role_id`（int，必填）。

**请求体**（全部可选，只传要改的字段）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `roleName` | string \| null | 新名称 |
| `scopeType` | string \| null | 新数据范围 |
| `maxScopeType` | string \| null | 新范围上限 |
| `enabled` | bool \| null | `false` 停用，`true` 启用 |
| `remark` | string \| null | 备注 |

```json
{ "roleName": "高级审计员", "enabled": true }
```

**响应字段（`data`）**：同创建角色。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `ROLE_NOT_FOUND` | 角色不存在 |
| 400 | `ROLE_SCOPE_INVALID` | 新的范围组合非法 |
| 403 | `PLATFORM_ADMIN_REQUIRED` | 尝试停用 `platform_admin` |
| 403 | `FORBIDDEN_PERMISSION` | 缺 P053 |

> **停用即失效（FR-IAM-02）**：停用角色后，持有者的权限在**下一次请求**即失效（缓存即时失效）。
> 授予记录保留不删除，用于审计追溯。

---

#### `GET /api/v1/roles`

角色列表，含当前授权人数。

| 项 | 值 |
| --- | --- |
| 权限点 | P050 `system:role:read` |
| 鉴权 | 必需 |
| 实现 | ✅ `src/rbac/api/admin_roles.py` |

**查询参数**

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `keyword` | string | 否 | 按 `roleCode` 或 `roleName` 模糊搜索 |
| `enabled` | bool | 否 | `true` 只看启用，`false` 只看停用 |
| `pageNo` / `pageSize` | int | 否 | 分页，默认 `1` / `20` |

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `roleId` | int | 角色 ID |
| `roleCode` / `roleName` | string | 编码 / 名称 |
| `scopeType` / `maxScopeType` | string | 数据范围 / 上限 |
| `builtin` | bool | 是否内置（内置角色不可删） |
| `enabled` | bool | 是否启用 |
| `remark` | string \| null | 备注 |
| `grantCount` | int | **有效授予的去重人数**（同人在两个校区持同一角色算 1 人） |
| `sortNo` | int | 排序号 |
| `permissions` | array | 该角色持有的权限点引用 `{ permissionNo, permissionCode }`，按编号升序 —— **一次取回，权限矩阵不必逐角色往返** |
| `permissionCount` | int | 权限点数量（等于 `permissions.length`，供表格列直接用） |

**示例**

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "list": [
      {
        "roleId": 1,
        "roleCode": "student",
        "roleName": "学员",
        "scopeType": "self",
        "maxScopeType": "self",
        "builtin": true,
        "enabled": true,
        "remark": "仅本人数据",
        "grantCount": 2,
        "sortNo": 1
      },
      {
        "roleId": 2,
        "roleCode": "teacher",
        "roleName": "讲师",
        "scopeType": "self",
        "maxScopeType": "campus",
        "builtin": true,
        "enabled": true,
        "remark": "自助域 + 范围内学员档案查看",
        "grantCount": 1,
        "sortNo": 2
      }
    ],
    "pageNo": 1,
    "pageSize": 2,
    "total": 8
  }
}
```

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 403 | `FORBIDDEN_PERMISSION` | 缺 P050 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |

---

#### `GET /api/v1/roles/{role_id}`

角色详情，含权限点清单（只看编号与编码，不含名称）。

| 项 | 值 |
| --- | --- |
| 权限点 | P050 `system:role:read` |
| 鉴权 | 必需 |
| 实现 | ✅ `src/rbac/api/admin_roles.py` |

**响应字段（`data`）**：列表项的全部字段，外加

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `permissions` | array | 该角色持有的权限点，按 `permissionNo` 升序 |

`permissions[]`：`{ "permissionNo": "P004", "permissionCode": "user:profile:read_self" }`。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `ROLE_NOT_FOUND` | 角色不存在 |

> 需要权限点的**名称与域**时，用 `GET /permissions` 拿全量目录自行关联——本端点刻意只回编号与编码，避免响应随权限表增长而膨胀。

---

#### `PUT /api/v1/roles/{role_id}/permissions`

全量覆盖角色权限。**提交的集合即最终集合**：提交 20 点、原 30 点，则 10 个差集被解除。

| 项 | 值 |
| --- | --- |
| 权限点 | P051 `system:role:update_permissions` |
| 鉴权 | 必需 |
| 实现 | ✅ `src/rbac/api/admin_roles.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `permissionCodes` | string[] | 是 | 目标权限码全集；传空数组表示**清空该角色的全部权限** |

```json
{ "permissionCodes": ["course:series:read", "course:cohort:read", "system:role:read"] }
```

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `added` | string[] | 本次新增的权限码（排序） |
| `removed` | string[] | 本次移除的权限码（排序） |
| `total` | int | 覆盖后该角色持有的权限点总数 |

```json
{ "code": 0, "message": "ok", "data": { "added": ["system:role:read"], "removed": [], "total": 3 } }
```

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `PERMISSION_NOT_FOUND` | 提交了不存在的权限码（报文里给出前 5 个） |
| 403 | `PLATFORM_ADMIN_REQUIRED` | 目标是 `platform_admin`（其权限集由内置矩阵保证，不支持改写） |
| 403 | `SELF_GRANT_FORBIDDEN` | 目标角色是**操作者自己持有**的角色 |
| 404 | `ROLE_NOT_FOUND` | 角色不存在 |

> **校验顺序**：先判超管不可改写，再判「不可改自己所持角色」。
> 对超管本人来说两条都成立，优先报 `PLATFORM_ADMIN_REQUIRED` 更能说清原因。
>
> **幂等性（FR-IAM-03）**：同一份 `permissionCodes` 重复提交，第二次 `added` 与 `removed` 均为空数组。
>
> **生效时延（FR-IAM-27）**：提交成功后立即失效权限缓存，**下一次请求即生效**，无需重启、无需等 60 秒。

---

#### 7.9.3 账号与角色授予

#### `POST /api/v1/users`

创建用户。**新用户默认只授予 `student`**（P2/P3 权限点绝不默认赠送）。

| 项 | 值 |
| --- | --- |
| 权限点 | P046 `system:user:create` |
| 鉴权 | 必需（受数据范围约束） |
| 实现 | ✅ `src/rbac/api/admin_users.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `nickname` | string | 是 | 昵称，≤64 字符，不可全空白 |
| `mobile` | string \| null | 条件 | 手机号，`6~20` 位数字/`+`/`-`/空格；**与 `email` 至少提供一个** |
| `email` | string \| null | 条件 | 邮箱，≤128 字符 |
| `realName` | string \| null | 否 | 真实姓名，≤64 字符 |
| `gender` | string \| null | 否 | `male` / `female` / `unknown` |
| `institutionId` | int \| null | 否 | 目标机构，必须在可管理范围内（`≥1`） |
| `campusId` | int \| null | 否 | 目标校区，必须在可管理范围内（`≥1`） |

```json
{ "nickname": "新生小李", "mobile": "13700000001", "realName": "李同学", "gender": "female", "institutionId": 1 }
```

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `userId` | int | 新用户 ID |
| `nickname` | string | 昵称 |
| `roles` | array | 初始授予，恒为一条 `student` / `self` / `0` |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `USER_CONTACT_REQUIRED` | 手机号与邮箱都没提供 |
| 409 | `USER_CONTACT_EXISTS` | 手机号或邮箱已被占用（**全局唯一**） |
| 404 | `NOT_FOUND` | `institutionId` / `campusId` 不存在，或不在可管理范围 |
| 409 | `ROLE_IN_USE` | 内置 `student` 角色被停用，无法授予 |
| 422 | `VALIDATION_ERROR` | `nickname` 为空、手机号格式不符、传了未声明字段 |

> **越范围创建返回 404 而非 403**（FR-IAM-06）：与数据权限的隐藏存在性策略一致。
> **不接受的字段**：`roleCodes`。入参根本没有这个字段，传了会因 `extra="forbid"` 直接 422 ——
> 这是刻意的：合并「建账号」与「授权」会让一次创建携带任意权限。

---

#### `GET /api/v1/users`

用户列表。**`total` 与明细共用同一套数据范围条件**（FR-IAM-23）。

| 项 | 值 |
| --- | --- |
| 权限点 | P047 `system:user:read` |
| 鉴权 | 必需（受数据范围约束） |
| 实现 | ✅ `src/rbac/api/admin_users.py` |

**查询参数**

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `keyword` | string | 否 | 按昵称 / 真实姓名 / 手机号 / 邮箱模糊搜索 |
| `roleCode` | string | 否 | 只列出持有该角色（有效授予）的用户 |
| `enabled` | bool | 否 | 启用 / 停用筛选 |
| `institutionId` | int | 否 | 按职员所属机构筛选 |
| `pageNo` / `pageSize` | int | 否 | 分页 |

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `userId` | int | 用户 ID |
| `nickname` / `realName` | string / string \| null | 昵称 / 真实姓名 |
| `mobile` / `email` | string \| null | 联系方式 |
| `gender` | string \| null | 性别 |
| `enabled` | bool | 是否启用 |
| `institutionId` | int \| null | 职员所属机构；学员无职员档案时为 `null` |
| `institutionName` | string \| null | 机构名称（已解析，不必二次查字典） |
| `campusId` | int \| null | 所属校区 |
| `campusName` | string \| null | 校区名称 |
| `createdAt` | `YYYY-MM-DD HH:mm:ss` | 创建时间 |
| `roles` | array | **仅有效授予**，元素结构与详情一致（含 `scopeName` / `grantedByName` / `grantedAt` / `revokedAt`） |
| `roleCodes` | string[] | 生效角色编码，去重排序 |
| `roleNames` | string[] | 与 `roleCodes` 同序的角色名 |
| `scopeType` | string \| null | 该用户最宽的数据范围；**无生效授予时为 `null`**（不是 `self`，避免被误读为已授权） |

**示例**

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "list": [
      {
        "userId": 70009,
        "nickname": "辰光-学员",
        "realName": "林同学",
        "mobile": "13800000009",
        "email": "lin@demo.local",
        "gender": "male",
        "enabled": true,
        "institutionId": null,
        "institutionName": null,
        "campusId": null,
        "campusName": null,
        "createdAt": "2026-12-01 09:00:00",
        "roles": [
          {
            "grantId": 9,
            "roleCode": "student",
            "roleName": "学员",
            "scopeType": "self",
            "scopeId": 0,
            "scopeName": null,
            "grantedAt": "2026-12-01 09:00:00",
            "grantedBy": null,
            "grantedByName": null,
            "revokedAt": null,
            "revokeReason": null
          }
        ],
        "roleCodes": ["student"],
        "roleNames": ["学员"],
        "scopeType": "self"
      }
    ],
    "pageNo": 1,
    "pageSize": 2,
    "total": 10
  }
}
```

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 403 | `FORBIDDEN_PERMISSION` | 缺 P047 |

> **可见范围的实现约定（需知悉）**：`self` 档只见自己；`campus` 档见本校区职员；`institution` 档见本机构职员；
> **学员档案用户对所有管理档位均可见**。原因：`student_profile` 没有 `institution_id` 列，
> 若把学员排除，机构管理者就永远无法给学员授角色（与 PRD 6.3 #11 冲突）。
> 风险评估：学员只持 `self` 档权限，跨机构可见不产生数据越权。详见 [10. 已知问题](#10-已知问题与实现偏离)。

---

#### `GET /api/v1/users/{user_id}`

用户详情。与列表项同构，但 `roles` **包含已撤销的授予**。

| 项 | 值 |
| --- | --- |
| 权限点 | P047 `system:user:read` |
| 鉴权 | 必需 |
| 实现 | ✅ `src/rbac/api/admin_users.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `userId` | int | 用户 ID |
| `nickname` / `realName` | string / string \| null | 昵称 / 真实姓名 |
| `mobile` / `email` | string \| null | 联系方式 |
| `gender` | string \| null | 性别 |
| `enabled` | bool | 是否启用 |
| `institutionId` / `institutionName` | int \| null / string \| null | 职员所属机构（学员为 `null`） |
| `campusId` / `campusName` | int \| null / string \| null | 所属校区 |
| `createdAt` | `YYYY-MM-DD HH:mm:ss` | 创建时间 |
| `roles` | array | **有效与已撤销都在此**，用 `revokedAt` 区分；元素见 [8.1](#81-grant-角色授予)，`scopeName` 与 `grantedByName` 均已解析 |
| `roleCodes` / `roleNames` | string[] | 仅**生效**授予的角色（已撤销的不计入） |
| `scopeType` | string \| null | 最宽数据范围；无生效授予时为 `null` |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 404 | `USER_NOT_FOUND` | 用户不存在或不在可见范围 |

---

#### `PATCH /api/v1/users/{user_id}/status`

启用 / 停用用户。

| 项 | 值 |
| --- | --- |
| 权限点 | P048 `system:user:update_status` |
| 鉴权 | 必需 |
| 实现 | ✅ `src/rbac/api/admin_users.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `enabled` | bool | 是 | `true` 启用 / `false` 停用 |
| `reason` | string \| null | 否 | 操作原因，写入审计 `detail`，≤255 字符 |

```json
{ "enabled": false, "reason": "离职" }
```

**响应字段（`data`）**：`{ "userId": 70009, "enabled": false }`。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | 尝试**停用自己**的账号 |
| 404 | `USER_NOT_FOUND` | 用户不存在或不在可见范围 |
| 409 | `LAST_ADMIN_PROTECTED` | 停用后启用态超管数将变为 0 |

> **停用后的行为（FR-IAM-10）**：该用户任何请求返回 404 `USER_NOT_FOUND_OR_DISABLED`。
> 角色授予记录**保留不删除**，用于审计追溯。

---

#### `GET /api/v1/users/{user_id}/roles`

查看用户角色，**有效与已撤销分开返回**。

| 项 | 值 |
| --- | --- |
| 权限点 | P049 `system:user:assign_role` |
| 鉴权 | 必需 |
| 实现 | ✅ `src/rbac/api/admin_users.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `userId` | int | 用户 ID |
| `active` | array | 有效授予（`revokedAt` 为 `null`） |
| `revoked` | array | 已撤销授予（`revokedAt` 有值） |

两个数组的元素同构，见 [8.1 Grant](#81-grant-角色授予)。

**示例**

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "userId": 70004,
    "active": [
      { "grantId": 4, "roleCode": "service", "roleName": "客服", "scopeType": "campus", "scopeId": 1, "grantedAt": "2026-12-01 09:00:00", "grantedBy": null, "revokedAt": null, "revokeReason": null }
    ],
    "revoked": []
  }
}
```

> **返回值恒为 200**，即使两个数组都为空。不要用 404 表达「没有角色」。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |
| 404 | `USER_NOT_FOUND` | 用户不存在或不在可见范围 |


---

#### `POST /api/v1/users/{user_id}/roles`

授予角色。每条授予须携带生效组织节点。

| 项 | 值 |
| --- | --- |
| 权限点 | P049 `system:user:assign_role` |
| 鉴权 | 必需 |
| 实现 | ✅ `src/rbac/api/admin_users.py` |

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `roleCode` | string | 是 | 角色编码，角色须存在且**未停用** |
| `scopeType` | string \| null | 否 | 数据范围；默认取角色自身的 `scopeType` |
| `scopeId` | int \| null | 否 | 组织节点 ID（校区 ID / 机构 ID）；`self` 档传 `0` 或不传 |

```json
{ "roleCode": "service", "scopeType": "campus", "scopeId": 1 }
```

**响应字段（`data`）**

返回**完整的授予行**，与 `GET /users/{user_id}` 的 `roles[]` 逐字段一致 ——
写响应与读响应同构，前端不必为「刚建的那条」写特例。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `grantId` | int | 授予记录 ID（撤销时用） |
| `roleCode` / `roleName` | string | 角色编码 / 名称 |
| `scopeType` | string | 生效数据范围 |
| `scopeId` | int | 组织节点 ID |
| `scopeName` | string \| null | 节点名称（校区名 / 机构名）；`self` 档为 `null` |
| `grantedAt` | `YYYY-MM-DD HH:mm:ss` | 授予时间 |
| `grantedBy` / `grantedByName` | int \| null / string \| null | 授予人 ID / 昵称 |
| `revokedAt` | `YYYY-MM-DD HH:mm:ss` \| null | **新建授予恒为 `null`**（`9999-12-31 23:59:59` 哨兵在序列化时已换成 `null`） |
| `revokeReason` | string \| null | 撤销原因 |

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "grantId": 12,
    "roleCode": "student",
    "roleName": "学员",
    "scopeType": "self",
    "scopeId": 0,
    "scopeName": null,
    "grantedAt": "2026-12-08 16:41:20",
    "grantedBy": 70001,
    "grantedByName": "平台超管",
    "revokedAt": null,
    "revokeReason": null
  }
}
```

> **`revokedAt` 为什么不能省**：早期版本只回 `grantId/roleCode/scopeType/scopeId` 四个字段，
> 前端拿 `revokedAt === null` 判断「是否生效」，字段缺席时得到 `undefined`，
> 刚授出去的角色会被判成已撤销。字段必须存在且为 `null`。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 403 | `SELF_GRANT_FORBIDDEN` | **给自己授角色**（不可自我提权） |
| 400 | `ROLE_SCOPE_INVALID` | `scope_id` 不在调用者可管理范围 |
| 404 | `USER_NOT_FOUND` | 目标用户不存在或不在可见范围 |
| 404 | `ROLE_NOT_FOUND` | 角色编码不存在 |
| 409 | `ROLE_IN_USE` | 角色已停用，不能授予 |
| 409 | `GRANT_ALREADY_EXISTS` | 该用户已持有**同角色 + 同 scope_id** 的授予 |

> **档位不能越过可管理范围（关键安全规则）**：`campus` 档操作者即使能反查到校区所属机构，
> **也不能**按机构授予 —— 否则校区客服就能给自己（或同伙）授机构级角色。
> 判定依据是**档位**，不是「能反查到哪个机构」。
>
> **同一角色可在不同 `scope_id` 上重复授予**（一人在两个校区当客服 = 两条授予），
> 因而 `grantCount` 统计的是**去重人数**而非授予条数。

---

#### `DELETE /api/v1/users/{user_id}/roles/{grant_id}`

撤销角色。**软撤销**：置 `revoked_at`，不删记录。

| 项 | 值 |
| --- | --- |
| 权限点 | P049 `system:user:assign_role` |
| 鉴权 | 必需 |
| 实现 | ✅ `src/rbac/api/admin_users.py` |

**路径参数**

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `user_id` | int | 是 | 目标用户 ID |
| `grant_id` | int | 是 | 授予记录 ID（来自 `POST` 响应或 `GET .../roles`） |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `grantId` | int | 授予记录 ID |
| `revokedAt` | `YYYY-MM-DD HH:mm:ss` | 撤销时间 |

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 403 | `SELF_GRANT_FORBIDDEN` | **撤销自己的角色** |
| 404 | `USER_NOT_FOUND` | 目标用户不存在或不在可见范围 |
| 404 | `GRANT_NOT_FOUND` | 授予记录不存在或**已撤销** |
| 409 | `LAST_ADMIN_PROTECTED` | 撤销后启用态超管数将变为 0 |

> **撤销后立即失效**：写库后立刻失效权限缓存，用户的下一次请求即按新权限判定。
>
> **并发保护**：「计数 + 撤销」在同一把锁内完成，避免两个并发撤销都读到「还有 2 个超管」。
> 该锁是**进程级**的，多 worker 部署时失效 —— 上线切 MySQL 前必须换成 `SELECT ... FOR UPDATE`（见 [10.2](#102-上线前必须解决的两项硬阻塞)）。

---

#### 7.9.4 权限目录与审计

#### `GET /api/v1/permissions`

权限点清单，按域分组。**数据源是 `sys_permission` 表**，反映库中真实状态。

| 项 | 值 |
| --- | --- |
| 权限点 | P052 `system:permission:read` |
| 鉴权 | 必需 |
| 实现 | ✅ `src/rbac/api/admin_catalog.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `total` | int | 权限点总数（当前 54） |
| `domains` | array | 按域分组，**域顺序固定** |

`domains[]`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `domain` | string | 域代号，固定顺序：`course` → `marketing` → `trade` → `learning` → `interaction` → `service` → `user` → `system` |
| `permissions` | array | 该域下的权限点，按 `permissionNo` 升序 |

`permissions[]` 元素：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `permissionNo` | string | 编号，`P001`~`P054` |
| `permissionCode` | string | 权限码，`<域>:<资源>:<动作>` |
| `permissionName` | string | 中文名称 |
| `domain` / `resource` / `action` | string | 三元组拆解 |
| `anonymous` | bool | 是否允许匿名 |
| `self` | bool | 是否 `self` 档（须叠加 `user_id` 过滤） |
| `scope` | bool | 是否受数据范围约束 |
| `admin` | bool | 是否管理域权限点 |
| `enabled` | bool | 是否启用（`yn=1`） |

**示例**

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "total": 54,
    "domains": [
      {
        "domain": "course",
        "permissions": [
          {
            "permissionNo": "P001",
            "permissionCode": "course:series:read",
            "permissionName": "课程系列读取",
            "domain": "course",
            "resource": "series",
            "action": "read",
            "anonymous": true,
            "self": false,
            "scope": false,
            "admin": false,
            "enabled": true
          }
        ]
      }
    ]
  }
}
```

> **为什么读表而不是读代码常量**：本端点是对外的注册表视图，必须反映库中真实状态。
> 库与代码不一致时，由**启动自检报错**拦下，而不是在这里用常量掩盖。

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 401 | `MISSING_USER_ID` / `INVALID_USER_ID` | 身份缺失或非数字 |
| 403 | `FORBIDDEN_PERMISSION` | 缺对应权限点 |
| 403 | `NO_ROLE_ASSIGNED` | 用户无任何生效角色 |


---

#### `GET /api/v1/auth-audit-logs`

鉴权审计查询。记录每次**拒绝**与每次**管理类写操作**。

| 项 | 值 |
| --- | --- |
| 权限点 | P054 `system:audit_log:read` |
| 鉴权 | 必需 |
| 实现 | ✅ `src/rbac/api/admin_audit.py` |

**查询参数**

| 名称 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `userId` | int | 否 | 按操作/被拒用户筛选 |
| `result` | string | 否 | `allow` / `deny`；其他值返回 400 |
| `from` | string | 否 | 起始时间（闭区间），`YYYY-MM-DD HH:mm:ss` |
| `to` | string | 否 | 结束时间（**闭区间**），`YYYY-MM-DD HH:mm:ss` |
| `pageNo` / `pageSize` | int | 否 | 分页；按时间倒序、ID 倒序 |

**响应字段（`list[]`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `auditId` | int | 审计记录 ID |
| `userId` | int \| null | 相关用户 ID（未携带身份头时为 `null`） |
| `userName` | string \| null | 相关用户的昵称，**批量反查**自 `sys_user`；用户已删除或匿名访问时为 `null` |
| `institutionId` | int \| null | 机构上下文 |
| `requestId` | string \| null | 与响应头 `X-Request-Id` 同值，可串联日志 |
| `httpMethod` / `pathTemplate` | string | 方法 / **路由模板**（不含真实 ID，便于聚合） |
| `requiredPermission` | string \| null | 该端点要求的权限码 |
| `result` | string | `allow` / `deny` |
| `denyType` | string \| null | 拒绝类型：`missing_permission` / `no_role` / `user_disabled` 等 |
| `detail` | string \| null | 明细；写操作为 JSON 字符串，含变更前后差异 |
| `clientIp` | string \| null | 客户端 IP |
| `createdAt` | `YYYY-MM-DD HH:mm:ss` | 发生时间 |

**示例**

```json
{
  "code": 0,
  "message": "ok",
  "data": {
    "list": [
      {
        "auditId": 5,
        "userId": 70004,
        "institutionId": 1,
        "requestId": "req-demo-0005",
        "httpMethod": "GET",
        "pathTemplate": "/api/v1/auth-audit-logs",
        "requiredPermission": "system:audit_log:read",
        "result": "deny",
        "denyType": "missing_permission",
        "detail": "缺 system:audit_log:read",
        "clientIp": "127.0.0.1",
        "createdAt": "2026-12-01 11:25:00"
      }
    ],
    "pageNo": 1,
    "pageSize": 1,
    "total": 5
  }
}
```

`detail` 在管理类写操作中的形态（FR-IAM-26，差异可读）：

```json
{
  "action": "overwrite_role_permissions",
  "before": { "count": 30 },
  "after": { "count": 20, "added": [], "removed": ["system:role:write", "..."] }
}
```

**错误**

| HTTP | 错误码 | 场景 |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | `result` 不是 `allow` / `deny` |
| 400 | `BAD_REQUEST` | `from` / `to` 不是合法的 `YYYY-MM-DD HH:mm:ss` |

> 审计表**只追加、无 `yn` 列**，查询不带软删条件。
> `to` 是**闭区间**上界（`<=`），与 `from` 的 `>=` 对称。

---

### 7.10 健康检查

#### `GET /health`

存活探测。**无 `/api/v1` 前缀，不参与鉴权。**

| 项 | 值 |
| --- | --- |
| 权限点 | — |
| 鉴权 | 无（守卫豁免） |
| 实现 | ✅ `src/main.py` |

**响应字段（`data`）**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `status` | string | 恒为 `ok` |

```json
{ "code": 0, "message": "ok", "data": { "status": "ok" } }
```

> 当前实现只做存活探测，**不检查数据库连通性**。就绪探针（`/ready`）尚未提供，
> 容器编排若需要依赖数据库的 readiness 判定，需另行补充。

---

## 8. 数据模型（复用对象）

多个端点共用的响应结构，集中定义一次，详情章节按名引用。

### 8.1 Grant 角色授予

出现在 `GET /me/permissions` 的 `roles[]`、`GET /users` 的 `roles[]`、`GET /users/{id}` 的 `roles[]`、
`GET /users/{id}/roles` 的 `active[]` / `revoked[]`、以及 `POST /users/{id}/roles` 的响应。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `grantId` | int | 授予记录 ID |
| `roleCode` | string | 角色编码 |
| `roleName` | string | 角色中文名 |
| `scopeType` | string | 该条授予的生效数据范围 |
| `scopeId` | int | 组织节点 ID；`self` 档为 `0` |
| `scopeName` | string \| null | 节点名称（校区名 / 机构名）；`self` 档为 `null` |
| `grantedAt` | `YYYY-MM-DD HH:mm:ss` | 授予时间 |
| `grantedBy` | int \| null | 操作人用户 ID；初始化数据为 `null` |
| `grantedByName` | string \| null | 操作人昵称（批量反查，避免前端逐条查人） |
| `revokedAt` | `YYYY-MM-DD HH:mm:ss` \| null | 撤销时间；**`null` 表示生效中**（库里存 `9999-12-31 23:59:59` 哨兵，序列化时换成 `null`） |
| `revokeReason` | string \| null | 撤销原因 |

> **两种形态**：`GET /me/permissions` 的 `roles[]` 是**精简形态**（`grantId` / `roleCode` / `roleName` / `scopeType` / `scopeId`），
> 只回答「我持有什么」；其余端点返回完整 11 字段，含节点名与授予人。
> `POST /users/{id}/roles` 的写响应与读响应**同构**，是完整 11 字段。

### 8.2 myEnrollment 报名链路

出现在 `GET /series` 的 `myEnrollments[]`、`GET /series/{id}/cohorts` 的 `myEnrollment`、`GET /cohorts/{id}` 的 `myEnrollment`。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `cohortId` / `cohortName` / `cohortCode` | int / string / string | 班次 |
| `orderId` / `orderNo` / `orderStatusCode` | int / string / string | 订单 |
| `orderItemId` / `orderItemStatusCode` | int / string | 订单明细 |
| `itemName` | string | 明细名称 |
| `payableAmount` | number | 明细应付 |
| `enrollStatusCode` | string | 报名状态 |
| `enrollAt` | `YYYY-MM-DD HH:mm:ss` | 报名时间 |

**用途**：这条结构让「课程页 → 我已报名 → 订单」单次请求完成，不必先查订单列表（PRD 3.1 链路穿透规则）。

### 8.3 OrderItem 订单明细

出现在 `GET /orders` 的 `orderItems[]`、`GET /orders/{id}`、`POST /orders`、订单上下文与工单的 `order.orderItems[]`。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `orderItemId` | int | 明细 ID。**退款申请与工单的必需入参** |
| `orderId` | int | 所属订单 |
| `studentId` | int | 学员档案 ID |
| `cohortId` / `cohortName` / `cohortCode` | int / string / string | 班次 |
| `seriesId` / `seriesName` | int / string | 系列 |
| `deliveryModeCode` / `coverUrl` | string / string \| null | 授课方式 / 封面 |
| `orderItemStatusCode` | string | 明细状态 |
| `itemName` | string | 明细名称 |
| `unitPrice` | number | 单价 |
| `discountAmount` | number | 优惠额 |
| `payableAmount` | number | 应付额 |

### 8.4 OrderContext 订单上下文

出现在 `POST /orders/{id}/payments` 的 `order`、`GET /payments/{id}` 的 `order`、退款与工单的 `order`。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `orderId` / `orderNo` / `orderStatusCode` | int / string / string | 订单标识与状态 |
| `studentId` | int | 学员档案 ID |
| `payableAmount` / `paidAmount` | number | 应付 / 已付 |
| `orderItems` | array | 明细数组，结构见 [8.3](#83-orderitem-订单明细) |

> 有了它，「支付单 → 订单 → 明细 → 班次 → 系列」与反向追溯都无需二次请求。

### 8.5 RefundRequest 退款申请

`POST /order-items/{id}/refund-requests`、`GET /refund-requests`、`GET /refund-requests/{id}`。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `refundRequestId` / `refundNo` | int / string | 退款标识 |
| `orderId` / `orderItemId` / `studentId` | int | 关联标识 |
| `refundStatusCode` | string | 退款状态 |
| `applyAmount` / `approvedAmount` | number | 申请 / 已批金额 |
| `appliedAt` / `approvedAt` / `refundedAt` | 时间 \| null | 三个时间点 |
| `order` | object | 订单上下文（[8.4](#84-ordercontext-订单上下文)） |

### 8.6 Ticket 工单

`GET /service-tickets`、`POST /service-tickets`、`GET /service-tickets/{id}`。

**列表与创建响应的基础字段**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ticketId` / `ticketNo` | int / string | 工单标识 |
| `ticketType` / `ticketStatus` | string | 类型 / 状态 |
| `title` | string | 标题 |
| `openedAt` | `YYYY-MM-DD HH:mm:ss` | 提交时间 |
| `order` | object | 订单上下文，仅挂了订单时出现 |
| `refundRequest` | object | `refundRequestId` / `refundNo` / `refundStatusCode` / `applyAmount` |

**详情额外字段**：`ticketContent`、`refundRequestId`、`closedAt`。

### 8.7 分页外壳 `Paged<T>`

```json
{ "list": [], "pageNo": 1, "pageSize": 20, "total": 0 }
```

见 [3.3 分页](#33-分页)。**注意**：`GET /coupons/available`、`GET /cart/items`、`GET /series/{id}/cohorts`、
`GET /me/cohorts/{id}/sessions`、`GET /videos/{id}/chapters`、`GET /service-tickets/{id}/follow-records`
这 6 个端点的 `data` 是**裸数组**，没有外壳。

### 8.8 错误外壳

```json
{ "code": "ERROR_CODE", "message": "中文说明", "data": null }
```

见 [3.1](#31-统一响应包)、[5](#5-错误码总表)。

---

## 9. 枚举与状态机

### 9.1 枚举全表

| 用途 | 取值 |
| --- | --- |
| 授课方式 `deliveryModeCode` | `online_live` / `offline_face_to_face` / `online_recorded` |
| 订单状态 `orderStatusCode` | `pending` / `paid` / `completed` / `cancelled` / `partial_refunded` / `refunded` |
| 支付状态 `paymentStatusCode` | `pending` / `paid` / `failed` / `closed` / `partial_refunded` / `refunded` |
| 支付渠道 `paymentChannelCode` | `wechat_pay` / `alipay` / `bank_card` |
| 退款状态 `refundStatusCode` | `pending` / `approved` / `refunded` / `rejected` |
| 退款类型 `refundType` | `personal_reason` / `course_unsatisfied` / `schedule_conflict` / `duplicate_purchase` |
| 报名状态 `enrollStatusCode` | `active` / `completed` / `cancelled` / `refunded` |
| 考勤状态 `attendanceStatusCode` | `pending` / `present` / `absent` / `leave` / `late` |
| 作业提交状态 | `submitted` / `expired_unsubmitted` |
| 考试作答状态 `attemptStatus` | `not_started` / `in_progress` / `submitted` / `absent` / `timeout` |
| 优惠券类型 `couponType` | `discount`（折扣） / `amount`（满减） |
| 领券状态 `receiveStatusCode` | `unused` / `used` / `expired` |
| 工单类型 `ticketType` | `after_sales` / `complaint` / `refund` |
| 工单状态 `ticketStatus` | `pending` / `in_progress` / `closed` |
| 优先级 `priorityLevel` | `low` / `medium` / `high` / `urgent` |
| 工单来源 `ticketSource` | `user_app` / `customer_service` |
| 咨询渠道 `consultChannel` | `phone` / `online_chat` / `wechat` / `offline_visit` |
| 加购/收藏来源 | `series_detail` / `search_result` / `recommendation` / `activity_page` |
| 数据范围 `scopeType` | `self` / `campus` / `institution` / `all` |
| 审计结果 `result` | `allow` / `deny` |
| 性别 `gender` | `male` / `female` / `unknown` |

> **BR-06：枚举无数据库级约束**。所有枚举都是 `VARCHAR` + 注释，非法值**可以落库**（已实际发生）。
> 因此校验只在应用层做，读数据时不要假设取值一定在表内。

### 9.2 状态机

| 对象 | 流转 | 触发 |
| --- | --- | --- |
| 订单 | `pending` → `paid` → `completed` | 支付回调 / 完课 |
| | `pending` → `cancelled` | 用户取消 |
| | `paid` → `partial_refunded` / `refunded` | 退款完成 |
| 支付 | `pending` → `paid` / `failed` / `closed` | 回调结果 / 用户关闭 |
| | `paid` → `partial_refunded` / `refunded` | 退款完成 |
| 退款 | `pending` → `approved` → `refunded` | 审批 / 打款（**端点属 M5**） |
| | `pending` → `rejected` | 审批拒绝（**端点属 M5**） |
| 工单 | `pending` → `in_progress` → `closed` | 受理 / 结案（**端点属 M5**） |
| 报名 | `active` → `completed` | 完课 |
| | `active` → `cancelled` / `refunded` | 退课 / 退款 |
| 领券 | `unused` → `used` | 支付成功 |
| | `unused` → `expired` | 到期 |

### 9.3 不可协商的业务规则

| 编号 | 规则 | 对接口的影响 |
| --- | --- | --- |
| BR-01 | 金额恒等：`total - discount = payable`，明细合计 = 订单合计 | 试算与下单响应必须自洽，可据此断言 |
| BR-02 | 学习权限唯一凭据是 `student_cohort_rel`（非 `cancelled` / `refunded`） | 学习类端点无报名关系即 404，**不看订单状态** |
| BR-03 | 退款必挂 `order_item` + `payment_record`；同明细不允许处理中重复申请 | 退款端点会校验支付存在性 |
| BR-04 | 退款类工单必须关联 `refund_request_id` 且与 `order_item_id` 一致 | 工单创建会返回 `INVALID_REFUND_LINK` / `REFUND_MISMATCH` |
| BR-05 | 一单一明细（当前实现 1:1） | `orderItems` 恒为 1 条，但**按数组处理**以便未来合并支付 |
| BR-06 | 枚举无数据库约束 | 见上 |

---

## 10. 已知问题与实现偏离

本节记录**文档撰写过程中实测确认**的问题。全部为事实描述，非推测。

### 10.1 契约层缺陷

| 编号 | 问题 | 影响 | 建议 |
| --- | --- | --- | --- |
| Q-02 | `GET /coupons/available` 名为分页、实为裸数组 + 硬编码 `LIMIT 50` | 超过 50 张券不可见；前端无法用统一分页组件 | M4 改为标准分页 |
| Q-03 | 支付回调**未在事务内建立报名关系** | 付款成功但学不了（`student_cohort_rel` 缺失） | 高优修复，属主链路断点 |
| Q-04 | 响应包 `code` 成功为 `int 0`、失败为 `string` | 客户端严格比较会误判 | 消费方按 HTTP 状态判定；长期统一为 `string` |
| Q-05 | 分页响应回显**请求原值**而非夹逼后的值 | 用 `pageNo × pageSize` 反推偏移会错 | 只信 `total`，不自算偏移 |
| Q-08 | `GET /me/cohorts/{id}` 的 `serviceEndAt` 恒为 `null` | 无法展示服务期 | M4 补齐 |
| **F-04** | **422 响应的 `message` 泄露服务端源码绝对路径与行号** | 信息泄露；且报文随代码布局变化，不可作为契约 | `src/` **已修复**（2026-12-08）；旧 `app/` 的 52 条待随 F-01 迁移时同步 |
| G-07 | 退款审批/打款无端点 | 退款永远停在 `pending` | M5 |
| G-08 | 工单无法关闭 | 满意度端点无法成功调用 | M5 |
| — | `MISSING_USER_ID` 在评价列表端点返回 **400**，其余返回 **401** | 客户端拦截器需特判 | 统一为 401 |
| — | `PAYMENT_NOT_FOUND` 在回调中返回 **409**、在支付查询中返回 **404** | 同上 | 统一为 404 |

#### F-04：422 报文泄露源码路径

> **状态**：`src/` 的 16 条路由**已修复**（2026-12-08）。旧 `app/` 的 52 条仍是旧行为，
> 待随 F-01 一并迁移时处理（`app/main.py:70` 同样是 `str(exc)`）。

修复前的实测行为（`POST /api/v1/roles`，请求体含非法 `scopeType`）：

```json
{
  "code": "VALIDATION_ERROR",
  "message": "2 validation errors:\n  {'type': 'missing', 'loc': ('body', 'roleCode'), ...}\n\n  File \"D:\\\\study\\\\Education\\\\edu-data\\\\src\\\\rbac\\\\api\\\\admin_roles.py\", line 84, in create_role\n    POST /api/v1/roles",
  "data": null
}
```

`message` 里出现了**绝对路径、文件名、行号、函数名**。成因：异常处理器对 `RequestValidationError` 直接
`str(exc)` 输出。这违反「不向客户端暴露堆栈」的基本要求，同时使 422 报文不可作为稳定契约（改代码就变）。

**修复后的行为**——逐条给出「字段：原因」，路径与行号不再出现：

```json
{
  "code": "VALIDATION_ERROR",
  "message": "body.nickname：不能为空；body.mobile：格式不合法",
  "data": null
}
```

`src/main.py` 的 `handle_validation_error` 把 Pydantic 的 `type` 映射成中文原因
（`missing` → 必填、`string_pattern_mismatch` → 格式不合法……），未命中的类型退回 Pydantic 自带的
`msg`（它只描述约束、不含路径）。`data` 仍恒为 `null`，未引入 `data.errors` 结构——那会改变
「失败响应 `data` 为 `null`」的既有约定，不值得为一条错误信息破例。

回归测试 `test_validation_error_does_not_leak_source_path` 会断言 `message` 中不含
`.py`、`File `、`line ` 与非中文路径分隔符，谁改回 `str(exc)` 这条就会红。

> 本文档如实记录当前行为（见各端点的 422 说明），但**不应把该 `message` 的具体措辞写进任何前端逻辑**——
> 它是给人读的提示，不是契约字段。需要机器判断时只看 HTTP 422 与 `code`。

### 10.2 上线前必须解决的两项硬阻塞

| # | 问题 | 后果 | 解法 |
| --- | --- | --- | --- |
| 1 | `docs/design/db/script.sql` 是 **SQLite 3 方言**（`INTEGER PRIMARY KEY AUTOINCREMENT`、`PRAGMA`、`TEXT` 存时间） | 直接拿到 MySQL 8 上无法执行 | 按 `docs/design/db/database-design.md` 第 9 章的移植矩阵重新生成 MySQL 版 DDL |
| 2 | 「最后一个超管」保护用的是**进程级锁** | uvicorn 多 worker / gunicorn 下保护完全失效，可并发撤销出 0 个超管 | 改用 `SELECT ... FOR UPDATE` 行锁 |

另有两项需随迁移处理：`db.bootstrap` 只支持 SQLite；应用时区须与库的 `time_zone` 对齐，否则 `9999-12-31 23:59:59` 哨兵会因换算偏移。

### 10.3 迁移期缺口：旧栈未接入 RBAC

**这是当前最重要的架构事实**：

```text
src/（新栈，8001）  15 个 RBAC 端点 + /health  →  经全局守卫，权限点 + 数据范围 + 审计全部生效
app/（旧栈，8000）  52 个业务端点               →  只校验 X-User-Id 存在，不校验权限点
```

后果：**52 个业务端点目前对任何持有合法 `X-User-Id` 的调用者开放**，不存在越权拦截。
`P001`~`P035` 这 35 个权限点在 `src/` 里登记为 `DEFERRED_PERMISSIONS`（随业务模块交付），
它们对应的端点仍在旧栈。

前端此时**不能**假设「把 `X-User-Id` 换成低权限用户就打不开页面」——菜单收敛靠 `GET /me/permissions` 自行判断，
服务端尚未强制。

### 10.4 设计上刻意的偏离

| 偏离 | 说明 | 理由 |
| --- | --- | --- |
| `self` 档直接返回归属片段 | 数据权限计划书原文是「`self` 档不返回片段」 | 漏调用即越权；多一层默认保护成本为零 |
| 学员对所有管理档位可见 | `student_profile` 无 `institution_id` 列 | 不放开则机构管理者无法授角色（PRD 6.3 #11）；学员只持 `self` 档，不产生数据越权 |
| `_scope_filter` 的临时方案 | 同上 | 学员机构归属应随 `student_cohort_rel` 建立，属后续模块 |

---

## 11. 契约一致性校验

### 11.1 启动即校验

新栈启动时执行 fail-fast 自检：未声明权限点的路由、权限点表与代码不一致、标记位漂移，任一命中即**拒绝启动**。

```bash
PYTHONPATH=src python -m rbac.checks
```

实测输出：

```text
bindings = 15
permission_points = 54
pending_actions = 10
deferred_permissions = 35
unbound_routes = 0
stale_bindings = 0
unbound_permissions = 0
registry_problems = 0
[OK] 鉴权与权限注册表一致
```

**54 个权限点的三条覆盖路径两两不交、并集恰为 54**（注意区分「路由条数」与「权限点个数」）：

| 覆盖表 | 条目数 | 覆盖的权限点 | 含义 |
| --- | --- | --- | --- |
| `ROUTE_BINDINGS` | **15 条路由**（14 条绑权限点 + 1 条仅身份） | **9 个**：P046~P054 | 已实现端点的实际绑定（本文件 7.9 节） |
| `PENDING_ACTIONS` | 10 | 10 个：P036~P045 | 作业动作（客服受理、退款审批等），无 HTTP 端点 |
| `DEFERRED_PERMISSIONS` | 35 | 35 个：P001~P035 | 端点尚在旧栈，随业务模块迁移 |

算术自洽：`9 + 10 + 35 = 54`。任一侧多一个或少一个，启动自检即报 `unbound_permissions` 或 `stale_bindings`。

### 11.2 契约测试建议

| 断言 | 期望 |
| --- | --- |
| 路由集合 = 本文件第 6 章 68 条 | 一条不多、一条不少 |
| 每个端点缺 `X-User-Id`（非匿名） | 401 |
| 每个绑定权限点的端点用零角色用户调用 | 403，**不得 500、不得静默放行**（FR-IAM-16） |
| 匿名白名单 5 条端点无身份调用 | 200 |
| 响应包字段 `code` / `message` / `data` | 恒存在 |
| 列表端点响应 | 含 `list` / `pageNo` / `pageSize` / `total`（6 个裸数组端点除外） |
| `X-Request-Id` | 每个响应都有，且与请求头一致 |

### 11.3 权限点 ↔ 端点绑定表

详见第 6 章「权限点」列。**新增端点时必须同时做两件事**：在 `rbac/binding.py` 加一行绑定，在本文档第 6 章加一行索引。少任一项都会被自检或契约测试拦下（FR-IAM-14）。

---

## 12. 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| 1.0.0 | 2026-12-08 | 首版。覆盖 68 条路由，标注 `src` / `app` 实现状态；补齐 15 个 RBAC 管理端点的完整契约与真实示例；记录 9 项已知缺陷与 2 项上线硬阻塞 |
| 1.1.0 | 2026-12-08 | 前后端联调回写。补 `me` 的身份/编号字段与匿名权限、用户列表与详情的机构校区角色展示字段、角色列表的 `permissions`/`permissionCount`、授予行的 `scopeName`/`grantedByName`、审计行的 `userName`；明确 `POST /users/{id}/roles` 返回完整授予行（写读同构）。全部示例取自 `127.0.0.1:8011` 的实机响应 |

### 事实源

| 内容 | 来源 |
| --- | --- |
| 路由清单、权限点绑定、鉴权分布 | `docs/prd/PROJECT_PRD_V3.md` 附录 A |
| 错误码总表 | `docs/prd/PROJECT_PRD_V3.md` 附录 E + `src/core/error_codes.py` + 各路由模块实际 `raise` 语句 |
| RBAC 端点契约与示例 | `src/rbac/api/*.py`、`src/rbac/schemas.py`、`src/rbac/serializers.py`；示例为**实机请求的真实响应** |
| 存量端点契约 | `app/routers/*.py` 的返回体构造 + FastAPI 导出的 OpenAPI 参数与请求体模型 |
| 枚举与状态机 | `docs/prd/PROJECT_PRD_V3.md` 第 3 章 |
| 业务规则 BR-01~06 | `docs/prd/PROJECT_PRD_V3.md` 3.3 |
| 已知缺陷 | `docs/test/backend/rbac-unit-test-report.md` + 本文档撰写时的实测发现（F-04） |
| 1.1.0 的字段与示例 | 真实后端实例（`uvicorn --app-dir src main:app --port 8011`）+ `app/web/src/api/real-backend.test.ts` 的 25 项契约测试；见 `docs/test/integration/integration-report.md` |

