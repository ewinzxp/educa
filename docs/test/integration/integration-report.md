# RBAC 模块前后端联调报告

| 项目 | 内容 |
| --- | --- |
| 被测对象 | 前端 `app/web/`（React 18 + Vite） × 后端 `src/`（FastAPI + SQLAlchemy） |
| 联调范围 | `src/` 已注册的 **16 条路由**（15 个 RBAC 管理端点 + `/health`）中的读写主链路 |
| 契约依据 | `docs/prd/PROJECT_PRD_V3.md` 附录 A、`docs/api/edu-data-api.md` v1.1.0 |
| 联调类型 | 真实后端契约测试（25 项）+ 真实浏览器截图存证（14 张） |
| 执行时间 | 2026-12-08 |
| 结论 | **通过** —— 前端 6 个页面全部跑在真实后端上，25 项契约测试全绿，8 处联调缺陷已修复并有回归用例 |

---

## 1. 为什么此前「测过」却不等于「通了」

RBAC 前端此前只有 MSW Mock 测试（132 项全绿，见 `docs/test/frontend/rbac-frontend-test-report.md`）。
Mock 能证明的只有「前端自洽」：它按前端**以为**的报文形状回数据。三个具体问题因此一直隐身：

1. **字段名靠猜**。Mock 直接吐前端领域模型（`phone` / `status` / `createdAt`），真实后端吐的是 `mobile` / `enabled` / `remark`。没有真实请求，这些名字永远不会被证伪。
2. **写入响应与读取响应不同构**。`POST /users/{id}/roles` 只回 4 个字段，列表却回 11 个。前端按列表形状写适配层，写路径必然踩空（本轮实际踩到，见 D-I-01）。
3. **演示身份与库里的人错位**。登录页写着 `70004 = 平台运营 54 点`，真实库里 `70004` 是「星辰-客服 41 点」。截图与测试各说各话，谁都没错，但谁也不是真的。

所以本轮联调的目标不是「再跑一遍」，而是**把 Mock 换成真实后端跑一遍，并让两边说的是同一件事**。

---

## 2. 联调环境与复现

### 2.1 环境

| 项 | 值 |
| --- | --- |
| 后端 | `uvicorn --app-dir src main:app --host 127.0.0.1 --port 8011`（避开旧栈 `app/` 的 8000 与 `src/` 默认的 8001） |
| 数据库 | SQLite 单文件，`EDU_DATABASE_URL=sqlite:///…/dbwork/integration.db`，每轮 `python -m db.bootstrap` 重建 |
| 前端 | `VITE_API_MODE=real VITE_PROXY_TARGET=http://127.0.0.1:8011 npx vite --port 5180` |
| 浏览器 | 系统 Edge（headless），经 `puppeteer-core` 驱动，**不下载额外浏览器** |
| 运行时 | Node 22.23、Python 3.12（`src/.venv`） |

### 2.2 复现命令

```bash
# 1) 重建一份干净的联调库（10 个种子账号 / 8 个角色 / 54 个权限点 / 5 条审计）
cd <repo>
EDU_DATABASE_URL="sqlite:///C:/Users/<u>/AppData/Local/Temp/dbwork/integration.db" \
  PYTHONPATH=src src/.venv/Scripts/python.exe -m db.bootstrap

# 2) 起后端
EDU_DATABASE_URL="sqlite:///C:/Users/<u>/AppData/Local/Temp/dbwork/integration.db" \
  src/.venv/Scripts/python.exe -m uvicorn --app-dir src main:app --port 8011

# 3) 契约测试（Node 侧运行，不校验 CORS）
cd app/web
REAL_API=1 VITE_API_BASE=http://127.0.0.1:8011/api/v1 npx vitest run src/api/real-backend.test.ts

# 4) 造两条「今天刚发生」的越权，让审计页同时有历史与实时记录
#    08 与 12 里最上面那两条就来自这里；跳过这一步，审计页只会显示种子的 5 条
curl -s -o /dev/null -H "X-User-Id: 70004" -H "X-Institution-Id: 1" http://127.0.0.1:8011/api/v1/users
curl -s -o /dev/null -H "X-User-Id: 70007" -H "X-Institution-Id: 1" http://127.0.0.1:8011/api/v1/auth-audit-logs

# 5) 起真实模式前端并截图
VITE_API_MODE=real VITE_PROXY_TARGET=http://127.0.0.1:8011 npx vite --port 5180
BASE=http://localhost:5180 npm run shots
```

> 契约测试默认**跳过**（`REAL_API=1` 才启用），所以日常 `npm test` 不会因为后端没起而变红。
> 契约测试是**幂等**的，可连跑多次不重置库；但截图要求数据可读，建议截图前重建一次。

---

## 3. 契约层的落地形态

联调不是把页面接到端口上就完事——页面消费的形状与后端报文的形状本来就是两套。代码里用三层把差异**收在一个文件**里：

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 报文的原始形状 | `app/web/src/api/wire.ts` | 逐字段照抄后端 JSON（`mobile`、`enabled`、`remark`、`permissionNos`…），不做任何加工 |
| 转换层 | `app/web/src/api/api.ts` | **唯一**允许出现字段名差异的地方：`phone: w.mobile`、`status: toStatus(w.enabled)`、`description: w.remark ?? ''` |
| 页面消费的领域模型 | `app/web/src/types.ts` | 页面只认这一套（`phone` / `status` / `description`）；改后端字段名时，编译错误全部落在 `api.ts` |

收益在本轮直接兑现：后端补了 10 个展示字段（`institutionName`、`campusName`、`roleCodes`、`permissionNos`、`scopeName`、`grantedByName`、`userName`…），前端只改 `wire.ts` + `api.ts`，页面组件一行没动。

另外两条为联调而加的开关：

| 开关 | 取值 | 说明 |
| --- | --- | --- |
| `VITE_API_MODE` | `real`（默认）/ `mock` | `real` 时不启动 MSW，请求打真实后端；顶栏实时显示当前模式 |
| `VITE_API_BASE` | 默认 `/api/v1` | 直连时改成 `http://127.0.0.1:8011/api/v1`，绕过 Vite 代理 |

---

## 4. 验证矩阵

| # | 验证项 | 命令 | 结果 |
| --- | --- | --- | --- |
| 1 | 后端单测 | `python -m pytest src/rbac/tests` | **228 passed** |
| 2 | 后端静态检查 | `ruff check src/` | 通过，0 问题 |
| 3 | 后端类型检查 | `pyright src/rbac` | 0 errors / 0 warnings |
| 4 | 前端类型检查 | `npm run typecheck` | 通过，0 错误 |
| 5 | 前端 Mock 测试 | `npx vitest run` | **8 文件 / 132 用例通过，25 项契约测试跳过** |
| 6 | **真实后端契约测试** | `REAL_API=1 … npx vitest run src/api/real-backend.test.ts` | **25 / 25 通过** |
| 7 | 生产构建 | `npm run build` | 通过，368.45 kB（gzip 119.51 kB） |
| 8 | 页面截图存证 | `npm run shots` | **14 张，全部取自真实后端** |

**幂等性**：契约测试连跑 3 次，结果为 **25 / 25、25 / 25、25 / 25**，且**不重置数据库**。
为此做过一处修正——原用例用固定角色编码 `it_ops` 建角色、并断言角色总数 `== 8`，
第二次联调必然撞 `409 ROLE_CODE_EXISTS`。改为「编码带时间戳 + 总数 `>= 8`」，
让这份证据可重复，而不是只能跑一次的截图。

### 4.1 契约测试覆盖的 25 项

| 分组 | 覆盖内容 |
| --- | --- |
| 身份与权限（6） | 超管 54 点 / 客服 41 点 + 机构校区名 / 零角色 200+空数组 / 缺身份头 401 / 机构上下文非数字 400 / 不存在的机构 403 |
| 角色（4） | 列表带 `permissions` 与 `permissionCount` / 详情与列表同构 / 客服访问 403 / 建角色→配权限→幂等重提 |
| 用户与授予（9） | 列表展示字段 / keyword 命中昵称 / 布尔 `enabled` 筛选 / 详情拆生效与历史 / 404 / 功能权限先于数据范围 / 启停幂等 / **授予→撤销** / 自我授予 403 |
| 权限目录与审计（5） | 54 条 8 域本地筛选分页 / 拒绝行带权限码与用户名 / 时间闭区间 / 非法 `result` 400 / 分页回显原值 |
| 免鉴权（1） | `/health` 直达 |

这些断言刻意盯**语义**而不是字段堆砌，例：

- 「超管指定不存在的机构 → 403，而不是静默放行」
- 「零角色：200 + 空数组，而不是 403」（前端要据此渲染空态，不能当错误处理）
- 「功能权限先于数据范围：客服没有 P047 → 403，不是 404」（两档语义不可混用）

---

## 5. 本轮修复的联调缺陷

| 编号 | 现象 | 根因 | 修复 | 回归 |
| --- | --- | --- | --- | --- |
| D-I-01 | 授予角色后，前端把**刚授出去的**角色显示成「已撤销」 | `POST /users/{id}/roles` 只回 `grantId/roleCode/scopeType/scopeId`；前端按 `revokedAt === null` 判生效，字段缺席得到 `undefined` → `false` | 后端改为返回**完整授予行**（与详情 `roles[]` 逐字段一致，`revokedAt` 显式为 `null`） | `test_grant_response_is_isomorphic_with_detail_rows`（后端）+ 契约测试「授予 → 撤销」 |
| D-I-02 | 登录页身份卡与库里的人对不上：`70004` 标成「平台运营 54 点」，真实是「星辰-客服 41 点」 | `constants/demo.ts` 是早期 mock 种子的硬编码名单，从未随真实种子更新 | 改为镜像 `init_data.sql` 的 10 个真实账号（名字/角色/范围/点数全部对齐），并显示「10 个种子账号 · 8 种角色」 | `login.test.tsx` 5 项 |
| D-I-03 | Mock 模式下 `70001` 是学员、真实后端 `70001` 是超管——同一个 id 指两个人 | mock 种子（14 人）与真实种子（10 人）各写一套 id 分配 | mock 的 `70001–70010` 改为**镜像真实账号**；mock 独有的边界账号（停用、跨校区、跨机构）挪到 `70101–70103` 并注明「仅 mock」 | 全部 mock 测试（132 项） |
| D-I-04 | 用户列表的 `roles[]` 缺 `scopeName` / `grantedByName`，与详情不同构 | 列表直接调 `serializers.user_grant()` 未传名称 | 列表也走 `_display_names` 批量反查（整页固定 3 次查询，非 3N） | `test_list_grants_carry_scope_and_grantor_names` |
| D-I-05 | 后端测试用例数「虚高」：两个测试函数各被重复定义一次，后者静默覆盖前者 | 早前一次编辑重复粘贴 | 删除重复定义，`ruff` 的 F811 复检通过 | `ruff check src/` 全绿 |
| D-I-06 | 表格操作列被挤成竖排：「详 情」「权 限」「撤 销」 | 窄列无 `whitespace-nowrap`，中文逐字换行 | 三处动作单元格加 `whitespace-nowrap` | 截图 03 / 05 / 04 |
| D-I-07 | 登录页底部提示「用 70002（客服）进入…用 70001（学员）也一样」 | 同上，旧 id 残留 | 改为 `70004`（客服）/ `70008`（学员） | 截图 01 |
| D-I-08 | 「8 个预置角色中的 6 个」写死在 JSX 里 | 名单从 6 条变 10 条后文案失真 | 改为按 `DEMO_IDENTITIES` 推导 | 截图 01 |

### 5.1 后端补齐的展示字段（本轮新增）

前端拿不到的 4 个展示位（机构名、校区名、用户名、最后登录）按约定**由后端补**，逐个落在序列化层：

| 端点 | 新增字段 | 实现要点 |
| --- | --- | --- |
| `GET /me/permissions` | `nickname`、`institutionName`、`campusName`、`roleCodes`、`roleNames`、`permissionNos`、`anonymousPermissions`、`anonymousPermissionNos` | 码与编号**同源同序**：`permissions` 写日志，`permissionNos` 做菜单键 |
| `GET /users` / `GET /users/{id}` | `institutionId/Name`、`campusId/Name`、`roleCodes`、`roleNames`、`scopeType`；`roles[]` 带 `scopeName`、`grantedByName` | 批量 LEFT JOIN `staff_profile`；多机构任职者按请求上下文 + 机构 id 取最小，保证确定性 |
| `GET /roles` | `permissions: [{permissionNo, permissionCode}]`、`permissionCount` | 一次查回整页，避免 8 次详情往返 |
| `POST /roles` / `PUT /roles/{id}` | 同上（与列表同构，`grantCount = 0`） | 写响应即可直接插表 |
| `GET /auth-audit-logs` | `userName` | 一次批量查 `sys_user.nickname` |

「最后登录」经核实**库里没有该列**（`sys_user` 无 `last_login_at`），因此改为一并删除该列与字段——不留一个永远为空的占位。

---

## 6. Mock 与真实后端的一致性治理

`VITE_API_MODE=mock` 仍然保留（离线开发、无后端演示），但两个模式**必须指向同一批人**，否则「Mock 通过」永远无法推断「真实可用」。为此：

| 治理项 | 处置 |
| --- | --- |
| id 语义 | `70001–70010` 与 `init_data.sql` 一一对应（同 id、同昵称、同角色、同范围） |
| mock 独有边界账号 | 收进 `70101–70103` 号段，注释标注「仅 mock」，不污染真实 id 空间 |
| 演示身份名单 | 单一来源 `constants/demo.ts`，登录页头部计数由名单推导，不再写死 |
| 组织树 id | `constants/org.ts` 与库一致（机构 1 星辰教育 / 2 辰光教育；校区 1 望京 / 2 中关村 / 3 海淀） |

### 6.1 仍然存在的两处 mock / real 差异（已知，不阻塞）

| 编号 | 差异 | 原因 | 影响 |
| --- | --- | --- | --- |
| R-01 | 机构管理者在 mock 下看到 9 人（不含学员），真实后端也 9 人但**含 2 名学员** | `student_profile` 无 `institution_id`，真实实现刻意让「学员档案用户对所有管理档位可见」，否则机构管理者永远无法给学员授角色（PRD 6.3 #11）。mock 的简化过滤未复刻该例外 | 两侧总数巧合相同、成分不同。相关断言按各自事实书写，未强行抹平 |
| R-02 | 角色列表「学员」授权人数：mock `3` / real `2` | mock 多一个停用对照账号（`70103`）也持 `student` | 仅影响 mock 模式的表格数字 |

这两项都不改变授权判定结果（`canManageUser` 与后端 `_user_conditions` 对**有职员档案**的用户结论一致），因此不做进一步对齐——`mock` 的定位是 UI 夹具，真实语义由 25 项契约测试兜底。

---

## 7. 截图存证

`docs/test/integration/screenshots/`，全部为 1440×900、headless Edge、`fullPage`，数据取自 `127.0.0.1:8011` 的真实后端。

| 文件 | 页面 | 身份 | 证明了什么 |
| --- | --- | --- | --- |
| `01-login.png` | `/login` | 未登录 | 10 个真实种子账号与各自权限点数（54/49/40/41/34/35/33/32/32/0） |
| `02-overview.png` | `/` | 70001 超管 | 授权画像 54/54、可治理用户 10、角色 8、拒绝 4 —— 全部来自真实接口 |
| `03-users.png` | `/users` | 70001 | 机构「星辰教育」/ 校区「望京校区」/ 角色名已由后端补齐，无 `#1` 占位 |
| `04-user-detail.png` | `/users/70004` | 70001 | 生效授予带节点名「望京校区」与授予人「平台超管」；历史授予带撤销时间与原因 |
| `05-roles.png` | `/roles` | 70001 | 8 个角色 × 权限点数 / 授权人数，操作列已单行 |
| `06-role-detail.png` | `/roles/8` | 70001 | 平台超管 54 点全选；全局对照表 8 角色 × 54 列由真实数据驱动 |
| `07-permissions.png` | `/permissions` | 70001 | 54 个权限点 / 4 个域（3·32·10·9），匿名与菜单标记位正确 |
| `08-audit.png` | `/audit` | 70001 | 7 条审计带账号昵称、权限点编号、拒绝类型（缺权限点 / 超出数据范围 / 无生效角色）；最上两条是本次联调过程中真实发生的越权，时间为今天 |
| `09-me.png` | `/me` | 70001 | 我的权限：54 点刻度与角色/范围来源；机构栏在无机构上下文时显示「—」而非空白 |
| `10-forbidden-user-list.png` | `/users` | 70004 客服 | **真实 403**：`FORBIDDEN_PERMISSION`、所需 `P047`、当前身份「星辰·客服（#70004）· 本校区」——这条是联调最关键的存证：拒绝来自后端判定，不是前端藏菜单 |
| `11-management-user-list.png` | `/users` | 70002 机构管理者 | 同是用户列表，机构管理者只看到 **9 人**（超管 10 人）：看不到辰光教育的机构管理者；两名学员的「组织」列为「—」（`student_profile` 无 `institution_id`），「数据范围」列为「本人」；自己那行带「你」标记 |
| `12-management-audit.png` | `/audit` | 70002 | 同一张审计页在 49 点身份下的样子：能进（P054），记录同样 7 条；3 档拒绝类型与 1 条放行并存 |
| `13-student-forbidden-audit.png` | `/audit` | 70008 学员 | **32 点身份进审计页 → 真实 403**：所需 `P054`、数据范围「本人」、机构「—」、错误码 `FORBIDDEN_PERMISSION`，左侧导航同步置灰 |
| `14-service-me.png` | `/me` | 70004 客服 | 「我的权限」在 41 点身份下的样子：机构「星辰教育」/ 校区「望京校区」都有值（与 09 的「—」对照）；权限点按域展开为 0/3 · 32/32 · 9/10 · 0/9 |

> 11–14 是「同一页面、不同身份」的对照组，用来证明同一份代码在不同授权面上呈现不同事实，
> 而不是各自渲染一套假数据。注意**前端对所有权的路由会在守卫层拦下、不再发请求**，
> 所以跑这 14 张截图本身**不会**新增审计行（实测 `sys_auth_audit_log` 前后均为 7 条）。
> 08 / 12 里今天的两条记录，是截图前直接 `curl` 后端制造的，复现步骤见第 5 节。

---

## 8. 未决事项

| 编号 | 事项 | 影响 | 建议 |
| --- | --- | --- | --- |
| F-01 | 旧栈 `app/` 的 52 条业务端点仍未接入 RBAC 守卫 | 迁移期这些端点不受保护 | 与 RBAC 迁移计划同批处理 |
| R-01 / R-02 | 见 6.1 | 仅 mock 模式 | 保持现状，mock 内已注释说明 |
| — | 契约测试只覆盖 `src/` 的 16 条路由 | 旧栈端点无契约测试 | 迁移一条补一条 |

**已修复（2026-12-08 补）**

| 编号 | 事项 | 修法 | 回归 |
| --- | --- | --- | --- |
| F-04（`src/` 部分） | 422 的 `message` 带源码绝对路径与行号，如 `File "D:\...\admin_users.py", line 270`，路径里含部署者用户名 | `src/main.py` 的 `handle_validation_error` 改为逐条输出「字段：原因」，`type` 映射为中文；`data` 仍为 `null` | `test_validation_error_does_not_leak_source_path`（新增用例） |
| — | 控制台一条 `/favicon.ico` 404：`index.html` 未声明图标，浏览器盲猜 | 新增 `public/favicon.svg`（盾 + 勾，配色取自主题 `#dfc274` / `#0b1512`）并在 `index.html` 显式声明 | 无头浏览器加载首页后 `issues: []`，零 4xx 请求 |

> F-04 只修了 `src/` 的 16 条。旧 `app/main.py:70` 同样是 `str(exc)`，仍会泄露——
> 它属于待迁移代码，随 F-01 一并处理，不在本轮扩大战线。

---

## 9. 附：本轮改动的文件清单

**后端 `src/`**

| 文件 | 改动 |
| --- | --- |
| `rbac/serializers.py` | `me_permissions` 补身份/编号/匿名字段；`user_row` 补机构校区角色；`user_grant` 补 `scopeName`/`grantedByName`；`role_row` 补 `permissions`/`permissionCount`；`audit_row` 补 `userName` |
| `rbac/api/admin_users.py` | `_org_of` / `_display_names` 批量反查；列表与详情同构；`POST .../roles` 返回完整授予行 |
| `rbac/api/admin_roles.py` | `_permissions_by_role` 一次查回整页；创建/更新返回同构行 |
| `rbac/api/auth.py` | 传 `nickname` / `campusName` 给序列化层 |
| `rbac/api/admin_audit.py` | 批量查昵称 |
| `main.py` | `handle_validation_error` 不再 `str(exc)`，改为逐条输出「字段：原因」（F-04） |
| `rbac/tests/*.py` | 新增 11 项断言（身份、匿名权限、机构校区、授予同构、审计用户名、422 不泄露路径），清理 3 处重复定义 |
| `README.md` | 用例数 213 → 228 |

**前端 `app/web/`**

| 文件 | 改动 |
| --- | --- |
| `src/api/wire.ts`（新） | 后端报文的原始形状 |
| `src/api/mode.ts`（新） | `API_MODE` / `IS_MOCK` / `API_BASE` |
| `src/api/api.ts` | 重写为唯一的字段名转换层；`fetchCatalog` 客户端筛选分页 |
| `src/api/real-backend.test.ts`（新） | 25 项真实后端契约测试 |
| `src/types.ts` | 领域模型对齐（`permissionNos`、`scopeName`、可空机构…） |
| `src/mocks/db.ts` | 种子镜像真实账号；边界账号移至 `701xx` |
| `src/mocks/handlers.ts` | 全部改为吐 wire 形状 |
| `src/constants/demo.ts` | 10 个真实演示身份 |
| `src/constants/org.ts` | 组织 id 对齐库 |
| `src/pages/{Users,Roles,UserDetail,Audit,Me,Login}Page.tsx` | 字段适配、删「最近登录」、动作列 `nowrap`、提示文案 |
| `src/pages/*.test.tsx`、`src/mocks/authz.test.ts`、`src/api/client.test.ts` | 按新种子与新契约更新断言 |
| `scripts/shots.mjs`（新）、`package.json` | 截图脚本与 `npm run shots` |
| `.env.example`（新）、`vite.config.ts` | 联调环境变量与代理目标 |
| `index.html`、`public/favicon.svg`（新） | 显式声明图标，消掉 `/favicon.ico` 404 |
