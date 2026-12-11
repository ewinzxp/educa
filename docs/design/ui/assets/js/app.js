/* ===========================================================
   教学运营台 · 应用外壳与页面逻辑
   核心：页面自己声明「需要哪个权限点」，界面按当前身份重新计算。
   缺权限时导航项加锁、点击进入 403，而不是假装隐藏——
   这套原型要演示的正是「授权」本身。
   =========================================================== */

(function () {
  const M = window.MOCK;
  const PERM = Object.fromEntries(M.PERMISSIONS.map((p) => [p.id, p]));
  const qs = new URLSearchParams(location.search);

  /* ---------- 身份 ---------- */
  const key = (qs.get('as') || 'student').toLowerCase();
  const me = M.IDENTITIES[key] || M.IDENTITIES.student;
  const myRole = M.roleBy(me.role) || { perms: [], scope: me.scope, name: me.roleName };
  const mine = new Set(myRole.perms);

  const isAnon = (pid) => PERM[pid] && PERM[pid].marker === 'anonymous';
  const hasPerm = (pid) => !pid || isAnon(pid) || mine.has(pid);

  /* ---------- 小工具 ---------- */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const money = (n) => '￥' + Number(n).toLocaleString('zh-CN');
  const as = (href) => href + (href.indexOf('?') >= 0 ? '&' : '?') + 'as=' + key;
  const pad = (n) => String(n).padStart(2, '0');

  const SCOPE_NAME = { self: '本人', campus: '本校区', institution: '本机构', all: '全部' };
  const scopeName = (s) => SCOPE_NAME[s] || s;
  const motionOff = () => (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || document.documentElement.classList.contains('no-motion');

  /* 指标数字滚动：只在允许动效时跑，截图模式直接显示终值 */
  function countUp(root) {
    if (motionOff()) return;
    $$('.count', root).forEach((el) => {
      const raw = el.dataset.to || el.textContent;
      const target = Number(String(raw).replace(/,/g, ''));
      if (!isFinite(target)) return;
      const decimals = (String(raw).split('.')[1] || '').length;
      const comma = String(raw).indexOf(',') >= 0;
      const t0 = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - t0) / 900);
        const v = target * (1 - Math.pow(1 - p, 3));
        el.textContent = comma
          ? v.toLocaleString('zh-CN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
          : v.toFixed(decimals);
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  /* 范围判定：本人档不适用于作业队列，机构档以上的全部可见 */
  const inScope = (campusId) => {
    if (me.scope === 'all' || me.scope === 'institution') return true;
    if (me.scope === 'campus') return campusId != null && campusId === me.campusId;
    return false;
  };

  const STATUS = {
    pending: ['a', '待处理'], in_progress: ['y', '处理中'], closed: ['plain', '已结案'],
    approved: ['g', '已通过'], refunded: ['plain', '已打款'], rejected: ['r', '已驳回'],
    paid: ['g', '已支付'], paid_pending: ['a', '待支付'], cancelled: ['plain', '已取消'],
    active: ['g', '启用'], disabled: ['r', '停用'],
    present: ['g', '已出勤'], absent: ['r', '缺勤'], late: ['a', '迟到'], none: ['plain', '未开始'],
    on_sale: ['g', '在售'], off_sale: ['plain', '已下架'],
    allow: ['g', '放行'], deny: ['r', '拒绝'],
  };
  const badge = (s, text) => {
    const st = STATUS[s] || ['plain', text || s];
    return `<span class="badge ${st[0]}">${esc(text || st[1])}</span>`;
  };

  /* ---------- 导航 ---------- */
  const NAV = [
    {
      title: '学员',
      items: [
        { page: 'index', label: '概览', href: 'index.html' },
        { page: 'courses', label: '课程目录', href: 'courses.html', need: 'P001' },
        { page: 'learning', label: '学习中心', href: 'learning.html', need: 'P025' },
        { page: 'orders', label: '我的订单', href: 'orders.html', need: 'P018' },
      ],
    },
    {
      title: '客服作业',
      items: [
        { page: 'tickets', label: '工单队列', href: 'tickets.html', need: 'P036' },
        { page: 'refunds', label: '退款审批', href: 'refunds.html', need: 'P040' },
      ],
    },
    {
      title: '授权治理',
      items: [
        { page: 'users', label: '用户', href: 'users.html', need: 'P047' },
        { page: 'roles', label: '角色与权限', href: 'roles.html', need: 'P050' },
        { page: 'permissions', label: '权限点目录', href: 'permissions.html', need: 'P052' },
        { page: 'audit', label: '鉴权审计', href: 'audit.html', need: 'P054' },
      ],
    },
  ];

  const PAGE = {
    index: { title: '概览', lede: '当前身份能看到什么，取决于它被授予了什么。' },
    courses: { title: '课程目录', need: 'P001', lede: '匿名可浏览。下架课程不出现在列表里，这是产品规则而非权限过滤。' },
    course: { title: '班次详情', need: 'P002', lede: '班次是交易的最小单位；报名关系 student_cohort_rel 是学习权限的唯一凭据。' },
    learning: { title: '学习中心', need: 'P025', lede: '只呈现有报名关系的班次。没有 student_cohort_rel 就没有学习入口。' },
    orders: { title: '我的订单', need: 'P018', lede: '支持按订单号直接定位（D-01），金额恒等：商品合计 − 优惠 = 应付。' },
    tickets: { title: '工单队列', need: 'P036', lede: '状态机 pending → in_progress → closed。受理、指派、结案分别需要独立权限点。' },
    refunds: { title: '退款审批', need: 'P040', lede: '审批与打款是两个权限点。范围外的申请不会出现在队列里，直接访问返回 404。' },
    users: { title: '用户', need: 'P047', lede: '新建账号默认只授 student；授予角色是独立动作，且不能给自己提权。' },
    roles: { title: '角色与权限', need: 'P050', lede: '角色是权限点的集合，数据范围是第二维。改动需 system:role:update_permissions。' },
    permissions: { title: '权限点目录', need: 'P052', lede: '54 个权限点分四组，标记位决定判定行为：self 强制归属过滤，scope 受数据范围约束。' },
    audit: { title: '鉴权审计', need: 'P054', lede: '拒绝与授权变更都留痕。这是回答「谁在何时为什么被拒」的唯一依据。' },
  };

  /* ---------- 外壳 ---------- */
  function railHTML() {
    const ticks = Array.from({ length: 54 }, (_, i) => {
      const pid = 'P' + String(i + 1).padStart(3, '0');
      const on = hasPerm(pid);
      const anon = isAnon(pid) && !mine.has(pid);
      const dom = i < 3 ? 0 : i < 35 ? 1 : i < 45 ? 2 : 3;
      const gs = [3, 35, 45].indexOf(i) >= 0 ? ' gs' : '';
      return `<i class="d${dom}${gs} ${on ? 'on' : ''} ${anon ? 'anon' : ''}" style="--n:${i}" title="${pid} ${esc((PERM[pid] || {}).code || '')}${on ? (anon ? '（公开）' : '（已授予）') : '（未授予）'}"></i>`;
    }).join('');

    const nav = NAV.map((g) => {
      const items = g.items.map((it) => {
        const ok = hasPerm(it.need);
        const active = it.page === document.body.dataset.page;
        const tip = ok ? esc(it.label) : '需要 ' + esc(PERM[it.need] ? PERM[it.need].code : '');
        return `<a class="navitem ${active ? 'active' : ''} ${ok ? '' : 'locked'}"
          href="${as(it.href)}" title="${tip}" aria-disabled="${ok ? 'false' : 'true'}">
          ${ok ? '' : '<span class="lock">⊘</span>'}${esc(it.label)}
        </a>`;
      }).join('');
      return `<div class="navgroup"><div class="navgroup-title">${esc(g.title)}</div>${items}</div>`;
    }).join('');

    return `
      <div class="brand">
        <span class="brand-name">教学运营台</span>
        <span class="brand-sub">edu-data · 授权演示</span>
      </div>

      <button class="idcard" id="idset" aria-haspopup="dialog">
        <div class="idcard-top">
          <span class="avatar">${esc(me.name.slice(-2))}</span>
          <span class="idcard-top-text">
            <span class="idcard-name">${esc(me.name)}</span>
            <span class="idcard-role">${esc(me.roleName)}</span>
          </span>
        </div>
        <div class="idcard-meta">
          <span>数据范围 <b>${esc(scopeName(me.scope))}</b></span>
          <span>机构上下文 <b>${esc(me.institution)}</b></span>
          <span>账号 ID <b class="num">${esc(me.userId)}</b></span>
        </div>
      </button>

      <div class="permbar">
        <div class="permbar-head"><span>生效权限点</span><b>${mine.size} / 54</b></div>
        <div class="permticks">${ticks}</div>
      </div>

      <nav class="nav">${nav}</nav>

      <div class="rail-foot">
        <span>需求基线 ${esc(M.version.prd)}</span>
        <span>计划基线 v1.0 · 静态原型，数据为模拟</span>
        <a href="${as('login.html')}">切换身份</a>
      </div>`;
  }

  function headHTML() {
    const meta = PAGE[document.body.dataset.page] || { title: '页面' };
    const need = document.body.dataset.require;
    return `
      <div>
        <div class="crumb"><a href="${as('index.html')}">工作台</a><span>/</span><span>${esc(meta.title)}</span></div>
        <h1>${esc(meta.title)}</h1>
        <p class="lede">${esc(meta.lede || '')}</p>
      </div>
      <div class="actions">
        ${need ? `<span class="badge plain" title="页面级权限守卫">${esc(PERM[need] ? PERM[need].code : need)}</span>` : '<span class="badge plain">无需权限点</span>'}
      </div>`;
  }

  function scopeBar(extra) {
    return `<div class="scopebar">
      <span class="k">数据范围</span><span class="v">${esc(scopeName(me.scope))}</span>
      <span class="k">机构上下文</span><span class="v">${esc(me.institution)}</span>
      <span class="k">角色</span><span class="v">${esc(myRole.name || me.roleName)} · ${esc(me.role)}</span>
      ${extra || ''}
      <span class="sp"></span>
      <span class="k">X-Institution-Id</span><span class="v num">${esc(me.institutionId == null ? '—' : me.institutionId)}</span>
    </div>`;
  }

  /* ---------- 提示与弹层 ---------- */
  function toast(msg, kind) {
    let box = $('.toasts');
    if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.innerHTML = msg;
    box.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 200ms'; setTimeout(() => el.remove(), 220); }, 3600);
  }

  function modal(html) {
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(ov);
    requestAnimationFrame(() => ov.classList.add('show'));
    const close = () => { ov.classList.remove('show'); setTimeout(() => ov.remove(), 200); };
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    document.addEventListener('keydown', function onKey(e) {
      if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onKey); }
    });
    return { ov, close, root: $('.modal', ov) };
  }

  /* ---------- 各页渲染 ---------- */
  const R = {};

  /* 概览 */
  R.index = function () {
    const ms = M.METRICS[key] || M.METRICS.student;
    const metrics = `<div class="metrics">${ms.map((m) => `
      <div class="metric">
        <div class="k">${esc(m.k)}</div>
        <div class="v"><span class="count" data-to="${esc(m.v)}">${esc(m.v)}</span>${m.unit ? `<small>${esc(m.unit)}</small>` : ''}</div>
        <div class="d ${m.cls || ''}">${esc(m.d)}</div>
      </div>`).join('')}</div>`;

    let body = '';

    if (key === 'student') {
      const enr = M.ENROLLMENTS.map((e) => `
        <tr>
          <td class="strong">${esc(e.seriesName)}</td>
          <td class="mute">${esc(e.cohortCode)}</td>
          <td>${badge('active', e.statusName)}</td>
          <td>
            <div class="progline"><div class="progress"><i style="width:${e.progress}%"></i></div><span class="pct">${e.progress}%</span></div>
            <div class="mute" style="margin-top:3px">${e.sessionsDone}/${e.sessionsTotal} 课次</div>
          </td>
          <td class="mute">${esc(e.nextSession.at)}<br>${esc(e.nextSession.title)}</td>
          <td class="right"><a class="btn sm" href="${as('learning.html')}">进入学习</a></td>
        </tr>`).join('');
      body += `
        <div class="panel">
          <div class="panel-head"><h2>在读班次</h2><span class="hint">学习入口只认报名关系（BR-02）</span></div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>课程系列</th><th>班次编码</th><th>报名状态</th><th>进度</th><th>下一课次</th><th></th></tr></thead>
            <tbody>${enr}</tbody>
          </table></div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>最近订单</h2><span class="hint">金额恒等：商品合计 − 优惠 = 应付</span></div>
          ${ordersTable(M.ORDERS.slice(0, 2), false)}
        </div>`;
    }

    if (key === 'service') {
      const pend = M.TICKETS.filter((t) => t.status === 'pending');
      const rf = M.REFUNDS.filter((x) => x.status === 'pending');
      body += `
        <div class="panel">
          <div class="panel-head"><h2>待受理工单</h2><span class="hint">按校区范围过滤，共 ${pend.length} 件</span></div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>工单号</th><th>标题</th><th>学员</th><th>校区</th><th>时限</th><th class="right">动作</th></tr></thead>
            <tbody>${pend.map((t) => `
              <tr>
                <td class="monoish">${esc(t.no)}</td>
                <td class="strong">${esc(t.title)}</td>
                <td>${esc(t.student)}</td>
                <td class="mute">${esc(t.campus)}</td>
                <td>${t.priority === 'high' ? '<span class="badge r">2 小时</span>' : `<span class="mute">${esc(t.slaLimit)}</span>`}</td>
                <td class="right"><a class="btn sm" href="${as('tickets.html')}">去受理</a></td>
              </tr>`).join('')}</tbody>
          </table></div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>待审批退款</h2><span class="hint">审批与打款分属 P041 / P043</span></div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>退款单</th><th>课程</th><th class="right">金额</th><th>理由</th><th class="right">动作</th></tr></thead>
            <tbody>${rf.map((x) => `
              <tr>
                <td class="monoish">${esc(x.no)}</td>
                <td class="strong">${esc(x.seriesName)}</td>
                <td class="right monoish">${money(x.amount)}</td>
                <td class="mute">${esc(x.reason)}</td>
                <td class="right"><a class="btn sm" href="${as('refunds.html')}">去审批</a></td>
              </tr>`).join('')}</tbody>
          </table></div>
        </div>`;
    }

    if (key === 'management' || key === 'admin') {
      const rows = M.ROLES.slice(0, 8).map((r) => `
        <tr>
          <td class="strong">${esc(r.name)}</td>
          <td class="mute">${esc(r.code)}</td>
          <td>${esc(scopeName(r.scope))}</td>
          <td class="num">${r.perms.length}</td>
          <td class="num">${r.grants.toLocaleString('zh-CN')}</td>
          <td>${r.builtin ? '<span class="badge plain">内置</span>' : '<span class="badge y">自定义</span>'}</td>
        </tr>`).join('');
      body += `
        <div class="panel">
          <div class="panel-head"><h2>授权事实</h2><span class="hint">角色是权限点的集合；内置矩阵不可被静默篡改</span></div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>角色</th><th>编码</th><th>默认范围</th><th class="right">权限点</th><th class="right">授权人数</th><th>类型</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>最近鉴权事件</h2><span class="hint"><a href="${as('audit.html')}" style="border-bottom:1px solid var(--rule-strong)">查看全部</a></span></div>
          ${auditTable(M.AUDIT.slice(0, 5))}
        </div>`;
    }

    return metrics + body;
  };

  /* 课程目录 */
  R.courses = function () {
    const visible = M.SERIES.filter((s) => s.status === 'on_sale');
    const hidden = M.SERIES.length - visible.length;
    const rows = visible.map((s) => `
      <tr>
        <td>
          <div class="strong">${esc(s.name)}</div>
          <div class="mute" style="margin-top:3px;max-width:52ch">${esc(s.summary)}</div>
        </td>
        <td class="mute">${esc(s.modeName)}<br>${s.weeks} 周</td>
        <td class="mute">${esc(s.audience)}</td>
        <td class="right monoish">${money(s.price)}</td>
        <td class="num">${s.rating} <span class="mute">(${s.reviewCount})</span></td>
        <td class="right"><a class="btn sm" href="${as('course.html')}">查看班次</a></td>
      </tr>`).join('');
    return `
      ${scopeBar('<span class="k">可见性</span><span class="v">公开（P001 匿名）</span>')}
      <div class="toolbar">
        <input type="search" id="kw" placeholder="搜课程名称或目标人群">
        <select id="mode"><option value="">全部授课方式</option><option value="线上直播">线上直播</option><option value="线下面授">线下面授</option></select>
        <span class="grow"></span>
        <span class="mute" id="cnt">${visible.length} 门在售</span>
      </div>
      <div class="table-wrap"><table class="tbl" id="list">
        <thead><tr><th>课程系列</th><th>授课方式</th><th>目标人群</th><th class="right">售价</th><th>评分</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="mute" style="margin-top:14px">另有 ${hidden} 门已下架课程（status = off_sale），对学员端不返回。用超管身份也不会让它出现——这不是权限，是产品规则。</p>`;
  };

  /* 班次详情 */
  R.course = function () {
    const s = M.SERIES[0];
    const cohorts = M.COHORTS.map((c) => `
      <tr>
        <td class="strong">${esc(c.name)}</td>
        <td class="monoish mute">${esc(c.code)}</td>
        <td class="mute">${esc(c.start)} → ${esc(c.end)}<br>${esc(c.weekday)}</td>
        <td>${c.taken >= c.capacity ? '<span class="badge r">已满班</span>' : `<span class="num">${c.taken}</span><span class="mute"> / ${c.capacity}</span>`}</td>
        <td class="right monoish">${money(c.price)}</td>
        <td class="right">${actionForSeat(c)}</td>
      </tr>`).join('');

    return `
      ${scopeBar('<span class="k">班次</span><span class="v">3 个在开</span>')}
      <div class="panel" style="margin-top:0;border-top:none;padding-top:0">
        <div class="panel-head"><h2>${esc(s.name)}</h2><span class="hint">${esc(s.code)} · ${esc(s.modeName)} · ${s.weeks} 周</span></div>
        <p style="max-width:62ch;color:var(--chalk-dim);margin:0 0 14px">${esc(s.summary)}</p>
        <dl class="kv" style="max-width:620px">
          <dt>目标人群</dt><dd>${esc(s.audience)}</dd>
          <dt>售价</dt><dd class="monoish">${money(s.price)}</dd>
          <dt>评分</dt><dd>${s.rating}（${s.reviewCount} 条评价）</dd>
          <dt>报名凭据</dt><dd>支付成功后写入 student_cohort_rel，学习类接口以它为准入条件</dd>
        </dl>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>开班班次</h2><span class="hint">班次是交易的最小单位</span></div>
        <div class="table-wrap"><table class="tbl">
          <thead><tr><th>班次</th><th>编码</th><th>周期</th><th>名额</th><th class="right">售价</th><th></th></tr></thead>
          <tbody>${cohorts}</tbody>
        </table></div>
      </div>`;
  };

  function actionForSeat(c) {
    if (key === 'student') {
      const enrolled = M.ENROLLMENTS.some((e) => e.cohortCode === c.code);
      if (enrolled) return '<span class="badge g">已报名</span>';
      if (c.taken >= c.capacity) return '<button class="btn sm" disabled title="班次已满">报名</button>';
      return `<button class="btn sm primary js-enroll" data-cohort="${esc(c.code)}">报名</button>`;
    }
    return '<button class="btn sm" disabled title="仅学员身份可报名">报名</button>';
  }

  /* 学习中心 */
  R.learning = function () {
    const enr = M.ENROLLMENTS.map((e) => `
      <tr>
        <td class="strong">${esc(e.seriesName)}</td>
        <td class="mute monoish">${esc(e.cohortCode)}</td>
        <td>${badge('active', e.statusName)}</td>
        <td>
          <div class="progline"><div class="progress"><i style="width:${e.progress}%"></i></div><span class="pct">${e.progress}%</span></div>
        </td>
        <td class="num mute">${e.sessionsDone}/${e.sessionsTotal}</td>
        <td class="mute">${esc(e.nextSession.at)}</td>
      </tr>`).join('');

    const sess = M.SESSIONS.map((x) => `
      <tr>
        <td class="num mute">${pad(x.no)}</td>
        <td class="strong">${esc(x.title)}</td>
        <td class="mute">${esc(x.date)} ${esc(x.time)}</td>
        <td class="mute">${esc(x.teacher)}</td>
        <td>${badge(x.attendance, x.attendanceName)}</td>
        <td class="right">${x.attendance === 'pending' ? '<span class="mute">12-08 开课</span>' : '<button class="btn sm quiet js-replay">回看</button>'}</td>
      </tr>`).join('');

    return `
      ${scopeBar('<span class="k">报名关系</span><span class="v">2 条生效</span>')}
      <div class="panel" style="margin-top:0;border-top:none;padding-top:0">
        <div class="panel-head"><h2>我的班次</h2><span class="hint">BR-02：非 cancelled / refunded 才可学习</span></div>
        <div class="table-wrap"><table class="tbl">
          <thead><tr><th>课程系列</th><th>班次</th><th>状态</th><th>进度</th><th class="right">课次</th><th>下一课次</th></tr></thead>
          <tbody>${enr}</tbody>
        </table></div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>课次与考勤</h2><span class="hint">Python 全栈 2026 春季班</span></div>
        <div class="table-wrap"><table class="tbl">
          <thead><tr><th>#</th><th>课次</th><th>时间</th><th>教师</th><th>考勤</th><th></th></tr></thead>
          <tbody>${sess}</tbody>
        </table></div>
      </div>`;
  };

  /* 订单 */
  function ordersTable(list, withActions) {
    const rows = list.map((o) => `
      <tr>
        <td class="monoish">${esc(o.no)}</td>
        <td class="strong">${esc(o.seriesName)}</td>
        <td>${badge(o.status, o.statusName)}</td>
        <td class="right monoish">${money(o.total)}</td>
        <td class="right monoish mute">−${money(o.discount)}</td>
        <td class="right monoish">${money(o.payable)}</td>
        <td class="mute">${esc(o.createdAt)}</td>
        ${withActions ? `<td class="right">${o.status === 'pending' ? `<button class="btn sm js-pay" data-no="${esc(o.no)}">去支付</button> <button class="btn sm quiet js-cancel" data-no="${esc(o.no)}">取消</button>` : `<button class="btn sm quiet js-detail" data-no="${esc(o.no)}">详情</button>`}</td>` : ''}
      </tr>`).join('');
    return `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>订单号</th><th>课程</th><th>状态</th><th class="right">商品合计</th><th class="right">优惠</th><th class="right">应付</th><th>下单时间</th>${withActions ? '<th></th>' : ''}</tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
  }

  R.orders = function () {
    const paid = M.ORDERS.reduce((s, o) => s + (o.status === 'refunded' ? 0 : o.payable), 0);
    return `
      ${scopeBar('<span class="k">归属</span><span class="v">user_id = 70001</span>')}
      <div class="toolbar">
        <input type="search" id="orderno" placeholder="按订单号查询，如 ORD202602201030001201">
        <button class="btn" id="go">查询</button>
        <span class="grow"></span>
        <span class="mute">有效支付合计 <span class="monoish" style="color:var(--chalk)">${money(paid)}</span></span>
      </div>
      <div id="result"></div>
      <div class="panel" style="margin-top:22px">
        <div class="panel-head"><h2>全部订单</h2><span class="hint">金额恒等校验通过：${M.ORDERS.length}/${M.ORDERS.length}</span></div>
        ${ordersTable(M.ORDERS, true)}
      </div>`;
  };

  /* 工单队列 */
  R.tickets = function () {
    const rows = M.TICKETS.map((t) => {
      const ok = inScope(t.campusId);
      return `<tr class="${ok ? '' : 'outscope'}">
        <td class="monoish">${esc(t.no)}</td>
        <td class="strong">${esc(t.title)}${ok ? '' : ' <span class="badge plain">范围外</span>'}</td>
        <td>${esc(t.student)}</td>
        <td class="mute">${esc(t.campus)}</td>
        <td class="hide-sm">${t.priority === 'high' ? '<span class="badge r">高</span>' : t.priority === 'low' ? '<span class="badge plain">低</span>' : '<span class="badge a">中</span>'}</td>
        <td>${badge(t.status, t.statusName)}</td>
        <td class="mute hide-sm">${esc(t.assignee)}</td>
        <td class="right">${ticketActions(t, ok)}</td>
      </tr>`;
    }).join('');
    const n = M.TICKETS.filter((t) => inScope(t.campusId)).length;

    return `
      ${scopeBar(`<span class="k">范围内</span><span class="v">${n} 件</span>`)}
      <div class="toolbar">
        <input type="search" id="kw" placeholder="搜工单号、标题或学员">
        <select id="status"><option value="">全部状态</option><option value="pending">待受理</option><option value="in_progress">处理中</option><option value="closed">已结案</option></select>
        <span class="grow"></span>
        <button class="btn sm" id="scope-demo">演示跨范围访问</button>
      </div>
      <p class="scroll-hint">表格可左右滑动查看</p>
      <div class="table-wrap"><table class="tbl" id="list">
        <thead><tr><th>工单号</th><th>标题</th><th>学员</th><th>校区</th><th class="hide-sm">优先级</th><th>状态</th><th class="hide-sm">处理人</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="mute" style="margin-top:14px">「范围外」的行在真实实现里根本不会返回——这里保留它，是为了让越权的边界可见。点击「演示跨范围访问」可以看到系统实际给出的答案。</p>`;
  };

  function ticketActions(t, inScope) {
    if (!inScope) return '<button class="btn sm" disabled title="超出数据范围，访问返回 404">不可操作</button>';
    const canClose = hasPerm('P038');
    const canAssign = hasPerm('P037');
    const btns = [];
    if (t.status === 'pending') btns.push(`<button class="btn sm js-accept" data-no="${esc(t.no)}">受理</button>`);
    if (t.status === 'in_progress' && canClose) btns.push(`<button class="btn sm primary js-close" data-no="${esc(t.no)}">结案</button>`);
    if (t.status === 'in_progress' && canAssign) btns.push(`<button class="btn sm quiet js-assign" data-no="${esc(t.no)}">转派</button>`);
    if (!btns.length) btns.push('<span class="mute">—</span>');
    return btns.join(' ');
  }

  /* 退款审批 */
  R.refunds = function () {
    const rows = M.REFUNDS.map((x) => {
      const ok = inScope(x.campusId);
      return `<tr>
        <td class="monoish">${esc(x.no)}</td>
        <td class="strong">${esc(x.seriesName)}${ok ? '' : ' <span class="badge plain">范围外</span>'}</td>
        <td>${esc(x.student)}</td>
        <td class="mute hide-sm">${esc(x.campus)}</td>
        <td class="right monoish">${money(x.amount)}</td>
        <td class="mute hide-sm">${esc(x.reason)}</td>
        <td>${badge(x.status === 'pending' ? 'pending' : x.status === 'approved' ? 'approved' : x.status === 'refunded' ? 'refunded' : 'rejected', x.statusName)}</td>
        <td class="right">${refundActions(x, ok)}</td>
      </tr>`;
    }).join('');
    const n = M.REFUNDS.filter((x) => inScope(x.campusId)).length;

    return `
      ${scopeBar(`<span class="k">可见</span><span class="v">${n} / ${M.REFUNDS.length} 条</span>`)}
      <div class="toolbar">
        <select id="status"><option value="">全部状态</option><option value="pending">待审批</option><option value="approved">已通过</option><option value="refunded">已打款</option><option value="rejected">已驳回</option></select>
        <span class="grow"></span>
        <span class="mute">待审批合计 <span class="monoish" style="color:var(--chalk)">${money(M.REFUNDS.filter((x) => x.status === 'pending').reduce((s, x) => s + x.amount, 0))}</span></span>
      </div>
      <p class="scroll-hint">表格可左右滑动查看</p>
      <div class="table-wrap"><table class="tbl" id="list">
        <thead><tr><th>退款单</th><th>课程</th><th>申请人</th><th class="hide-sm">校区</th><th class="right">金额</th><th class="hide-sm">理由</th><th>状态</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="mute" style="margin-top:14px">审批（P041）、驳回（P042）、打款（P043）是三个权限点。客服只有前两个——打款按钮对客服是禁用的，这不是疏漏。</p>`;
  };

  function refundActions(x, inScope) {
    if (!inScope) return '<button class="btn sm" disabled title="DATA_SCOPE_DENIED：不在本校区范围">不可操作</button>';
    if (x.status === 'pending') {
      const ok = hasPerm('P041'), no = hasPerm('P042');
      return `<button class="btn sm primary js-approve" data-no="${esc(x.no)}" ${ok ? '' : 'disabled title="需要 trade:refund:approve"'}>通过</button>
              <button class="btn sm danger js-reject" data-no="${esc(x.no)}" ${no ? '' : 'disabled'}>驳回</button>`;
    }
    if (x.status === 'approved') {
      const ok = hasPerm('P043');
      return `<button class="btn sm js-payout" data-no="${esc(x.no)}" ${ok ? '' : 'disabled title="需要 trade:refund:payout"'}>打款</button>`;
    }
    return '<span class="mute">—</span>';
  }

  /* 用户 */
  R.users = function () {
    const rows = M.USERS.map((u) => `
      <tr>
        <td class="monoish mute">${u.userId}</td>
        <td class="strong">${esc(u.name)}${u.grants === 0 ? ' <span class="badge r">无角色</span>' : ''}</td>
        <td class="mute num">${esc(u.phone)}</td>
        <td>${u.role ? esc(u.roleName) : '<span class="mute">—</span>'}</td>
        <td class="mute">${esc(u.campus)}</td>
        <td>${badge(u.status === 'active' ? 'active' : 'disabled', u.status === 'active' ? '启用' : '停用')}</td>
        <td class="mute hide-sm">${esc(u.lastLogin)}</td>
        <td class="right">
          <button class="btn sm quiet js-grant" data-uid="${u.userId}" data-name="${esc(u.name)}">授予角色</button>
          <button class="btn sm quiet js-toggle" data-uid="${u.userId}" data-status="${u.status}">${u.status === 'active' ? '停用' : '启用'}</button>
        </td>
      </tr>`).join('');

    return `
      ${scopeBar('<span class="k">可管理</span><span class="v">本机构 312 个账号</span>')}
      <div class="toolbar">
        <input type="search" id="kw" placeholder="搜姓名或手机号">
        <select id="role"><option value="">全部角色</option>${M.ROLES.map((r) => `<option value="${esc(r.code)}">${esc(r.name)}</option>`).join('')}</select>
        <span class="grow"></span>
        <button class="btn primary" id="newuser" ${hasPerm('P046') ? '' : 'disabled title="需要 system:user:create"'}>新建用户</button>
      </div>
      <div class="table-wrap"><table class="tbl" id="list">
        <thead><tr><th>ID</th><th>姓名</th><th>手机</th><th>角色</th><th>校区</th><th>状态</th><th class="hide-sm">最近登录</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="mute" style="margin-top:14px">新建账号只授 student（NFR-07 最小权限）；授予角色是独立动作，且不能给自己提权（SELF_GRANT_FORBIDDEN）。</p>`;
  };

  /* 角色与权限矩阵 */
  R.roles = function () {
    const canEdit = hasPerm('P051');
    const groups = [
      { g: 'P0', name: '公共', n: 3 },
      { g: 'P1', name: '自助', n: 32 },
      { g: 'P2', name: '作业', n: 10 },
      { g: 'P3', name: '管理', n: 9 },
    ];
    const ghead = groups.map((x) => `<th class="grp" colspan="${x.n}">${x.name} ${x.n}</th>`).join('');
    const SEP = { P004: 1, P036: 1, P046: 1 };
    const chead = M.PERMISSIONS.map((p) => `<th class="code${SEP[p.id] ? ' sep' : ''}" title="${esc(p.id + ' ' + p.code)}"><span>${esc(p.id)}</span></th>`).join('');

    const body = M.ROLES.map((r) => {
      const cells = M.PERMISSIONS.map((p) => {
        const on = r.perms.indexOf(p.id) >= 0;
        const anon = p.marker === 'anonymous';
        const locked = !canEdit || r.code === 'platform_admin';
        const cls = ['mx-cell', 'd' + ({ P0: 0, P1: 1, P2: 2, P3: 3 }[p.group] || 1)];
        if (on) cls.push('on');
        if (anon && !on) cls.push('anon');
        if (locked) cls.push('locked');
        return `<td class="${SEP[p.id] ? 'sep' : ''}"><button class="${cls.join(' ')}" data-role="${esc(r.code)}" data-perm="${p.id}"
          aria-label="${esc(r.name + ' ' + p.label)}" aria-pressed="${on}"
          title="${esc(r.name + ' · ' + p.id + ' ' + p.code)}${locked ? '（只读）' : ''}">${on ? '✓' : anon ? '·' : ''}</button></td>`;
      }).join('');
      return `<tr data-role="${esc(r.code)}">
        <th><span class="rname">${esc(r.name)}</span><span class="rmeta">${r.perms.length}</span></th>
        ${cells}
      </tr>`;
    }).join('');

    const list = M.ROLES.map((r) => `
      <tr>
        <td class="strong">${esc(r.name)}</td>
        <td class="mute monoish">${esc(r.code)}</td>
        <td>${esc(scopeName(r.scope))}</td>
        <td class="mute">${esc(scopeName(r.maxScope))}</td>
        <td class="num">${r.perms.length}</td>
        <td class="num">${r.grants.toLocaleString('zh-CN')}</td>
        <td>${r.builtin ? '<span class="badge plain">内置</span>' : '<span class="badge y">自定义</span>'}</td>
      </tr>`).join('');

    return `
      ${scopeBar(`<span class="k">编辑权限</span><span class="v">${canEdit ? '可编辑（P051）' : '只读（缺 P051）'}</span>`)}
      <div class="panel" style="margin-top:0;border-top:none;padding-top:0">
        <div class="panel-head"><h2>角色清单</h2><span class="hint">8 个预置 + 1 个自定义</span></div>
        <div class="table-wrap"><table class="tbl">
          <thead><tr><th>角色</th><th>编码</th><th>默认范围</th><th>最宽范围</th><th class="right">权限点</th><th class="right">授权人数</th><th>类型</th></tr></thead>
          <tbody>${list}</tbody>
        </table></div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>权限矩阵</h2><span class="hint">9 角色 × 54 权限点 · 点击格子修改</span></div>
        <div class="mx-scroll">
          <table class="mx">
            <thead>
              <tr><th></th>${ghead}</tr>
              <tr><th></th>${chead}</tr>
            </thead>
            <tbody>${body}</tbody>
          </table>
        </div>
        <div class="mx-legend">
          <span><i style="background:var(--yellow)"></i>已授予</span>
          <span><i style="background:rgba(232,235,227,.1)"></i>公开（anonymous，不计入角色）</span>
          <span><i style="border:1px solid var(--rule)"></i>未授予</span>
          <span>列头为权限点编号，对照「权限点目录」查看编码与含义</span>
          ${canEdit ? '' : '<span style="color:var(--seal)">当前身份缺少 system:role:update_permissions，矩阵只读</span>'}
        </div>
        <div class="commitbar" id="commit">
          <span class="t"><b id="dirty">0</b> 项变更未保存</span>
          <span class="grow" style="flex:1"></span>
          <button class="btn quiet" id="reset">撤销</button>
          <button class="btn primary" id="save">保存并失效缓存</button>
        </div>
      </div>`;
  };

  /* 权限点目录 */
  R.permissions = function () {
    const CN = { anonymous: '匿名', self: '自助', scope: '范围', admin: '管理', '—': '—' };
    const rows = M.PERMISSIONS.map((p) => `
      <tr data-group="${p.group}">
        <td class="monoish mute">${esc(p.id)}</td>
        <td class="monoish strong">${esc(p.code)}</td>
        <td>${esc(p.label)}</td>
        <td>${p.marker === '—' ? '<span class="mute">—</span>' : `<span class="badge ${p.marker === 'anonymous' ? 'plain' : p.marker === 'admin' ? 'y' : p.marker === 'scope' ? 'a' : 'g'}">${CN[p.marker]}</span>`}</td>
        <td class="mute">${esc(p.endpoints)}</td>
      </tr>`).join('');
    return `
      ${scopeBar('<span class="k">合计</span><span class="v">54 点 · 67 个业务端点</span>')}
      <div class="toolbar" id="chips">
        <button class="btn sm primary" data-g="">全部 54</button>
        <button class="btn sm" data-g="P0">公共 3</button>
        <button class="btn sm" data-g="P1">自助 32</button>
        <button class="btn sm" data-g="P2">作业 10</button>
        <button class="btn sm" data-g="P3">管理 9</button>
      </div>
      <div class="table-wrap"><table class="tbl" id="list">
        <thead><tr><th>编号</th><th>编码</th><th>含义</th><th>标记位</th><th>绑定端点 / 用途</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="mute" style="margin-top:14px">标记位决定判定行为：anonymous 免身份放行；self 强制追加 <span class="monoish">user_id = 当前用户</span>；scope 受数据范围四档约束；admin 写操作必须留审计。P2 的 10 个点本期无端点，属于有意的不对称。</p>`;
  };

  /* 审计 */
  function auditTable(list) {
    const rows = list.map((a) => `
      <tr>
        <td class="monoish mute">${esc(a.ts)}</td>
        <td class="strong">${esc(a.user)}</td>
        <td class="mute">${esc(a.role)}</td>
        <td class="monoish" style="font-size:12px">${esc(a.action)}</td>
        <td>${badge(a.result === 'deny' ? 'deny' : 'allow', a.result === 'deny' ? '拒绝' : '放行')}</td>
        <td>${a.code === '—' ? '<span class="mute">—</span>' : `<span class="badge r">${esc(a.code)}</span>`}</td>
        <td class="mute" style="max-width:30ch">${esc(a.note)}</td>
        <td class="mute num">${esc(a.ip)}</td>
      </tr>`).join('');
    return `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>时间</th><th>用户</th><th>角色</th><th>请求</th><th>结果</th><th>错误码</th><th>说明</th><th>来源 IP</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
  }

  R.audit = function () {
    const deny = M.AUDIT.filter((a) => a.result === 'deny').length;
    return `
      ${scopeBar('<span class="k">保留</span><span class="v">180 天 · 不可删除</span>')}
      <div class="toolbar" id="chips">
        <button class="btn sm primary" data-f="">全部 ${M.AUDIT.length}</button>
        <button class="btn sm" data-f="deny">拒绝 ${deny}</button>
        <button class="btn sm" data-f="allow">放行 ${M.AUDIT.length - deny}</button>
        <span class="grow"></span>
        <span class="mute">7 日拒绝 <b style="color:#d97563">14</b> 次</span>
      </div>
      <div id="list">${auditTable(M.AUDIT)}</div>
      <p class="mute" style="margin-top:14px">每条记录都能回答三个问题：谁、在哪个机构上下文、缺哪个权限点或越过哪档范围。没有这一列，「拒绝」就无法被解释。</p>`;
  };

  /* ---------- 事件绑定 ---------- */
  function bind(page) {
    if (page === 'index') {
      $$('.js-enroll').forEach(() => {});
    }

    if (page === 'courses') {
      const filter = () => {
        const kw = ($('#kw').value || '').trim();
        const mode = $('#mode').value;
        let n = 0;
        $$('#list tbody tr').forEach((tr) => {
          const t = tr.innerText;
          const ok = (!kw || t.indexOf(kw) >= 0) && (!mode || t.indexOf(mode) >= 0);
          tr.style.display = ok ? '' : 'none';
          if (ok) n++;
        });
        $('#cnt').textContent = n + ' 门在售';
      };
      $('#kw').addEventListener('input', filter);
      $('#mode').addEventListener('change', filter);
    }

    if (page === 'course') {
      $$('.js-enroll').forEach((b) => b.addEventListener('click', () => {
        b.disabled = true;
        b.textContent = '已报名';
        b.classList.remove('primary');
        toast('<b>报名成功</b><br><code>student_cohort_rel</code> 已写入，学习中心立即出现该班次');
      }));
    }

    if (page === 'learning') {
      $$('.js-replay').forEach((b) => b.addEventListener('click', () => toast('回看需要 <code>learning:video:read_self</code>，已通过')));
    }

    if (page === 'orders') {
      const find = () => {
        const v = ($('#orderno').value || '').trim().toUpperCase();
        if (!v) { $('#result').innerHTML = ''; return; }
        const hit = M.ORDERS.filter((o) => o.no.indexOf(v) >= 0);
        if (!hit.length) {
          $('#result').innerHTML = '<div class="empty"><b>没有匹配的订单</b>按订单号查询走独立路径 /orders/by-no/{order_no}，查不到即 404，不是空列表</div>';
          return;
        }
        if (hit.length > 1) {
          $('#result').innerHTML = '<div class="empty"><b>订单号跨机构不唯一</b>需带 X-Institution-Id 消歧，否则返回 400 ORDER_NO_AMBIGUOUS</div>';
          return;
        }
        const o = hit[0];
        $('#result').innerHTML = `<div class="panel" style="margin-top:0"><div class="panel-head"><h2>${esc(o.no)}</h2><span class="hint">GET /orders/by-no/{order_no}</span></div>
          <dl class="kv" style="max-width:640px">
            <dt>课程</dt><dd>${esc(o.seriesName)}</dd>
            <dt>状态</dt><dd>${esc(o.statusName)}</dd>
            <dt>金额</dt><dd class="monoish">${money(o.total)} − ${money(o.discount)} = ${money(o.payable)}</dd>
            <dt>支付时间</dt><dd>${esc(o.paidAt || '—')}</dd>
          </dl></div>`;
      };
      $('#go').addEventListener('click', find);
      $('#orderno').addEventListener('keydown', (e) => { if (e.key === 'Enter') find(); });
      $$('.js-cancel').forEach((b) => b.addEventListener('click', () => {
        b.closest('tr').querySelector('td:nth-child(3)').innerHTML = badge('cancelled', '已取消');
        b.closest('tr').querySelector('td:last-child').innerHTML = '<span class="mute">—</span>';
        toast('订单已取消，状态写入 <code>cancelled</code>');
      }));
      $$('.js-pay').forEach((b) => b.addEventListener('click', () => toast('已创建支付单，状态 <code>pending</code><br>真实实现为 POST /orders/{id}/payments')));
      $$('.js-detail').forEach((b) => b.addEventListener('click', () => toast('订单详情含 orderItems 摘要，可单次请求穿透到班次')));
    }

    if (page === 'tickets') {
      const demo = $('#scope-demo');
      if (demo) demo.addEventListener('click', () => {
        toast('<b>404 · DATA_SCOPE_DENIED</b><br><code>GET /api/v1/service-tickets/TK20261204005</code><br>资源存在，但归属海淀校区，超出本校区范围。对外表现为 404，不泄露存在性。', 'err');
      });
      $$('.js-accept').forEach((b) => b.addEventListener('click', () => {
        const tr = b.closest('tr');
        tr.querySelector('td:nth-child(6)').innerHTML = badge('in_progress', '处理中');
        b.parentElement.innerHTML = '<button class="btn sm primary js-close">结案</button> <button class="btn sm quiet js-assign">转派</button>';
        bind(page);
        toast(`工单 <code>${b.dataset.no}</code> 已受理，处理人置为林嘉`);
      }));
      $$('.js-close').forEach((b) => b.addEventListener('click', () => {
        const m = modal(`<h3>结案确认</h3>
          <p class="sub">结案需要 service:ticket:close，写入 closed 状态与跟进记录。</p>
          <dl class="kv"><dt>工单</dt><dd class="monoish">${esc(b.dataset.no)}</dd><dt>处理人</dt><dd>林嘉</dd></dl>
          <div class="rows" style="margin-top:16px"><div class="field"><label>跟进记录</label><textarea rows="3" placeholder="说明处理结果">已与学员电话沟通，视频权限已恢复，学员确认可正常播放。</textarea></div></div>
          <div class="foot"><button class="btn quiet" data-close>取消</button><button class="btn primary" data-ok>确认结案</button></div>`);
        m.ov.addEventListener('click', (e) => {
          if (e.target.hasAttribute('data-close')) m.close();
          if (e.target.hasAttribute('data-ok')) {
            const tr = b.closest('tr');
            tr.querySelector('td:nth-child(6)').innerHTML = badge('closed', '已结案');
            b.parentElement.innerHTML = '<span class="mute">—</span>';
            m.close();
            toast('已结案，满意度评价入口对该工单开放');
          }
        });
      }));
      $$('.js-assign').forEach((b) => b.addEventListener('click', () => {
        const m = modal(`<h3>转派工单</h3><p class="sub">指派需要 service:ticket:assign，且目标处理人须在同一校区。</p>
          <dl class="kv"><dt>工单</dt><dd class="monoish">${esc(b.dataset.no)}</dd></dl>
          <div class="rows" style="margin-top:16px"><div class="field"><label>转派给</label><select><option>白露（海淀校区 · 超出范围）</option><option>林嘉（望京校区）</option></select></div></div>
          <div class="foot"><button class="btn quiet" data-close>取消</button><button class="btn primary" data-ok>确认转派</button></div>`);
        m.ov.addEventListener('click', (e) => {
          if (e.target.hasAttribute('data-close')) m.close();
          if (e.target.hasAttribute('data-ok')) { m.close(); toast('已转派给林嘉（望京校区）'); }
        });
      }));
      const run = () => {
        const kw = ($('#kw').value || '').trim();
        const st = $('#status').value;
        $$('#list tbody tr').forEach((tr) => {
          const ok = (!kw || tr.innerText.indexOf(kw) >= 0) && (!st || tr.querySelector('td:nth-child(6)').innerText.indexOf(STATUS[st][1]) >= 0);
          tr.style.display = ok ? '' : 'none';
        });
      };
      $('#kw').addEventListener('input', run);
      $('#status').addEventListener('change', run);
    }

    if (page === 'refunds') {
      $$('.js-approve').forEach((b) => b.addEventListener('click', () => {
        const x = M.REFUNDS.find((i) => i.no === b.dataset.no);
        const m = modal(`<h3>审批通过</h3><p class="sub">审批是资金动作的第一步，必须有 order_item 与 payment_record 支撑（BR-03）。</p>
          <dl class="kv">
            <dt>退款单</dt><dd class="monoish">${esc(x.no)}</dd>
            <dt>订单</dt><dd class="monoish">${esc(x.orderNo)}</dd>
            <dt>退款金额</dt><dd class="monoish">${money(x.amount)}</dd>
            <dt>校验</dt><dd><span class="badge g">金额 ≤ 实付</span> <span class="badge g">无处理中重复申请</span></dd>
            <dt>范围</dt><dd>${esc(x.campus)} · 在 ${esc(scopeName(me.scope))} 内</dd>
          </dl>
          <div class="foot" style="margin-top:18px"><button class="btn quiet" data-close>取消</button><button class="btn primary" data-ok>通过审批</button></div>`);
        m.ov.addEventListener('click', (e) => {
          if (e.target.hasAttribute('data-close')) m.close();
          if (e.target.hasAttribute('data-ok')) {
            b.closest('tr').querySelector('td:nth-child(7)').innerHTML = badge('approved', '已通过');
            b.parentElement.innerHTML = hasPerm('P043')
              ? `<button class="btn sm js-payout" data-no="${esc(x.no)}">打款</button>`
              : '<button class="btn sm" disabled title="需要 trade:refund:payout">打款</button>';
            m.close();
            bind('refunds');
            toast(`已通过，状态 <code>approved</code>；打款需 <code>trade:refund:payout</code>`);
          }
        });
      }));
      $$('.js-reject').forEach((b) => b.addEventListener('click', () => {
        b.closest('tr').querySelector('td:nth-child(7)').innerHTML = badge('rejected', '已驳回');
        b.parentElement.innerHTML = '<span class="mute">—</span>';
        toast('已驳回，状态 <code>rejected</code>，驳回原因必填（接口层校验）', 'warn');
      }));
      $$('.js-payout').forEach((b) => b.addEventListener('click', () => {
        const tr = b.closest('tr');
        tr.querySelector('td:nth-child(7)').innerHTML = badge('refunded', '已打款');
        b.parentElement.innerHTML = '<span class="mute">—</span>';
        toast('打款完成：退款单 <code>refunded</code>，订单 <code>refunded</code>，名额已回退');
      }));
      $('#status').addEventListener('change', (e) => {
        const st = e.target.value;
        $$('#list tbody tr').forEach((tr) => { tr.style.display = !st || tr.querySelector('td:nth-child(7)').innerText.indexOf(STATUS[st][1]) >= 0 ? '' : 'none'; });
      });
    }

    if (page === 'users') {
      const run = () => {
        const kw = ($('#kw').value || '').trim();
        const role = $('#role').value;
        $$('#list tbody tr').forEach((tr) => {
          const cells = tr.querySelectorAll('td');
          const ok = (!kw || tr.innerText.indexOf(kw) >= 0) && (!role || cells[3].innerText.indexOf((M.roleBy(role) || {}).name || '') >= 0);
          tr.style.display = ok ? '' : 'none';
        });
      };
      $('#kw').addEventListener('input', run);
      $('#role').addEventListener('change', run);

      const nb = $('#newuser');
      if (nb) nb.addEventListener('click', () => {
        const m = modal(`<h3>新建用户</h3><p class="sub">创建账号只授 student；任何额外授权都要单独走「授予角色」并留审计。</p>
          <div class="rows">
            <div class="field"><label>姓名</label><input type="text" placeholder="如：顾南"></div>
            <div class="field"><label>手机号</label><input type="text" placeholder="11 位手机号"></div>
            <div class="field"><label>所属机构</label><select><option>星辰教育</option><option>星河教育</option></select></div>
            <div class="field"><label>初始角色</label><input type="text" value="student（固定）" disabled></div>
          </div>
          <div class="foot"><button class="btn quiet" data-close>取消</button><button class="btn primary" data-ok>创建</button></div>`);
        m.ov.addEventListener('click', (e) => {
          if (e.target.hasAttribute('data-close')) m.close();
          if (e.target.hasAttribute('data-ok')) { m.close(); toast('账号已创建（默认 student），可用「授予角色」追加授权'); }
        });
      });

      $$('.js-grant').forEach((b) => b.addEventListener('click', () => {
        const uid = Number(b.dataset.uid);
        const self = uid === me.userId;
        const m = modal(`<h3>授予角色</h3><p class="sub">${self ? '给自己授予角色会被 SELF_GRANT_FORBIDDEN 拒绝。' : '授予范围不能超出你的可管理范围（ROLE_SCOPE_INVALID）。'}</p>
          <dl class="kv"><dt>目标账号</dt><dd>${esc(b.dataset.name)} · <span class="monoish">${uid}</span></dd></dl>
          <div class="rows" style="margin-top:16px">
            <div class="field"><label>角色</label><select>${M.ROLES.map((r) => `<option>${esc(r.name)}（${esc(r.code)}）</option>`).join('')}</select></div>
            <div class="field"><label>生效组织节点</label><select><option>望京校区（campus 2001）</option><option>星辰教育（institution 1001）</option></select></div>
            <div class="field"><label>数据范围上限</label><select><option>本校区</option><option>本机构</option></select></div>
          </div>
          <div class="foot"><button class="btn quiet" data-close>取消</button><button class="btn primary" data-ok>授予</button></div>`);
        m.ov.addEventListener('click', (e) => {
          if (e.target.hasAttribute('data-close')) m.close();
          if (e.target.hasAttribute('data-ok')) {
            m.close();
            if (self) toast('<b>403 · SELF_GRANT_FORBIDDEN</b><br>不能为自己授予角色。这条规则同时覆盖「修改自己所持角色的权限集」。', 'err');
            else toast('已授予，缓存立即失效（版本号 +1），审计已记录');
          }
        });
      }));

      $$('.js-toggle').forEach((b) => b.addEventListener('click', () => {
        const tr = b.closest('tr');
        const on = b.dataset.status === 'active';
        tr.querySelector('td:nth-child(6)').innerHTML = badge(on ? 'disabled' : 'active', on ? '停用' : '启用');
        b.dataset.status = on ? 'disabled' : 'active';
        b.textContent = on ? '启用' : '停用';
        toast(on ? '账号已停用，登录返回 404 USER_NOT_FOUND_OR_DISABLED' : '账号已启用');
      }));
    }

    if (page === 'roles') {
      const pending = new Map();
      const dirtyEl = $('#dirty');
      const bar = $('#commit');
      const sync = () => {
        dirtyEl.textContent = pending.size;
        bar.classList.toggle('show', pending.size > 0);
      };
      $$('.mx-cell').forEach((c) => c.addEventListener('click', () => {
        if (c.classList.contains('locked')) {
          const role = c.dataset.role;
          toast(role === 'platform_admin'
            ? '超管权限集恒为全量（种子保证）。改动它会导致「超管缺某点」进而自锁。'
            : '<b>403 · FORBIDDEN_PERMISSION</b><br>需要 <code>system:role:update_permissions</code>', 'err');
          return;
        }
        const k = c.dataset.role + ':' + c.dataset.perm;
        const on = c.classList.toggle('on');
        c.textContent = on ? '✓' : '';
        c.classList.add('dirty');
        setTimeout(() => c.classList.remove('dirty'), 260);
        if (on) pending.set(k, 1); else pending.set(k, 0);
        sync();
      }));
      $('#reset').addEventListener('click', () => { pending.clear(); location.reload(); });
      $('#save').addEventListener('click', () => {
        const n = pending.size;
        pending.clear();
        sync();
        toast(`已覆盖角色权限（<b>${n}</b> 项），事务内完成「差集删除 + 缺失插入」，随后 <code>invalidate_all()</code>`);
      });
    }

    if (page === 'permissions') {
      $$('#chips .btn').forEach((b) => b.addEventListener('click', () => {
        $$('#chips .btn').forEach((x) => { x.classList.remove('primary'); x.classList.add('quiet'); });
        b.classList.add('primary');
        const g = b.dataset.g;
        $$('#list tbody tr').forEach((tr) => { tr.style.display = !g || tr.dataset.group === g ? '' : 'none'; });
      }));
    }

    if (page === 'audit') {
      $$('#chips .btn').forEach((b) => b.addEventListener('click', () => {
        $$('#chips .btn').forEach((x) => { x.classList.remove('primary'); x.classList.add('quiet'); });
        b.classList.add('primary');
        const f = b.dataset.f;
        const list = f ? M.AUDIT.filter((a) => a.result === f) : M.AUDIT;
        $('#list').innerHTML = auditTable(list);
      }));
    }

    /* 身份切换（所有页面共用） */
    const idset = $('#idset');
    if (idset) idset.addEventListener('click', () => {
      const rows = Object.values(M.IDENTITIES).map((i) => `
        <a class="idrow" href="${'index.html?as=' + i.key}">
          <span><span class="nm">${esc(i.name)}</span><span class="rl">${esc(i.roleName)}</span></span>
          <span class="sc">${esc(scopeName(i.scope))} · ${M.roleBy(i.role).perms.length} 点</span>
          <span class="badge plain">切换</span>
        </a>`).join('');
      const m = modal(`<h3>切换身份</h3><p class="sub">界面按身份重新计算：导航加锁、按钮禁用、范围外的行不给操作。</p><div class="idlist">${rows}</div>
        <div class="foot" style="margin-top:16px"><button class="btn quiet" data-close>关闭</button></div>`);
      m.ov.addEventListener('click', (e) => { if (e.target.hasAttribute('data-close')) m.close(); });
    });
  }

  /* ---------- 启动 ---------- */
  function boot() {
    const page = document.body.dataset.page;
    const need = document.body.dataset.require;
    document.body.dataset.identity = key;

    /* 独立版式（登录、403）自己渲染，不走外壳 */
    if (!page || !$('#rail')) return;

    /* 页面级守卫：缺权限直接进 403，不渲染半成品 */
    if (need && !hasPerm(need)) {
      const reason = !me.role ? 'NO_ROLE_ASSIGNED' : 'FORBIDDEN_PERMISSION';
      location.replace(`403.html?as=${key}&need=${need}&from=${page}&code=${reason}`);
      return;
    }

    $('#rail').innerHTML = railHTML();
    $('#pagehead').innerHTML = headHTML();
    const body = (R[page] || (() => '<div class="empty">页面尚未实现</div>'))();
    const pageEl = $('#page');
    pageEl.innerHTML = body;
    pageEl.classList.add('reveal');
    const tones = ['var(--dom-1)', 'var(--dom-2)', 'var(--dom-3)'];
    $$('.panel', pageEl).forEach((p, i) => p.style.setProperty('--panel-tone', tones[i % 3]));
    countUp(pageEl);

    bind(page);
  }

  document.addEventListener('DOMContentLoaded', boot);

  /* 供 403 / login 页面使用的轻量导出 */
  window.APP = { key, me, hasPerm, money, esc, as, scopeName, PERM };
})();
