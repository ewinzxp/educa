import { useState, type ReactNode } from 'react'
import { useAuth } from '@/auth/AuthContext'
import { Badge, Button, KeyValue, Textarea } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/Toast'
import { COHORTS, COURSES, ORDERS } from '@/chat/data'
import type { CaseNote } from '@/chat/types'
import {
  acceptHandoff,
  approveRefund,
  assignTicket,
  closeHandoff,
  closeTicket,
  followTicket,
  payoutRefund,
  rejectRefund,
  useDesk,
} from '@/desk/store'
import { cn } from '@/lib/cn'
import { dateTime, money, relative } from '@/lib/format'
import {
  ACTION_LABEL,
  HANDOFF_STATUS,
  REFUND_STATUS,
  REFUND_TYPE,
  SLOT_LABEL,
  TICKET_STATUS,
  TICKET_TYPE,
  slotValue,
  studentName,
} from './labels'

type Kind = 'handoff' | 'ticket' | 'refund'

/**
 * 处理面板。
 *
 * 动作按钮全部由**权限点**决定，不由角色名决定：客服持 P036–P042，能看到审批与驳回，
 * 但看不到「打款」（P043 在运营手上）。这样「为什么这个按钮我没有」永远有一个
 * 可查的理由——而不是前端按角色代码写死一串 if。
 */
export function CaseDetail({ kind, id }: { kind: Kind; id: string }) {
  const { me, has } = useAuth()
  const desk = useDesk()
  const toast = useToast()
  const [follow, setFollow] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [rejectReason, setRejectReason] = useState('')

  const agent = me?.nickname ?? '客服'

  if (kind === 'handoff') {
    const h = desk.handoffs.find((x) => x.id === id)
    if (!h) return null
    const done = h.status === 'closed'
    return (
      <Shell
        id={h.id}
        status={HANDOFF_STATUS[h.status]}
        at={h.createdAt}
        title="转人工会话"
        subtitle="智能对话处理不了的，交到这里"
      >
        <Section title="学员">
          <KeyValue
            items={[
              { k: '学员', v: studentName(h.studentId) },
              { k: '用户 ID', v: <span className="tabular">#{h.studentId}</span> },
              { k: '移交原因', v: h.reason },
              { k: '识别到的意图', v: h.intentLabel },
            ]}
          />
        </Section>

        <Section title="已收集的槽位" hint="这些不用再问一遍">
          {Object.keys(h.slots).length ? (
            <KeyValue
              columns={2}
              items={Object.entries(h.slots).map(([k, v]) => ({
                k: SLOT_LABEL[k] ?? k,
                v: slotValue(k, String(v)),
              }))}
            />
          ) : (
            <p className="text-xs text-chalk-faint">一条都没收集到——学员卡在第一步就不肯往下走了。</p>
          )}
        </Section>

        <Section title="对话记录" hint="只读。移交前的原话，不改写不删减">
          <ul className="flex flex-col gap-2 border border-rule bg-board-deep/40 p-3">
            {h.transcript.map((m, i) => (
              <li key={`${m.at}-${i}`} className="flex gap-2 text-xs leading-relaxed">
                <span
                  className={cn(
                    'w-9 shrink-0 text-2xs',
                    m.role === 'student' ? 'text-yellow' : 'text-chalk-faint',
                  )}
                >
                  {m.role === 'student' ? '学员' : '智能体'}
                </span>
                <span className={m.role === 'student' ? 'text-chalk' : 'text-chalk-dim'}>
                  {m.text}
                </span>
              </li>
            ))}
            <li className="text-2xs text-chalk-faint">—— 以上为移交时的上下文快照 ——</li>
          </ul>
        </Section>

        {!done ? (
          <Section title="处理">
            <div className="flex flex-wrap gap-2">
              {h.status === 'waiting' ? (
                <Button
                  disabled={!has('P044')}
                  onClick={() => {
                    acceptHandoff(h.id, agent)
                    toast.push('已接入，学员的对话上下文在下方', 'ok')
                  }}
                >
                  接入并处理
                </Button>
              ) : null}
              <Button
                variant="quiet"
                onClick={() => {
                  closeHandoff(h.id, agent)
                  toast.push('会话已结束，处理记录已留痕', 'ok')
                }}
              >
                标记已答复
              </Button>
              {!has('P044') ? (
                <span className="self-center text-2xs text-chalk-faint">需要 P044</span>
              ) : null}
            </div>
          </Section>
        ) : null}

        <Timeline notes={h.notes ?? []} />
      </Shell>
    )
  }

  if (kind === 'ticket') {
    const t = desk.tickets.find((x) => x.ticketNo === id)
    if (!t) return null
    const order = t.orderNo ? ORDERS.find((o) => o.orderNo === t.orderNo) : undefined
    const cohort = order ? COHORTS.find((c) => c.cohortId === order.cohortId) : undefined
    const series = order ? COURSES.find((c) => c.seriesId === order.seriesId) : undefined
    const resolved = t.status === 'resolved'

    return (
      <Shell
        id={t.ticketNo}
        status={TICKET_STATUS[t.status]}
        at={t.createdAt}
        title={TICKET_TYPE[t.type]}
        subtitle={t.eta}
      >
        <Section title="学员">
          <KeyValue
            items={[
              { k: '学员', v: studentName(t.studentId) },
              { k: '用户 ID', v: <span className="tabular">#{t.studentId}</span> },
              { k: '关联订单', v: t.orderNo ?? '未关联' },
              { k: '受理人', v: t.assignee ?? '未认领' },
            ]}
          />
        </Section>

        {order ? (
          <Section title="关联订单">
            <KeyValue
              items={[
                { k: '课程', v: series?.title ?? order.seriesId },
                { k: '班次', v: cohort?.title ?? order.cohortId },
                { k: '金额', v: money(order.amount) },
                { k: '下单时间', v: dateTime(order.createdAt) },
              ]}
            />
          </Section>
        ) : null}

        <Section title="问题描述">
          <p className="border border-rule bg-board-deep/40 p-3 text-xs leading-relaxed text-chalk">
            {t.description}
          </p>
        </Section>

        {!resolved ? (
          <Section title="处理">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="quiet"
                  disabled={!has('P037') || t.assignee === agent}
                  onClick={() => assignTicket(t.ticketNo, agent, agent)}
                >
                  {t.assignee === agent ? '已在你手上' : '指派给我'}
                </Button>
                <Button
                  variant="quiet"
                  disabled={!has('P038')}
                  onClick={() => {
                    closeTicket(t.ticketNo, agent)
                    toast.push('工单已结案，处理记录已留痕', 'ok')
                  }}
                >
                  标记已解决
                </Button>
                {!has('P037') || !has('P038') ? (
                  <span className="self-center text-2xs text-chalk-faint">
                    需要 P037 指派 / P038 结案
                  </span>
                ) : null}
              </div>

              <div className="flex flex-col gap-2">
                <Textarea
                  rows={3}
                  placeholder="追加一条跟进记录，例如：已联系学员，确认是网络问题，已提供离线包"
                  value={follow}
                  onChange={(e) => setFollow(e.target.value)}
                  disabled={!has('P039')}
                />
                <div className="flex items-center gap-2">
                  <Button
                    disabled={!follow.trim() || !has('P039')}
                    onClick={() => {
                      followTicket(t.ticketNo, follow.trim(), agent)
                      setFollow('')
                    }}
                  >
                    追加跟进
                  </Button>
                  <span className="text-2xs text-chalk-faint">
                    {has('P039') ? '跟进记录会写进处理时间线' : '需要 P039 追加跟进记录'}
                  </span>
                </div>
              </div>
            </div>
          </Section>
        ) : null}

        <Timeline notes={t.notes ?? []} />
      </Shell>
    )
  }

  const r = desk.refunds.find((x) => x.refundNo === id)
  if (!r) return null
  const order = ORDERS.find((o) => o.orderNo === r.orderNo)
  const cohort = order ? COHORTS.find((c) => c.cohortId === order.cohortId) : undefined
  const closed = r.status === 'rejected' || r.status === 'paid'

  return (
    <Shell
      id={r.refundNo}
      status={REFUND_STATUS[r.status]}
      at={r.createdAt}
      title="退款审批"
      subtitle={r.eta}
    >
      <Section title="学员与订单">
        <KeyValue
          items={[
            { k: '学员', v: studentName(r.studentId) },
            { k: '订单号', v: r.orderNo },
            { k: '课程', v: cohort?.title ?? order?.cohortId ?? '—' },
            { k: '退款金额', v: money(r.amount) },
            { k: '退款类型', v: REFUND_TYPE[r.type] },
            { k: '下单时间', v: dateTime(order?.createdAt) },
          ]}
        />
      </Section>

      <Section title="退款原因">
        <p className="border border-rule bg-board-deep/40 p-3 text-xs leading-relaxed text-chalk">
          {r.reason}
        </p>
      </Section>

      {!closed ? (
        <Section title="处理">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!has('P041') || r.status !== 'reviewing'}
                onClick={() => {
                  approveRefund(r.refundNo, agent)
                  toast.push('已通过，单据流转到财务打款', 'ok')
                }}
              >
                审批通过
              </Button>
              <Button
                variant="quiet"
                disabled={!has('P042') || r.status !== 'reviewing'}
                onClick={() => setRejecting((v) => !v)}
              >
                驳回
              </Button>
              {r.status === 'reviewing' ? (
                <span className="self-center text-2xs text-chalk-faint">
                  {has('P041') ? '通过后进入待打款' : '需要 P041 / P042'}
                </span>
              ) : null}
            </div>

            {r.status === 'approved' ? (
                has('P043') ? (
                <Button
                  className="self-start"
                  onClick={() => {
                    payoutRefund(r.refundNo, agent)
                    toast.push('已确认打款，学员会在 1~7 个工作日内收到', 'ok')
                  }}
                >
                  确认打款
                </Button>
              ) : (
                <p className="border-l-2 border-yellow/40 pl-2 text-2xs leading-relaxed text-chalk-faint">
                  下一步是财务打款（P043）。客服角色不含这个权限点——审批通过后单据流转到运营，
                  由持 P043 的身份确认打款。这不是按钮坏了，是职责分离。
                </p>
              )
            ) : null}

            {rejecting && r.status === 'reviewing' ? (
              <div className="flex flex-col gap-2">
                <Textarea
                  rows={2}
                  placeholder="驳回原因必填，会同步给学员"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button
                    disabled={!rejectReason.trim() || !has('P042')}
                    onClick={() => {
                      rejectRefund(r.refundNo, rejectReason.trim(), agent)
                      toast.push('已驳回，原因已同步给学员', 'danger')
                      setRejecting(false)
                      setRejectReason('')
                    }}
                  >
                    确认驳回
                  </Button>
                  <Button variant="quiet" onClick={() => setRejecting(false)}>
                    取消
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}

      <Timeline notes={r.notes ?? []} />
    </Shell>
  )
}

/* ───────────────────────── 局部布局件 ───────────────────────── */

function Shell({
  id,
  status,
  at,
  title,
  subtitle,
  children,
}: {
  id: string
  status: { label: string; tone: 'ok' | 'info' | 'warn' | 'danger' | 'plain' }
  at: string
  title: string
  subtitle: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-5 px-6 py-5">
      <header className="flex items-start justify-between gap-3 border-b border-rule pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular text-sm text-chalk">{id}</span>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          <div className="mt-1 text-xs text-chalk-dim">
            {title} · {subtitle}
          </div>
        </div>
        <div className="shrink-0 text-right text-2xs text-chalk-faint">
          <div>提交 {dateTime(at)}</div>
          <div className="mt-0.5">{relative(at)}</div>
        </div>
      </header>
      {children}
    </div>
  )
}

function Section({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline gap-2">
        <h3 className="text-2xs uppercase tracking-[0.14em] text-chalk-faint">{title}</h3>
        {hint ? <span className="text-2xs text-chalk-faint">· {hint}</span> : null}
      </div>
      {children}
    </section>
  )
}

/**
 * 处理记录。
 *
 * 需求 6.2 要「工单处理过程支持日志记录与审计」。这里按时间正序平铺，
 * 每条带操作人与动作——只保留一个「最近更新时间」不叫过程，叫覆盖。
 */
function Timeline({ notes }: { notes: CaseNote[] }) {
  if (!notes.length) {
    return (
      <Section title="处理记录">
        <p className="text-xs text-chalk-faint">还没有人动过这单。</p>
      </Section>
    )
  }
  return (
    <Section title="处理记录" hint={`${notes.length} 条`}>
      <ol className="flex flex-col gap-0">
        {notes.map((n, i) => (
          <li key={`${n.at}-${i}`} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-yellow/70" />
              {i < notes.length - 1 ? <span className="w-px flex-1 bg-rule-faint" /> : null}
            </div>
            <div className="min-w-0 pb-3">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-xs text-chalk">{ACTION_LABEL[n.action] ?? n.action}</span>
                <span className="text-2xs text-chalk-faint">{n.by}</span>
                <span className="tabular text-2xs text-chalk-faint">{dateTime(n.at)}</span>
              </div>
              {n.text ? (
                <p className="mt-0.5 text-xs leading-relaxed text-chalk-dim">{n.text}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </Section>
  )
}
