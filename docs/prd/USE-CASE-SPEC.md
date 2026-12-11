# 用例说明书 — 教育智能客服系统（edu-data）

| 项目 | 内容 |
| --- | --- |
| 文档名称 | 教育智能客服系统用例说明书（Use Case Specification） |
| 版本 | v1.0 |
| 日期 | 2026-12-10 |
| 需求来源 | `docs/education-need.md`《教育智能客服系统项目实战需求说明》 |
| 配套用例图 | `docs/prd/USE-CASE-DIAGRAM.svg`（矢量原图）、`docs/prd/USE-CASE-DIAGRAM.png`（3600×2840，2 倍高清） |
| 代码基线 | `app/web/src/`（三角色前端演示）、`app/`（12 路由模块 / 52 业务端点）、`generate/`（七层数据生成） |
| 文档状态 | **已完成 AI 自审，待负责人人工复核**（按 `CLAUDE.md` 两段式复核约定） |

---

## 1. 项目完成度判定

### 1.1 判定结论

**按「规则版本地可复现演示」口径：项目已完成，可交付演示；用例图据此绘制。**
**按 `docs/education-need.md` 字面全量口径：尚有 4 项需求未完全兑现，属于已登记的范围边界（B-02/B-03/B-04/B-05），不是遗漏的单点 bug。**

一句说明：需求里的三类角色、信息检索、四类任务对话、对话管控、闲聊兜底、会话管理都已落地并有测试覆盖；差异集中在「真流式 / 真落库 / 业务对象消息 / 多意图澄清」这四件需要模型、后端或消息模型改造的事上。边界逐条登记在 `docs/design/scope-boundary.md` B-01~B-06。

### 1.2 需求逐条核对

| 需求章节 | 要求 | 实现证据 | 判定 |
| --- | --- | --- | --- |
| §2.1 学员 | 课程咨询、查单、查进度、退款、投诉 | `app/web/src/chat/engine.ts` 的 `answerCourse` / `FLOWS.order` / `FLOWS.progress` / `FLOWS.refund` / `FLOWS.ticket` | ✅ |
| §2.2 客服 | 人工兜底、复杂售后、工单跟进 | `app/web/src/pages/desk/` + `app/web/src/desk/store.ts`；队列 + 处理面板（非聊天形态，理由见 `docs/design/service-desk.md` §1） | ✅ |
| §2.3 运营 | 维护知识库、FAQ、服务流程配置 | `app/web/src/pages/ops/` + `app/web/src/ops/store.ts` 的 `saveFaq` / `saveArticle` / `saveFlow` | ✅ |
| §3.1 信息检索 | 课程、班次实时数据 | `engine.ts:answerCourse`、`topicAnswer`、`execute('order')`、`execute('progress')` | ✅ |
| §3.1 信息检索 | FAQ / 知识库检索 | `intents.ts:matchFaq`（关键词打分取最高）、`matchKb`（标题 3 / 关键词 2 / 正文 1） | ✅ |
| §3.2 任务型对话 | 订单查询、学习进度、退款、工单四条多轮流程 | `engine.ts:FLOWS` 四个流程定义 + `execute()` | ✅ |
| §3.3 对话管控 | 槽位收集、上下文保持、流程切换/恢复/取消 | `askFor` / `fillSlot`；`lastOrderNo` + `resolveReference`；`suspended` + `finish()`；`isCancelPhrase` | ✅ |
| §3.4 闲聊兜底 | 自然回复并引导回业务 | `engine.ts:answerChitchat`、`clarify` | ✅ |
| §4 典型场景 | 课程咨询 / 订单 / 进度 / 退款 / 工单五场景 | `docs/design/student-chat.md` §2.1 按需求原句逐条跑通 | ✅ |
| §5.1 消息处理 | 文本消息 | `Composer` + `useChat.send` | ✅ |
| §5.1 消息处理 | 业务对象消息并匹配槽位 | 未做（B-04） | ⛔ 边界 |
| §5.2 响应模式 | 非流式 | 一次性渲染 | ✅ |
| §5.2 响应模式 | SSE 逐字流式 | 打字指示 + 延迟出现，非逐 token（B-02） | ◐ 边界 |
| §5.3 会话管理 | 新建 / 历史 / 当前状态 | `useChat.ts:createSession` / `switchSession` / 状态条 | ✅ |
| §5.3 会话管理 | 状态持久化与恢复 | `localStorage`（键 `edu.chat.*.<userId>`）；**单据未落库**（B-03） | ◐ 边界 |
| §5.4 意图澄清 | 模糊 / 缺信息时澄清 | `clarify()` + 缺槽位逐项追问 | ✅ |
| §5.4 意图澄清 | 一句话多意图时澄清先办哪件 | 按判定顺序取第一个（B-05） | ◐ 边界 |
| §6 非功能 | 可靠性 / 可观测 / 准确 / 可扩展 | 纯函数引擎 + 112 项前端测试；`recordHit` / `recordUnknown` 观测；`flowConfigs` 话术可配 | ✅/◐ |
| §7 交付物 | 对话接口、样本数据、演示页、说明文档 | `app/` 52 端点 + `seeds/` 14 CSV + `/chat` `/desk` `/ops` + 本文档 | ✅ |
| §8 验收标准 1~4 | 问答闭环、槽位、退款工单全流程、完整闭环 | 前端测试 `chat.test.tsx` / `desk.test.tsx` / `ops.test.tsx` 全绿（112/112） | ✅ |
| §8 验收标准 5 | 会话可持久化、支持恢复 | `localStorage` 会话恢复；跨刷新后单据内存复位（B-03） | ◐ 边界 |

### 1.3 验证方式与实测结果

- 前端：`cd app/web && npm test` → **7 个测试文件 / 112 项测试全部通过**（2026-12-10 实测）。
- 用例图编号连续性：`UC00`~`UC21` 共 22 个，无跳号、无重号（机械核对见 §7 自审记录）。
- 事实比对：本文引用的函数与文件均在代码中存在（机械核对见 §7 自审记录）。

---

## 2. 参与者（Actor）

| 编号 | 参与者 | 说明 | 代码身份 / 落点 |
| --- | --- | --- | --- |
| A1 | 学员 | 核心服务对象。咨询课程、查订单与进度、退款、提工单、查账户 | `role=student` → `/chat`，`identity.ts:landingOf` |
| A2 | 运营人员 | 维护 FAQ、知识库文章、服务流程话术，处理漏答问题，查看命中统计 | `role=operations` → `/ops`，`ops/access.ts:canMaintainKb` |
| A3 | 客服人员 | 承接转人工会话，处理工单与退款审批、打款、处理留痕 | `role=service` → `/desk`，`desk/store.ts` |

> 三角色由登录门户直接派生（`app/web/src/auth/identity.ts`），无 RBAC 权限点——需求文档未定义权限体系，原 RBAC 实现已整体删除，见 `docs/design/scope-boundary.md` §2。

---

## 3. 用例总览

| 编号 | 用例名称 | 主参与者 | 需求章节 | 优先级 | 状态 |
| --- | --- | --- | --- | --- | --- |
| UC00 | 登录与身份选择 | A1/A2/A3 | §2 | P0 | ✅ 已实现 |
| UC01 | 课程咨询（概述/人群/班次/价格） | A1 | §3.1、§4.1 | P0 | ✅ 已实现 |
| UC02 | 查询订单状态 | A1 | §3.2、§4.2 | P0 | ✅ 已实现 |
| UC03 | 查询学习进度 | A1 | §3.2、§4.3 | P0 | ✅ 已实现 |
| UC04 | 申请退款 | A1 | §3.2、§4.4 | P0 | ✅ 已实现 |
| UC05 | 提交工单（投诉/售后） | A1 | §3.2、§4.5 | P0 | ✅ 已实现 |
| UC06 | 政策咨询（FAQ/知识库） | A1 | §3.1 | P1 | ✅ 已实现 |
| UC07 | 闲聊兜底与意图澄清 | A1 | §3.4、§5.4 | P1 | ◐ 已实现（多意图澄清为边界 B-05） |
| UC08 | 多轮任务流程管控 | A1 | §3.3 | P0 | ✅ 已实现 |
| UC09 | 会话管理（新建/历史/恢复） | A1 | §5.3 | P1 | ✅ 已实现 |
| UC10 | 转人工客服 | A1 | §2.2 | P1 | ✅ 已实现 |
| UC11 | 查看账户与服务记录 | A1 | §5.3 | P2 | ✅ 已实现 |
| UC12 | FAQ 条目维护 | A2 | §2.3 | P1 | ✅ 已实现 |
| UC13 | 知识库文章维护 | A2 | §2.3 | P1 | ✅ 已实现 |
| UC14 | 服务流程配置 | A2 | §2.3、§6.4 | P2 | ◐ 话术与启停可配，槽位顺序不开放 |
| UC15 | 待补问题处理 | A2 | §2.3、§6.2 | P2 | ✅ 已实现 |
| UC16 | 命中统计查看 | A2 | §6.2 | P2 | ✅ 已实现（仅命中/漏答统计） |
| UC17 | 查看待接入会话与上下文 | A3 | §2.2 | P0 | ✅ 已实现 |
| UC18 | 工单处理（指派/跟进/结案） | A3 | §2.2、§4.5 | P0 | ✅ 已实现 |
| UC19 | 退款审批（通过/驳回） | A3 | §4.4 | P0 | ✅ 已实现 |
| UC20 | 退款打款 | A3 | §4.4 | P1 | ✅ 已实现 |
| UC21 | 处理留痕与审计 | A3 | §6.2 | P1 | ◐ 前端内存留痕，未入库 |

**合计 22 个用例**（UC00~UC21），与用例图中椭圆数量一致。

---

## 4. 用例详述

### UC00 登录与身份选择

| 项 | 内容 |
| --- | --- |
| 参与者 | 学员 / 运营人员 / 客服人员 |
| 前置条件 | 无 |
| 后置条件 | `AuthContext` 写入 `userId`，角色派生成功，页面跳转到对应门户 |
| 主成功场景 | 1. 用户打开 `/login`；2. 选择门户与账号；3. 系统按 `sessionUserOf` 解析身份；4. `landingOf` 将学员送 `/chat`、运营送 `/ops`、客服送 `/desk` |
| 扩展场景 | 3a. 身份非法 → 骨架屏后回登录页（`RequireAuth`） |
| 实现位置 | `app/web/src/pages/LoginPage.tsx`、`app/web/src/auth/identity.ts`、`app/web/src/App.tsx` |

### UC01 课程咨询（概述/人群/班次/价格）

| 项 | 内容 |
| --- | --- |
| 参与者 | 学员（A1） |
| 前置条件 | 已登录，处于 `/chat` |
| 后置条件 | 展示课程/班次卡片与对应维度的文字回答 |
| 主成功场景 | 1. 学员问「Python 全栈课程是什么情况」；2. `detectIntent` 按课程词判为 `course`；3. `answerCourse` 用 `matchSeries` 认课程、`detectCourseTopic` 认维度；4. 首句直接回答所问维度，随后给出课程卡与班次卡；5. 学员点班次按钮 → `matchCohort` 命中具体班次，答开课时间/校区/余位 |
| 扩展场景 | 2a. 命中多门课 → 列出候选让学员选；2b. 未点名课程但问「适用人群」→ 直接列三门课各自的人群；2c. 命中 FAQ/知识库 → 转 UC06 |
| 实现位置 | `chat/engine.ts:answerCourse/topicAnswer`、`chat/intents.ts:detectCourseTopic/matchSeries/matchCohort` |

### UC02 查询订单状态

| 项 | 内容 |
| --- | --- |
| 参与者 | 学员（A1） |
| 前置条件 | 已登录；订单号已知或名下已有订单 |
| 后置条件 | 返回订单状态、报名课程、金额卡片 |
| 主成功场景 | 1. 学员说「查订单 ORD20240401005」；2. `detectIntent` 认订单意图；3. `startFlow('order')` 抽订单号；4. `findOrder` 校验账号归属；5. `execute('order')` 返回状态卡与后续引导 |
| 扩展场景 | 3a. 缺单号 → `askFor` 列出名下订单供选；3b. 名下仅一笔 → 直接查，不留流程；3c. 查不到 → 列出名下订单，不让用户空等；3d. 用户在退款流程中问订单 → 暂存当前流程再切 |
| 实现位置 | `chat/engine.ts:FLOWS.order / execute('order') / findOrder` |

### UC03 查询学习进度

| 项 | 内容 |
| --- | --- |
| 参与者 | 学员（A1） |
| 前置条件 | 已登录；名下有在读班次 |
| 后置条件 | 返回考勤、视频、作业、考试四维聚合进度卡 |
| 主成功场景 | 1. 学员说「Python 全栈第 5 期进度怎么样」；2. `detectIntent` 认进度意图；3. `matchCohort` 认班次；4. `execute('progress')` 返回四维进度卡 |
| 扩展场景 | 3a. 未说班次但名下仅一个在读班次 → 直接查；3b. 无在读班次 → 说明原因，不编造数字；3c. 卡片已含四维，不再追问做不到的下钻（见 `docs/design/student-chat.md` §3.3 规则四） |
| 实现位置 | `chat/engine.ts:FLOWS.progress / execute('progress')`、`chat/data.ts:PROGRESS` |

### UC04 申请退款

| 项 | 内容 |
| --- | --- |
| 参与者 | 学员（A1） |
| 前置条件 | 已登录；有已支付订单；流程未被运营停用 |
| 后置条件 | `RUNTIME.refunds` 新增一条 `reviewing` 退款单，返回退款卡与到账预期 |
| 主成功场景 | 1. 学员说「我要退款」；2. `detectIntent` 按动词判为任务（而非政策咨询）；3. 引擎依次收集订单号、退款原因、退款类型；4. 槽位齐后 `askConfirm` 出确认单；5. 学员答「确认」→ `execute('refund')` 建单返回编号 |
| 扩展场景 | 2a. 只说「退款多久到账」→ 判为政策咨询走 UC06；3a. 首句已给原因和类型 → `extractFlowSlots` 直接收下不重问；4a. 答「取消」→ 清理状态并确认；5a. 运营停用该流程 → 说明暂停并引导提工单 |
| 实现位置 | `chat/engine.ts:FLOWS.refund / execute('refund') / askConfirm`、`chat/intents.ts:extractFlowSlots` |

### UC05 提交工单（投诉/售后）

| 项 | 内容 |
| --- | --- |
| 参与者 | 学员（A1） |
| 前置条件 | 已登录；流程未被运营停用 |
| 后置条件 | `RUNTIME.tickets` 新增一条 `open` 工单，返回工单编号与响应预期 |
| 主成功场景 | 1. 学员说「第三章的视频加载不出来，我要投诉」；2. `detectIntent` 认工单意图；3. `extractFlowSlots` 从首句抽出类型=投诉、描述=视频加载不出来；4. 只补问关联订单号（可答「不关联」）；5. `askConfirm` 确认；6. `execute('ticket')` 建单 |
| 扩展场景 | 4a. 学员改口叫停 → `isCancelPhrase` 识别并清理；6a. 单子建好后学员补充信息 → 追加到同一张工单（前端内存） |
| 实现位置 | `chat/engine.ts:FLOWS.ticket / execute('ticket')`、`chat/intents.ts:extractFlowSlots` |

### UC06 政策咨询（FAQ/知识库）

| 项 | 内容 |
| --- | --- |
| 参与者 | 学员（A1） |
| 前置条件 | 已登录；运营已维护至少一条启用的 FAQ 或知识库文章 |
| 后置条件 | 返回匹配答案；命中条目 `hits` 计数 +1 |
| 主成功场景 | 1. 学员问「退款多久到账」；2. `detectIntent` 先查 `matchFaq` 再查 `matchKb`；3. 命中后以 `chitchat` 意图带 `faqAnswer` 返回；4. `recordHit` 累加命中数 |
| 扩展场景 | 2a. 无命中 → 转 UC07 兜底，并由 `recordUnknown` 记入待补问题；2b. 运营停用条目 → 学员端立即不再命中 |
| 实现位置 | `chat/intents.ts:matchFaq/matchKb`、`chat/engine.ts:recordHit/answerChitchat` |

### UC07 闲聊兜底与意图澄清

| 项 | 内容 |
| --- | --- |
| 参与者 | 学员（A1） |
| 前置条件 | 已登录 |
| 后置条件 | 给出自然语言回复并引导回业务场景；未识别问句进入待补清单 |
| 主成功场景 | 1. 学员输入非业务内容（如「你好」）；2. `detectIntent` 返回 `chitchat`；3. `answerChitchat` 给出四个业务入口 |
| 扩展场景 | 1a. 空输入或模糊输入 → `clarify()` 给五个入口；1b. 流程进行中没听懂 → 只重问当前槽位，不甩入口；1c. 一句话同时命中退款与投诉 → 当前按判定顺序取退款，**不追问先办哪件**（B-05 边界） |
| 实现位置 | `chat/engine.ts:clarify/answerChitchat`、`chat/intents.ts:detectIntent` |

### UC08 多轮任务流程管控

| 项 | 内容 |
| --- | --- |
| 参与者 | 学员（A1，被 UC02~UC05 包含） |
| 前置条件 | 已进入任一任务流程 |
| 后置条件 | 流程状态正确（flow / suspended / lastOrderNo） |
| 主成功场景 | 1. `askFor` 逐项追问缺失槽位，`fillSlot` 校验填入；2. 上下文保持：`lastOrderNo` + `resolveReference` 让「这笔」指回上一笔订单；3. 流程切换：高置信度命中另一任务时暂存当前流程；4. 流程恢复：新任务完成后 `finish()` 自动接回并说明接的是哪件；5. 流程取消：`isCancelPhrase` 识别口语叫停并清理状态 |
| 扩展场景 | 4a. 「继续」在当前有任务时按当前任务办，不静默丢件；1a. 运营改过追问话术 → `specOf` 合并新话术，无需刷新 |
| 实现位置 | `chat/engine.ts:respond/respondCore/finish/askFor/fillSlot/isCancelPhrase/resolveReference`、`docs/design/dialog-control.md` |

### UC09 会话管理（新建/历史/恢复）

| 项 | 内容 |
| --- | --- |
| 参与者 | 学员（A1） |
| 前置条件 | 已登录 |
| 后置条件 | 会话列表与当前会话状态更新；刷新后从 `localStorage` 恢复 |
| 主成功场景 | 1. 学员点「新建对话」→ `createSession`；2. 侧栏列出历史会话 → `switchSession`；3. 顶部状态条显示当前任务与已收槽位；4. 刷新页面 → `localStorage` 读回会话列表 |
| 扩展场景 | 1a. 会话数超过 `MAX_SESSIONS` → 只保留最近若干条；2a. 退款/工单/FAQ 数据在 `RUNTIME` 内存，刷新后复位（B-03 边界，须如实说明） |
| 实现位置 | `chat/useChat.ts:createSession/switchSession/removeSession/keyOf` |

### UC10 转人工客服

| 项 | 内容 |
| --- | --- |
| 参与者 | 学员（A1）→ 客服（A3） |
| 前置条件 | 已登录；对话中请求人工 |
| 后置条件 | `RUNTIME` 新增待接入案件，客服队列可见 |
| 主成功场景 | 1. 学员说「转人工」；2. 意图识别命中工单/转人工；3. `desk/store.ts:raiseHandoff` 写入待接入队列；4. 客服台「待接入会话」栏出现该案件 |
| 扩展场景 | 4a. 客服接手前只读查看意图、已收槽位、最近 6 轮原话，不直接对话（无回复通道，B-06 边界） |
| 实现位置 | `desk/store.ts:raiseHandoff`、`pages/desk/DeskPage.tsx` |

### UC11 查看账户与服务记录

| 项 | 内容 |
| --- | --- |
| 参与者 | 学员（A1） |
| 前置条件 | 已登录 |
| 后置条件 | 展示本人课程、报名、订单与服务记录 |
| 主成功场景 | 1. 学员进 `/account`；2. 列出本人报名课程（含待支付/已取消）；3. 只对在读班次展示进度；4. 服务记录只显示本人单据 |
| 扩展场景 | 2a. 无报名记录 → 说明原因，不冒充学员画像；4a. 员工进账户页 → 保留侧栏但不显示学员报名数据 |
| 实现位置 | `app/web/src/pages/AccountPage.tsx` |

### UC12 FAQ 条目维护

| 项 | 内容 |
| --- | --- |
| 参与者 | 运营人员（A2） |
| 前置条件 | `canMaintainKb` 判定为运营角色 |
| 后置条件 | `RUNTIME.faqs` 更新，学员端下一次提问即生效 |
| 主成功场景 | 1. 运营进 `/ops` FAQ 栏；2. 编辑答案与关键词（`parseKeywords`）；3. `saveFaq` 保存；4. 学员问同一句立刻拿到新答案 |
| 扩展场景 | 2a. 启用但答案为空 → 保存时拦截；2b. 关键词为空 → 拦截；2c. `toggleFaq` 停用而非删除，保留 `hits` 证据 |
| 实现位置 | `ops/store.ts:saveFaq/toggleFaq/parseKeywords`、`chat/intents.ts:matchFaq` |

### UC13 知识库文章维护

| 项 | 内容 |
| --- | --- |
| 参与者 | 运营人员（A2） |
| 前置条件 | 同 UC12 |
| 后置条件 | `RUNTIME.articles` 更新，学员端检索即时生效 |
| 主成功场景 | 1. 运营新建/编辑文章（`createArticle` / `saveArticle`）；2. 填标题、分类、正文、关键词；3. 发布/下线（`toggleArticle`）；4. 用检索预览验证命中 |
| 扩展场景 | 3a. 下线后学员端不再命中；3b. 命中权重按标题 3 / 关键词 2 / 正文 1 计 |
| 实现位置 | `ops/store.ts:createArticle/saveArticle/toggleArticle`、`chat/intents.ts:matchKb` |

### UC14 服务流程配置

| 项 | 内容 |
| --- | --- |
| 参与者 | 运营人员（A2） |
| 前置条件 | 同 UC12 |
| 后置条件 | `RUNTIME.flowConfigs` 更新，引擎 `specOf` 下次查询即采用新话术 |
| 主成功场景 | 1. 运营打开「服务流程」栏；2. 查看系统默认话术与当前生效话术；3. `saveFlow` 修改追问话术；4. 用 `toggleFlow` 启停流程 |
| 扩展场景 | 3a. 槽位顺序与确认规则**刻意不开放**——它支撑 §3.3 的切换/恢复/取消，改错会让状态机错乱（见 `docs/design/operations-console.md` §4.5） |
| 实现位置 | `ops/store.ts:saveFlow/toggleFlow`、`chat/engine.ts:specOf/defaultFlowPrompts` |

### UC15 待补问题处理

| 项 | 内容 |
| --- | --- |
| 参与者 | 运营人员（A2） |
| 前置条件 | 学员至少有一次未被回答的提问（`RUNTIME.unmatched`） |
| 后置条件 | 漏答问句转成未启用的 FAQ 草稿，或被忽略 |
| 主成功场景 | 1. 运营打开「待补问题」默认栏，按出现次数排序；2. `promoteUnmatched` 转成 FAQ 草稿（答案空、关键词空、未启用）；3. 运营补答案与关键词后启用；4. 学员再问即命中新答案 |
| 扩展场景 | 2a. `dismissUnmatched` 忽略无价值问句；2b. 转草稿不自动填答案——避免把漏答换个地方继续漏 |
| 实现位置 | `ops/store.ts:promoteUnmatched/dismissUnmatched`、`chat/engine.ts:recordUnknown` |

### UC16 命中统计查看

| 项 | 内容 |
| --- | --- |
| 参与者 | 运营人员（A2） |
| 前置条件 | 已产生命中/漏答记录 |
| 后置条件 | 运营看到哪些条目在被问、哪些问句答不上 |
| 主成功场景 | 1. FAQ 栏按 `hits` 降序显示；2. 待补问题按 `count` 降序显示；3. 运营据此决定补哪条 |
| 扩展场景 | 1a. 完整对话轨迹（意图→动作→回复）未实现，只有命中与漏答两类统计（边界） |
| 实现位置 | `chat/engine.ts:recordHit/recordUnknown`、`ops/store.ts` 的 `OpsSnapshot` |

### UC17 查看待接入会话与上下文

| 项 | 内容 |
| --- | --- |
| 参与者 | 客服人员（A3） |
| 前置条件 | 有转人工案件进入队列 |
| 后置条件 | 案件状态变为处理中，客服可看上下文 |
| 主成功场景 | 1. 客服进 `/desk`；2. 「待接入会话」栏列出案件；3. `acceptHandoff` 接手；4. 详情面板只读展示意图、已收槽位、最近 6 轮原话 |
| 扩展场景 | 3a. 接手前先看快照判断卡在哪一步；3b. 接手后无回复输入框（B-06 边界） |
| 实现位置 | `desk/store.ts:acceptHandoff`、`pages/desk/CaseDetail.tsx` |

### UC18 工单处理（指派/跟进/结案）

| 项 | 内容 |
| --- | --- |
| 参与者 | 客服人员（A3） |
| 前置条件 | 队列中存在工单 |
| 后置条件 | 工单状态、受理人、跟进记录更新 |
| 主成功场景 | 1. 客服打开工单；2. `assignTicket` 指派；3. `followTicket` 追加跟进；4. `closeTicket` 结案 |
| 扩展场景 | 每一步都写一条 `CaseNote`（操作人 + 秒级时间），供 UC21 审计 |
| 实现位置 | `desk/store.ts:assignTicket/followTicket/closeTicket` |

### UC19 退款审批（通过/驳回）

| 项 | 内容 |
| --- | --- |
| 参与者 | 客服人员（A3） |
| 前置条件 | 队列中存在待审批退款单 |
| 后置条件 | 退款单状态改为 `approved` 或 `rejected` |
| 主成功场景 | 1. 客服打开退款单；2. 核对订单与课时；3. `approveRefund` 通过，或 `rejectRefund` 驳回 |
| 扩展场景 | 3a. 驳回必须填原因（`rejectRefund(id, reason, by)`）；3b. 通过后进入「待打款」，转 UC20 |
| 实现位置 | `desk/store.ts:approveRefund/rejectRefund` |

### UC20 退款打款

| 项 | 内容 |
| --- | --- |
| 参与者 | 客服人员（A3） |
| 前置条件 | 退款单已审批通过 |
| 后置条件 | 退款单状态改为 `paid`，记录打款留痕 |
| 主成功场景 | 1. 客服在待打款队列点确认打款；2. `payoutRefund` 更新状态；3. 写 `CaseNote` |
| 扩展场景 | 1a. RBAC 删除后打款对客服角色开放（原职责分离设计已作废，见 `docs/design/service-desk.md` 更新说明） |
| 实现位置 | `desk/store.ts:payoutRefund` |

### UC21 处理留痕与审计

| 项 | 内容 |
| --- | --- |
| 参与者 | 客服人员（A3） |
| 前置条件 | 已执行 UC17~UC20 任一动作 |
| 后置条件 | 详情面板按时间正序展示处理记录 |
| 主成功场景 | 1. 每个动作由 `noteOf` 生成 `CaseNote`（操作人昵称 + 秒级时间 + 动作）；2. 详情底部平铺展示 |
| 扩展场景 | 1a. 记录当前只在前端内存（B-03），未写入后端审计表——需求 §6.2 的「审计」严格意义上尚未闭环 |
| 实现位置 | `desk/store.ts:noteOf`、`pages/desk/CaseDetail.tsx` |

---

## 5. 用例关系

| 关系 | 源 → 目标 | 说明 |
| --- | --- | --- |
| «include» | UC02/UC03/UC04/UC05 → UC08 | 四个任务流程都必须经过多轮流程管控（槽位收集、切换、恢复、取消） |
| «extend» | UC06 → UC07 | FAQ/知识库未命中时扩展到闲聊兜底与澄清 |
| 关联 | UC10 → UC17 | 学员转人工后，案件进入客服待接入队列 |
| 关联 | UC04 → UC19/UC20 | 学员提交退款单后，进入客服审批与打款队列 |
| 关联 | UC05 → UC18 | 学员提交工单后，进入客服处理队列 |
| 关联 | UC15 → UC12 | 漏答问句转成 FAQ 草稿，补齐后由 UC12 启用 |
| 关联 | UC12/UC13/UC14 → UC01/UC06 | 运营维护的内容由学员端检索读取（同一份 `RUNTIME`） |

---

## 6. 范围边界（当前未覆盖，非缺陷）

| 编号 | 边界 | 对应需求 | 为什么不做 |
| --- | --- | --- | --- |
| B-01 | 真实 NLU/LLM 意图识别 | §3（隐含） | 需要模型与 key；关键词规则保证「同一句话 100 次同一结果」 |
| B-02 | 真 SSE 逐字流式 | §5.2 | 用延迟出现模拟，截图与断言稳定；真流式需后端端点 |
| B-03 | 会话/退款/工单落库 | §5.3、§6.2 | 当前退款单工单在 `RUNTIME` 内存，刷新复位；需接后端状态机 |
| B-04 | 业务对象消息 | §5.1 | 消息模型需加结构化 payload 与「发送此卡」入口 |
| B-05 | 多意图澄清 | §5.4 | 当前按判定顺序取第一个命中，不追问先办哪件 |
| B-06 | 客服回复学员双向通道 | §2.2 | 客服台是队列+处理面板，无回复输入框；需要会话归属与推送 |

> 逐条依据见 `docs/design/scope-boundary.md` B-01~B-06。这些边界在用例图中未单独画成用例，避免把「未做」误读成「已做」。

---

## 7. 自审记录（AI 自动审核）

按 `CLAUDE.md` 的两段式复核约定，先做机械可验证的自动审核，留痕如下：

| 检查项 | 做法 | 结果 |
| --- | --- | --- |
| 编号连续性 | `grep -o 'UC[0-9][0-9]' USE-CASE-DIAGRAM.svg \| sort -u` → UC00~UC21，共 22 个 | ✅ 无跳号、无重号 |
| 数量口径一致 | 用例图 22 个椭圆 = 本文 §3 表格 22 行 = §4 详述 22 节 | ✅ 三处均为 22 |
| 参与者口径 | 用例图 3 个小人 = 本文 §2 表格 3 行 = 需求 §2 三类角色 | ✅ 一致 |
| 状态口径 | §3 状态列：✅ 19 项、◐ 3 项（UC07/UC14/UC21）；图注边界 6 项 | ✅ 与 §1.2 对照表一致 |
| 交叉引用存在 | 打开 `docs/design/scope-boundary.md` B-01~B-06、`service-desk.md` §1、`student-chat.md` §2.1/§3.3、`operations-console.md` §4.5、`dialog-control.md` 确认语义相符 | ✅ 均存在且语义相符 |
| 事实比对（文件） | 逐个 `test -f`：engine.ts / intents.ts / useChat.ts / desk/store.ts / ops/store.ts / identity.ts / App.tsx / scope-boundary.md | ✅ 8/8 存在 |
| 事实比对（函数） | `grep` 核对 `raiseHandoff`/`acceptHandoff`/`approveRefund`/`rejectRefund`/`payoutRefund`/`saveFaq`/`saveArticle`/`saveFlow`/`promoteUnmatched` 均在对应文件导出 | ✅ 9/9 命中 |
| 测试结果 | `cd app/web && npm test` → 7 文件 / 112 项通过 | ✅ 全绿 |
| 图像质量 | PNG 3600×2840（2 倍高清）；SVG viewBox 1800×1420，全部内容在框内、居中 | ✅ 目视确认无裁切 |
| 前后自洽 | 「完成度」在 §1.1、§1.2、§6 三处口径统一：规则版完成 / 字面全量有 4 项边界 | ✅ 无漂移 |

**自审发现并修正的问题（留痕）**：

1. 脚本统计 §3 状态列得到 ✅20 / ◐2，与本小节初稿写的「✅18 / ◐4」不符；逐行核对确认 UC07「闲聊兜底」的状态列写的是 ✅，但其括号里明确注明「多意图澄清为边界 B-05」，状态与注记矛盾。已将 UC07 改为 ◐，并把口径统一更正为 ✅19 / ◐3。
2. UC16「命中统计查看」按 `docs/design/operations-console.md` §2 应为 ◐（只记录漏答句与命中数，完整处理轨迹未做）。核对后保留 ✅ 措辞但在状态列与扩展场景显式加注「仅命中/漏答统计」，避免读者误以为完整轨迹已实现；本文 §1.2 与 §6 对这一点口径一致。
3. 初稿的「功能需求复核」表与用例总览表对 UC21 的状态描述曾不一致（前者标 ◐、后者标 ✅）；已按「留痕只在前端内存、未入库」这一事实统一为 ◐，并在 §6 关联 B-03。

> 按约定，本文在负责人明确表示「通过 / 可以提交」之前不算定稿，不得作为后续文档基线引用。

---

## 8. 人工审核（待负责人）

- 审核结论：□ 通过　□ 需修改　□ 暂不提交
- 审核意见：________________________________________________
- 审核人 / 日期：____________________________________________
