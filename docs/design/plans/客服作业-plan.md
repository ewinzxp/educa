# 客服作业 实施计划

> **更新说明（2026-12-10）**：文中 11 个端点的权限点矩阵（P036–P043）、数据范围校验与模块 2/3 前置依赖属于已删除的 RBAC 体系，不再适用；「受理 → 结案」「申请 → 审批 → 打款」业务流程仍有效。现行实现只按客服身份开放动作，以 `docs/education-need.md` 为准。

> **文档状态**：基线 v1.0 · 2026-12-07 审核通过（AI 自审 + 负责人复核）。可作为实施依据；任何改动须重新走两段式复核。

> **给执行者**：这是 M5，也是唯一会「动钱」的模块。开工前必须确认三件事：模块 2（鉴权）、模块 3（数据权限）、模块 5（支付即报名）已全部完成并通过验收。缺任一项就动手，会把 S3（跨校区越权审批）从风险变成事实。本计划不含代码。

**目标**：补齐 11 个客服作业端点，关闭 G-07（退款无审批）与 G-08（工单无结案），让 P2 的 10 个权限点从「空转授权」变为真实可用的能力，并使「受理 → 结案 → 满意度」与「申请 → 审批 → 打款」两条流程可端到端演示。

**架构**：按作业对象拆三个路由文件（工单 / 退款 / 指派与档案），状态机与级联规则集中在 `app/ops_rules.py`。所有查询走 `app/scope.py` 的片段构造器，所有写操作在同一事务内完成「状态校验 → 更新本表 → 级联关联表 → 写跟进记录」四步。退款打款是最重的一次写入：一次事务要改 5 张表且要保证名额回退与幂等。

**技术栈**：FastAPI ≥0.115（路由顺序敏感）· PyMySQL 1.1（多表事务、`SELECT ... FOR UPDATE`）· MySQL 8 · Python 3.12 · pytest 8

**需求基线**：`docs/prd/PROJECT_PRD_V3.md` — FR-SRV-07、FR-TRD-10、11、FR-TRD-12（状态流转部分）、第 3.2 节（状态机）、第 5.5 节（P2 十点）、G-07、G-08、AC-BIZ-07、08

**上游依赖**：`权限数据模型`、`鉴权执行引擎`、`数据权限`、`交易与学习链路修复`（`_increment_cohort_count` 供名额回退复用）

**下游消费者**：无（终端能力）

---

## 全局约束

- 越权与范围外一律 404，功能权限不足 403（与模块 2、3 一致，D-05）。
- 范围判定必须在**写操作之前**完成，不得「先改后判」。
- 同一 `order_item` 不得存在处理中的重复退款（BR-03）；退款金额不得超过可退额。
- 退款类工单必须关联 `refund_request_id` 且与 `order_item_id` 一致（BR-04）。
- 学习凭据以 `student_cohort_rel` 为准，退款完成后必须置 `refunded` 并回退名额（BR-02）。
- 金额恒等不变（BR-01）；统一响应包与分页约定不变。
- 写操作事务性；状态流转非法返回 409，不得静默忽略。
- 新端点必须在 `app/binding.py` 声明 P2 权限点；同时从 `PENDING_ACTIONS` 移除对应项（模块 2 的临时承载）。
- 所有 SQL 参数化（NFR-09）。

---

## 审查重点

| # | 失败模式 | 用户会看到什么 | 由谁钉住 |
| --- | --- | --- | --- |
| 1 | 退款审批只校验权限点、不校验数据范围 | A 校区客服审批 B 校区退款，资金直接流出（S3） | Task 4 `test_cross_campus_approval_returns_404` |
| 2 | 打款未回退班次名额，或未置报名关系为 `refunded` | 退课学员仍能进学习中心；班次虚满导致新学员报不上 | Task 5 `test_payout_releases_seat_and_blocks_learning` |
| 3 | 重复打款（网络重试 / 双击） | 同一笔退款打两次款，账实不符 | Task 5 `test_payout_is_idempotent` |
| 4 | 结案后满意度仍返回 409 | 「受理 → 结案 → 评价」演示在最后一步断掉，G-08 未真正关闭 | Task 3 `test_satisfaction_works_after_close` |
| 5 | 转派给非本机构职员 | A 机构工单出现在 B 机构客服的队列里 | Task 2 `test_assign_target_must_be_same_institution` |

---

## 文件结构

| 文件 | 动作 | 职责 |
| --- | --- | --- |
| `app/ops_rules.py` | 新建 | 两个状态机、指派合法性、退款级联计划。唯一规则实现处 |
| `app/routers/service_ops.py` | 新建 | 工单队列/受理/转派/结案/跟进（5 端点） |
| `app/routers/refund_ops.py` | 新建 | 退款队列/审批/驳回/打款（4 端点） |
| `app/routers/assign_ops.py` | 新建 | 咨询改派、学员档案范围读（2 端点） |
| `app/binding.py` | 修改 | 追加 11 条绑定；`PENDING_ACTIONS` 清空 |
| `app/main.py` | 修改 | 挂载 3 个路由 |
| `tests/test_ops_rules.py` | 新建 | 状态机与指派的单元测试 |
| `tests/test_service_ops.py` | 新建 | 工单端点端到端 |
| `tests/test_refund_ops.py` | 新建 | 退款端点与级联端到端 |
| `tests/test_assign_ops.py` | 新建 | 改派与档案读端到端 |
| `tests/test_api_route_coverage.py` | 修改 | 期望集合 70 → 81 条 |

---

## 端点清单

前缀 `/api/v1`，标签 `ops`。

### 工单（`service_ops.py`）

| # | 方法 | 路径 | 权限点 | 状态前置 | 状态结果 |
| --- | --- | --- | --- | --- | --- |
| 1 | GET | `/service-tickets/queue` | P036 | — | 返回范围内工单，按优先级与创建时间排序 |
| 2 | POST | `/service-tickets/{id}/accept` | P037 | `pending` | `in_progress`，`assignee_user_id = 操作人`，写 `first_response_at` |
| 3 | POST | `/service-tickets/{id}/assign` | P037 | `pending` / `in_progress` | 指派变更，写一条跟进记录（类型 `transfer`） |
| 4 | POST | `/service-tickets/{id}/close` | P038 | `in_progress` | `closed`，写 `closed_at`，要求 `resolution` 非空 |
| 5 | POST | `/service-tickets/{id}/follow-records` | P039 | `pending` / `in_progress` | 追加跟进记录 |

**路由顺序**：`/service-tickets/queue` 必须在 `GET /service-tickets/{ticket_id}` **之前**声明，否则 `queue` 会被当作 `ticket_id` 而 422。

### 退款（`refund_ops.py`）

| # | 方法 | 路径 | 权限点 | 状态前置 | 状态结果 |
| --- | --- | --- | --- | --- | --- |
| 6 | GET | `/refund-requests/queue` | P040 | — | 范围内退款，按申请时间倒序 |
| 7 | POST | `/refund-requests/{id}/approve` | P041 | `pending` | `approved`，写 `approved_amount`、`approver_user_id`、`approved_at` |
| 8 | POST | `/refund-requests/{id}/reject` | P042 | `pending` | `rejected`，`remark` 必填 |
| 9 | POST | `/refund-requests/{id}/payout` | P043 | `approved` | `refunded`，级联 5 张表（见 Task 5） |

**路由顺序**：`/refund-requests/queue` 必须在 `GET /refund-requests/{refund_request_id}` 之前。

### 指派与档案（`assign_ops.py`）

| # | 方法 | 路径 | 权限点 | 说明 |
| --- | --- | --- | --- | --- |
| 10 | POST | `/consultations/{id}/assign` | P044 | 改派顾问，目标须为本机构 `sales`/`service` 且启用 |
| 11 | GET | `/students/{student_id}/profile` | P045 | 范围内学员档案（数据范围判定经 `student_profile → student_cohort_rel`） |

### 请求/响应字段

| 端点 | 请求体 | 响应 `data` 关键字段 |
| --- | --- | --- |
| `accept` | `remark`（可选） | `ticketId`、`ticketStatus`、`assigneeUserId`、`firstResponseAt` |
| `assign` | `assigneeUserId`（必填）、`reason`（可选） | 同上 |
| `close` | `resolution`（必填，≥5 字）、`category`（可选） | `ticketId`、`ticketStatus`、`closedAt` |
| `follow-records`（POST） | `followType`、`channel`、`result`、`content` | `followRecordId`、`createdAt` |
| `approve` | `approvedAmount`（可选，默认申请额）、`remark` | `refundId`、`refundStatus`、`approvedAmount`、`approverUserId` |
| `reject` | `remark`（必填） | `refundId`、`refundStatus` |
| `payout` | `payoutChannel`、`thirdPartyNo`（可选） | `refundId`、`refundStatus`、`refundedAt`、级联结果摘要 |
| `consultations/{id}/assign` | `assigneeUserId`（必填） | `consultationId`、`assigneeUserId` |
| `students/{id}/profile` | — | 学员档案字段 + `enrollments[]` 摘要 |

---

## 设计决定

| # | 决定 | 理由 |
| --- | --- | --- |
| D1 | 状态机用显式「前置状态集合 → 目标状态」表实现，不用 if 链 | 两个对象各 4~5 个状态，if 链必然漏分支；表驱动可被单元测试穷举 |
| D2 | 所有写端点在事务内先 `SELECT ... FOR UPDATE` 取当前行 | 「校验状态 → 更新」之间存在竞态，两个并发审批会都通过；加锁后第二个读到已变更状态并 409 |
| D3 | 打款级联放在一个事务的 5 条 UPDATE/INSERT 内，任一步失败整体回滚 | 钱与状态必须同生共死；部分成功会产生「已打款但名额未回退」的脏数据 |
| D4 | 打款幂等以「`refund_status` 已为 `refunded` 时直接返回既有结果」实现，不引入幂等键 | 状态本身就是幂等凭据，额外加幂等表属过度设计 |
| D5 | 退款完成后报名关系置 `refunded` 而非删除 | BR-02 要求保留历史；软删除会让「曾经报名」的事实消失 |
| D6 | 结案要求 `resolution` 非空且 ≥5 字 | 结案是满意度评价的前置（FR-SRV-06），无结论的结案让评价失去对象 |
| D7 | 指派目标校验「本机构 + 角色 ∈ {service, operations, management} + 启用」 | 跨机构指派会让数据范围判定出现「看得见但管不着」的怪象 |
| D8 | 11 个端点全部绑定 P2 权限点，绑定后从 `PENDING_ACTIONS` 移除 | FR-IAM-30 要求每点有承载；两个来源同时存在会让一致性校验变成「永远通过」 |

---

### Task 1：状态机与级联规则

**交付物**：两个状态机、指派合法性、退款级联计划可独立测试。

**文件**：
- 新建 `app/ops_rules.py`
- 新建 `tests/test_ops_rules.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `app/enums.py` 的 `REFUND_STATUSES`、`TICKET_STATUSES` | 模块 5 交付 |
| 产出 | `TICKET_TRANSITIONS: dict[str, frozenset[str]]` | 如 `pending → {in_progress, closed?}`，按 PRD 3.2 只允许 `pending → in_progress → closed` |
| 产出 | `REFUND_TRANSITIONS: dict[str, frozenset[str]]` | `pending → {approved, rejected}`；`approved → {refunded}` |
| 产出 | `assert_ticket_transition(current: str, target: str) -> None` | 非法 → 409 `TICKET_STATUS_INVALID` |
| 产出 | `assert_refund_transition(current: str, target: str) -> None` | 非法 → 409 `REFUND_STATUS_INVALID` |
| 产出 | `assert_assignable_assignee(cursor, institution_id: int, user_id: int) -> None` | 非本机构 / 角色不符 / 已停用 → 400 `INVALID_ASSIGNEE` |
| 产出 | `assert_refund_amount(order_item: Mapping, payment: Mapping, approved_amount: Decimal) -> None` | 超额 → 409 `REFUND_AMOUNT_EXCEEDED` |
| 产出 | `payout_cascade_plan(cursor, refund: Mapping, now: datetime) -> list[CascadeStep]` | 返回待执行的 5 步级联（表名、条件、字段变更），由路由在事务内执行 |

**级联 5 步**（`payout_cascade_plan` 的输出内容）：

1. `refund_request`：`refund_status = refunded`、`refunded_at = now`。
2. `payment_record`：`refund_amount = refund_amount + 本次金额`；若累计等于 `amount` 则 `payment_status = refunded`，否则 `partial_refunded`；`refund_at = now`。
3. `order`：`refund_amount` 累计；`order_status` 按「全退 → `refunded`，部分 → `partial_refunded`」。
4. `order_item`：`order_item_status = refunded`。
5. `student_cohort_rel`：按 `order_item_id` 置 `enroll_status = refunded`、`cancelled_at = now`；对应 `series_cohort.current_student_count` 减 1（**仅当该报名原为 `active`**）。

- [ ] **步骤 1**：写 `tests/test_ops_rules.py` 的 8 个测试：`test_ticket_cannot_close_from_pending`、`test_ticket_cannot_accept_closed`、`test_refund_cannot_payout_from_pending`、`test_refund_cannot_approve_approved`、`test_assignee_must_be_same_institution`、`test_assignee_must_have_ops_role`、`test_refund_amount_cannot_exceed_payable`、`test_cascade_plan_has_five_steps`。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_ops_rules.py -v`。期望：8 项 FAIL。
- [ ] **步骤 3**：实现。级联计划用不可变结构返回，每步含 `table`、`where`、`set_fields`、`params`，路由只负责在事务内顺序执行——这样「打款改哪几张表」有唯一事实源，可被测试断言。
- [ ] **步骤 4**：运行同一命令。期望：8 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: 工单与退款状态机、指派与退款级联规则`。

---

### Task 2：工单队列与受理/转派

**交付物**：3 个工单写读端点，范围过滤生效。

**文件**：
- 新建 `app/routers/service_ops.py`
- 修改 `app/binding.py`、`app/main.py`
- 新建 `tests/test_service_ops.py`

**接口**：

| 方向 | 名称与签名 | 说明 |
| --- | --- | --- |
| 消费 | `resolve_scope_context`、`apply_scope`、`assert_visible` | 模块 3 |
| 消费 | `assert_ticket_transition`、`assert_assignable_assignee` | Task 1 |
| 产出 | 队列、受理、转派 3 条路由 | 契约见上文 |

**队列响应要点**：`{list, pageNo, pageSize, total}`，每条含 `ticketId`、`ticketNo`、`ticketType`、`priorityLevel`、`ticketStatus`、`assigneeUserId`、`userName`、`createdAt`、`firstResponseAt`、`orderItemId`；`total` 必须复用同一范围片段（FR-IAM-23）。

- [ ] **步骤 1**：写 7 个测试：
  - `test_queue_only_returns_in_scope_tickets`：A 校区客服只见本校区工单。
  - `test_queue_total_matches_scope`：`total` 等于范围内数量，不等于全表。
  - `test_accept_sets_in_progress_and_assignee`。
  - `test_accept_twice_returns_409`。
  - `test_assign_target_must_be_same_institution`：跨机构职员 → 400。
  - `test_assign_writes_follow_record`：转派后跟进记录新增一条 `transfer`。
  - `test_queue_route_not_shadowed_by_id_route`：`GET /service-tickets/queue` 返回 200 而非 422。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_service_ops.py -v`。期望：7 项 FAIL。
- [ ] **步骤 3**：实现 3 个端点。注意把 `queue` 路由声明在文件内 `{ticket_id}` 相关路由之前。
- [ ] **步骤 4**：在 `binding.py` 追加 3 条（P036、P037、P037），`main.py` 挂载路由。
- [ ] **步骤 5**：运行同一命令。期望：7 项 PASS。
- [ ] **步骤 6**：提交，信息 `feat: 工单队列、受理与转派端点`。

---

### Task 3：工单结案与跟进写入

**交付物**：关闭 G-08：结案后满意度可评（AC-BIZ-08 的后半段）。

**文件**：
- 修改 `app/routers/service_ops.py`
- 修改 `app/binding.py`
- 修改 `tests/test_service_ops.py`

- [ ] **步骤 1**：写 6 个测试：
  - `test_close_requires_resolution`：缺 `resolution` → 422。
  - `test_close_from_pending_returns_409`。
  - `test_close_sets_closed_at_and_status`。
  - `test_satisfaction_works_after_close`：受理 → 结案 → 提交满意度 → 200（AC-BIZ-08 闭环）。
  - `test_follow_record_appends_without_changing_status`：追加跟进不改工单状态。
  - `test_cross_campus_close_returns_404`。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_service_ops.py -k "close or satisfaction or follow" -v`。期望：6 项 FAIL。
- [ ] **步骤 3**：实现 2 个端点并加绑定（P038、P039）。
- [ ] **步骤 4**：运行同一命令。期望：6 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: 工单结案与跟进写入，关闭 G-08`。

---

### Task 4：退款队列与审批

**交付物**：审批通过/驳回可用，跨范围审批被阻断（AC-IAM-04 的业务侧验证）。

**文件**：
- 新建 `app/routers/refund_ops.py`
- 修改 `app/binding.py`、`app/main.py`
- 新建 `tests/test_refund_ops.py`

- [ ] **步骤 1**：写 8 个测试：
  - `test_queue_returns_in_scope_refunds`。
  - `test_approve_sets_amount_and_approver`。
  - `test_approve_defaults_to_apply_amount`。
  - `test_approve_exceeding_refundable_returns_409`。
  - `test_approve_twice_returns_409`。
  - `test_reject_requires_remark`。
  - `test_cross_campus_approval_returns_404`：A 校区客服审批 B 校区退款 → 404（S3 的正面阻断）。
  - `test_approval_writes_audit_trail`：审计表出现操作人记录。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_refund_ops.py -v`。期望：8 项 FAIL。
- [ ] **步骤 3**：实现 3 个端点（queue/approve/reject）。审批在 `SELECT ... FOR UPDATE` 内完成状态校验与写入（D2）。
- [ ] **步骤 4**：加绑定 P040、P041、P042；挂载路由。
- [ ] **步骤 5**：运行同一命令。期望：8 项 PASS。
- [ ] **步骤 6**：提交，信息 `feat: 退款队列与审批端点，关闭 G-07 的审批侧`。

---

### Task 5：退款打款与级联

**交付物**：一次事务完成 5 张表级联；名额回退；重复打款幂等。

**文件**：
- 修改 `app/routers/refund_ops.py`
- 修改 `app/binding.py`
- 修改 `tests/test_refund_ops.py`

- [ ] **步骤 1**：写 7 个测试：
  - `test_payout_marks_refund_refunded`。
  - `test_payout_updates_payment_status_partial_or_full`：部分退 → `partial_refunded`；全退 → `refunded`。
  - `test_payout_updates_order_status`。
  - `test_payout_releases_seat_and_blocks_learning`：`current_student_count` 减 1；该学员调学习接口 → 404 `COHORT_REL_NOT_FOUND`（BR-02）。
  - `test_payout_is_idempotent`：连打两次，第二次返回既有结果且不再减名额（D4）。
  - `test_payout_from_pending_returns_409`。
  - `test_payout_rolls_back_on_failure`：在级联第 4 步注入异常，断言前 3 步也未落库（NFR-02）。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_refund_ops.py -k payout -v`。期望：7 项 FAIL。
- [ ] **步骤 3**：实现。级联按 `payout_cascade_plan` 的顺序执行，名额回退复用 `app/routers/payments.py` 的 `_increment_cohort_count(cursor, cohort_id, -1, now)`（模块 5 交付），不要另写一份递减逻辑。
- [ ] **步骤 4**：加绑定 P043；运行同一命令。期望：7 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: 退款打款与五表级联，名额回退幂等`。

---

### Task 6：咨询改派与学员档案范围读

**交付物**：P044、P045 两点落地。

**文件**：
- 新建 `app/routers/assign_ops.py`
- 修改 `app/binding.py`、`app/main.py`
- 新建 `tests/test_assign_ops.py`

- [ ] **步骤 1**：写 5 个测试：`test_reassign_changes_consultant`、`test_reassign_target_must_be_sales_or_service`、`test_student_profile_in_scope_ok`、`test_student_profile_out_of_scope_404`、`test_student_profile_includes_enrollments`。
- [ ] **步骤 2**：运行 `uv run pytest tests/test_assign_ops.py -v`。期望：5 项 FAIL。
- [ ] **步骤 3**：实现。档案的数据范围判定链路：`student_profile → student_cohort_rel → series_cohort`（PRD 5.11 的「学习记录」类），用 `learning_scope_clause` 的同类片段构造。
- [ ] **步骤 4**：加绑定 P044、P045；运行同一命令。期望：5 项 PASS。
- [ ] **步骤 5**：提交，信息 `feat: 咨询改派与学员档案范围读端点`。

---

### Task 7：P2 权限点转为真实承载

**交付物**：`PENDING_ACTIONS` 清空，10 个 P2 点各自绑定至少一个真实端点（FR-IAM-30）。

**文件**：
- 修改 `app/binding.py`
- 修改 `tests/test_binding_consistency.py`
- 修改 `tests/test_api_route_coverage.py`

- [ ] **步骤 1**：确认 11 条绑定已全部写入（P036、P037×2、P038、P039、P040、P041、P042、P043、P044、P045）。
- [ ] **步骤 2**：删除 `PENDING_ACTIONS` 字典及其在 `verify_bindings` 中的分支。
- [ ] **步骤 3**：把一致性测试的断言改为「54 个权限点全部由真实路由承载，无作业动作兜底」。
- [ ] **步骤 4**：运行 `make check-authz`。期望：输出「未绑定端点 0 / 未声明路由 0 / 未承载权限点 0」，且报告显示 P2 十点各有 ≥1 路由。
- [ ] **步骤 5**：更新 `EXPECTED_ROUTES`，加 11 条，注释改为 81 条。
- [ ] **步骤 6**：运行 `uv run pytest tests/test_api_route_coverage.py tests/test_binding_consistency.py -v`。期望：全部 PASS。
- [ ] **步骤 7**：提交，信息 `feat: P2 十个权限点转为真实端点承载`。

---

### Task 8：跨模块回归与演示脚本

**交付物**：两条端到端流程可作为验收演示；既有 25 条验收标准全部可复现。

**文件**：
- 新建 `tests/test_end_to_end_flows.py`
- 修改 `README.md`（补 ops 分组 11 个端点与两条流程说明）

- [ ] **步骤 1**：写 `test_ticket_flow_pending_to_satisfied`：学员提工单 → 客服受理 → 客服结案 → 学员评价，四步全绿。
- [ ] **步骤 2**：写 `test_refund_flow_apply_to_payout`：学员下单支付 → 申请退款 → 客服审批 → 运营打款 → 学员学习中心不再含该班次。
- [ ] **步骤 3**：写 `test_cross_scope_flow_blocked`：A 校区客服对 B 校区退款做审批与打款，两次都 404。
- [ ] **步骤 4**：运行 `uv run pytest tests/test_end_to_end_flows.py -v`。期望：3 项 PASS（若失败，问题在模块 5 或模块 3，回查而非改本模块）。
- [ ] **步骤 5**：README 补 ops 分组与两条流程图（文字版），标注每个端点所需权限点。
- [ ] **步骤 6**：运行 `uv run pytest tests/ -q` 与 `uv run ruff check app/ tests/`。期望：全绿、无告警。
- [ ] **步骤 7**：提交，信息 `test: 客服作业端到端流程与文档`。

---

## 完成定义

- [ ] 11 个端点全部可用：业务端点 69 → 80、路由 70 → 81（含 `/health`）。
- [ ] `uv run pytest tests/test_ops_rules.py tests/test_service_ops.py tests/test_refund_ops.py tests/test_assign_ops.py tests/test_end_to_end_flows.py -q` 全绿（预计 44 项：规则 8 + 工单 13 + 退款 15 + 指派 5 + 端到端 3）。
- [ ] `make check-authz` 零问题，`PENDING_ACTIONS` 已移除。
- [ ] 两条演示流程可手工跑通：工单「受理 → 结案 → 评价」；退款「申请 → 审批 → 打款 → 失去学习权限」。
- [ ] AC-BIZ-07（退款工单关联校验）与 AC-BIZ-08（满意度须已结案）为 PASS。

## 验收映射

| PRD 条目 | 证明 |
| --- | --- |
| FR-SRV-07 客服侧作业能力 | Task 2、3、6 共 7 个端点 |
| FR-TRD-10/11 退款的申请与查看 | 既有端点未破坏；Task 4、5 补审批侧 |
| FR-TRD-12 报名状态流转 | Task 5 `test_payout_releases_seat_and_blocks_learning` |
| G-07 退款无审批 | Task 4 + Task 5，AC-BIZ-05 的完整链 |
| G-08 工单无结案 | Task 3 `test_satisfaction_works_after_close` |
| P2 十点落地 | Task 7 `make check-authz` |
| AC-IAM-04 跨范围阻断 | Task 4 `test_cross_campus_approval_returns_404`、Task 8 `test_cross_scope_flow_blocked` |
| AC-BIZ-07/08 | Task 8 两条流程 |

**风险提示**：本模块是唯一能改动资金状态的模块。上线前必须确认模块 3 的 `assert_visible` 在全部 11 个端点上都被调用——漏一处就是一条跨范围资金通道。建议在 Task 8 增加一条静态检查：扫描 `refund_ops.py` 与 `service_ops.py`，断言每个写处理器函数体内出现 `assert_visible` 或 `apply_scope`。
