# RBAC 模块前端 Mock 测试报告

> **⚠️ 已废止（2026-12-10）**：本报告针对 RBAC 治理后台（用户 / 角色 / 权限点 / 审计）的前端测试。相关页面、守卫与测试已整体删除，报告仅作历史归档。当前前端门禁为 `app/web` 下的 `npx vitest run`；删除记录见 `docs/design/scope-boundary.md` §2。

| 项目 | 内容 |
| --- | --- |
| 被测对象 | RBAC 管理前端（`app/web/`） |
| 被测版本 | v1.0.0（首次交付） |
| 测试类型 | Mock 测试（MSW 拦截，无真实后端） |
| 用例总数 | 132 |
| 通过 | 132 |
| 失败 | 0 |
| 跳过 | 0 |
| 结论 | **通过** |

> **口径说明（2026-12-09 补）**：本报告统计的是**RBAC 域**，原 8 个文件 132 项。
> 此后新增的**学员端客服对话**（`src/chat/engine.test.ts` 24 项、`src/pages/chat/chat.test.tsx` 6 项，
> 共 30 项）不属于本报告范围，说明见 `docs/design/student-chat.md`。
> 同时本轮改造改写了 `pages/login.test.tsx`（「选学员进入后落到客服」）与 `pages/guard.test.tsx`
> （「导航加锁」→「导航裁剪」），RBAC 域 8 个文件因此由 132 变为 **134** 项。
>
> 再之后补了**客服工作台**（`src/pages/desk/desk.test.tsx`，14 项）与**运营控制台**
> （`src/pages/ops/ops.test.tsx`，10 项），都不属于本报告范围，分别见
> `docs/design/service-desk.md` 与 `docs/design/operations-console.md`。
>
> 最后，登录页改成「选身份 + 填账号」后，`pages/login.test.tsx` 由 5 项扩到 10 项
> （RBAC 域 8 个文件随之由 134 变为 **139**）；对话层补首句槽位抽取后
> `chat/engine.test.ts` 由 24 项扩到 35 项（客服对话 **41** 项）；需求 3.3 的验收用例独立成
> `chat/dialog-control.test.ts` **26** 项（五条要求分组，不与引擎用例混写）；学员端入口从
> 「我的权限」换成「我的账户」后，新增 `pages/account.test.tsx` **11** 项。
>
> 最后，「我的权限」整页删除（连同 54 格刻度组件），`pages/audit.test.tsx` 里 3 项
> 刻度用例合并为 1 项下线反证（访问 `/me` 必须落 404），故 RBAC 域 139 减 2。
>
> 所以在 `app/web` 下直接跑 `npx vitest run` 会看到：
> **14 文件 / 239 用例通过 + 25 项契约测试跳过**（137 + 41 + 26 + 11 + 14 + 10 = 239；第 15 个文件
> `api/real-backend.test.ts` 需 `REAL_API=1` 才执行）——不是本报告的数字过期，而是统计范围不同。

---

## 1. 门禁结果

| 门禁项 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查 | `npm run typecheck`（`tsc --noEmit`，`strict` + `noUnusedLocals` + `noUnusedParameters`） | 通过，0 错误 |
| 生产构建 | `npm run build`（`tsc --noEmit && vite build`） | 通过，419 模块，3.93s |
| Mock 测试 | `npx vitest run` | **8 文件 / 132 用例 全通过** |

构建产物：

```
dist/index.html                   0.58 kB │ gzip:   0.39 kB
dist/assets/index-_nZljFaD.css   28.94 kB │ gzip:   6.34 kB
dist/assets/index-BrIznsTS.js   363.81 kB │ gzip: 117.96 kB
```

测试稳定性：**连续 3 次 `npx vitest run` 结果完全一致**（8 文件 / 132 用例 / 0 error），无抖动、无未处理错误。串行执行耗时约 34s。

---

## 2. 测试环境

| 项 | 值 |
| --- | --- |
| 操作系统 | Windows（Git Bash / PowerShell 双通道验证） |
| Node.js | v22.23.4 |
| npm | 10.9.9 |
| 运行时 | React 18.3.1 + react-router-dom 6.27.0 + framer-motion 11.11.9 |
| 构建 | Vite 5.4 + TypeScript 5.6.3（strict） |
| 样式 | Tailwind CSS 3.4 + PostCSS 8.4 |
| 测试运行器 | Vitest 2.1.9（`environment: jsdom`，`pool: forks`，`fileParallelism: false`） |
| 断言/交互 | @testing-library/react 16.0、user-event 14.5、jest-dom 6.6 |
| 接口模拟 | MSW 2.15（测试用 `setupServer`，开发用 `setupWorker`，共用同一份 `handlers.ts`） |

无真实后端参与：所有 `/api/v1/**` 请求由 MSW 在 Node 侧拦截并返回内存库数据。

---

## 3. 测试范围与依据

### 3.1 依据文档

| 文档 | 用途 | 状态 |
| --- | --- | --- |
| `docs/prd/PROJECT_PRD_V3.md` | 主依据：§5 权限体系、§6.3 的 15 个管理端点、§6.1 统一响应与分页、附录 C 权限点目录、附录 D.1/D.2 角色矩阵与数据范围 | 存在 |
| `docs/design/plans/管理接口-plan.md` | 端点契约、错误码语义、设计取舍 | 存在 |
| `docs/design/plans/rbac-core-plan.md` | 任务描述中指定的计划书 | **不存在**（全仓库 `*rbac*` 检索为空） |

`rbac-core-plan.md` 缺失的处理：以语义最近的 `管理接口-plan.md`（15 个管理端点的完整契约）+ PRD §5/§6.3/附录 C/D 作为等价依据，并在开发前与需求方确认。本报告中的追溯矩阵以 PRD 条款编号为准。

### 3.2 覆盖的 15 个端点（PRD §6.3）

| # | 方法 | 路径 | 权限点 | 覆盖用例所在文件 |
| --- | --- | --- | --- | --- |
| 1 | POST | `/api/v1/roles` | P053 | `mocks/authz.test.ts`、`pages/roles.test.tsx` |
| 2 | PUT | `/api/v1/roles/{id}` | P053 | `mocks/authz.test.ts`、`pages/roles.test.tsx` |
| 3 | GET | `/api/v1/roles` | P050 | `mocks/authz.test.ts`、`pages/roles.test.tsx` |
| 4 | GET | `/api/v1/roles/{id}` | P050 | `pages/roles.test.tsx` |
| 5 | PUT | `/api/v1/roles/{id}/permissions` | P051 | `mocks/authz.test.ts`、`pages/roles.test.tsx` |
| 6 | POST | `/api/v1/users` | P046 | `mocks/authz.test.ts`、`pages/users.test.tsx` |
| 7 | GET | `/api/v1/users` | P047 | `mocks/authz.test.ts`、`pages/users.test.tsx` |
| 8 | GET | `/api/v1/users/{id}` | P047 | `mocks/authz.test.ts`、`pages/users.test.tsx` |
| 9 | PATCH | `/api/v1/users/{id}/status` | P048 | `mocks/authz.test.ts` |
| 10 | GET | `/api/v1/users/{id}/roles` | P049 | `pages/users.test.tsx` |
| 11 | POST | `/api/v1/users/{id}/roles` | P049 | `mocks/authz.test.ts`、`pages/users.test.tsx` |
| 12 | DELETE | `/api/v1/users/{id}/roles/{grantId}` | P049 | `mocks/authz.test.ts`、`pages/users.test.tsx` |
| 13 | GET | `/api/v1/permissions` | P052 | `pages/audit.test.tsx` |
| 14 | GET | `/api/v1/me/permissions` | 仅身份 | `mocks/authz.test.ts`、`pages/guard.test.tsx` |
| 15 | GET | `/api/v1/auth-audit-logs` | P054 | `mocks/authz.test.ts`、`pages/audit.test.tsx` |

### 3.3 覆盖的页面

登录选身份、概览、用户列表、用户详情（授予/撤销）、角色列表、角色详情（54 点矩阵编辑 + 8×54 对照表）、权限点目录、鉴权审计、我的账户、403 就地拦截、404 兜底。

---

## 4. 测试策略

三层，自下而上，失败原因逐层收窄：

| 层 | 文件 | 被测对象 | 特点 |
| --- | --- | --- | --- |
| L1 常量层 | `constants/permissions.test.ts` | 54 个权限点、8 个角色、4 档数据范围 | 纯函数，直接断言 PRD 附录 C/D 的数字与结构，是本模块的"事实基线" |
| L2 契约层 | `mocks/authz.test.ts`、`api/client.test.ts` | MSW 的鉴权判定与错误语义、传输层封包与请求头 | 不渲染 React，直接对 `/api/v1` 发请求，断言 {status, code, message} |
| L3 交互层 | `pages/*.test.tsx` | 页面渲染与用户操作 | 渲染真实 `<App />`，用 user-event 模拟点击与输入 |

关键设计：**dev 与 test 共用同一份 `handlers.ts`**。若只在测试里另写一套桩，那么开发时看到的 403 语义与测试断言的可能不是同一个实现，测试就失去意义。

另一处设计：`test/setup.ts` 在每个用例后依次 `cleanup()` → `resetHandlers()` → `resetDb()` → `setIdentity(null)`，保证「一个用例一套干净的内存库和一套全新的拦截」，用例之间零残留。

---

## 5. 执行结果总览

```
$ npx vitest run

 ✓ src/api/client.test.ts            (10 tests)   传输层
 ✓ src/constants/permissions.test.ts (36 tests)   权限点目录 / 角色矩阵 / 数据范围
 ✓ src/mocks/authz.test.ts           (38 tests)   身份判定 / 403 / 404 / 授权变更 / 审计
 ✓ src/pages/audit.test.tsx          (12 tests)   审计页 / 权限点目录页 / 刻度条
 ✓ src/pages/guard.test.tsx           ( 6 tests)   页面级授权守卫 / 导航加锁
 ✓ src/pages/login.test.tsx           ( 5 tests)   选身份 / 身份切换
 ✓ src/pages/roles.test.tsx          (12 tests)   角色矩阵 / 角色列表与新建
 ✓ src/pages/users.test.tsx          (13 tests)   数据范围 / 筛选 / 新建 / 授予

 Test Files  8 passed (8)
      Tests  132 passed (132)
   Duration  34.04s
```

| 文件 | 用例数 | 占比 |
| --- | --- | --- |
| `src/mocks/authz.test.ts` | 38 | 28.8% |
| `src/constants/permissions.test.ts` | 36 | 27.3% |
| `src/pages/users.test.tsx` | 13 | 9.8% |
| `src/pages/audit.test.tsx` | 12 | 9.1% |
| `src/pages/roles.test.tsx` | 12 | 9.1% |
| `src/api/client.test.ts` | 10 | 7.6% |
| `src/pages/guard.test.tsx` | 6 | 4.5% |
| `src/pages/login.test.tsx` | 5 | 3.8% |
| 合计 | **132** | ≈100%（四舍五入） |

---

## 6. 分文件用例明细

### 6.1 `src/constants/permissions.test.ts`（36）

定位：把 PRD 附录 C/D 的表格变成可执行断言。这层一旦红，说明"事实基线"偏了，上层全部不可信。

**权限点目录（PRD 附录 C）— 9 条**

| 用例 | 验证内容 |
| --- | --- |
| 恰好 54 个，编号从 P001 连续到 P054 无跳号 | 数组长度 54 且编号序列严格连续，防漏抄、防重号 |
| 编码全局唯一，且符合 `域:资源:动作` 规范 | 54 个编码去重后仍为 54；正则校验三段式 |
| 编号与编码双向索引一致 | `PERMISSION_BY_NO` 与 `PERMISSION_BY_CODE` 互查闭合 |
| 分组数量为 3 / 32 / 10 / 9，合计 54 | P0/P1/P2/P3 四组计数与合计 |
| `anonymous` 只出现在 P001–P003，且一个不多一个不少 | 标记位与编号区间双向严格相等 |
| `admin` 标记只出现在 P3 管理域 | 管理域外的权限点不得带 admin 标记 |
| `_self` 后缀与 `self` 标记一一对应 | 命名约定与标记位不脱节（54 点全量） |
| `_scope` 后缀与 `scope` 标记一一对应 | 同上，针对范围类权限点 |
| P2 十个权限点本期无端点——这是有意的不对称，不是遗漏 | 明确记录"有权限点、暂无端点"是 PRD 设计，不是实现缺口 |

**角色-权限矩阵（PRD 附录 D.1）— 15 条**

| 用例 | 验证内容 |
| --- | --- |
| 共 8 个内置角色 | 角色清单长度与编码集合 |
| student 持有 32 个权限点 | 数量对齐附录 D.1 |
| student 恰好是 P004–P035，不含任何 P0/P2/P3 | 集合精确相等，而非仅数量相等 |
| teacher 持有 33 个权限点 | 数量 |
| academic 持有 35 个权限点 | 数量 |
| sales 持有 34 个权限点 | 数量 |
| service 持有 41 个权限点 | 数量 |
| service = 32 自助 + P036–P042 + P044/P045（不含打款 P043） | 用公式复核集合，防止"数量对了但点错了" |
| operations 持有 40 个权限点 | 数量 |
| operations 恰好 40 点，含 P047 与 P052 | 关键点必须在内（用户读、权限点目录读） |
| management 持有 49 个权限点 | 数量 |
| management 不含权限矩阵改写 P051 与角色写 P053 | 关键点必须在外（高阶权限不外溢） |
| platform_admin 持有 54 个权限点 | 数量 |
| platform_admin 覆盖全部 54 个 | 集合完全等于全集 |
| 角色权限集无重复，且每个权限点都真实存在 | 每个角色的权限集内部去重 + 成员均存在于 54 点目录 |

**数据范围四档（PRD §5.7 / D.2）— 11 条**

| 用例 | 验证内容 |
| --- | --- |
| 档位顺序与 rank 单调 | self < campus < institution < all 的 rank 严格递增 |
| student 默认 self，上限 self | 8 个角色的 `scope_type` / `max_scope_type` 逐一对齐 |
| teacher 默认 self，上限 campus | 同上 |
| academic 默认 institution，上限 institution | 同上 |
| sales 默认 campus，上限 campus | 同上 |
| service 默认 campus，上限 institution | 同上 |
| operations 默认 institution，上限 institution | 同上 |
| management 默认 institution，上限 institution | 同上 |
| platform_admin 默认 all，上限 all | 同上 |
| 每个角色的上限不低于默认范围 | D.2 的结构性约束，8 个角色全量校验 |
| 叠加取最宽，歧义取最窄（§5.9 / §5.10） | 多角色取最宽但不超过各自上限；无机构上下文时取最窄 |

**辅助函数 — 1 条**

| 用例 | 验证内容 |
| --- | --- |
| `range` 闭区间生成，且补零到三位 | `range('P004','P035')` 长度 32、首尾正确、`P004` 而非 `P4` |

### 6.2 `src/mocks/authz.test.ts`（38）

定位：直接对接口发请求，验证 PRD §5.8 判定链与 §7 错误码表的**语义**，不经过任何 React。

**身份判定（PRD §5.8 第 1–2 步）— 5 条**

| 用例 | 验证内容 |
| --- | --- |
| 缺 `X-User-Id` → 401 `MISSING_USER_ID` | 第 1 步 |
| `X-User-Id` 非数字 → 401 `INVALID_USER_ID` | 格式校验而非静默当匿名 |
| 用户不存在 → 404 `USER_NOT_FOUND_OR_DISABLED` | 第 2 步 |
| 用户已停用 → 404 而不是 403，不泄露账号状态 | 停用与无权限对调用方表现一致 |
| 机构上下文不属于该用户 → 403 `INVALID_INSTITUTION_CONTEXT` | §5.10 方案 A 的显式头校验 |

**功能权限（403 语义）— 4 条**

| 用例 | 验证内容 |
| --- | --- |
| 零角色账号 → 403 `NO_ROLE_ASSIGNED`，且 `/me/permissions` 仍能返回身份 | 第 6 步；区分"一个角色都没有"与"有角色但缺点"（页面已删，接口保留） |
| 学员调管理端点 → 403 `FORBIDDEN_PERMISSION`（不是 404） | 功能权限不足对外是 403，不是"查不到" |
| 客服缺 `system:role:read` → 403，且错误码与权限点对应 | 错误消息里带上缺失的权限编码，可排障 |
| 匿名端点之外，`/me/permissions` 不绑权限点（避免死锁） | #14 不绑权限点，否则查自己权限也要先有权限 |

**数据范围（404 语义，D-05）— 6 条**

| 用例 | 验证内容 |
| --- | --- |
| 机构管理者只看得到本机构用户 | institution 范围的列表过滤 |
| 平台超管看得到全部机构 | all 范围不受机构限制 |
| 客服没有 P047，用户列表一律 403；其 campus 范围作用于作业域而非用户域 | 权限点是闸门，范围只在前者通过后才起作用 |
| 跨机构查详情 → 404 `DATA_SCOPE_DENIED`，而不是 403 | 不泄露存在性 |
| 同一目标对超管可见 → 证明上一条是范围而非不存在 | 同一资源、换身份、结果相反，排除"资源本就不存在" |
| 运营（机构范围）也能列用户，但角色不同权限点不同 | 角色不同 → 可见集合不同 |

**授权变更（FR-IAM-06/07/10）— 11 条**

| 用例 | 验证内容 |
| --- | --- |
| 创建用户只授予 student，且返回初始授予 | 默认最小权限 |
| 手机号重复 → 409 `USER_CONTACT_EXISTS` | 唯一约束 |
| 手机与邮箱都没填 → 422 `VALIDATION_ERROR` | 至少一个联系方式 |
| 在范围外机构建用户 → 404 `DATA_SCOPE_DENIED` | 写入同样受范围约束 |
| 给自己授予角色 → 403 `SELF_GRANT_FORBIDDEN` | 自我提权防线（FR-IAM-07） |
| 授予范围超过角色上限 → 400 `ROLE_SCOPE_INVALID` | 授予范围 ≤ 角色 `max_scope_type` |
| 合法授予 → 200，并出现在生效授予里 | 写入后立刻生效，非"仅回显" |
| 重复授予同一角色与范围 → 409 `GRANT_EXISTS` | 幂等冲突显式报错 |
| 撤销写时间戳不删行：记录进入历史授予 | `revoked_at` 哨兵值语义，物理行保留 |
| 移除最后一个超管 → 409 `LAST_ADMIN_PROTECTED` | 自锁保护 |
| 停用最后一个超管 → 409 `LAST_ADMIN_PROTECTED` | 停用路径同样受保护 |

**角色权限矩阵改写（FR-IAM-03）— 9 条**

| 用例 | 验证内容 |
| --- | --- |
| 全量覆盖：返回新增与解除的差集 | 接口契约是"覆盖"，响应给差集 |
| 覆盖后角色权限集真的变了（不是只回显） | 再查详情核对，防"假写" |
| 幂等：同一份清单提交两次，第二次无差集 | 重复提交不产生噪声审计 |
| 未知权限码 → 400 `INVALID_PERMISSION_CODE` | 编码必须存在于 54 点目录 |
| 改写平台超管权限 → 403 `PLATFORM_ADMIN_REQUIRED` | 超管矩阵不可改 |
| 修改自己所属角色的权限 → 403 `SELF_GRANT_FORBIDDEN` | 与"给自己授予"同源的提权防线 |
| 新建角色权限集为空，编码重复 → 409 `ROLE_CODE_EXISTS` | 新建角色从零权限起步 |
| 角色编码格式非法 → 400 `INVALID_ROLE_CODE` | 编码规范校验 |
| 最宽范围小于默认范围 → 400 `ROLE_SCOPE_INVALID` | `max_scope_type` ≥ `scope_type` |

**审计留痕（P6 可审计）— 3 条**

| 用例 | 验证内容 |
| --- | --- |
| 拒绝会落库，可按用户与结果查出来 | 拒绝不是只返回 403，同时留痕 |
| 零角色拒绝记为 `no_role`，与缺权限点可区分 | 拒绝类型枚举可用 |
| 审计只读：没有写入端点 | `POST /auth-audit-logs` 必须失败（无 handler） |

### 6.3 `src/api/client.test.ts`（10）

定位：传输层是"所有页面共用的一条管道"，这里出错会在每个页面以不同面貌出现，所以单独成文。

| 用例 | 验证内容 |
| --- | --- |
| `setIdentity` / `getIdentity` 往返一致 | 身份持久化（localStorage + 内存兜底） |
| 成功响应被解包：返回 `data` 而不是整个响应包 | 页面只关心 `data` |
| 身份头按当前身份注入 | `X-User-Id` / `X-Institution-Id` |
| 显式 `identity` 覆盖存储中的身份 | 支持"以他人视角看"的调试场景 |
| 失败响应抛出 `ApiError`，保留 status 与字符串 code | 失败 `code` 是字符串（Q-04），不能按 number 处理 |
| 403 被识别为功能权限拒绝 | `isForbidden` |
| 404 被识别为数据范围拒绝 | `isScopeDenied` |
| 查询参数跳过 undefined / null / 空串 | 不能把 `?result=` 传给服务端 |
| pageSize 超过 100 时由服务端夹逼，但回显请求原值（Q-05） | 复现并锁定已知不一致，防止误以为回显可信 |
| 无身份时仍然发请求，由服务端返回 401 | 客户端不越权做判断，判定权在服务端 |

### 6.4 `src/pages/guard.test.tsx`（6）

定位：页面级授权守卫。核心主张是"**把 403 就地渲染，不跳转**"——URL 保留，用户能看懂为什么被拒。

| 用例 | 验证内容 |
| --- | --- |
| 学员访问用户管理 → 403 `FORBIDDEN_PERMISSION`，并指出缺哪个权限点 | 文案里出现缺失的权限编码 |
| 零角色账号 → `NO_ROLE_ASSIGNED`，而不是笼统的 403 | 两种拒绝给出不同处置建议 |
| 机构管理者能进入用户页并看到列表 | 有权限时守卫不误伤 |
| 客服进入角色管理 → 403，因为角色读权限只给管理与超管 | 与附录 D.1 一致 |
| 未选身份访问受保护页面 → 回登录页 | 未认证与已认证无权限是两件事 |
| 低权限身份的导航项仍然可点（点了看到真实 403，而不是被藏起来） | 明确的取舍：隐藏入口会让人以为系统没有这个功能 |

### 6.5 `src/pages/login.test.tsx`（5）

| 用例 | 验证内容 |
| --- | --- |
| 列出 6 个演示身份，并显示各自权限点数 | 6 个演示账号：超管 54、管理者 49、客服 41、学员 32、零角色 0、停用——覆盖全部关键路径 |
| 自定义 ID 非数字时给出可读的错误，不发请求 | 客户端前置校验，不靠服务端兜底 |
| 用停用账号的自定义 ID 进入 → 身份被清空并回到登录页 | 404 时清身份，避免带着坏身份反复请求 |
| 选客服进入后，概览写着他的名字并显示 41 个权限点 | 登录 → 概览的端到端链路 |
| 身份切换：从学员切到机构管理者后，导航解锁并且能进用户页 | 切换身份后权限上下文真的重建，不是只换了名字 |

### 6.6 `src/pages/users.test.tsx`（13）

| 用例 | 验证内容 |
| --- | --- |
| 机构管理者只看得到本机构，跨机构用户不出现 | 列表级范围过滤（UI 层复核 L2 的结论） |
| 平台超管能看到另一家机构的用户 | 对照组，证明上一条是范围而非数据缺失 |
| 分页回显总数与页大小 | 分页控件与服务端响应一致 |
| 按关键词过滤到单条 | 防抖 + 请求 + 重渲染链路 |
| 按状态筛选停用账号 | 同上 |
| 按角色筛选客服 | 同上 |
| 填昵称与手机号后创建成功，并提示初始角色 | 创建用户；提示里明确"初始角色 student"，避免误以为可以就地选角色 |
| 手机号重复时把服务端错误码显示在弹窗内，不静默失败 | 409 在弹窗内呈现，不吞错、不关窗 |
| 只填邮箱也可以创建 | 联系方式二选一 |
| 展示生效授予与历史授予两段 | 撤销不删行，UI 必须分段呈现 |
| 查看自己的账号时禁止自我授予 | 前端也拦住，减少无意义的 403 |
| 授予角色时范围选项受角色上限约束 | 选项按 `max_scope_type` 裁剪，从源头减少 400 |
| 跨范围用户详情 → 404 提示，文案点明「存在但不在范围」 | 保留"不泄露存在性"的同时，对内部人员给出可理解的解释 |

### 6.7 `src/pages/roles.test.tsx`（12）

| 用例 | 验证内容 |
| --- | --- |
| 展示角色的 54 点刻度、默认范围与上限 | 刻度条 + `32/54 权限点` + `默认 本人` / `上限 本人` |
| 勾选未持有的权限点后出现差集提示，保存后生效 | `+1 / −0` 差集按钮文案；保存后 33/54 且提示"共 33" |
| 取消勾选已持有的权限点，保存后移除 | 反向差集 `+0 / −1`，保存后 31 |
| 分组全选会一次勾上该组全部权限点 | P0 组 3 点，差集变 `+3 / −0` |
| 平台超管的矩阵只读，并说明原因 | 保存按钮 disabled + 文案解释"不可通过接口改写" |
| 自己所属的角色只读，避免变相自我提权 | 保存 disabled + 文案点明"变相自我提权" |
| 全局对照表包含 8 个角色 × 54 列 | 对照表 `tbody` 8 行、首行 54 个 `td` |
| 编辑角色可改名，保存后标题变化 | 弹窗 → 保存 → 标题更新，覆盖"改名"这条写路径 |
| 列出 8 个内置角色，并显示权限点数与授权人数 | `GET /roles` 列表：8 行 + 8 个「内置」标签；学员行同时显示 32（权限点）与 5（持有） |
| 新建角色：最宽可授予范围只列出不低于默认范围的档位 | 默认「本人」时四档全可选；把默认抬到「全部」后上限只剩「全部」（上限 ≥ 默认） |
| 新建角色编码重复 → 409 `ROLE_CODE_EXISTS` 留在弹窗内，不静默失败 | 错误码与消息在弹窗内呈现，弹窗不关闭，不丢用户输入 |
| 新建角色成功：提示权限集为空，并出现在列表里 | 提示语明确"权限集为空，需另行配置"；列表 reload 后新角色出现；弹窗退场后消失 |

### 6.8 `src/pages/audit.test.tsx`（12）

**鉴权审计页 — 5 条**

| 用例 | 验证内容 |
| --- | --- |
| 渲染记录，并标出端点与所需权限点 | 表内出现 `/api/v1/users`（模板化路径）与 `P047` |
| 按结果筛选为「拒绝」后，表内不再出现放行 | 结果筛选真的过滤 |
| 按用户 ID 筛选能定位到零角色账号的拒绝 | 筛到只剩 1 行，且拒绝类型为"无生效角色" |
| 按拒绝类型筛选为 `no_role` | 每种拒绝类型的行数与该类型的拒绝标签数一致 |
| 关键词能搜到权限码 | 关键词匹配路径 / 权限码 / 详情 |

**权限点目录页 — 4 条**

| 用例 | 验证内容 |
| --- | --- |
| 默认返回 54 条，并显示分组统计 3/32/10/9 | 分组区间标签 `P001–P003` / `P036–P045` / `P046–P054` |
| 点分组卡只显示该组，再点一次取消 | 9 / 54 → 54 / 54 |
| 搜索编号能定位单条 | `显示 1 / 54`，且名称正确 |
| 标记位如实呈现：P001 为匿名，P047 为管理 | 标记位来自 L1 的推导，UI 不得另写一套 |

**权限面已下线 — 1 条**

| 用例 | 验证内容 |
| --- | --- |
| 直接访问 `/me` 落到 404 兜底，不再有授权面 | 页面、路由、刻度组件都已删除；残留路由会把这一条变红 |

---

## 7. PRD 追溯矩阵

| PRD 条款 | 要求 | 覆盖用例 |
| --- | --- | --- |
| 附录 C 权限点目录 | 54 点、4 组、3/32/10/9、编码规范 | `permissions.test.ts` 9 条 |
| 附录 D.1 角色矩阵 | 8 角色 32/33/35/34/41/40/49/54 | `permissions.test.ts` 15 条 |
| §5.7 数据范围四档 | self/campus/institution/all 及每角色默认与上限 | `permissions.test.ts` 11 条 |
| §5.8 判定链 1–2 步 | 身份头缺失/非法、账号不存在/停用 | `authz.test.ts` 4 条 |
| §5.8 第 6 步 | 缺权限点 → 403 | `authz.test.ts`、`guard.test.tsx` |
| §5.8 第 7–8 步 | self 强制过滤、scope 不足 → 404（D-05） | `authz.test.ts` 6 条 |
| §5.9 叠加规则 | 并集、取最宽不超上限 | `permissions.test.ts`「叠加取最宽，歧义取最窄」 |
| §5.10 机构上下文 | 显式头；非法 → 403 `INVALID_INSTITUTION_CONTEXT` | `authz.test.ts`「机构上下文不属于该用户」1 条 |
| §6.1 统一响应与分页 | 信封解包、Q-04 code 类型、Q-05 回显原值、pageSize 夹逼 | `client.test.ts` 10 条 |
| §6.3 的 15 个端点 | 契约与权限点绑定 | `authz.test.ts`、`users.test.tsx`、`roles.test.tsx`、`audit.test.tsx` |
| §7 错误码表 | 400/403/404/409/422 各码语义 | `authz.test.ts` 全 38 条按码断言 |
| FR-IAM-02 | 创建/修改角色 | `authz.test.ts`（409 重复编码、400 非法编码）、`roles.test.tsx`（重复编码留在弹窗、创建成功入列表） |
| FR-IAM-03 | 全量覆盖角色权限 | `authz.test.ts` 9 条 + `roles.test.tsx` |
| FR-IAM-04 | 角色列表与详情 | `roles.test.tsx` 列表 8 行 + 详情 54 点刻度 |
| FR-IAM-06 | 创建用户默认 student | `users.test.tsx`、`authz.test.ts` |
| FR-IAM-07 | 授予/撤销，且禁止自我授予 | `authz.test.ts`、`users.test.tsx` |
| FR-IAM-09 | 用户列表与详情按范围过滤 | `users.test.tsx` 3 条 + `authz.test.ts` 6 条 |
| FR-IAM-10 | 启用/停用；最后一个超管保护 | `authz.test.ts` 2 条 |
| FR-IAM-25 | 审计查询 | `audit.test.tsx` 5 条 + `authz.test.ts` 3 条 |
| FR-IAM-30 | 权限点目录 | `audit.test.tsx` 4 条 + `authz.test.ts` |

---

## 8. 过程中发现并修复的缺陷

以下 6 条是**被测代码的真实缺陷**，全部由测试暴露。列在这里而不是悄悄改掉，是为了让复核者能判断修复是否对症。

| 编号 | 现象 | 根因 | 修复 | 回归用例 |
| --- | --- | --- | --- | --- |
| B-01 | 弹窗里的输入框每敲一个字就丢内容，只剩首字符（调试输出 `"调"` `"1"`） | 两个原因叠加：①`AnimatePresence` 的直接子节点没有 `key` 且有两个（背景层 + 面板），每次 state 更新都重建整棵子树；②`useEffect` 依赖里含 `onClose`，父组件每次输入都重建该回调 → 效应重跑 → `panelRef.focus()` 抢走焦点，第 2 个字符起落到面板上 | 合并为单个 `key="modal-root"` 的 `motion.div`；`onClose` 收进 ref，依赖只留 `[open]` | `users.test.tsx`「填昵称与手机号后创建成功」、`roles.test.tsx`「编辑角色可改名」 |
| B-02 | 登录永远进不去：登录成功后被打回登录页 | `loading` 是独立 state。`signIn` 之后、效应把 `loading` 置 `true` 之前存在一帧 `me === null && loading === false`，`RequireAuth` 判定未登录并 `Navigate('/login')` | `loading` 改为从 `identity` 与 `me.userId` 推导，不再有独立状态 | `login.test.tsx` 5 条、`guard.test.tsx`「未选身份访问受保护页面」 |
| B-03 | 筛选条件一变，表格被骨架屏整块替换 → 视觉闪烁，且测试持有的 DOM 节点失效 | 四个列表页都写成 `query.loading && <Skeleton/>`，无条件替换表格 | 改为 `query.loading && !query.data`：首次加载才显示骨架屏，后续刷新保留旧内容 | `users.test.tsx` 3 条筛选、`audit.test.tsx` 筛选类 |
| B-04 | `getByLabelText('角色')` 匹配不到，标签的可访问名变成了「角色星号」 | 必填星号写成 `<span>*</span>` 并放进 `<label>`，被计入可访问名 | 星号改为 `label[data-required='true']::after { content: ' *' }`，纯视觉，不进可访问名 | `roles.test.tsx`「编辑角色可改名」用 `getByLabelText('角色名称')` |
| B-05 | 审计列表显示的端点是 `/api/v1/users/70009` 这种硬编码 ID，模板化改写没生效 | 种子数据里 `pathTemplate` 直接存了原始 path，从未经过模板化 | 种子生成时 `path.replace(/\/\d+/g, '/:id')` | `audit.test.tsx`「渲染记录，并标出端点与所需权限点」断言 `/api/v1/users` |
| B-06 | 角色详情页加载完成的第一帧显示「0/54 权限点」，差集显示「+0 / −32」，保存按钮一帧内可点；该用例因此偶发失败 | `draft`（当前勾选集）用 `useEffect([role])` 同步。数据到达后先提交一帧 `draft` 为空的界面，效应随后才填值——渲染与状态在一帧内自相矛盾 | 改为渲染期同步（`draftOf !== role.roleId` 时 `setDraft`），React 在提交前重跑渲染，中间态不进 DOM；只在 `roleId` 变化时同步，避免自己保存后的 reload 覆盖未提交的勾选 | `roles.test.tsx`「展示角色的 54 点刻度、默认范围与上限」（用例本身未改，改的是实现） |

另有 3 条**测试工程缺陷**与 1 类**测试期望错误**，一并记录：

| 编号 | 现象 | 根因 | 处理 |
| --- | --- | --- | --- |
| T-01 | 同一套件连跑多次，报告的文件数在 5 / 6 / 7 / 8 之间抖动，且伴随 `EPERM: operation not permitted` 未处理错误 | 并行 worker 之间通过临时文件中转结果，在本机 Windows 上偶发写入被拒，导致某个文件的报告被静默丢弃 | 测试配置改为串行（`fileParallelism: false`）。串行后误报消失、文件数稳定为 8，耗时约 34s——用可接受的耗时换确定性 |
| T-02 | 冷启动时偶发 `waitFor` 超时（默认 1000ms） | 一次筛选要经过 260ms 防抖 + MSW 拦截 + 一次整页重渲染，冷启动还要加模块编译时间 | `configure({ asyncUtilTimeout: 3000 })` |
| T-03 | 「按用户 ID 筛选」用例失败 | 用例在输入前持有 `<table>` 节点；逐字输入过程中间态（`7` / `70` / `700`）命中空结果，表格被空状态替换，最终匹配到的是旧节点 | 断言时重新 `getByRole('table')`，并顺带加断言"只剩 1 行 + 拒绝类型为无生效角色"，比原断言更严 |
| T-04 | 若干断言与实现事实不符 | 例：客服角色**不含** P047，因此客服访问用户列表必然是 403；学员角色的持有者是 5 人而不是 1 人；「最宽可授予范围」在默认范围为 `self` 时四档全可选（约束是上限 ≥ 默认），不是只剩一档 | **按实现事实改写用例**（如把"能看列表"改成"断言 403 且范围仍为 campus"），而不是放宽或删除断言 |

---

## 9. 已知局限与未覆盖项

| 项 | 说明 | 建议 |
| --- | --- | --- |
| 无真实后端联调 | 全部由 MSW 内存库应答，验证的是"前端与契约的一致性"，不是"前端与 FastAPI 的一致性" | 后端就绪后跑一次 `vite.config.ts` 里已备好的 `/api` 代理，做一轮真机对拍 |
| 无端到端测试 | 未引入 Playwright，真实焦点行为、滚动、动画、跨标签页仅由 jsdom 近似 | 关键链路（登录 → 授予 → 审计）可补 E2E |
| 无视觉回归 | 深色主题的对比度、刻度条渲染靠人工核对截图（`docs/design/ui/screenshots`） | 可接 Playwright 截图比对 |
| 无覆盖率阈值 | 未引入 `@vitest/coverage-v8`，本报告用"用例矩阵 + 追溯矩阵"代替覆盖率数字 | 若要数字，加 `--coverage` 并设阈值 |
| 分页边界有限 | 验证了 `pageSize` 夹逼与回显原值（Q-05），未验证超大 `pageNo` 越界与总数为 0 的翻页 | 补 2 条边界用例 |
| 范围外端点 | PRD 共 67 个业务端点，本次只覆盖 RBAC 的 15 个；其余 52 个存量端点不在范围 | 另立测试任务 |
| 并发与事务 | MSW 内存库为同步实现，不覆盖并发授予、事务回滚、唯一键竞态 | 属后端职责，集成测试覆盖 |
| 角色矩阵的重同步范围 | `draft` 只在 `roleId` 变化时从服务端重建（B-06 的取舍）。同一角色在别处被改动后，本页未刷新前不会自动跟随 | 如需多端实时一致，改为按版本号/`updatedAt` 触发重建 |

---

## 10. 自审记录（AI 第一段复核）

按 `CLAUDE.md`「文档两段式复核」执行，采脚本化机械检查 + 逐条打开核对，发现问题与处置如下（不做静默修正）：

| # | 检查项 | 发现 | 处置 |
| --- | --- | --- | --- |
| 1 | 数量口径一致 | 初稿写 128 用例；补了「角色列表与新建」4 条用例后实际为 132，若只改正文会让门禁表、总览块、占比表三处口径漂移 | 用脚本统一替换全部 12 处数字与构建产物哈希，并重跑一次全量确认 132 |
| 2 | 表格结构 | 占比列四舍五入后合计 100.1%（27.3 + 28.8 + 9.8 + 9.1 + 9.1 + 7.6 + 4.5 + 3.8） | 合计行改为「≈100%（四舍五入）」，并调整行序使其按用例数递减 |
| 3 | 事实比对 | 环境表原写 MSW 2.5，取自 `package.json` 的声明范围 `^2.5.0`；实装为 2.15.0 | 改为实装版本 2.15 |
| 4 | 交叉引用语义 | 追溯矩阵把「§5.8 判定链第 1–2 步」记为 5 条，但 §6.2 的该分组里第 5 条其实是 §5.10 的机构上下文校验 | 拆为「§5.8 第 1–2 步 = 4 条」与「§5.10 机构上下文 = 1 条」，两处口径一致 |
| 5 | 事实比对 | 端点覆盖表把 `GET /roles` 的覆盖来源记为 `pages/guard.test.tsx`，但该用例在页面守卫层就判 403，并未真正打到接口 | 补「角色列表」用例后改记为 `pages/roles.test.tsx`，接口确被调用 |
| 6 | 前后自洽 | 段内错字「权限编编码」 | 改为「权限编码」 |
| 7 | 事实比对 | 「测试期望错误」举例里写「`32/54 权限点` 被 `<b>` 拆成多个文本节点」；复测证明该文本在同名 `<span>` 内是完整文本，真正的偶发失败原因是 B-06 的 `draft` 同步竞态 | 删除错误归因，改用三个经复核的例子；同时新增 B-06 记录，缺陷计数由 5 改为 6 |
| 8 | 表格结构 / 用例数 | 脚本校验全文 30 张表列数一致（含本节）；6.1–6.8 小节声明的用例数逐节等于明细表数据行数（36/38/10/6/5/13/12/12 = 132） | 无改动 |
| 9 | 编号连续性 | 缺陷编号 B-01…B-06、工程问题 T-01…T-04 无跳号、无重号；小节编号 1–10 连续 | 无改动 |

自审后仍有 1 项属**人工判断**、不由脚本兜住：§8 的根因描述是否与代码实际改动一致。已逐条比对 `src/components/ui/Modal.tsx`、`src/auth/AuthContext.tsx`、`src/pages/RoleDetailPage.tsx`、`src/mocks/db.ts`、`src/components/ui/primitives.tsx` 的现状，请复核者按同样的顺序抽查。

---

## 11. 复现方式

```bash
cd app/web

npm install          # 首次
npm run typecheck    # 类型检查
npx vitest run       # 132 个用例
npm run build        # 生产构建

npm run dev          # 本地预览：MSW 拦截，可直接切换 6 个演示身份
```

演示身份（登录页可选）：`70004` 平台超管（54）、`70003` 机构管理者（49）、`70002` 客服（41）、`70001` 学员（32）、`70015` 零角色（0）、`70014` 停用。

---

*报告生成时间：2026-01（首次交付）*
*测试执行：本机环境连续 3 次全绿*
