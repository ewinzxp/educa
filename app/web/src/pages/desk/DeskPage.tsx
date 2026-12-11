import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { Badge, Button, EmptyState } from '@/components/ui/primitives'
import { auditLog, useDesk } from '@/desk/store'
import { cn } from '@/lib/cn'
import { money, relative } from '@/lib/format'
import { AuditLog } from './AuditLog'
import { CaseDetail } from './CaseDetail'
import {
  HANDOFF_STATUS,
  REFUND_STATUS,
  REFUND_TYPE,
  TICKET_STATUS,
  TICKET_TYPE,
  studentName,
  type Tone,
} from './labels'

type CaseKind = 'handoff' | 'ticket' | 'refund'
type Tab = CaseKind | 'audit'

interface TabSpec {
  key: Tab
  label: string
}

const TABS: TabSpec[] = [
  { key: 'handoff', label: '待接入会话' },
  { key: 'ticket', label: '工单' },
  { key: 'refund', label: '退款审核' },
  // 需求 6.2：审计不是某个案件的附属信息，是独立的一个入口
  { key: 'audit', label: '审计日志' },
]

interface Row {
  id: string
  kind: CaseKind
  title: string
  meta: string
  status: { label: string; tone: Tone }
  at: string
  done: boolean
}

/**
 * 客服工作台。
 *
 * **不是聊天窗口**，虽然它和学员端在同一个前端里。需求 2.2 给客服的职责是
 * 「承接系统无法自动处理的问题，人工兜底、复杂售后、工单跟进」——这些事天然是
 * 异步台账：一件事进来，认领、看上下文、处理、留痕、结案。学员和智能体之间的
 * 对话是即时的、一对多的、可以随时重开；客服手上的是留痕的、可指派的、要结案的。
 * 把两者做成同一个聊天框，等于让客服去「陪聊」，而工单永远没人推进。
 *
 * 所以这里的三栏是：队列 → 案件 → 处理面板。学员那段对话以**只读上下文**的形式
 * 出现在处理面板里，客服看的是「这人卡在哪一步、缺什么信息」，而不是「接着往下聊」。
 */
export function DeskPage() {
  const { me, role, signOut } = useAuth()
  const desk = useDesk()
  const [tab, setTab] = useState<Tab>('handoff')
  const [showDone, setShowDone] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)

  /**
   * 三个队列对客服全部可见（需求 2.2：人工兜底、复杂售后、工单跟进）。
   * 初版按 P036 / P040 / P044 三个权限点裁剪，客服少一点就少一个队列，
   * 权限体系删除后不需要这层裁剪——角色是客服，三个队列就该都在手上。
   *
   * 学员进工作台仍挡在门外，但给一句能懂的话，不是空壳。
   */
  const visibleTabs: TabSpec[] = role === 'service' ? TABS : []
  const activeTab: Tab = visibleTabs.some((t) => t.key === tab) ? tab : (visibleTabs[0]?.key ?? 'handoff')

  const rows = useMemo<Row[]>(() => {
    // 审计视图不是「案件队列」，没有可选中处理的单子
    if (activeTab === 'audit') return []
    if (activeTab === 'handoff') {
      return desk.handoffs
        .map<Row>((h) => ({
          id: h.id,
          kind: 'handoff',
          title: `${h.studentName} · ${h.reason}`,
          meta: `意图：${h.intentLabel} · ${Object.keys(h.slots).length} 项已收集`,
          status: HANDOFF_STATUS[h.status],
          at: h.createdAt,
          done: h.status === 'closed',
        }))
        .sort((a, b) => b.at.localeCompare(a.at))
    }
    if (activeTab === 'ticket') {
      return desk.tickets
        .map<Row>((t) => ({
          id: t.ticketNo,
          kind: 'ticket',
          title: t.description.slice(0, 26),
          meta: `${TICKET_TYPE[t.type]} · ${studentName(t.studentId)}`,
          status: TICKET_STATUS[t.status],
          at: t.createdAt,
          done: t.status === 'resolved',
        }))
        .sort((a, b) => b.at.localeCompare(a.at))
    }
    return desk.refunds
      .map<Row>((r) => ({
        id: r.refundNo,
        kind: 'refund',
        title: `${money(r.amount)} · ${REFUND_TYPE[r.type]}`,
        meta: r.reason.slice(0, 24),
        status: REFUND_STATUS[r.status],
        at: r.createdAt,
        done: r.status === 'rejected' || r.status === 'paid',
      }))
      .sort((a, b) => b.at.localeCompare(a.at))
  }, [activeTab, desk])

  const shown = showDone ? rows : rows.filter((r) => !r.done)
  const currentId = shown.some((r) => r.id === selected) ? selected : (shown[0]?.id ?? null)

  const counts = useMemo(
    () => ({
      handoff: desk.handoffs.filter((h) => h.status === 'waiting').length,
      ticket: desk.tickets.filter((t) => t.status !== 'resolved').length,
      refund: desk.refunds.filter((r) => r.status === 'reviewing').length,
      // 审计条目不区分待办，这里给的是「一共留了多少条痕」
      audit: auditLog().length,
    }),
    [desk],
  )

  if (!visibleTabs.length) {
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-board px-6">
        <div className="max-w-[46ch] text-center">
          <div className="text-sm text-chalk">这个页面需要客服身份</div>
          <p className="mt-2 text-xs leading-relaxed text-chalk-faint">
            你当前的身份是「{me?.roleName ?? '未登录'}」。客服工作台只处理人提交的事
            （待接入会话、工单、退款审核），学员请回到对话页，运营请到运营控制台。
          </p>
          <Button className="mt-5" onClick={signOut}>
            切换身份
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="grid h-[100dvh] grid-cols-1 overflow-hidden bg-board lg:grid-cols-[200px_300px_1fr]">
      {/* 左：队列 */}
      <aside className="hidden min-h-0 flex-col border-r border-rule bg-board-deep/60 lg:flex">
        <div className="border-b border-rule px-4 py-4">
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center border border-yellow/50 text-[11px] text-yellow">
              星
            </span>
            <div className="leading-tight">
              <div className="text-sm text-chalk">客服工作台</div>
              <div className="text-2xs tracking-[0.14em] text-chalk-faint">SERVICE DESK</div>
            </div>
          </div>
        </div>

        <nav className="flex flex-col gap-0.5 px-2 py-3">
          {visibleTabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                'flex items-center justify-between rounded-sm px-2 py-2 text-left text-xs transition-colors',
                activeTab === t.key
                  ? 'bg-white/[0.06] text-chalk'
                  : 'text-chalk-dim hover:bg-white/[0.03]',
              )}
            >
              <span>{t.label}</span>
              <span
                className={cn(
                  'tabular text-2xs',
                  counts[t.key] > 0 ? 'text-yellow' : 'text-chalk-faint',
                )}
              >
                {counts[t.key]}
              </span>
            </button>
          ))}
        </nav>

        <div className="mx-2 mt-2 border-t border-rule-faint pt-3">
          <div className="px-2 text-2xs text-chalk-faint">
            我处理的是「智能对话交接下来的」和「学员主动找人的」，
            不在这里陪聊——每条动作都会留痕。
          </div>
        </div>

        <div className="mt-auto border-t border-rule px-3 py-3">
          <div className="text-xs text-chalk">{me?.nickname ?? '未登录'}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {me ? <Badge tone="info">{me.roleName}</Badge> : <Badge tone="plain">无身份</Badge>}
          </div>
          <div className="mt-2 flex items-center gap-3">
            {/* 账户页在治理侧栏之外，这里给一个直接入口，别让人记 URL */}
            <Link to="/account" className="text-2xs text-chalk-faint hover:text-yellow">
              我的账户
            </Link>
            <button
              type="button"
              onClick={signOut}
              className="text-2xs text-chalk-faint hover:text-yellow"
            >
              切换身份 →
            </button>
          </div>
        </div>
      </aside>

      {/* 中：案件列表 / 右：处理面板 —— 审计视图横跨这两栏 */}
      {activeTab === 'audit' ? (
        <section className="col-span-1 flex min-h-0 min-w-0 flex-col lg:col-span-2">
          <AuditLog
            onOpen={(kind, id) => {
              // 点一条日志跳回原案；先把「含已完结」打开，否则已结案的会被过滤掉
              setShowDone(true)
              setSelected(id)
              setTab(kind)
            }}
          />
        </section>
      ) : (
        <>
          <section className="flex min-h-0 min-w-0 flex-col border-r border-rule bg-board">
        <header className="flex items-center justify-between gap-2 border-b border-rule px-4 py-3">
          <div className="text-sm text-chalk">
            {visibleTabs.find((t) => t.key === activeTab)?.label}
            <span className="ml-2 text-2xs text-chalk-faint">共 {shown.length} 件</span>
          </div>
          <button
            type="button"
            onClick={() => setShowDone((v) => !v)}
            className="text-2xs text-chalk-faint hover:text-yellow"
          >
            {showDone ? '只看待办' : '含已完结'}
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto" data-testid="desk-list">
          {shown.length === 0 ? (
            <div className="px-4 py-10">
              <EmptyState
                title={showDone ? '还没有任何案件' : '队列已清空'}
                hint={showDone ? '学员提交后会自动出现在这里' : '切到「含已完结」可以看历史处理记录'}
              />
            </div>
          ) : (
            <ul className="divide-y divide-[rgba(232,235,227,0.07)]">
              {shown.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(r.id)}
                    className={cn(
                      'flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors',
                      r.id === currentId ? 'bg-white/[0.05]' : 'hover:bg-white/[0.025]',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      {/* min-w-0 给标题、shrink-0 给徽章：否则长描述会把「待受理」挤成竖排 */}
                      <span className="line-clamp-2 min-w-0 text-xs text-chalk">{r.title}</span>
                      <Badge tone={r.status.tone} className="shrink-0">
                        {r.status.label}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-2xs text-chalk-faint">
                      <span className="truncate">{r.meta}</span>
                      <span className="shrink-0">{relative(r.at)}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 右：处理面板 */}
      <section className="hidden min-h-0 flex-col overflow-y-auto bg-board lg:flex">
        {currentId ? (
          <CaseDetail kind={activeTab} id={currentId} />
        ) : (
          <div className="grid flex-1 place-items-center px-6">
            <p className="max-w-[34ch] text-center text-xs leading-relaxed text-chalk-faint">
              左侧选一件要处理的事。学员的对话记录会作为上下文出现在右边，
              但这里不是聊天框——你的每次处理都会写进处理记录。
            </p>
          </div>
        )}
      </section>
        </>
      )}
    </div>
  )
}
