# edu-data 数据库设计（MVP · SQLite）

> **⚠️ 部分废止（2026-12-10）**：本文中的 `sys_role` / `sys_permission` / `sys_role_permission` / `sys_user_role` / `sys_auth_audit_log` 五张 RBAC 表随权限体系删除，不再维护，文中「71 表 / 792 列」等计数均为历史口径。业务表（`sys_user` / `org_*` / `series` / `order` 等）不受影响，以 `sql/edu.sql`（66 表）为准；`docs/design/db/script.sql` 仅保留方言转换参考。

> **文档状态**：初稿 v1.0 · 待负责人审核。按 `CLAUDE.md` 要求，AI 自审记录见第 17 章；审核通过后方可视为基线。

| 项 | 内容 |
| --- | --- |
| 目标库 | SQLite 3.35+（本项目 MVP）；上线切 MySQL 8 |
| 表数 | 71（既有 66 + 权限治理 5） |
| 列数 | 792（既有 738 + 权限域 54） |
| 外键 | 177（既有 172 + 权限域 5） |
| 唯一键 | 71（既有 66 + 权限域 5） |
| 显式索引 | 13（权限域 5 + 既有补强 8） |
| 配套脚本 | `docs/design/db/script.sql`、`docs/design/db/init_data.sql` |
| 依据 | `docs/prd/PROJECT_PRD_V3.md`（第 7 章、附录 B/C/D）；`docs/design/plans/*.md` 8 份计划书 |

## 1. 这份文档解决什么问题

三个问题，按重要性排序：

1. **把 PRD 的「71 张表」落成可执行的 SQL**。PRD 只说了"需要哪些表、什么约束"，字段类型与索引策略留给了技术设计。这份文档与 `script.sql` 就是那个技术设计。
2. **解释为什么是 SQLite、以及它哪里靠不住**。SQLite 没有定点小数、没有 `VARCHAR` 长度校验、没有 `COMMENT`、没有 `ENUM`。这些缺口不能用"反正 SQLite 不报错"糊过去——它们会在上线切 MySQL 那天集中爆出来。第 4、5、9 章逐条说明哪些语义靠约定维持、哪些靠应用层兜底。
3. **让权限体系可验证**。RBAC 是本项目最抽象的部分：54 个权限点、8 个角色、四档数据范围、哨兵值、软撤销。第 6 章用真实的 SQL 把这些判定跑了一遍（不是描述，是查询结果），第 11 章给出 39 项可复现的断言。

**阅读顺序建议**：先看第 3 章的决策表（10 条决定，改动它们等于改设计），再看第 6 章（关键链路怎么建模），其余当参考手册查。

**不在本文范围**：应用层代码、生成器（`generate/`）实现、接口契约（见 `管理接口-plan.md`）、迁移框架选型（见第 10 章末尾的结论：MVP 不做）。

---

## 2. 设计目标与不可协商的约束

| 目标 | 具体做法 | 反例（没这么做会怎样） |
| --- | --- | --- |
| MVP 单机可跑 | 一个 `.db` 文件，`sqlite3 app.db < script.sql` 即完成建库 | 上来就装 MySQL 服务，本地开发/演示多一道环境门槛 |
| 上线可平移 | 列名、约束名、唯一键命名与 MySQL 版完全一致；类型单独映射 | 用 SQLite 的 `WITHOUT ROWID`、`STRICT` 等特性炫技，迁移时全部要重写 |
| 初始化可重复执行 | 建表脚本先反序 DROP；种子全部 `ON CONFLICT DO NOTHING` | 跑第二遍就报错，或悄悄插重复行把角色权限数从 32 涨到 64 |
| 权限数据是唯一事实源 | 54 权限点、318 绑定全部落库；代码侧常量只是种子 | 权限判断靠 `if role == 'admin'`，新增角色要改代码 |
| 判定可审计 | 每次拒绝写 `sys_auth_audit_log`，含所需权限点与拒绝类型 | 用户报"我看不到订单"，运维只能猜 |

**PRD 7.1 的六条原则照单执行**，只有一处需要如实修正：PRD 说"绝大多数表带 `yn`"，实际存量 66 张表里 **33 张没有 `yn`**，而且不全是日志表（`series`、`order`、`order_item`、`series_cohort_session` 都没有）。设计上**不擅自加列**（违反 FR-IAM-28「存量表结构不得改动」），但要按这个事实写代码——见 F-03。

---

## 3. 设计决策（改这些等于改设计）

| # | 决策 | 理由 | 代价 |
| --- | --- | --- | --- |
| **D-01** | MVP 用单文件 SQLite，不引入 ORM、不引入迁移框架；`script.sql` 是唯一 DDL 事实源 | 与项目现状一致（`init_db.py` 整体加载单文件、PyMySQL 手写 SQL）；MVP 阶段表结构变动频繁，DROP 重建比维护 20 个迁移文件更快 | 改表要重建库；不能对生产做增量变更。见第 10 章末尾 |
| **D-02** | 表名、列名、约束名（`uk_`/`fk_`/`idx_`）与 MySQL 版逐字一致 | 切库时 SQL 语句不用改；`information_schema` 与 `sqlite_master` 的迁移脚本可以自动化 | 无 |
| **D-03** | 类型映射按固定表（第 4 章），不做"看起来更 SQLite"的改写（如把布尔写成 `BOOLEAN`） | SQLite 类型是"亲和性"而非强类型，声明 `BOOLEAN` 也只是 `INTEGER` 的别名；统一用 `INTEGER` 最诚实 | 读 DDL 时看不出 0/1 的语义，需靠列注记 |
| **D-04** | 时间列一律 `TEXT`，格式 `'YYYY-MM-DD HH:MM:SS'`，**不给默认值** | 语义是 Asia/Shanghai。若用 `DEFAULT CURRENT_TIMESTAMP`，SQLite 写入的是 UTC，差 8 小时且没有任何报错 | 每条 INSERT 都必须带时间；漏了会因 `NOT NULL` 立即失败（这是好事） |
| **D-05** | 金额列 `NUMERIC`，精度由应用侧保证（四舍五入到 2 位） | SQLite 无定点类型，`NUMERIC` 亲和性会把 `6800.00` 存成 REAL。用 `TEXT` 存金额更糟——`SUM()` 会隐式转换，排序会按字符串 | 浮点误差风险常驻；见 F-04 与第 5.3 节的应用侧约定 |
| **D-06** | 只有 7 个已知 JSON 列加 `CHECK(json_valid(x))` | 这是 SQLite 下能拿到的唯一"类型级"保证，成本为零 | 若某处需要写非法 JSON 做灰度，会被挡住（这正是想要的） |
| **D-07** | 枚举**不建** `CHECK` 约束，靠列注记 + 文档附录 | 遵循 BR-06（`VARCHAR` + 注释，扩展值免 DDL）。而且 SQLite 的 `CHECK` 无法在某些 `ALTER` 场景下加上 | 非法枚举值能落库；必须靠应用层校验（这是 BR-06 已经接受的代价） |
| **D-08** | 外键在 DDL 里全量声明；`PRAGMA foreign_keys` 由**每个连接**开启，建表脚本临时关闭 | SQLite 的外键默认关闭，且 PRAGMA 不随文件保存。忘记开 = 所有外键形同虚设 | 每个数据库连接都要执行一次 PRAGMA；漏掉不会报错，只会静默失效 |
| **D-09** | 软删状态保持原样，不给缺失的表补 `yn` | FR-IAM-28：存量 66 张表的字段与约束不得改动 | 代码里"哪些表要带 `yn = 1`"变成一张需要记住的清单，见第 4.4 节 |
| **D-10** | 权限域 5 表沿用 `权限数据模型-plan` 的 D2/D3/D4：`revoked_at` NOT NULL + 哨兵 `9999-12-31 23:59:59`；`scope_id` NOT NULL DEFAULT 0；`max_scope_type` 与 `scope_type` 分开 | MySQL/SQLite 的唯一键对 NULL 都不去重，用 NULL 表达"未撤销"会让 `(user, role, scope)` 唯一约束失效 | 撤销记录必须写时间戳；查询生效授予必须带 `revoked_at = 哨兵` 条件 |
| **D-11** | `role_category` → `sys_role` 的映射留在应用常量，**不建映射表** | 建表就变成第 72 张表，超出 PRD 7.2 的 5 张；且映射只有 6 条固定值，代码里更好审 | 想知道"客服对应哪个角色"要翻代码，不能只查库。见 6.2 |
| **D-12** | 只补 12 个索引（权限域 5 + 业务补强 7），其余按 PRD 7.7 延后 | 50k 量级下全表扫可接受；索引是写放大，MVP 阶段没有真实查询分布就加索引等于猜 | 百万级时要再补一轮；见 7.1 的取舍说明 |

---

## 4. 通用约定

### 4.1 类型映射表（SQLite 侧）

| MySQL 声明 | SQLite 声明 | 说明 |
| --- | --- | --- |
| `BIGINT PRIMARY KEY AUTO_INCREMENT` | `INTEGER PRIMARY KEY AUTOINCREMENT` | 只有主键能自增；`AUTOINCREMENT` 保证 id 不复用（配合软删语义） |
| `BIGINT` / `INT` / `TINYINT` | `INTEGER` | 三者对 SQLite 无差别 |
| `VARCHAR(n)` | `TEXT` | **长度不再校验**，见 F-05 |
| `TEXT` | `TEXT` | 同义 |
| `DATETIME` / `DATE` / `TIME` | `TEXT` | 统一 `'YYYY-MM-DD HH:MM:SS'`；`DATE` 存 `'YYYY-MM-DD'`，`TIME` 存 `'HH:MM:SS'` |
| `DECIMAL(12,2)` / `DECIMAL(8,4)` | `NUMERIC` | 见 5.3 |
| `JSON` | `TEXT` + `CHECK(... json_valid ...)` | 7 列，见 5.2 |
| `UNIQUE KEY uk_x (a, b)` | `CONSTRAINT uk_x UNIQUE (a, b)` | 命名不变 |
| `KEY idx_x (a)` | 独立的 `CREATE INDEX idx_x ON t (a)` | SQLite 没有内联普通索引语法 |
| `COMMENT '...'` | 行尾 `-- ...` | SQLite 无 COMMENT 语法，注释只存在于 `.sql` 文件里，不进库 |

### 4.2 时间

- 全部列 `TEXT NOT NULL`，无默认值（D-04）。
- 语义固定 `Asia/Shanghai`，由应用侧 `local_now()` 生成；**禁止**写入 UTC 或带时区偏移的字符串。
- 为什么不用 `DEFAULT (datetime('now','+8 hours'))`：看起来能用，但把时区假设埋进了 DDL，且和 MySQL 版的 `NOT NULL`（无默认）行为不一致，切库时又是一处静默差异。

### 4.3 金额与比率

36 个 `DECIMAL` 列，SQLite 下全部是 `NUMERIC`。应用侧约定三条：

1. 写入前四舍五入到 2 位（比率到 4 位），不要依赖数据库截断。
2. 比较用区间而非等值：`abs(a - b) < 0.005`，不要写 `a = b`（浮点）。
3. 出参转 float 时保留 2 位（与既有 `money()` 辅助函数一致）。

第 11 章的校验里，金额类断言全部用 `round(x, 2)` 比较，就是为了不把浮点误差误报成数据错误。

### 4.4 软删

- **35 张表**带 `yn`（既有 33 张 + 权限域 2 张：`sys_role`、`sys_permission`）。
- **36 张表没有 `yn`**（完整清单见 5.2 的"yn"列标 `—` 的行，共 36 行）。这不代表它们不软删，而是用业务字段表达：`shopping_cart_item.removed_at`、`series_exposure_log` 只追加、`order`/`order_item` 用 `order_status`/`order_item_status` 表达终态；权限域的 `sys_role_permission` 用唯一键表达存在性、`sys_user_role` 用 `revoked_at` 表达失效。
- 查代码时不要假设"所有表都有 `yn = 1`"——这是 36 个 `ProgrammingError` 的来源。

### 4.5 枚举

存量 65 个枚举列 + 权限域 5 个（`scope_type`×2、`max_scope_type`、`result`、`deny_type`），值写在列注记里（`-- 枚举：a,b,c`）。**库不约束**，所以：

- 写入路径必须有应用层校验（`app/enums.py`，见 `交易与学习链路修复-plan` D-04）。
- 统计口径依赖枚举值时，先 `SELECT DISTINCT` 看实际分布——非法值能落库（已发生 Q-01）。

### 4.6 标识与编码

`INS000001`（机构）、`SER000001`（系列）、`COH000001`（班次）、`ORD+日期+序号`（订单）、`PAY`/`RF`/`TK`（支付/退款/工单）。编码由应用生成，唯一键兜底；不设计序列发生器表——MVP 用"日期 + 当日序号"，冲突由唯一键暴露，重试即可。

---

## 5. 表结构总览

### 5.1 分布

| 域 | 表数 | 说明 |
| --- | --- | --- |
| 基础维度 | 7 | 7 张 `dim_*` |
| 用户与组织 | 11 | `sys_user` + 5 张 `org_*` + 3 张负责人表 + 2 张档案表 |
| 课程供给 | 11 | `series` 到 `session_exam` |
| 题库 | 4 | 题库/题目/两张关联表 |
| 营销与转化 | 10 | 券、日志、收藏、购物车、咨询、领券 |
| 交易 | 4 | 订单/明细/支付/退款 |
| 履约 | 1 | `student_cohort_rel`（学习权限的唯一来源） |
| 学习过程 | 5 | 考勤、播放、播放事件、作业提交、考试提交 |
| 互动 | 3 | 讨论主题/回复、班次评价 |
| 服务 | 3 | 工单、跟进、满意度 |
| 经营衍生与风控 | 7 | 课酬、返佣、风险预警、处置、内容审核 |
| **权限治理** | **5** | **`sys_role` / `sys_permission` / `sys_role_permission` / `sys_user_role` / `sys_auth_audit_log`** |
| 合计 | **71** | |

### 5.2 全表清单

详细字段见 `script.sql`（DDL 是唯一事实源，本文不复述 792 个列定义，避免双份维护漂移）。下表用于定位：列数、外键数、唯一键数、是否带 `yn`。

### 基础维度

| 表 | 用途 | 列数 | 外键 | 唯一键 | yn |
| --- | --- | --- | --- | --- | --- |
| `dim_channel` | 机构招生渠道维表 | 9 | 0 | 1 | 有 |
| `dim_course_category` | 课程分类维表 | 9 | 1 | 1 | 有 |
| `dim_question_type` | 题型维表 | 9 | 0 | 1 | 有 |
| `dim_learner_identity` | 学习者身份维表 | 7 | 0 | 1 | 有 |
| `dim_grade` | 学业层级维表 | 9 | 1 | 1 | 有 |
| `dim_education_level` | 学历层次维表 | 7 | 0 | 1 | 有 |
| `dim_learning_goal` | 学习目标维表 | 7 | 0 | 1 | 有 |

### 用户与组织

| 表 | 用途 | 列数 | 外键 | 唯一键 | yn |
| --- | --- | --- | --- | --- | --- |
| `sys_user` | 平台账号主表 | 12 | 0 | 2 | 有 |
| `org_institution` | 机构主表 | 11 | 0 | 1 | 有 |
| `org_campus` | 校区表 | 11 | 1 | 1 | 有 |
| `org_department` | 部门表 | 10 | 3 | 1 | 有 |
| `org_staff_role` | 机构职员角色表 | 9 | 1 | 1 | 有 |
| `staff_profile` | 职员档案表 | 11 | 5 | 2 | 有 |
| `org_institution_manager` | 机构负责人表 | 6 | 2 | 1 | 有 |
| `org_campus_manager` | 校区负责人表 | 6 | 2 | 1 | 有 |
| `org_department_manager` | 部门负责人表 | 6 | 2 | 1 | 有 |
| `org_classroom` | 教室资源表 | 10 | 2 | 1 | 有 |
| `student_profile` | 学员档案表 | 16 | 5 | 1 | 有 |

### 课程供给

| 表 | 用途 | 列数 | 外键 | 唯一键 | yn |
| --- | --- | --- | --- | --- | --- |
| `series` | 课程系列主表 | 14 | 2 | 1 | — |
| `series_category_rel` | 课程系列分类关系表 | 6 | 2 | 1 | — |
| `series_cohort` | 班次主表 | 15 | 4 | 1 | 有 |
| `series_cohort_course` | 班次课程模块表 | 12 | 1 | 2 | — |
| `series_cohort_session` | 课次主表 | 12 | 2 | 1 | — |
| `session_teacher_rel` | 课次教师关系表 | 6 | 2 | 1 | — |
| `session_asset` | 课次资源表 | 13 | 2 | 1 | — |
| `session_video` | 课次视频表 | 12 | 1 | 1 | — |
| `session_video_chapter` | 课次视频章节表 | 8 | 1 | 1 | — |
| `session_homework` | 课次作业表 | 8 | 2 | 1 | — |
| `session_exam` | 课次考试表 | 14 | 2 | 1 | — |

### 题库

| 表 | 用途 | 列数 | 外键 | 唯一键 | yn |
| --- | --- | --- | --- | --- | --- |
| `question_bank` | 题库主表 | 8 | 2 | 1 | 有 |
| `question` | 题目主表 | 11 | 2 | 1 | 有 |
| `session_homework_question_rel` | 作业题目关系表 | 7 | 2 | 2 | — |
| `session_exam_question_rel` | 考试题目关系表 | 7 | 2 | 2 | — |

### 营销与转化

| 表 | 用途 | 列数 | 外键 | 唯一键 | yn |
| --- | --- | --- | --- | --- | --- |
| `coupon` | 优惠券主表 | 18 | 1 | 1 | 有 |
| `coupon_category_rel` | 优惠券分类适用范围关系表 | 5 | 2 | 1 | — |
| `coupon_series_rel` | 优惠券课程系列适用范围关系表 | 5 | 2 | 1 | — |
| `series_exposure_log` | 课程系列曝光日志表 | 8 | 2 | 0 | — |
| `series_visit_log` | 课程系列访问日志表 | 9 | 3 | 0 | — |
| `series_search_log` | 课程搜索日志表 | 8 | 2 | 0 | — |
| `series_favorite` | 课程系列收藏表 | 7 | 2 | 1 | 有 |
| `shopping_cart_item` | 购物车明细表 | 9 | 2 | 1 | — |
| `consultation_record` | 咨询记录表 | 11 | 4 | 0 | — |
| `coupon_receive_record` | 领券记录表 | 12 | 2 | 1 | 有 |

### 交易

| 表 | 用途 | 列数 | 外键 | 唯一键 | yn |
| --- | --- | --- | --- | --- | --- |
| `order` | 订单主表 | 18 | 5 | 1 | — |
| `order_item` | 订单明细表 | 14 | 5 | 0 | — |
| `payment_record` | 支付记录表 | 13 | 2 | 1 | — |
| `refund_request` | 退款申请表 | 21 | 7 | 1 | 有 |

### 履约

| 表 | 用途 | 列数 | 外键 | 唯一键 | yn |
| --- | --- | --- | --- | --- | --- |
| `student_cohort_rel` | 学员班次关系表 | 12 | 5 | 2 | — |

### 学习过程

| 表 | 用途 | 列数 | 外键 | 唯一键 | yn |
| --- | --- | --- | --- | --- | --- |
| `session_attendance` | 课次考勤表 | 12 | 5 | 1 | — |
| `session_video_play` | 视频播放会话表 | 18 | 4 | 1 | — |
| `session_video_play_event` | 视频播放事件表 | 9 | 1 | 0 | — |
| `session_homework_submission` | 作业提交表 | 16 | 6 | 2 | — |
| `session_exam_submission` | 考试作答表 | 13 | 4 | 2 | — |

### 互动

| 表 | 用途 | 列数 | 外键 | 唯一键 | yn |
| --- | --- | --- | --- | --- | --- |
| `cohort_discussion_topic` | 班次讨论主题表 | 13 | 3 | 0 | — |
| `cohort_discussion_post` | 班次讨论回复表 | 11 | 4 | 0 | 有 |
| `cohort_review` | 班次评价表 | 17 | 4 | 2 | 有 |

### 服务

| 表 | 用途 | 列数 | 外键 | 唯一键 | yn |
| --- | --- | --- | --- | --- | --- |
| `service_ticket` | 客服工单表 | 19 | 6 | 1 | 有 |
| `service_ticket_follow_record` | 工单跟进记录表 | 10 | 2 | 0 | — |
| `service_ticket_satisfaction_survey` | 工单满意度调查表 | 11 | 3 | 2 | 有 |

### 经营衍生与风控

| 表 | 用途 | 列数 | 外键 | 唯一键 | yn |
| --- | --- | --- | --- | --- | --- |
| `teacher_compensation_bill` | 教师课酬账单表 | 17 | 3 | 1 | 有 |
| `teacher_compensation_item` | 教师课酬明细表 | 12 | 5 | 1 | — |
| `channel_commission_bill` | 渠道返佣账单表 | 14 | 3 | 1 | 有 |
| `channel_commission_item` | 渠道返佣明细表 | 9 | 3 | 1 | — |
| `risk_alert_event` | 风险预警事件表 | 23 | 8 | 1 | 有 |
| `risk_disposal_record` | 风险处置记录表 | 9 | 2 | 0 | — |
| `ugc_moderation_task` | 内容审核任务表 | 17 | 6 | 1 | 有 |
### 权限治理（5，本次新增）

| 表 | 用途 | 列数 | 外键 | 唯一键 | yn |
| --- | --- | --- | --- | --- | --- |
| `sys_role` | 角色定义（含 `scope_type` / `max_scope_type`） | 11 | 0 | 1 | 有 |
| `sys_permission` | 权限点注册表（54 个） | 16 | 0 | 2 | 有 |
| `sys_role_permission` | 角色-权限绑定（318 条） | 4 | 2 | 1 | — |
| `sys_user_role` | 用户角色授予（含组织节点、哨兵撤销） | 11 | 3 | 1 | — |
| `sys_auth_audit_log` | 鉴权审计（只追加） | 12 | 0 | 0 | — |

> 编号 67–71 对应 PRD 7.2 的新增 5 表。`sys_role_permission` / `sys_user_role` 没有 `yn`：绑定用唯一键表达存在性，授予用 `revoked_at` 表达失效，都不需要软删列。


### 5.3 需要逐列说明的部分

以下三类表变化最频繁、最容易被误读，逐列列出。

#### 5.3.1 权限治理 5 表（本次新增）

**`sys_role`** — 角色定义，8 个预置

| 列 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | INTEGER | PK AUTOINCREMENT | |
| `role_code` | TEXT | NOT NULL, `uk_sys_role_code` | `student` / `teacher` / `academic` / `sales` / `service` / `operations` / `management` / `platform_admin` |
| `role_name` | TEXT | NOT NULL | 中文名 |
| `scope_type` | TEXT | NOT NULL | 枚举：`self,campus,institution,all`，**默认**数据范围 |
| `max_scope_type` | TEXT | NOT NULL | 同上枚举，**可被授予的最宽**范围（D4：与默认分开） |
| `is_builtin` | INTEGER | NOT NULL DEFAULT 0 | 8 个预置为 1，不可物理删除 |
| `sort_no` | INTEGER | NOT NULL DEFAULT 0 | 列表排序 |
| `remark` | TEXT | NULL | |
| `yn` | INTEGER | NOT NULL DEFAULT 1 | 停用即置 0（FR-IAM-02） |
| `created_at` / `updated_at` | TEXT | NOT NULL | |

**`sys_permission`** — 54 个权限点，`permission_no` 一旦发布不复用、不重排

| 列 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | INTEGER | PK | 与 `permission_no` 数值一致（P001 → 1），便于人工核对 |
| `permission_no` | TEXT | NOT NULL, `uk_sys_permission_no` | `P001`~`P054` |
| `permission_code` | TEXT | NOT NULL, `uk_sys_permission_code` | `域:资源:动作`，全小写 |
| `permission_name` | TEXT | NOT NULL | 中文名。**注意**：附录 C 没有名称列，名称来自前端常量/计划书 |
| `domain` / `resource` / `action` | TEXT | NOT NULL | 由 `permission_code` 拆分（P039 四段编码的处理见 F-02） |
| `flag_anonymous` | INTEGER | NOT NULL DEFAULT 0 | 可匿名调用，不查角色（仅 P001–P003） |
| `flag_self` | INTEGER | NOT NULL DEFAULT 0 | 强制追加 `user_id = 当前用户` |
| `flag_scope` | INTEGER | NOT NULL DEFAULT 0 | 需按数据范围判定资源归属（仅 3 个） |
| `flag_admin` | INTEGER | NOT NULL DEFAULT 0 | 管理域，需审计（P046–P054） |
| `is_builtin` / `sort_no` / `yn` | INTEGER | NOT NULL DEFAULT 1/0/1 | |
| `created_at` / `updated_at` | TEXT | NOT NULL | |

标记位由**编码后缀 + 编号区间**推导，不是手填：`anonymous = no ≤ 3`、`self = code 以 _self 结尾`、`scope = code 以 _scope 结尾`、`admin = no ≥ 46`。实测分布：self 31 / scope 3 / admin 9 / anonymous 3。注意 self 的 31 ≠ P1 组的 32——`marketing:coupon:read`（P011，可领券列表）是公开列表，不该强制归属过滤，所以不带 `_self` 后缀。这是**有意的**，不是漏标。

**`sys_role_permission`** — 318 条绑定

| 列 | 类型 | 约束 |
| --- | --- | --- |
| `id` | INTEGER | PK |
| `role_id` | INTEGER | NOT NULL, FK → `sys_role.id` |
| `permission_id` | INTEGER | NOT NULL, FK → `sys_permission.id` |
| `created_at` | TEXT | NOT NULL |

唯一键 `uk_sys_role_permission (role_id, permission_id)`：**唯一的幂等手段**。种子脚本按"插入或忽略"而不是"先删后插"——先删后插在并发或中断时会留下半成品（`权限数据模型-plan` Task 4 步骤 3）。

**`sys_user_role`** — 授予记录，撤销写时间戳

| 列 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | INTEGER | PK | |
| `user_id` | INTEGER | NOT NULL, FK → `sys_user.id` | |
| `role_id` | INTEGER | NOT NULL, FK → `sys_role.id` | |
| `scope_type` | TEXT | NOT NULL | 本次授予的**实际**范围 |
| `scope_id` | INTEGER | NOT NULL DEFAULT 0 | 机构/校区 id；0 表示无节点（`self`/`all`） |
| `granted_by` | INTEGER | NULL, FK → `sys_user.id` | 系统回填为 NULL |
| `granted_at` | TEXT | NOT NULL | |
| `revoked_at` | TEXT | NOT NULL DEFAULT `'9999-12-31 23:59:59'` | **哨兵值表示未撤销** |
| `revoke_reason` | TEXT | NULL | |
| `created_at` / `updated_at` | TEXT | NOT NULL | |

唯一键 `uk_sys_user_role (user_id, role_id, scope_id, revoked_at)`。为什么不是 `(user_id, role_id, scope_id)`：撤销一次后要能再授予一次，若唯一键不含 `revoked_at`，二次授予会撞键。这也是为什么 `revoked_at` 必须 NOT NULL——NULL 在唯一键里互不相等，会让"未撤销"的重复授予全部通过（D-10）。

**`sys_auth_audit_log`** — 只追加，无 `yn`

| 列 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | INTEGER | PK | |
| `user_id` | INTEGER | NULL | 匿名拒绝时为 NULL |
| `institution_id` | INTEGER | NULL | 机构上下文（PRD 5.10） |
| `request_id` | TEXT | NULL | 与访问日志串联 |
| `http_method` | TEXT | NOT NULL | |
| `path_template` | TEXT | NOT NULL | 模板化路径，如 `/api/v1/users/:id`。**不要存真实 id**，否则按端点聚合失效（前端 mock 曾犯过，见 B-05） |
| `required_permission` | TEXT | NULL | 所需权限点的**编码**（如 `system:user:read`）。见 F-01：前端目前按编号解析 |
| `result` | TEXT | NOT NULL | 枚举：`allow,deny` |
| `deny_type` | TEXT | NULL | 枚举：`no_role,missing_permission,scope_denied,invalid_context` |
| `detail` | TEXT | NULL | |
| `client_ip` | TEXT | NULL | |
| `created_at` | TEXT | NOT NULL | |

#### 5.3.2 交易与履约 4 表（数据范围判定最依赖）

`order` / `order_item` / `payment_record` / `refund_request` 的关键点不是字段多，而是**机构与校区信息分布不均**：

| 表 | 有 `institution_id` | 有 `campus_id` | 后果 |
| --- | --- | --- | --- |
| `order` | 有 | **无** | `institution` 档可直接过滤；`campus` 档必须经 `order_item → series_cohort.campus_id` |
| `order_item` | 有 | **无** | 同上 |
| `payment_record` | 有 | 无 | `institution` 档直接过滤 |
| `refund_request` | 有 | 无 | 同上 |
| `series_cohort` | 有 | **有** | 唯一同时带机构与校区的交易链路表，所以它是 `campus` 档的枢纽 |
| `service_ticket` | 有 | 无 | `institution` 档用自身列；`campus` 档经 `order_item` |

这解释了 `数据权限-plan` 的 D2/D3：`institution` 档优先用自身列（有索引、生成时已对齐），`campus` 档只能走链路（没有更短路径）。**如果为了省事给 `order` 加一列 `campus_id`**，就等于在存量表上加冗余字段，且与 `series_cohort.campus_id` 存在双写不一致风险——不做。

金额不变量（BR-01）：`payable_amount = total_amount - discount_amount`；`order_item.payable_amount` 之和 ≤ `order.payable_amount`；支付成功时 `payment_record.amount = order.paid_amount`。三条都在第 11 章有断言。

#### 5.3.3 组织与档案（多机构任职的歧义）

`staff_profile` 的唯一键是 `(institution_id, user_id)`，不是 `(user_id)`。这意味着**同一个人可以在两家机构各有一份档案**（种子数据里 70002 就是如此）。所以"这个用户是什么角色"在没有机构上下文时不确定——PRD 5.10 用 `X-Institution-Id` 消歧，未指定时取最窄。

数据库层面能做的是：

- `sys_user_role.scope_id` 区分同一角色在不同机构的授予（种子数据里 70002 有两条 `management`，`scope_id` 分别是 1 和 2）；
- 不建 `(user_id, role_id)` 唯一键——那会把多机构任职直接堵死。

---

## 6. 关键链路的数据建模

### 6.1 授权判定链（PRD 5.8 的 9 步）→ 落到哪些表

| 步骤 | 读/写的表 | 关键条件 |
| --- | --- | --- |
| 1. 读 `X-User-Id` | — | 缺失且端点非 anonymous → 401 |
| 2. 校验用户存在且启用 | `sys_user` | `yn = 1`，否则 404（不泄露状态） |
| 3. 取端点声明的权限点 | `sys_permission`（启动时加载） | 未声明 → 启动/CI 拦截 |
| 4. anonymous 放行 | `sys_permission.flag_anonymous` | P001–P003 |
| 5. 加载生效角色集 → 权限并集 | `sys_user_role` + `sys_role` + `sys_role_permission` | `revoked_at = '9999-12-31 23:59:59'`；`scope_type='institution'` 时还要 `scope_id = 上下文` |
| 6. 并集不含所需点 → 403 | `sys_auth_audit_log` | 记 `deny_type='missing_permission'` + 缺失的编码 |
| 7. `flag_self` → 追加归属过滤 | 业务表 | 由调用方拼 `user_id = ?` |
| 8. `flag_scope` → 判资源归属 | 业务表 + `org_*` | 不满足 → 404（D-05 不泄露存在性） |
| 9. 放行 | — | 业务代码里不得再出现角色判断 |

第 5 步的 SQL 是整套设计的性能与正确性核心：

```sql
-- 生效角色（带机构上下文；scope_type='institution' 的授予只认当前机构）
SELECT r.role_code, ur.scope_type, ur.scope_id
FROM sys_user_role ur
JOIN sys_role r ON r.id = ur.role_id
WHERE ur.user_id = :uid
  AND ur.revoked_at = '9999-12-31 23:59:59'
  AND (ur.scope_type <> 'institution' OR ur.scope_id = :institution_id);

-- 权限并集
SELECT DISTINCT rp.permission_id
FROM sys_user_role ur
JOIN sys_role_permission rp ON rp.role_id = ur.role_id
WHERE ur.user_id = :uid AND ur.revoked_at = '9999-12-31 23:59:59';
```

索引 `idx_sys_user_role_user_revoked (user_id, revoked_at)` 就是为第一条准备的。

### 6.2 `role_category` → 角色（为什么没有映射表）

人事语义（`org_staff_role.role_category`，六值）与权限语义（`sys_role.role_code`，八角色）不是一一对应：

| `role_category` | `sys_role` |
| --- | --- |
| `teacher` / `academic` / `sales` / `operations` / `service` / `management` | 同名角色 |
| （无，但有 `student_profile`） | `student` |
| （人工授予） | `platform_admin` |

按 D-11 不建映射表。代价：查库看不出"客服对应哪个角色"；补偿：映射写在 `app/role_matrix.py` 的 `ROLE_CATEGORY_MAPPING`，且 `权限数据模型-plan` Task 2 有单测钉住六个键。**如果将来出现"一个 category 对应多个角色"的需求，这里必须改成表**，届时是第 72 张表，需要重新走设计评审。

### 6.3 订单 → 支付 → 报名（Q-03 的数据侧前提）

```
series_cohort ──┐
                ├─ order_item ── order ── payment_record
campus_id       │                 │            │
                └─ student_cohort_rel ◄────────┘（Q-03：回调事务内建关系）
                        │
                        └─ session_attendance / 学习进度 / 工单（order_item_id 反查）
```

要点：

- `student_cohort_rel` 是**学习权限的唯一来源**，`GET /me/cohorts` 只认它，不认订单。所以 Q-03（支付成功未建报名关系）在数据侧的表现是"付了钱但学习中心空"，而不是订单状态错。
- `student_cohort_rel.order_item_id` 是唯一键，天然防重复报名（同一订单明细只能建一条）。
- `service_ticket.order_item_id` 与 `refund_request_id` 同时存在，意味着工单可以挂在"履约"或"退款"任一侧；两者都为 NULL 时是纯咨询类工单。这是 `客服作业-plan` 的队列筛选依据。

### 6.4 数据范围四档：用真实数据跑一遍

第 11 章有完整输出，这里只列结论：

| 档位 | 判定方式 | 实测 |
| --- | --- | --- |
| `self` | 不产生范围片段，直接 `user_id = 当前用户` | 70008 看到 1 笔订单；70009 看到 0 笔 |
| `campus` | 经 `order_item → series_cohort.campus_id` | 70004（campus 1）看到 TP 1 张工单；campus 3 无工单 |
| `institution` | 直接用资源自身 `institution_id` | 机构 1 有 1 笔订单、1 张工单；机构 2 为 0 |
| `all` | 不加范围条件 | 70001 跨两机构可见 |

---

## 7. 索引设计

### 7.1 只补 12 个的理由

PRD 7.7 的结论是"50k 量级可接受，百万级须补组合索引"。MVP 阶段没有真实查询分布，**按猜加索引等于把写放大固化下来**。所以只补两类：

1. **新端点必然要扫的**（权限域 5 个）；
2. **既有端点已明确写成 `WHERE` 条件的**（业务补强 7 个）。

| 索引 | 表 | 列 | 服务于 |
| --- | --- | --- | --- |
| `idx_sys_user_role_user_revoked` | `sys_user_role` | `user_id, revoked_at` | PRD 5.8 第 5 步 |
| `idx_sys_user_role_role_revoked` | `sys_user_role` | `role_id, revoked_at` | 角色详情统计持有者、LAST_ADMIN_PROTECTED |
| `idx_sys_auth_audit_user_time` | `sys_auth_audit_log` | `user_id, created_at` | 审计按用户筛选 |
| `idx_sys_auth_audit_path_time` | `sys_auth_audit_log` | `path_template, created_at` | 审计按端点聚合 |
| `idx_sys_auth_audit_result_time` | `sys_auth_audit_log` | `result, created_at` | deny 排障主路径 |
| `idx_order_user_created` | `order` | `user_id, created_at` | `GET /me/orders` 倒序分页 |
| `idx_order_item_order` | `order_item` | `order_id` | 订单详情装配明细 |
| `idx_payment_record_order` | `payment_record` | `order_id` | 支付摘要、回调幂等校验 |
| `idx_refund_request_status_time` | `refund_request` | `refund_status, created_at` | 退款队列 |
| `idx_service_ticket_status_priority` | `service_ticket` | `ticket_status, priority_level` | 工单队列排序 |
| `idx_student_cohort_rel_user_status` | `student_cohort_rel` | `user_id, enroll_status` | 我的班次 |
| `idx_series_cohort_series` | `series_cohort` | `series_id` | 系列详情展开班次 |

另有 1 个来自存量 DDL：`idx_coupon_receive_record_user_coupon (user_id, coupon_id)`。

### 7.2 刻意没加的索引

| 候选 | 不加的理由 |
| --- | --- |
| `order (institution_id, order_status)` | 50k 量级下机构内订单最多万级，顺序扫可接受；等有慢查询日志再补 |
| `service_ticket (assignee_user_id)` | 客服队列当前按状态+优先级进，不按人进；先观察 |
| `sys_user (mobile)` / `(email)` | 已有唯一键，唯一键自带索引 |
| 全文检索列（`title`、`stem`） | SQLite FTS5 与 MySQL FULLTEXT 语法不同，不能共用；等有搜索需求再单独设计 |

---

## 8. 初始化数据

`init_data.sql` 分五段，630 行，全部 `ON CONFLICT DO NOTHING`（**不用** `INSERT OR IGNORE`：后者连外键冲突也吞掉，会把数据错误藏起来）。

| 段 | 内容 | 量 | 可否删除 |
| --- | --- | --- | --- |
| 1 | 7 张 `dim_*` 最小可用集 | 渠道 8 / 分类 12 / 题型 5 / 身份 4 / 学业 8 / 学历 5 / 目标 5 | 不能（外键依赖） |
| 2 | 组织 | 2 机构 / 3 校区 / 6 部门 / 7 职员角色 / 3 教室 / 4 负责人 | 不能 |
| 3 | 账号与档案 | 10 账号 / 8 职员档案 / 2 学员档案 | 不能（权限授予依赖） |
| 4 | 权限注册表与授予 | 54 权限点 / 8 角色 / 318 绑定 / 11 授予（10 生效 + 1 历史） | 不能 |
| 5 | 演示业务闭环与审计 | 2 系列 / 2 班次 / 1 模块 / 2 课次 / 1 订单 / 1 支付 / 1 报名 / 1 工单 / 5 审计 | **可整段删除** |

### 8.1 权限数据的来源

54 个权限点与 318 条绑定**不是手工抄的**：从 `app/web/src/constants/{permissions,roles}.ts` 抽取，那份常量逐条对齐 PRD 附录 C/D，并且已有 36 个单测钉住（编号连续、编码规范、分组 3/32/10/9、标记位推导、角色矩阵 32/33/35/34/41/40/49/54）。抽取后又做了两道交叉校验：

1. 与 PRD 附录 C 逐条比对 54 个编号与编码 → **零差异**；
2. 与 PRD 附录 D.1 展开成集合后逐角色比对（不只是比数量）→ **8 个角色全部一致**。

### 8.2 演示账号的用途

| 账号 | 角色 | 范围 | 用来演示什么 |
| --- | --- | --- | --- |
| 70001 | `platform_admin` | all | 全量可见；53 个管理端点全通 |
| 70002 | `management` × 2（机构 1 / 机构 2） | institution | **多机构任职**：换 `X-Institution-Id` 决定生效角色集 |
| 70003 | `operations` | institution | 机构档但无校区（`campus_id` 为空），用于对照 |
| 70004 | `service` + 一条已撤销 `operations` | campus 1 | 生效授予 vs 历史授予；撤销售后仍留痕 |
| 70005 | `sales` | campus 1 | campus 档最窄的管理角色 |
| 70006 | `academic` | institution | 工单读+跟进，但无退款权限 |
| 70007 | `teacher` | campus 1 | 教师无管理权限，学员档案只读 |
| 70008 | `student` | self | 自助域 32 点；下单/报名/工单的当事人 |
| 70009 | `student` | self | 机构 2 的学员 → 看机构 1 数据必然 404 |
| 70010 | **无角色** | — | `403 NO_ROLE_ASSIGNED`（与"缺某个权限点"区分） |

### 8.3 刻意做的两处"不完美"

- **70003 的 `staff_profile.campus_id` 为空**：这样 `campus` 档的职员查不到他，`institution` 档可以。用来验证"授予范围 vs 档案归属"是两个概念。
- **70002 在两个机构各有一份档案**：这是 PRD 5.10 承认的"本设计最大的结构性风险"。种子里保留它，是为了让这个风险在开发期就暴露，而不是上线后由用户发现。

---

## 9. SQLite → MySQL 移植矩阵

### 9.1 差异清单

| 项 | SQLite（现在） | MySQL（上线） | 移植动作 |
| --- | --- | --- | --- |
| 自增主键 | `INTEGER PRIMARY KEY AUTOINCREMENT` | `BIGINT PRIMARY KEY AUTO_INCREMENT` | 批量替换 |
| 字符串 | `TEXT` | `VARCHAR(n)` | 需按原 DDL 恢复长度（**本文档不重复记录长度，见 `sql/edu.sql`**） |
| 时间 | `TEXT` + `'YYYY-MM-DD HH:MM:SS'` | `DATETIME` | 类型替换；SELECT 无需转换（MySQL 直接吃这个格式） |
| 金额 | `NUMERIC` | `DECIMAL(12,2)` / `DECIMAL(8,4)` | 类型替换后才真正获得定点精度 |
| JSON | `TEXT` + `CHECK(json_valid)` | `JSON` | 类型替换；`JSON_CONTAINS` 替换 `json_each` |
| 布尔/枚举 | `INTEGER` / `TEXT` + 注记 | 同 | 无需动作 |
| 幂等插入 | `ON CONFLICT DO NOTHING` | `INSERT IGNORE` 或 `ON DUPLICATE KEY UPDATE` | 逐条替换（注意 `INSERT IGNORE` 也会吞外键错误，优先 `ON DUPLICATE KEY UPDATE id=id`） |
| 表/列注释 | 行尾 `--` | `COMMENT = '...'` | 建表脚本需重新生成（`sql/edu.sql` 已是 MySQL 版，可直接复用） |
| 外键开关 | `PRAGMA foreign_keys`（每连接） | 默认开启，可 `SET FOREIGN_KEY_CHECKS=0` 临时关 | 应用初始化时不用再执行 PRAGMA |
| 标识符引号 | 反引号（兼容） | 反引号 | 无需动作 |
| 字符集 | UTF-8（文件即库） | `utf8mb4` + `utf8mb4_0900_ai_ci` | 建库时指定 |

### 9.2 迁移步骤（10 步）

1. 用 `sql/edu.sql` 的 MySQL 版建表（已有），再追加权限域 5 表（`script.sql` 中 RBAC 段的 MySQL 化版本）。
2. 类型比对：以本文章节 4.1 的映射表为清单，逐列确认没有遗漏 `TEXT → VARCHAR(n)` 的长度恢复。
3. 把 7 个 JSON 列的 `CHECK(json_valid)` 换成 `JSON` 类型。
4. `init_data.sql` 的 `ON CONFLICT DO NOTHING` 逐条换成 `ON DUPLICATE KEY UPDATE id = id`。
5. 金额列改 `DECIMAL(12,2)` 后，重跑第 11 章的金额恒等断言（MySQL 下应更严格）。
6. 打开 `FOREIGN_KEY_CHECKS=1`，执行一次全量导入；任何外键错误都会在导入时报出（SQLite 版靠 `PRAGMA foreign_key_check` 兜底）。
7. 对比行数：`sys_permission 54 / sys_role 8 / sys_role_permission 318`，不一致就停下排查。
8. 抽样对比 5 个业务字段的实际值（金额、时间、JSON），确认没有精度/时区漂移。
9. 应用侧：确认连接初始化里不再执行 `PRAGMA foreign_keys`（MySQL 不需要）；确认行访问已用 PyMySQL 的 `DictCursor`（项目现状已是后者）。
10. 回滚预案：SQLite 文件保留一份，切库后一周内可回退。

> **不要做的事**：不要用 ORM 自动迁移工具"顺手"把 SQLite 迁到 MySQL。它会按自己的类型推断重建表，丢掉 `uk_`/`fk_` 命名与哨兵值默认值。

---

## 10. 一致性与完整性策略

### 10.1 靠数据库保证的

| 手段 | 覆盖 | 说明 |
| --- | --- | --- |
| 外键 177 条 | 全部跨表引用 | SQLite 下需每连接 `PRAGMA foreign_keys = ON`（D-08） |
| 唯一键 71 条 | 幂等、防重 | 见下表「关键唯一键」 |
| `CHECK(json_valid)` 7 条 | JSON 格式 | 只有 7 列有 |
| `NOT NULL` | 关键列 | 时间列全部 NOT NULL 且无默认值（D-04） |

关键唯一键与其防住的场景：

| 唯一键 | 防住什么 |
| --- | --- |
| `uk_sys_role_permission (role_id, permission_id)` | 重复绑定导致角色权限数从 32 涨到 64 |
| `uk_sys_user_role (user_id, role_id, scope_id, revoked_at)` | 同一人重复授予同一角色同一范围；二次授予不受阻（靠 `revoked_at` 区分） |
| `uk_student_profile_user (user_id)` | 一人多份学员档案 |
| `uk_staff_profile_user (institution_id, user_id)` | 一人同机构多份档案（跨机构允许，见 5.3.3） |
| `uk_student_cohort_rel_student_cohort (student_id, cohort_id)` | 重复报名 |
| `uk_org_institution_manager_institution (institution_id)` | 一机构多个"负责人" |

### 10.2 靠应用保证的（数据库兜不住的）

| 不变量 | 为什么库管不了 | 谁来管 |
| --- | --- | --- |
| 金额恒等 `payable = total - discount` | 需要跨列表达式；SQLite 的 `CHECK` 能写但 MySQL 迁移后语义不同 | 服务层 + 第 11 章断言 |
| `current_student_count` = 有效报名数 | 需要触发器维护；MVP 不引入触发器 | 服务层在报名/取消时更新；断言校验 |
| 最后一个超管不可移除 | 需要聚合判断（`active_admin_count() > 1`） | 服务层（409 `LAST_ADMIN_PROTECTED`） |
| `revoked_at ≥ granted_at` | 可用 CHECK 表达，但存量无 | 服务层 |
| 枚举取值合法 | D-07 有意不约束 | `app/enums.py` |
| 审计只追加 | SQLite 无列级权限 | 代码约定 + Code Review（不给 UPDATE/DELETE 权限） |

### 10.3 为什么不用触发器

SQLite 触发器可以做（例如报名时自增 `current_student_count`），但：

1. MySQL 迁移后触发器语法与行为不同，等于维护两套；
2. 触发器里的逻辑对应用不可见，排障成本高；
3. 项目现状是"业务逻辑在 Python 里"，引入触发器会造成两处事实源。

**结论**：MVP 不用触发器，一致性靠"服务层 + 每日校验脚本"。若上线后发现某条不变量反复被破坏，再单独评审是否上触发器或生成列。

---

## 11. 校验记录（可复现）

以下是实际执行结果，不是"设计上应该如此"。

### 11.1 脚本执行

```
$ python check_schema.py
executescript OK
表数: 71
索引数: 13
FK 检查: []
integrity: ('ok',)
staff_profile 外键数: 5

$ python verify_schema.py          # 逐表比对 SQLite 与 MySQL 源的列/外键/唯一键
比对表数 66 问题数 0
```

### 11.2 初始化数据 39 项断言

```
幂等： OK      （第二次执行后各表计数完全不变）
计数              权限点 54 / 角色 8 / 绑定 318 / 生效授予 10 / 历史授予 1
权限点结构        编号连续 / 编码唯一 / 匿名仅 P001-P003 / admin 仅 P046-P054
                 _self 后缀与标记一致 / _scope 后缀与标记一致 / 编码三段以上
角色矩阵          student 32 / teacher 33 / academic 35 / sales 34
                 service 41 / operations 40 / management 49 / platform_admin 54
                 platform_admin 覆盖全部
数据范围与授予    scope_type 取值合法 / 授予范围不超角色上限 / scope_id 与 scope_type 匹配
                 零角色账号存在 / 70002 两机构各一条
金额恒等（BR-01） 应付=原价-优惠 / 明细金额不超过订单应付 / 支付金额=订单实付
履约一致性        报名数=班次在读人数 / 报名有对应已支付订单明细
软删与外键        yn 全为 1 / 审计表无 yn 列 / 外键检查为空 / integrity_check ok
JSON 列           target_* 可被 json_each 展开 / JSON 校验生效
失败项：无
```

### 11.3 交叉比对（防止"数量对但成员错"）

| 比对 | 方法 | 结果 |
| --- | --- | --- |
| 54 个权限码 vs PRD 附录 C | 逐条比对编号与编码 | 零差异 |
| 8 个角色权限集 vs PRD 附录 D.1 | 把附录 D.1 的区间表达式展开成集合后逐角色比对（不是比数量） | 8/8 一致 |
| 66 张表的列 vs `sql/edu.sql` | `PRAGMA table_info` 与解析结果逐列比对 | 738 列零差异 |
| 外键数量 vs `sql/edu.sql` | `pragma_foreign_key_list` 计数 | 172 条一致 |

### 11.4 数据范围链路实测

```
70002 @inst1: [('management', 'institution', 1)]
70002 @inst2: [('management', 'institution', 2)]     <- 同一人，不同机构上下文
70010 @inst1: []                                      <- 零角色 -> NO_ROLE_ASSIGNED

institution 档：机构 1 有 1 笔订单；机构 2 为 0
campus 档（经 order_item -> series_cohort.campus_id）：campus 1 命中同一笔订单
self 档：70008 看到 1 笔；70009 看到 0 笔
跨机构学员看机构 1 工单：0 行（对应 404 DATA_SCOPE_DENIED）
70009 的权限并集：32 点（student）
```

---

## 12. 设计过程中发现的问题

不是"顺手修掉的"，每一条都需要有人决定怎么处理。按严重程度排序。

| # | 问题 | 影响 | 建议 |
| --- | --- | --- | --- |
| **F-01** | 审计表 `required_permission` 存**权限编码**（`鉴权执行引擎-plan`: `test_missing_permission_recorded_with_code` 明示），但已交付的前端 mock 按**权限编号**（`P047`）解析并渲染 | 接真后端时审计页"所需权限点"列会渲染成 `—（仅需身份）`，且不报错，属于静默错误 | 二选一：后端同时返回编号（多一列或应用层映射），或前端改用 `PERMISSION_BY_CODE`。倾向后者（码更稳定） |
| **F-02** | P039 编码 `service:ticket:follow:write` 是四段，PRD 5.4 声明"域:资源:动作"三段式 | 按 `:` 拆分 `domain/resource/action` 会出现 `resource='ticket:follow'` | 本次按"首段域、末段动作、中间全部为资源"兜底，编码不改（已发布的权限码不能重排）。建议 PRD 下一版把 5.4 改成"≥3 段"或把该码改为 `service:ticket_follow:write` |
| **F-03** | 存量 66 张表里 **33 张没有 `yn`**，且包含 `series`/`order`/`order_item`/`series_cohort_session` 等业务表，与 PRD 7.1"绝大多数表带 yn"的表述不符 | 代码里若统一拼 `AND yn = 1` 会报列不存在 | 已在 5.2 的全表清单里标出；建议 PRD 7.1 改为"日志类与交易类表不带 yn，其余带"，并给出清单 |
| **F-04** | SQLite 无定点小数，金额列是 `NUMERIC`（内部可能存 REAL） | 0.1 + 0.2 类误差；对账时会出现 `6800.000000000001` | 已在 4.3 给定三条应用侧约定；上线切 MySQL `DECIMAL(12,2)` 后消失。**不要在 SQLite 上做金额聚合的等值比较** |
| **F-05** | `VARCHAR(n)` 在 SQLite 下退化为 `TEXT`，长度不再校验 | 超长昵称、超长路径能落库，MySQL 下会报 `Data too long` | MVP 由接口层 Pydantic 校验兜底；切库前跑一次长度扫描 |
| **F-06** | 没有迁移框架，改表靠 DROP 重建 | 数据会丢；多环境（开发/演示/预发）结构容易漂移 | MVP 接受（与项目现状一致）。**上线前必须引入 Alembic 或自建 `schema_version` 表**——这一条写在第 10 章末尾，作为切 MySQL 的前置条件 |

---

## 13. 与计划书的对应关系

| 计划书 | 本设计提供的支撑 |
| --- | --- |
| `权限数据模型-plan` | 5 张表（第 5.3.1 节逐列对齐其"数据模型决定" D2/D3/D4）；318 绑定种子；`role_category` 映射的处理方式（D-11） |
| `鉴权执行引擎-plan` | 判定链 9 步到表的映射（6.1）；生效授予与权限并集的两条 SQL；审计表的 `required_permission` 语义（F-01） |
| `数据权限-plan` | 四档范围的可执行性（6.4、11.4）；`institution` 用自身列 / `campus` 走链路的列分布依据（5.3.2） |
| `管理接口-plan` | 15 个端点所需的表与索引：角色 CRUD（`sys_role`）、用户与授予（`sys_user`/`sys_user_role`）、权限点目录（`sys_permission`）、审计（`sys_auth_audit_log`） |
| `客服作业-plan` | 工单队列的索引 `idx_service_ticket_status_priority`；退款队列 `idx_refund_request_status_time`；工单可挂 `order_item` 或 `refund_request` 的双挂载设计（6.3） |
| `交易与学习链路修复-plan` | `order → order_item → payment_record → student_cohort_rel` 链路（6.3）；Q-01 的 `receive_source` 枚举在列注记中已含 `user_receive` |
| `工程护栏-plan` | 外键全量、唯一键命名、`PRAGMA foreign_keys` 的连接级约定（D-08）；校验脚本可作为 CI 门禁 |
| `模块总览-plan` | 71 张表按 12 个域的划分与模块边界一致 |

---

## 14. 附录 A：71 张表速查

见第 5.2 节（含列数、外键数、唯一键数、是否带 `yn`）。

## 15. 附录 B：枚举字典

存量 65 个 + 权限域 5 个枚举列的取值全部写在 `script.sql` 的行尾注记（`-- 枚举：...`）。高频的几组：

| 列 | 取值 |
| --- | --- |
| `sys_role.scope_type` / `sys_user_role.scope_type` | `self,campus,institution,all`（rank 递增） |
| `sys_auth_audit_log.result` | `allow,deny` |
| `sys_auth_audit_log.deny_type` | `no_role,missing_permission,scope_denied,invalid_context` |
| `org_staff_role.role_category` | `teacher,academic,sales,operations,service,management` |
| `org_institution.institution_type` | `training_center,school,education_brand,enterprise_academy` |
| `series.delivery_mode` | `online_live,online_recorded,offline_face_to_face` |
| `order.order_status` | 见 `script.sql` 列注记（`pending,paid,cancelled,refunding,refunded,closed` 等） |
| `service_ticket.ticket_status` | `pending,processing,closed`（3 状态，`客服作业-plan`） |
| `service_ticket.priority_level` | `low,normal,high,urgent`（4 优先级） |
| `coupon_receive_record.receive_source` | 含 `user_receive`（Q-01 修复后的合法值） |

## 16. 附录 C：如何复现全部校验

```bash
cd docs/design/db
sqlite3 /tmp/edu.db < script.sql
sqlite3 /tmp/edu.db < init_data.sql
sqlite3 /tmp/edu.db "select count(*) from sys_permission"            # 54
sqlite3 /tmp/edu.db "select count(*) from sys_role"                  # 8
sqlite3 /tmp/edu.db "select count(*) from sys_role_permission"       # 318
sqlite3 /tmp/edu.db "select count(*) from sys_user_role where revoked_at='9999-12-31 23:59:59'"  # 10
sqlite3 /tmp/edu.db "pragma foreign_key_check"                        # 空
```

没有 `sqlite3` 命令行时，用 Python（`python -c "import sqlite3; ..."`）同样可以执行；本次校验就是用 Python 3.13 + SQLite 3.53 完成的。

---

## 17. 自审记录（AI 第一段复核）

按 `CLAUDE.md`「文档两段式复核」执行第一段。检查手段是脚本化机械检查 + 逐条打开核对，不是通读一遍说"没问题"。发现 10 处问题，全部已改，无静默修正。

| # | 检查项 | 发现 | 处置 |
| --- | --- | --- | --- |
| 1 | 数量口径一致 | 文首写"外键 179 / 唯一键 72"，是按 `172+5`、`66+5` 估算的；实测 `pragma_foreign_key_list` 与 `pragma index_list` 是 **177 / 71** | 用库内实测值改正，并在 11.1 记录统计方法（避免下次又靠算术） |
| 2 | 数量口径一致 | 4.4 原写"38 张表带 yn（33 既有 + 权限域 4）"，实际权限域只有 `sys_role`、`sys_permission` 带 yn | 改为 **35 带 / 36 不带**，并列出"不带 yn"的表达方式 |
| 3 | 交叉引用存在 | 文首写"AI 自审记录见第 12 章"，而第 12 章是"发现的问题"——引用指向错误章节 | 新增本章（第 17 章），文首引用改对 |
| 4 | 交叉引用语义 | F-03 原写"已在附录 A 标出"，但附录 A 已改为指向 5.2 的清单 | 改为"已在 5.2 的全表清单里标出" |
| 5 | 数字过期 | `init_data.sql` 行数写 628，补多机构任职数据后实际 630 | 更新为 630 |
| 6 | 表格结构 | 全文表格按块校验列数一致（含本章，共 39 张表） | 无改动 |
| 7 | 编号连续性 | D-01…D-12、F-01…F-06 无跳号无重号；正文 1–17 章连续 | 无改动 |
| 8 | 事实比对 | 表头"792 列 / 71 表 / 13 显式索引"与库内实测一致；66 张既有表的 738 列、172 条外键与 `sql/edu.sql` 逐列逐条一致 | 无改动（`verify_schema.py` 输出 `问题数 0`） |
| 9 | 前后自洽 | 抽取脚本最初断言权限码"三段式"，被 P039 的四段编码打回 | 改为"首段域、末段动作、中间为资源"，并把规范冲突记为 F-02（不是绕过断言） |
| 10 | 方法与结论一致 | 角色矩阵最初只比对数量（32/33/…），挡不住"数量对但成员错" | 补与附录 D.1 的**集合级**比对（8/8 一致），登记在 11.3 |

另外记录一次实现层面的自我纠错：生成 DDL 时把列注记写在逗号之后，导致 `-- 枚举：0,1` 把后续列的逗号一起注释掉，执行时报 `near "auto_marking_flag": syntax error`。修法是"逗号落在注记之前"，并因此在流程里固定了一条：**建表脚本必须实跑一次，不能只看生成结果**（11.1）。

**留给负责人判断的两点**（脚本兜不住，需要人看）：

1. F-01 的取舍——审计表存编码、前端按编号解析，改哪一边更合适；
2. D-11 的取舍——`role_category` 映射不建表，能不能接受"查库看不出角色对应关系"。

---

---

*本文档与 `script.sql`、`init_data.sql` 同为交付物。三者冲突时以 `script.sql` 为准，并回来修正本文档。*
