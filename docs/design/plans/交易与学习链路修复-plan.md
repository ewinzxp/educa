# 交易与学习链路修复 实施计划

> **更新说明（2026-12-10）**：文中关于「绑定既有权限点 / P018 / P002 / `make check-authz`」的验收口径属于已删除的 RBAC 体系，不再适用；支付与报名链路的业务修复目标仍有效。现行范围以 `docs/education-need.md` 为准。

> **文档状态**：基线 v1.0 · 2026-12-07 审核通过（AI 自审 + 负责人复核）。可作为实施依据；任何改动须重新走两段式复核。

> **给执行者**：本模块不依赖权限体系，可与 M1~M3 并行，但**必须早于** `客服作业`（模块 6）。原因：支付不建报名关系时，客服场景从第一步就无法演示。本计划不含代码；接口以字段表与错误码表达。

**目标**：修复 6 项已确认缺陷（Q-01/02/03/05/06/08）与 3 个能力缺口（G-01/02/03），使「下单 → 支付 → 进学习中心 → 查进度」与「报订单号 → 定位订单」两条主链路真的走得通。

**架构**：全部改动落在既有路由文件内，不新增抽象层。核心是支付回调事务内补建 `student_cohort_rel` 并维护名额计数；新增两个只读端点（订单号查询、班次候选检索），它们复用既有权限点，因此不新增权限点。缺陷修复以「先写失败测试、再改实现」的方式逐条进行，每条独立提交，便于回滚。

**技术栈**：FastAPI ≥0.115（路由注册顺序敏感）· PyMySQL 1.1（回调多语句单事务）· MySQL 8 · Python 3.12 · pytest 8

**需求基线**：`docs/prd/PROJECT_PRD_V3.md` — FR-TRD-04、09、12、FR-LRN-02、FR-MKT-05、第 11.1 节 G-01/02/03、第 11.2 节 Q-01/02/03/05/06/08、D-01、D-11、AC-BIZ-03、04、05、09

**上游依赖**：无（可与权限模块并行）

**下游消费者**：`客服作业`（退款审批依赖订单与支付的完整状态；工单演示依赖报名关系存在）

---

## 全局约束

- 存量 52 端点的路径与入参**不得变更**；出参结构仅一处例外（Q-02，见设计决定 D3）。
- 金额恒等不可破坏：`total_amount - discount_amount = payable_amount`，明细合计 = 订单合计（BR-01）。
- 学习权限唯一凭据是 `student_cohort_rel`（非 `cancelled`/`refunded`）（BR-02）。
- 退款必挂 `order_item` + `payment_record`；同一明细不得有处理中重复申请（BR-03）。
- 统一响应包与分页约定不变；时间格式 `YYYY-MM-DD HH:mm:ss`。
- 写操作事务性：异常即回滚（NFR-02）；回调对已终态返回 `processed = false`（NFR-03）。
- 所有 SQL 参数化（NFR-09）。

---

## 审查重点

| # | 失败模式 | 用户会看到什么 | 由谁钉住 |
| --- | --- | --- | --- |
| 1 | 回调重复投递时重复插报名关系或重复加名额 | 同一订单产生两条报名记录，班次剩余名额虚减，最终「满班」但实际未满 | Task 1 `test_duplicate_callback_is_idempotent` |
| 2 | `/orders/by-no/{order_no}` 注册在 `/orders/{order_id}` 之后 | 报订单号查询一律 422（`ORD...` 无法转成 int），且看起来像参数校验 bug | Task 2 `test_by_no_route_resolves_before_id_route` |
| 3 | 服务期用 `updated_at` 或当前时间推算 | 每次修改订单，学员的服务截止日就往后漂一天 | Task 7 `test_service_end_is_stable_across_updates` |
| 4 | 券可用列表改分页后未同步上层 | 对话层按数组遍历直接抛异常，整条「领券」意图失败 | Task 4 `test_response_shape_is_object_with_list`，并在 README 标注 |
| 5 | 退款后未回退班次名额 | 退课学员占着名额，新学员看到「已满班」无法报名 | Task 1 `test_refund_releases_seat`（与模块 6 联动） |

---

## 文件结构

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `app/enums.py` | 新建 | 本模块涉及的枚举常量（券来源、退款类型/状态、工单状态），D-04 集中治理的起点 |
| `app/utils.py` | 修改 | 新增统一分页规范化函数，替代只返回 `(offset, limit)` 的旧函数 |
| `app/routers/payments.py` | 修改 | Q-03 回调补建报名、Q-06 退款条件拼接、G-03 明细解析 |
| `app/routers/orders.py` | 修改 | G-01 订单号查询、Q-05 分页回显 |
| `app/routers/courses.py` | 修改 | G-02 班次候选检索、Q-05 分页回显 |
| `app/routers/coupons.py` | 修改 | Q-01 来源枚举、Q-02 标准分页 |
| `app/routers/enrollments.py` | 修改 | Q-08 服务期 |
| `app/routers/{tickets,favorites,consultations,study,interactions}.py` | 修改 | Q-05 分页回显（机械改动） |
| `app/binding.py` | 修改 | 追加 2 条绑定 |
| `sql/edu.sql` | 修改 | Q-01 扩枚举注释（只改 `COMMENT`，不改类型） |
| `tests/test_trade_fixes.py` | 新建 | Q-01/02/05/06 与 G-01/02 |
| `tests/test_payment_enrollment.py` | 新建 | Q-03 与 AC-BIZ-04 |
| `tests/test_learning_service_period.py` | 新建 | Q-08 |
| `tests/test_api_route_coverage.py` | 修改 | 期望集合 68 → 70 条 |
| `README.md` | 修改 | 标注 Q-02 的出参变更与新端点 |

---

## 设计决定

| # | 决定 | 理由 |
| --- | --- | --- |
| D1 | 回调内为**每个** `order_item` 建一条报名关系，不用「一单一明细」的假设写单条插入 | BR-05 明确 1:1 是「当前实现」而非业务契约；循环写法在合并支付出现时不需要重构 |
| D2 | 报名关系幂等靠 `uk_student_cohort_rel_order_item (order_item_id)` 唯一键，插入前先查后插 | 回调至少一次投递是常态；仅靠 `processed=false` 短路不够，因为并发投递可能同时读到 `pending` |
| D3 | `GET /coupons/available` 改为标准分页响应（Q-02），**这是本期唯一一次出参结构变更** | PRD FR-MKT-05 明确要求「须在 M4 修正」，与 NFR-13 的冲突由 PRD 4.3 授权；必须同步通知上层并写入 README |
| D4 | 新端点绑定既有权限点，**不新增权限点**，也**不进匿名白名单** | `by-no` 用 P018，`candidates` 用 P002 但按「需身份」绑定。若把 `candidates` 设为匿名，匿名白名单会从 5 个涨到 6 个，违反 FR-IAM-17 |
| D5 | 订单号查询在「不带机构上下文且命中多条」时返回 400 `ORDER_NO_AMBIGUOUS`，不猜 | `uk_order_no` 是 `(institution_id, order_no)`，订单号只在机构内唯一；猜错机构会查到别人的订单 |
| D6 | 服务截止日 = 报名时间 + `order_item.service_period_days`，报名时间取 `student_cohort_rel.enroll_at` | 只有这两个字段是稳定事实；用 `updated_at` 或 `now()` 都会随操作漂移 |
| D7 | Q-01 采「扩枚举」而非「改写入值」 | 历史数据已落 `user_receive`，改值要 UPDATE 且丢失「用户主动领取」与「活动页领取」的语义区分 |
| D8 | 分页规范化下沉到 `app/utils.py` 单一函数，返回夹逼后的 `pageNo`/`pageSize` | 10 个路由各自夹逼必然漂移；单函数 + 单测是唯一可控方式 |

---

### Task 1：支付成功即建立报名关系（Q-03）

**交付物**：支付回调在事务内补建 `student_cohort_rel` 并维护班次名额，重复投递幂等（FR-TRD-09、12；AC-BIZ-04）。

**文件**：
- 修改 `app/routers/payments.py`
- 新建 `tests/test_payment_enrollment.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `_enroll_after_payment(cursor, order: Mapping, paid_at: datetime) -> list[int]` | 返回新建的报名关系 ID 列表；已存在的跳过 |
| 产出 | `_increment_cohort_count(cursor, cohort_id: int, delta: int, now: datetime) -> None` | 维护 `series_cohort.current_student_count` |

**执行要求**：

1. 在既有 `paid` 分支的同一 `db_cursor()` 事务内调用，不得另开事务。
2. 逐个 `order_item`（`yn = 1`）处理：先按 `order_item_id` 查是否已有报名关系，有则跳过；无则插入，字段取 `order_item` 的 `institution_id`、`user_id`、`student_id`、`cohort_id`，`enroll_status = 'active'`，`enroll_at = paid_at`。
3. 每插入一条，对应 `series_cohort.current_student_count` 加 1。
4. 回调返回体中追加 `enrolledCohortIds` 数组，便于调用方确认（只加字段，不改既有字段）。
5. `failed` / `closed` 分支不建报名、不改名额。

- [ ] **步骤 1**：写 4 个测试：
  - `test_paid_order_creates_enrollment`：新订单支付成功 → `student_cohort_rel` 新增 1 条，`enroll_status = active`。
  - `test_new_cohort_appears_in_learning_center`：支付后调 `GET /me/cohorts` → 该班次出现（AC-BIZ-04 的直接验证）。
  - `test_duplicate_callback_is_idempotent`：同一回调连投 3 次 → 报名关系仍 1 条，`current_student_count` 只加 1，第二三次 `processed = false`。
  - `test_failed_callback_creates_no_enrollment`：`tradeStatus = failed` → 无报名、无名额变化。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_payment_enrollment.py -v`。期望：4 项 FAIL（前 3 项因缺报名而失败）。
- [ ] **步骤 3**：实现两个私有函数并在 `paid` 分支调用。注意 `paid_at` 用事务内同一个 `now` 变量，不要重新取时间，否则两者可能差 1 秒。
- [ ] **步骤 4**：运行同一命令。期望：4 项 PASS。
- [ ] **步骤 5**：加 1 个测试 `test_cohort_count_matches_rel_count`：抽样 20 个班次，断言 `current_student_count` 等于该班次有效期内的报名关系数。若存量数据不满足，说明生成器与回调口径不同，需在测试内限定为「本次支付涉及的班次」。
- [ ] **步骤 6**：运行 `uv run pytest tests/test_payment_enrollment.py -v`。期望：5 项 PASS。
- [ ] **步骤 7**：提交，信息 `fix: 支付成功后建立报名关系并维护班次名额（Q-03）`。

---

### Task 2：按订单号查询（G-01）

**交付物**：`GET /api/v1/orders/by-no/{order_no}`，返回与订单详情同结构（D-01）。

**文件**：
- 修改 `app/routers/orders.py`
- 修改 `app/binding.py`
- 修改 `tests/test_api_route_coverage.py`
- 新建 `tests/test_trade_fixes.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `GET /api/v1/orders/by-no/{order_no}`，权限点 P018 | 响应 `data` 与 `GET /orders/{order_id}` 完全一致 |
| 产出 | `_fetch_order_detail(order_id: int, user_id: int) -> dict` | 从既有详情处理器中抽出的内部函数，两个端点共用 |

**三条硬要求**：

1. **注册顺序**：本路由必须声明在 `GET /orders/{order_id}` **之前**。FastAPI 按注册顺序匹配，`{order_id}` 是 int 参数，遇到 `ORD...` 会直接 422 而不回落。
2. **机构歧义**（D5）：先按 `order_no` 查全部匹配（含 `yn = 1` 与 `user_id` 限定），若 1 条则返回；若多条且请求带 `X-Institution-Id` 则按该机构过滤后返回；若多条且无上下文 → 400 `ORDER_NO_AMBIGUOUS`。
3. **归属过滤**：查询条件必须含 `user_id = 当前用户`（P018 是 `_self` 权限点，FR-IAM-19）。他人订单号 → 404 `ORDER_NOT_FOUND`。

- [ ] **步骤 1**：写 5 个测试：
  - `test_by_no_returns_same_shape_as_detail`：两个端点对同一订单返回的 `data` 键集合完全一致。
  - `test_by_no_route_resolves_before_id_route`：请求 `ORD...` 得到 200 而非 422。
  - `test_by_no_other_user_returns_404`：用他人订单号 → 404。
  - `test_by_no_ambiguous_without_context_returns_400`：手工构造两机构同 `order_no`，不带上下文 → 400 `ORDER_NO_AMBIGUOUS`。
  - `test_by_no_with_institution_context_resolves`：同上数据，带 `X-Institution-Id` → 200 且机构正确。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_trade_fixes.py -k by_no -v`。期望：5 项 FAIL。
- [ ] **步骤 3**：把既有详情逻辑抽为 `_fetch_order_detail`，两个端点共用。抽函数时**不得**改变既有端点的响应字段与顺序（有测试兜底，但要人工比对一次）。
- [ ] **步骤 4**：新增路由，位置放在 `GET /orders/{order_id}` 声明之前；在 `app/binding.py` 加一条 `("GET", "/api/v1/orders/by-no/{order_no}") → Permission.TRADE_ORDER_READ_SELF`。
- [ ] **步骤 5**：运行 `uv run pytest tests/test_trade_fixes.py -k by_no -v`。期望：5 项 PASS。
- [ ] **步骤 6**：提交，信息 `feat: 新增按订单号查询端点（G-01）`。

---

### Task 3：班次候选检索（G-02）

**交付物**：`GET /api/v1/cohorts/candidates`，供意图澄清把「Python 全栈第 5 期」映射到班次。

**文件**：
- 修改 `app/routers/courses.py`
- 修改 `app/binding.py`
- 新建/修改 `tests/test_trade_fixes.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `GET /api/v1/cohorts/candidates`，参数 `keyword`（必填，≥2 字）、`limit`（默认 10，夹逼 `[1,50]`） | 绑 P002，按**需身份**绑定（D4） |
| 响应 | `data` 为 `{list: [{cohortId, cohortCode, cohortName, seriesId, seriesName, institutionId, campusId, startDate, salePrice}], total}` | 不分页，`limit` 控制上限 |

**匹配规则**：`cohort_name` 或 `cohort_code` 或所属 `series_name` 的 `LIKE %keyword%`；仅 `yn = 1` 且 `sale_status = 'on_sale'`；按「班次编码精确命中优先 → 开班日期近者优先」排序。

- [ ] **步骤 1**：写 4 个测试：`test_candidates_match_series_name`、`test_candidates_prefer_exact_cohort_code`、`test_candidates_exclude_off_sale`、`test_candidates_require_identity`（不带 `X-User-Id` → 401，验证未进匿名白名单）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_trade_fixes.py -k candidates -v`。期望：4 项 FAIL。
- [ ] **步骤 3**：实现端点。`LIKE` 参数用 `f"%{keyword}%"` 作为**参数值**传入，不拼进 SQL。
- [ ] **步骤 4**：在 `binding.py` 加 `("GET", "/api/v1/cohorts/candidates") → Permission.COURSE_COHORT_READ`；确认 `test_binding_consistency.py` 仍通过（匿名端点仍为 5 个）。
- [ ] **步骤 5**：运行 `uv run pytest tests/test_trade_fixes.py -k candidates tests/test_binding_consistency.py -v`。期望：全部 PASS。
- [ ] **步骤 6**：提交，信息 `feat: 新增班次候选检索端点（G-02）`。

---

### Task 4：券可用列表改标准分页（Q-02）

**交付物**：`GET /coupons/available` 返回 `{list, pageNo, pageSize, total}`（D3）。

**文件**：
- 修改 `app/routers/coupons.py`
- 修改 `app/utils.py`（若 Task 6 尚未完成，先用局部夹逼，完成后再切换）
- 修改 `README.md`（标注出参变更）
- 修改 `tests/test_trade_fixes.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `GET /coupons/available` 新增参数 `pageNo`、`pageSize`；`data` 为分页对象 | 移除硬编码 `LIMIT 50` |

- [ ] **步骤 1**：写 4 个测试：`test_response_shape_is_object_with_list`、`test_total_matches_available_after_filters`、`test_page_size_clamped_to_100`、`test_second_page_does_not_repeat_items`。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_trade_fixes.py -k coupon_available -v`。期望：4 项 FAIL。
- [ ] **步骤 3**：改为标准分页。`total` 用与列表相同的 `WHERE` 条件另发一次 `COUNT`，不得复用「裸数组长度」。
- [ ] **步骤 4**：在 `README.md` 该接口处显式标注「M4 起返回分页对象，此前为数组」，并列出受影响的上层调用方（对话层 tool 定义）。
- [ ] **步骤 5**：运行同一命令。期望：4 项 PASS。
- [ ] **步骤 6**：提交，信息 `fix: 券可用列表改为标准分页（Q-02）`。

---

### Task 5：券来源枚举（Q-01）

**交付物**：`receive_source` 的写入值与 DDL 注释一致，枚举集中到 `app/enums.py`（D-04 起点）。

**文件**：
- 新建 `app/enums.py`
- 修改 `app/routers/coupons.py`
- 修改 `sql/edu.sql`（只改 `COMMENT`）
- 修改 `tests/test_trade_fixes.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `COUPON_RECEIVE_SOURCES: frozenset[str]` | `coupon_center`、`activity_page`、`series_detail`、`order_settlement`、`consultation`、`user_receive` |
| 产出 | `REFUND_TYPES`、`REFUND_STATUSES`、`TICKET_STATUSES` | 供本模块与模块 6 共用 |
| 产出 | 校验函数 `is_valid_coupon_source(value: str) -> bool` | 写入前校验，非法值拒绝 |

- [ ] **步骤 1**：写 3 个测试：`test_user_receive_is_declared`（写入值在 DDL 注释中）、`test_invalid_source_rejected`（非法值 → 400）、`test_ddl_comment_lists_all_sources`（读 `information_schema.columns` 的 `COLUMN_COMMENT`，断言含全部 6 个值）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_trade_fixes.py -k source -v`。期望：3 项 FAIL。
- [ ] **步骤 3**：修改 `sql/edu.sql` 的 `COMMENT`，追加 `user_receive`；重新 `uv run init_db.py` 使注释生效（注释变更需要重建表）。
- [ ] **步骤 4**：新建 `app/enums.py`，把写入值改为常量引用。
- [ ] **步骤 5**：运行同一命令。期望：3 项 PASS。
- [ ] **步骤 6**：提交，信息 `fix: 券领取来源枚举对齐 DDL 注释（Q-01）`。

---

### Task 6：分页回显夹逼（Q-05）

**交付物**：所有分页端点回显夹逼后的 `pageNo`/`pageSize`（D8）。

**文件**：
- 修改 `app/utils.py`
- 修改 `app/routers/{orders,courses,coupons,tickets,favorites,consultations,enrollments,study,payments,interactions}.py`
- 修改 `tests/test_trade_fixes.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `Paging`（不可变结构）字段：`page_no: int`、`page_size: int`、`offset: int`、`limit: int` | 四值一次算清 |
| 产出 | `paging(page_no: int, page_size: int) -> Paging` | `page_no` 最小 1；`page_size` 夹逼 `[1,100]` |
| 修改 | `offset_limit` | 保留为薄封装并标注弃用，避免一次性改 10 处调用导致回归 |

- [ ] **步骤 1**：写 4 个测试：`test_page_size_clamped_down`（请求 1000 → 回显 100）、`test_page_no_minimum_one`（请求 0 → 回显 1）、`test_page_size_minimum_one`（请求 -5 → 回显 1）、`test_all_paginated_endpoints_echo_clamped`（遍历 10 个分页端点，断言回显值等于夹逼值）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_trade_fixes.py -k paging -v`。期望：4 项 FAIL。
- [ ] **步骤 3**：实现 `paging` 并在 10 个端点替换「先算 offset 再回显原值」的写法。逐个文件改、逐个跑测试，不要一次性全改。
- [ ] **步骤 4**：运行 `uv run pytest tests/test_trade_fixes.py -k paging -v`。期望：4 项 PASS。
- [ ] **步骤 5**：运行 `uv run pytest tests/ -q`。期望：全绿（分页回显变化可能让既有断言失败，逐个确认是断言过时而非行为错误）。
- [ ] **步骤 6**：提交，信息 `fix: 分页回显夹逼后的页码与页大小（Q-05）`。

---

### Task 7：服务截止日（Q-08）

**交付物**：`GET /me/cohorts/{id}` 与列表返回真实 `serviceEndAt`（FR-LRN-02）。

**文件**：
- 修改 `app/routers/enrollments.py`
- 新建 `tests/test_learning_service_period.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `_resolve_service_end(enroll_at: datetime \| None, service_period_days: int \| None) -> datetime \| None` | 任一为空返回 `None` |
| 修改 | 响应字段 `serviceEndAt` | 由常量 `None` 改为计算值 |

**计算口径**（D6）：`enroll_at + service_period_days` 天，日期取到日（返回 `YYYY-MM-DD` 语义的时间戳，与既有 `format_datetime` 一致则返回完整时间）。

- [ ] **步骤 1**：写 4 个测试：`test_service_end_present_for_active_enrollment`、`test_service_end_matches_enroll_plus_period`（断言等于 `enroll_at + service_period_days`）、`test_service_end_is_stable_across_updates`（改订单备注后再查，值不变）、`test_service_end_null_when_order_item_missing`（构造缺明细的孤儿报名 → `null`，不 500）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_learning_service_period.py -v`。期望：4 项 FAIL。
- [ ] **步骤 3**：实现。SQL 需 join `order_item` 取 `service_period_days`，用 `LEFT JOIN` 以容纳孤儿数据。
- [ ] **步骤 4**：运行同一命令。期望：4 项 PASS。
- [ ] **步骤 5**：提交，信息 `fix: 学习中心返回真实服务截止日（Q-08）`。

---

### Task 8：退款列表条件构造（Q-06）

**交付物**：退款列表与详情不再依赖「给条件字符串加表前缀」的 hack。

**文件**：
- 修改 `app/routers/payments.py`
- 修改 `tests/test_trade_fixes.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 产出 | `_refund_list_filters(*, refund_status: str \| None, alias: str = "refund") -> tuple[list[str], list[Any]]` | 显式返回条件列表与参数列表，二者一一对应 |

- [ ] **步骤 1**：写 3 个测试：`test_filter_by_status_uses_qualified_column`（断言生成的 SQL 含 `refund.refund_status`，不含裸 `refund_status`）、`test_filter_params_align_with_placeholders`（占位符数 = 参数数）、`test_no_prefix_concat_remains`（静态检查：源码中不再出现对条件字符串做前缀拼接的写法）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_trade_fixes.py -k refund_filter -v`。期望：3 项 FAIL。
- [ ] **步骤 3**：改为显式维护 `(conditions, params)`。注意 `user_id` 条件必须带别名，否则未来 join 会歧义。
- [ ] **步骤 4**：运行同一命令。期望：3 项 PASS。
- [ ] **步骤 5**：提交，信息 `fix: 退款列表条件显式维护，移除前缀拼接（Q-06）`。

---

### Task 9：契约收口

**交付物**：70 条路由的期望集合与绑定一致；README 记录两处行为变更。

**文件**：
- 修改 `tests/test_api_route_coverage.py`
- 修改 `README.md`

- [ ] **步骤 1**：`EXPECTED_ROUTES` 补 `("GET", "/api/v1/orders/by-no/{order_no}")` 与 `("GET", "/api/v1/cohorts/candidates")`，注释改为 70 条。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_api_route_coverage.py tests/test_binding_consistency.py -v`。期望：全部 PASS。
- [ ] **步骤 3**：README 补充两节：新端点说明；「M4 行为变更」列表（券列表分页、分页回显夹逼），各一句话说明影响面。
- [ ] **步骤 4**：运行 `make check-authz`。期望：零问题（确认新端点已绑权限点）。
- [ ] **步骤 5**：运行 `uv run pytest tests/ -q`。期望：全绿。
- [ ] **步骤 6**：提交，信息 `test: 契约集合扩充至 70 条路由并记录 M4 行为变更`。

---

## 完成定义

- [ ] AC-BIZ-03 金额恒等：试算与下单的金额三元组一致。
- [ ] AC-BIZ-04 支付成功即报名：新订单支付后出现在学习中心。
- [ ] AC-BIZ-05 重复退款被拒：既有行为未破坏。
- [ ] AC-BIZ-09 无报名不得学习：既有行为未破坏。
- [ ] AC-BIZ-10 契约测试通过，路由 70 条。
- [ ] `uv run pytest tests/ -q` 全绿；`uv run ruff check app/ tests/` 无告警。
- [ ] `README.md` 的「M4 行为变更」两节已写，且被至少一名上层调用方确认。

## 验收映射

| PRD 条目 | 证明 |
| --- | --- |
| FR-TRD-09 回调三方一致 + 幂等 + 建报名 | Task 1 五个测试 |
| FR-TRD-12 报名关系建立与流转 | Task 1；流转部分（退款置 `refunded`）在模块 6 |
| FR-LRN-02 服务期可见 | Task 7 |
| FR-MKT-05 券列表分页 | Task 4 |
| G-01 订单号查询 | Task 2 |
| G-02 班次候选 | Task 3 |
| G-03 明细一步解析 | Task 2 的响应含 `orderItems[].orderItemId`，配合 G-01 闭环 |
| Q-01/02/03/05/06/08 | Task 5、4、1、6、8、7 一一对应 |

**本模块不覆盖**：退款审批与打款（模块 6）；退款完成后报名关系置 `refunded` 与名额回退（模块 6 的必要组成，本模块只提供 `_increment_cohort_count` 供其复用）。
