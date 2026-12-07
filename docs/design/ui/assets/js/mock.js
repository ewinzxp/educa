/* ===========================================================
   模拟数据
   全部字段与取值取自 docs/prd/PROJECT_PRD_V3.md：
   - 权限点 P001~P054 与附录 C 一致（编码、标记位）
   - 角色权限集与附录 D 一致（含数量校验）
   - 数据范围四档 self / campus / institution / all（第 5.7 节）
   - 金额满足 BR-01：total - discount = payable
   - 单号格式：前缀 + 18 位时间戳（第 6.1 节）
   =========================================================== */

(function () {
  const r = (a, b) => {
    const out = [];
    for (let i = a; i <= b; i++) out.push('P' + String(i).padStart(3, '0'));
    return out;
  };

  /* ---------- 54 个权限点（附录 C） ---------- */
  const P = (id, code, label, marker, group, endpoints) => ({ id, code, label, marker, group, endpoints });

  const PERMISSIONS = [
    P('P001', 'course:series:read', '课程系列浏览', 'anonymous', 'P0', 'GET /series、/series/{id}'),
    P('P002', 'course:cohort:read', '班次浏览', 'anonymous', 'P0', 'GET /series/{id}/cohorts、/cohorts/{id}'),
    P('P003', 'interaction:review:read', '班次评价浏览', 'anonymous', 'P0', 'GET /cohorts/{id}/reviews'),

    P('P004', 'user:profile:read_self', '我的账号', 'self', 'P1', 'GET /me'),
    P('P005', 'user:student_profile:read_self', '我的学员档案', 'self', 'P1', 'GET /me/student-profile'),
    P('P006', 'user:learning_summary:read_self', '我的学习汇总', 'self', 'P1', 'GET /me/learning-summary'),
    P('P007', 'marketing:favorite:read_self', '收藏列表', 'self', 'P1', 'GET /me/favorites'),
    P('P008', 'marketing:favorite:write_self', '收藏与取消', 'self', 'P1', 'POST/DELETE /series/{id}/favorite'),
    P('P009', 'marketing:consultation:create_self', '提交咨询', 'self', 'P1', 'POST /cohorts/{id}/consultations'),
    P('P010', 'marketing:consultation:read_self', '我的咨询', 'self', 'P1', 'GET /me/consultations'),
    P('P011', 'marketing:coupon:read', '可领券列表', '—', 'P1', 'GET /coupons/available'),
    P('P012', 'marketing:coupon:receive_self', '领取优惠券', 'self', 'P1', 'POST /coupons/{id}/receive'),
    P('P013', 'marketing:coupon:read_self', '我的优惠券', 'self', 'P1', 'GET /me/coupons'),
    P('P014', 'trade:cart:read_self', '购物车查看', 'self', 'P1', 'GET /cart/items'),
    P('P015', 'trade:cart:write_self', '购物车增删', 'self', 'P1', 'POST/DELETE /cart/items'),
    P('P016', 'trade:order:quote_self', '订单试算', 'self', 'P1', 'POST /orders/quote'),
    P('P017', 'trade:order:create_self', '创建订单', 'self', 'P1', 'POST /orders'),
    P('P018', 'trade:order:read_self', '订单查询', 'self', 'P1', 'GET /orders、/orders/{id}'),
    P('P019', 'trade:order:cancel_self', '取消订单', 'self', 'P1', 'POST /orders/{id}/cancel'),
    P('P020', 'trade:payment:create_self', '发起支付', 'self', 'P1', 'POST /orders/{id}/payments'),
    P('P021', 'trade:payment:read_self', '支付查询', 'self', 'P1', 'GET /orders/{id}/payments、/payments/{id}'),
    P('P022', 'trade:payment:close_self', '关闭支付', 'self', 'P1', 'POST /payments/{id}/close'),
    P('P023', 'trade:refund:create_self', '申请退款', 'self', 'P1', 'POST /order-items/{id}/refund-requests'),
    P('P024', 'trade:refund:read_self', '退款查询', 'self', 'P1', 'GET /refund-requests、/{id}'),
    P('P025', 'learning:enrollment:read_self', '我的班次', 'self', 'P1', 'GET /me/cohorts、/me/cohorts/{id}'),
    P('P026', 'learning:session:read_self', '课次详情', 'self', 'P1', 'GET /me/cohorts/{id}/sessions、/sessions/{id}'),
    P('P027', 'learning:progress:read_self', '学习进度', 'self', 'P1', 'GET /me/cohorts/{id}/progress'),
    P('P028', 'learning:video:read_self', '视频与章节', 'self', 'P1', 'GET /videos/{id}、/videos/{id}/chapters'),
    P('P029', 'learning:video:history_self', '观看记录', 'self', 'P1', 'GET /me/video-history'),
    P('P030', 'learning:homework:read_self', '作业与提交', 'self', 'P1', 'GET /me/homeworks、/homeworks/{id}'),
    P('P031', 'learning:exam:read_self', '考试与作答', 'self', 'P1', 'GET /me/exams、/exams/{id}'),
    P('P032', 'interaction:review:create_self', '提交班次评价', 'self', 'P1', 'POST /cohorts/{id}/reviews'),
    P('P033', 'service:ticket:create_self', '提交工单', 'self', 'P1', 'POST /service-tickets'),
    P('P034', 'service:ticket:read_self', '我的工单', 'self', 'P1', 'GET /service-tickets、/{id}'),
    P('P035', 'service:survey:create_self', '满意度评价', 'self', 'P1', 'POST /service-tickets/{id}/satisfaction-surveys'),

    P('P036', 'service:ticket:read_scope', '范围内工单查看', 'scope', 'P2', 'M5 · 工单队列'),
    P('P037', 'service:ticket:assign', '工单指派与转派', 'scope', 'P2', 'M5 · 指派'),
    P('P038', 'service:ticket:close', '工单结案', 'scope', 'P2', 'M5 · 结案'),
    P('P039', 'service:ticket:follow:write', '追加跟进记录', 'scope', 'P2', 'M5 · 跟进'),
    P('P040', 'trade:refund:read_scope', '范围内退款查看', 'scope', 'P2', 'M5 · 退款队列'),
    P('P041', 'trade:refund:approve', '退款审批通过', 'scope', 'P2', 'M5 · 审批'),
    P('P042', 'trade:refund:reject', '退款驳回', 'scope', 'P2', 'M5 · 驳回'),
    P('P043', 'trade:refund:payout', '退款打款确认', 'scope', 'P2', 'M5 · 打款'),
    P('P044', 'marketing:consultation:assign', '咨询分配与改派', 'scope', 'P2', 'M5 · 改派'),
    P('P045', 'user:student_profile:read_scope', '范围内学员档案', 'scope', 'P2', 'M5 · 学员档案'),

    P('P046', 'system:user:create', '创建用户', 'admin', 'P3', 'POST /users'),
    P('P047', 'system:user:read', '用户查询', 'admin', 'P3', 'GET /users、/users/{id}'),
    P('P048', 'system:user:update_status', '启用 / 停用用户', 'admin', 'P3', 'PATCH /users/{id}/status'),
    P('P049', 'system:user:assign_role', '授予与撤销角色', 'admin', 'P3', 'GET/POST /users/{id}/roles、DELETE /{grant_id}'),
    P('P050', 'system:role:read', '角色查询', 'admin', 'P3', 'GET /roles、/roles/{id}'),
    P('P051', 'system:role:update_permissions', '覆盖角色权限', 'admin', 'P3', 'PUT /roles/{id}/permissions'),
    P('P052', 'system:permission:read', '权限点清单', 'admin', 'P3', 'GET /permissions'),
    P('P053', 'system:role:write', '角色创建与修改', 'admin', 'P3', 'POST /roles、PUT /roles/{id}'),
    P('P054', 'system:audit_log:read', '鉴权审计', 'admin', 'P3', 'GET /auth-audit-logs'),
  ];

  /* ---------- 8 个角色（权限集严格按附录 D） ---------- */
  const STUDENT = r(4, 35);
  const ROLES = [
    { code: 'student', name: '学员', scope: 'self', maxScope: 'self', builtin: true, grants: 12480, perms: STUDENT },
    { code: 'teacher', name: '教师', scope: 'self', maxScope: 'campus', builtin: true, grants: 96, perms: STUDENT.concat(['P045']) },
    { code: 'academic', name: '教务', scope: 'institution', maxScope: 'institution', builtin: true, grants: 24, perms: STUDENT.concat(['P036', 'P039', 'P045']) },
    { code: 'sales', name: '销售 / 课程顾问', scope: 'campus', maxScope: 'campus', builtin: true, grants: 38, perms: STUDENT.concat(['P044', 'P045']) },
    { code: 'service', name: '客服', scope: 'campus', maxScope: 'institution', builtin: true, grants: 52, perms: STUDENT.concat(r(36, 42), ['P044', 'P045']) },
    { code: 'operations', name: '运营', scope: 'institution', maxScope: 'institution', builtin: true, grants: 11, perms: STUDENT.concat(['P036', 'P037', 'P040', 'P043', 'P044', 'P045', 'P047', 'P052']) },
    { code: 'management', name: '机构管理者', scope: 'institution', maxScope: 'institution', builtin: true, grants: 9, perms: STUDENT.concat(r(36, 45), r(46, 50), ['P052', 'P054']) },
    { code: 'platform_admin', name: '平台超管', scope: 'all', maxScope: 'all', builtin: true, grants: 2, perms: r(1, 54) },
    { code: 'finance_reviewer', name: '财务复核（自定义）', scope: 'institution', maxScope: 'institution', builtin: false, grants: 0, perms: ['P004', 'P040', 'P041', 'P043', 'P052'] },
  ];

  const roleBy = (code) => ROLES.find((x) => x.code === code);

  /* ---------- 4 个可切换身份 ---------- */
  const IDENTITIES = {
    student: {
      key: 'student', userId: 70001, name: '沈亦舟', role: 'student', roleName: '学员',
      scope: 'self', institution: '星辰教育', institutionId: 1001, campus: '—', campusId: null,
      hint: '只看得到自己的订单、报名与学习记录',
    },
    service: {
      key: 'service', userId: 31007, name: '林嘉', role: 'service', roleName: '客服 · 望京校区',
      scope: 'campus', institution: '星辰教育', institutionId: 1001, campus: '望京校区', campusId: 2001,
      hint: '工单与退款只到本校区，跨校区一律 404',
    },
    management: {
      key: 'management', userId: 31001, name: '周牧', role: 'management', roleName: '机构管理者',
      scope: 'institution', institution: '星辰教育', institutionId: 1001, campus: '全部校区', campusId: null,
      hint: '可管机构内账号与授权，但不能给自己提权',
    },
    admin: {
      key: 'admin', userId: 1, name: '系统管理员', role: 'platform_admin', roleName: '平台超管',
      scope: 'all', institution: '全平台', institutionId: null, campus: '—', campusId: null,
      hint: '跨机构治理，54 个权限点全持有',
    },
  };

  /* ---------- 课程系列（只有 on_sale 对学员可见） ---------- */
  const SERIES = [
    {
      id: 'SR2026001', code: 'SER2026001', name: 'Python 全栈工程师', weeks: 24, mode: 'online_live', modeName: '线上直播',
      price: 12800, status: 'on_sale', rating: 4.8, reviewCount: 412, enrolled: 1284, campus: '—', campusId: null,
      audience: '零基础转行 / 在职提升', summary: '从语法到部署，24 周走完一条可以交付的工程链路。每周两次直播、一次代码评审。',
    },
    {
      id: 'SR2026002', code: 'SER2026002', name: '数据分析与 BI 实战', weeks: 16, mode: 'online_live', modeName: '线上直播',
      price: 9600, status: 'on_sale', rating: 4.7, reviewCount: 268, enrolled: 742, campus: '—', campusId: null,
      audience: '业务分析 / 运营转数据', summary: 'SQL、指标体系、看板搭建到一次完整的归因分析。作业全部基于真实业务表。',
    },
    {
      id: 'SR2026003', code: 'SER2026003', name: '雅思 6.5 冲刺班', weeks: 12, mode: 'offline', modeName: '线下面授',
      price: 7800, status: 'on_sale', rating: 4.6, reviewCount: 189, enrolled: 96, campus: '望京校区', campusId: 2001,
      audience: '大三 / 大四留学申请', summary: '写作与口语是主要瓶颈，每班 12 人，每周一次模考加逐项讲评。',
    },
    {
      id: 'SR2026004', code: 'SER2026004', name: '少儿图形化编程 L2', weeks: 20, mode: 'offline', modeName: '线下面授',
      price: 5200, status: 'on_sale', rating: 4.9, reviewCount: 326, enrolled: 184, campus: '中关村校区', campusId: 2002,
      audience: '8–11 岁', summary: '从积木到一个小游戏，课程结束能独立完成一个可玩的作品并讲清楚逻辑。',
    },
    {
      id: 'SR2026005', code: 'SER2026005', name: '产品经理训练营 · 第 4 期', weeks: 10, mode: 'hybrid', modeName: '录播 + 直播',
      price: 6400, status: 'off_sale', rating: 4.5, reviewCount: 143, enrolled: 0, campus: '—', campusId: null,
      audience: '3 年内产品 / 转岗', summary: '上一期已结课，本期暂停招生。下架课程不出现在学员端列表。',
    },
  ];

  const COHORTS = [
    {
      id: 'CH20260312001', code: 'COH20260312001', seriesId: 'SR2026001', name: 'Python 全栈 2026 春季班',
      start: '2026-03-02', end: '2026-08-14', weekday: '周二 / 周四 19:30', capacity: 60, taken: 47,
      price: 12800, campus: '—', campusId: null, headTeacher: '林嘉', modeName: '线上直播',
    },
    {
      id: 'CH20260305002', code: 'COH20260305002', seriesId: 'SR2026001', name: 'Python 全栈 2026 周末班',
      start: '2026-03-07', end: '2026-08-22', weekday: '周六 09:30', capacity: 40, taken: 40,
      price: 12800, campus: '—', campusId: null, headTeacher: '江野', modeName: '线上直播',
    },
    {
      id: 'CH20260112003', code: 'COH20260112003', seriesId: 'SR2026003', name: '雅思 6.5 · 望京 12 人小班',
      start: '2026-01-12', end: '2026-04-05', weekday: '周一 / 周三 18:30', capacity: 12, taken: 11,
      price: 7800, campus: '望京校区', campusId: 2001, headTeacher: '林嘉', modeName: '线下面授',
    },
  ];

  /* ---------- 学员侧：报名、课次、订单 ---------- */
  const ENROLLMENTS = [
    {
      cohortCode: 'COH20260312001', seriesName: 'Python 全栈工程师', status: 'active', statusName: '在读',
      progress: 62, sessionsDone: 28, sessionsTotal: 45, orderNo: 'ORD202602201030001201', startedAt: '2026-03-02',
      nextSession: { title: '异步与并发：从 asyncio 到任务编排', at: '2026-12-08 19:30', teacher: '江野' },
    },
    {
      cohortCode: 'COH20260112003', seriesName: '雅思 6.5 冲刺班', status: 'active', statusName: '在读',
      progress: 28, sessionsDone: 6, sessionsTotal: 24, orderNo: 'ORD202601051420007802', startedAt: '2026-01-12',
      nextSession: { title: 'Task 1 图表作文：数据对比句式', at: '2026-12-09 18:30', teacher: '顾清' },
    },
  ];

  const SESSIONS = [
    { no: 28, title: '异步与并发：从 asyncio 到任务编排', date: '2026-12-08', time: '19:30', teacher: '江野', attendance: 'pending', attendanceName: '未开始' },
    { no: 27, title: 'ORM 与查询优化：把 N+1 掐掉', date: '2026-12-04', time: '19:30', teacher: '江野', attendance: 'present', attendanceName: '已出勤' },
    { no: 26, title: '接口鉴权：从会话到 Token', date: '2026-12-01', time: '19:30', teacher: '江野', attendance: 'present', attendanceName: '已出勤' },
    { no: 25, title: '缓存与失效：一次真实事故复盘', date: '2026-11-27', time: '19:30', teacher: '江野', attendance: 'late', attendanceName: '迟到 12 分钟' },
    { no: 24, title: '数据库设计评审', date: '2026-11-24', time: '19:30', teacher: '江野', attendance: 'absent', attendanceName: '缺勤' },
  ];

  const ORDERS = [
    {
      no: 'ORD202602201030001201', createdAt: '2026-02-20 10:30', status: 'paid', statusName: '已支付',
      seriesName: 'Python 全栈工程师', cohortCode: 'COH20260312001', total: 12800, discount: 800, payable: 12000,
      paidAt: '2026-02-20 10:34', campus: '—',
    },
    {
      no: 'ORD202612010915004502', createdAt: '2026-12-01 09:15', status: 'pending', statusName: '待支付',
      seriesName: '数据分析与 BI 实战', cohortCode: 'COH20260105006', total: 9600, discount: 0, payable: 9600,
      paidAt: null, campus: '—',
    },
    {
      no: 'ORD202601051420007802', createdAt: '2026-01-05 14:20', status: 'refunded', statusName: '已退款',
      seriesName: '雅思 6.5 冲刺班', cohortCode: 'COH20260112003', total: 7800, discount: 0, payable: 7800,
      paidAt: '2026-01-05 14:22', campus: '望京校区',
    },
  ];

  /* ---------- 客服侧：工单与退款 ---------- */
  const TICKETS = [
    { no: 'TK20261207001', title: '退费进度咨询：已提交 3 天未更新', type: '退款', status: 'pending', statusName: '待受理', priority: 'high', campus: '望京校区', campusId: 2001, student: '沈亦舟', assignee: '—', createdAt: '2026-12-07 09:12', slaLimit: '2 小时', orderNo: 'ORD202602201030001201' },
    { no: 'TK20261206002', title: '课次视频无法播放，提示 403', type: '技术', status: 'in_progress', statusName: '处理中', priority: 'normal', campus: '望京校区', campusId: 2001, student: '韩雪', assignee: '林嘉', createdAt: '2026-12-06 20:41', slaLimit: '8 小时', orderNo: 'ORD202603010930006677' },
    { no: 'TK20261206003', title: '请求从中关村班次转到望京班次', type: '转班', status: 'in_progress', statusName: '处理中', priority: 'normal', campus: '中关村校区', campusId: 2002, student: '郑一诺', assignee: '白露', createdAt: '2026-12-06 15:08', slaLimit: '24 小时', orderNo: 'ORD202602281610005520' },
    { no: 'TK20261205004', title: '发票开具信息需要修改', type: '财务', status: 'pending', statusName: '待受理', priority: 'low', campus: '望京校区', campusId: 2001, student: '沈亦舟', assignee: '—', createdAt: '2026-12-05 11:26', slaLimit: '48 小时', orderNo: 'ORD202602201030001201' },
    { no: 'TK20261204005', title: '课程内容与宣传不符，要求全额退费', type: '投诉', status: 'in_progress', statusName: '处理中', priority: 'high', campus: '海淀校区', campusId: 2003, student: '许闻', assignee: '白露', createdAt: '2026-12-04 16:52', slaLimit: '2 小时', orderNo: 'ORD202603021030009901' },
    { no: 'TK20261203006', title: '账号无法登录，验证码收不到', type: '技术', status: 'closed', statusName: '已结案', priority: 'normal', campus: '望京校区', campusId: 2001, student: '韩雪', assignee: '林嘉', createdAt: '2026-12-03 08:30', slaLimit: '8 小时', orderNo: '—' },
    { no: 'TK20261202007', title: '退款到账时间与承诺不一致', type: '退款', status: 'pending', statusName: '待受理', priority: 'high', campus: '望京校区', campusId: 2001, student: '韩雪', assignee: '—', createdAt: '2026-12-02 14:05', slaLimit: '2 小时', orderNo: 'ORD202603010930006677' },
  ];

  const REFUNDS = [
    { no: 'RF20261207001', orderNo: 'ORD202602201030001201', seriesName: 'Python 全栈工程师', student: '沈亦舟', amount: 12000, reason: '开课前退班', status: 'pending', statusName: '待审批', campus: '望京校区', campusId: 2001, createdAt: '2026-12-07 09:12', applicant: '沈亦舟' },
    { no: 'RF20261206002', orderNo: 'ORD202603010930006677', seriesName: '数据分析与 BI 实战', student: '韩雪', amount: 9600, reason: '重复购买，需退回其中一单', status: 'pending', statusName: '待审批', campus: '望京校区', campusId: 2001, createdAt: '2026-12-06 20:44', applicant: '韩雪' },
    { no: 'RF20261205003', orderNo: 'ORD202602281610005520', seriesName: '少儿图形化编程 L2', student: '郑一诺', amount: 3900, reason: '课程调整，按比例退费', status: 'approved', statusName: '已通过', campus: '中关村校区', campusId: 2002, createdAt: '2026-12-05 10:02', applicant: '郑一诺' },
    { no: 'RF20261204004', orderNo: 'ORD202603021030009901', seriesName: '雅思 6.5 冲刺班', student: '许闻', amount: 7800, reason: '内容与宣传不符', status: 'refunded', statusName: '已打款', campus: '海淀校区', campusId: 2003, createdAt: '2026-12-04 17:10', applicant: '许闻' },
    { no: 'RF20261203005', orderNo: 'ORD202602271030004430', seriesName: '产品经理训练营 · 第 4 期', student: '邵嘉', amount: 5200, reason: '时间冲突', status: 'rejected', statusName: '已驳回', campus: '海淀校区', campusId: 2003, createdAt: '2026-12-03 09:47', applicant: '邵嘉' },
  ];

  /* ---------- 管理侧：用户 ---------- */
  const USERS = [
    { userId: 1, name: '系统管理员', phone: '—', role: 'platform_admin', roleName: '平台超管', org: '全平台', campus: '—', status: 'active', lastLogin: '2026-12-07 08:12', grants: 1 },
    { userId: 31001, name: '周牧', phone: '138****2046', role: 'management', roleName: '机构管理者', org: '星辰教育', campus: '全部校区', status: 'active', lastLogin: '2026-12-07 09:40', grants: 1 },
    { userId: 31007, name: '林嘉', phone: '139****7712', role: 'service', roleName: '客服', org: '星辰教育', campus: '望京校区', status: 'active', lastLogin: '2026-12-07 09:02', grants: 1 },
    { userId: 31002, name: '陈知远', phone: '137****3308', role: 'academic', roleName: '教务', org: '星辰教育', campus: '全部校区', status: 'active', lastLogin: '2026-12-06 18:20', grants: 1 },
    { userId: 31003, name: '苏晚', phone: '135****9921', role: 'sales', roleName: '销售 / 课程顾问', org: '星辰教育', campus: '望京校区', status: 'active', lastLogin: '2026-12-07 09:15', grants: 1 },
    { userId: 31004, name: '何川', phone: '136****4402', role: 'operations', roleName: '运营', org: '星辰教育', campus: '全部校区', status: 'active', lastLogin: '2026-12-05 17:33', grants: 1 },
    { userId: 31005, name: '江野', phone: '133****6650', role: 'teacher', roleName: '教师', org: '星辰教育', campus: '望京校区', status: 'active', lastLogin: '2026-12-04 21:08', grants: 1 },
    { userId: 31012, name: '白露', phone: '138****1177', role: 'service', roleName: '客服', org: '星辰教育', campus: '海淀校区', status: 'active', lastLogin: '2026-12-07 08:55', grants: 1 },
    { userId: 70001, name: '沈亦舟', phone: '186****3092', role: 'student', roleName: '学员', org: '星辰教育', campus: '—', status: 'active', lastLogin: '2026-12-07 07:48', grants: 1 },
    { userId: 31031, name: '未分配（新账号）', phone: '186****4401', role: null, roleName: '无角色', org: '星辰教育', campus: '—', status: 'active', lastLogin: '—', grants: 0 },
    { userId: 31033, name: '邵嘉', phone: '186****7788', role: 'student', roleName: '学员', org: '星辰教育', campus: '—', status: 'disabled', lastLogin: '2026-11-20 12:04', grants: 1 },
  ];

  /* ---------- 管理侧：鉴权审计 ---------- */
  const AUDIT = [
    { ts: '2026-12-07 11:42:18', user: '林嘉', role: 'service', action: 'GET /api/v1/orders/70012', result: 'deny', perm: 'trade:order:read_self', code: 'DATA_SCOPE_DENIED', note: '订单归属海淀校区，超出本校区范围', ip: '10.20.3.47', inst: '星辰教育' },
    { ts: '2026-12-07 11:40:02', user: '沈亦舟', role: 'student', action: 'GET /api/v1/service-tickets/queue', result: 'deny', perm: 'service:ticket:read_scope', code: 'FORBIDDEN_PERMISSION', note: '缺少所需权限点', ip: '116.24.88.10', inst: '星辰教育' },
    { ts: '2026-12-07 11:31:55', user: '周牧', role: 'management', action: 'PUT /api/v1/roles/service/permissions', result: 'allow', perm: 'system:role:update_permissions', code: '—', note: '覆盖 3 个权限点，缓存已失效', ip: '10.20.1.9', inst: '星辰教育' },
    { ts: '2026-12-07 11:20:10', user: '周牧', role: 'management', action: 'POST /api/v1/users/31001/roles', result: 'deny', perm: 'system:user:assign_role', code: 'SELF_GRANT_FORBIDDEN', note: '尝试为自己授予 platform_admin', ip: '10.20.1.9', inst: '星辰教育' },
    { ts: '2026-12-07 10:58:33', user: '系统管理员', role: 'platform_admin', action: 'POST /api/v1/users', result: 'allow', perm: 'system:user:create', code: '—', note: '创建账号 31031，仅授予 student', ip: '10.8.0.2', inst: '全平台' },
    { ts: '2026-12-07 10:47:21', user: '林嘉', role: 'service', action: 'POST /api/v1/service-tickets/TK20261203006/close', result: 'allow', perm: 'service:ticket:close', code: '—', note: '结案，写入跟进记录 2 条', ip: '10.20.3.47', inst: '星辰教育' },
    { ts: '2026-12-07 10:22:09', user: '周牧', role: 'management', action: 'DELETE /api/v1/users/1/roles/1', result: 'deny', perm: 'system:user:assign_role', code: 'LAST_ADMIN_PROTECTED', note: '最后一个超管不可移除', ip: '10.20.1.9', inst: '星辰教育' },
    { ts: '2026-12-07 09:58:40', user: '未登录', role: 'anonymous', action: 'GET /api/v1/series', result: 'allow', perm: 'course:series:read', code: '—', note: '匿名端点直接放行，不查角色', ip: '116.24.88.10', inst: '—' },
    { ts: '2026-12-07 09:44:12', user: '未分配（新账号）', role: '—', action: 'GET /api/v1/me', result: 'deny', perm: 'user:profile:read_self', code: 'NO_ROLE_ASSIGNED', note: '无任何生效角色', ip: '116.24.88.31', inst: '星辰教育' },
  ];

  /* ---------- 概览指标（按身份取不同口径） ---------- */
  const METRICS = {
    student: [
      { k: '在读班次', v: '2', d: '共 69 个课次' },
      { k: '本周待完成', v: '3', d: '作业 2 · 直播 1', cls: 'up' },
      { k: '累计学习时长', v: '86.5', unit: '小时', d: '较上月 +12.4' },
      { k: '有效订单', v: '1', d: '1 笔待支付' },
    ],
    service: [
      { k: '待受理工单', v: '3', d: '其中超 SLA 1 件', cls: 'down' },
      { k: '待审批退款', v: '2', d: '合计 ￥21,600' },
      { k: '今日已结案', v: '1', d: '平均处理 3.2 小时' },
      { k: '本校区可见订单', v: '1,284', d: '范围：望京校区' },
    ],
    management: [
      { k: '机构内账号', v: '312', d: '启用 305 · 停用 7' },
      { k: '无角色账号', v: '1', d: '登录即 403', cls: 'down' },
      { k: '7 日拒绝次数', v: '14', d: '越权尝试 3 次', cls: 'down' },
      { k: '角色权限变更', v: '2', d: '最近 11:31' },
    ],
    admin: [
      { k: '机构数', v: '6', d: '在职账号 4,826' },
      { k: '权限点', v: '54', d: '4 个分组' },
      { k: '超管账号', v: '2', d: '触发最后超管保护', cls: 'up' },
      { k: '7 日拒绝次数', v: '37', d: '跨机构 11 次', cls: 'down' },
    ],
  };

  window.MOCK = {
    PERMISSIONS, ROLES, IDENTITIES, SERIES, COHORTS, ENROLLMENTS, SESSIONS,
    ORDERS, TICKETS, REFUNDS, USERS, AUDIT, METRICS,
    roleBy,
    version: { prd: 'PROJECT_PRD_V3', plans: 'docs/design/plans/ 基线 v1.0', built: '2026-12-07' },
  };
})();
