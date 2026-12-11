import { useState, type ReactNode } from 'react'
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
  replyToStudent,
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
 * 能进工作台的就是客服（需求 2.2：人工兜底、复杂售后、工单跟进），
 * 所以接入、指派、结案、跟进、审批、驳回、打款这些动作按钮一律可用。
 *
 * 初版按 P036–P043 权限点逐个禁用按钮，还把「打款 P043 在运营手上」
 * 写进话术——那套 RBAC 权限体系需求里没有，已整体删除。按钮不再因为一个
 * 演示账号少一个权限点就灰掉，学员提交的每件事都能在处理面板上走完。
 */
export function CaseDetail({ kind, id }: { kind: Kind; id: string }) {
  const desk = useDesk()
  const toast = useToast()
  const [follow, setFollow] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [rejectReason, setRejectReason] = useState('')

  const agent = '客服'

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
            </div>
          </Section>
        ) : null}

        <Timeline notes={h.notes ?? []} />

        <ReplySection studentId={h.studentId} caseId={h.id} />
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
                  disabled={t.assignee === agent}
                  onClick={() => assignTicket(t.ticketNo, agent, agent)}
                >
                  {t.assignee === agent ? '已在你手上' : '指派给我'}
                </Button>
                <Button
                  variant="quiet"
                  onClick={() => {
                    closeTicket(t.ticketNo, agent)
                    toast.push('工单已结案，处理记录已留痕', 'ok')
                  }}
                >
                  标记已解决
                </Button>
              </div>

              <div className="flex flex-col gap-2">
                <Textarea
                  rows={3}
                  placeholder="追加一条跟进记录，例如：已联系学员，确认是网络问题，已提供离线包"
                  value={follow}
                  onChange={(e) => setFollow(e.target.value)}
                />
                <div className="flex items-center gap-2">
                  <Button
                    disabled={!follow.trim()}
                    onClick={() => {
                      followTicket(t.ticketNo, follow.trim(), agent)
                      setFollow('')
                    }}
                  >
                    追加跟进
                  </Button>
                  <span className="text-2xs text-chalk-faint">跟进记录会写进处理时间线</span>
                </div>
              </div>
            </div>
          </Section>
        ) : null}

        <Timeline notes={t.notes ?? []} />

        <ReplySection studentId={t.studentId} caseId={t.ticketNo} />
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
                disabled={r.status !== 'reviewing'}
                onClick={() => {
                  approveRefund(r.refundNo, agent)
                  toast.push('已通过，下一步确认打款', 'ok')
                }}
              >
                审批通过
              </Button>
              <Button
                variant="quiet"
                disabled={r.status !== 'reviewing'}
                onClick={() => setRejecting((v) => !v)}
              >
                驳回
              </Button>
              {r.status === 'reviewing' ? (
                <span className="self-center text-2xs text-chalk-faint">通过后进入待打款</span>
              ) : null}
            </div>

            {r.status === 'approved' ? (
              <Button
                className="self-start"
                onClick={() => {
                  payoutRefund(r.refundNo, agent)
                  toast.push('已确认打款，学员会在 1~7 个工作日内收到', 'ok')
                }}
              >
                确认打款
              </Button>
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
                    disabled={!rejectReason.trim()}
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

      <ReplySection studentId={r.studentId} caseId={r.refundNo} />
    </Shell>
  )
}

/**
 * 回复学员（需求 2.2）。
 *
 * 这一块是整条链路上最容易做成「假动作」的地方：如果发出去只写进客服台自己的
 * 备注，学员永远收不到，界面上却写着「已答复」。所以这里写的是共享消息流，
 * 学员端 `useChat` 订阅同一个运行时对象，回复会作为一条「客服 · xxx」的气泡
 * 合并进学员的对话里（`MessageBubble` 用 jade 色头像区分，不与机器人混淆）。
 *
 * 同一句话同时落一条处理记录，客服台这边的轨迹是完整的。
 */
function ReplySection({ studentId, caseId }: { studentId: number; caseId: string }) {
  // 订阅运行时快照：学员端新提交、其他标签页的改动都能让这里刷新
  const desk = useDesk()
  const toast = useToast()
  const [text, setText] = useState('')
  const sent = desk.replies.filter((m) => m.studentId === studentId && m.caseId === caseId)

  const send = () => {
    const msg = replyToStudent({ studentId, caseId, text, by: '客服' })
    if (!msg) return
    setText('')
    toast.push('已发送，学员端对话里会收到这条回复', 'ok')
  }

  return (
    <Section title="回复学员" hint="发出去会直接出现在学员的对话里">
      {sent.length ? (
        <ul className="flex flex-col gap-2 border border-rule bg-board-deep/40 p-3">
          {sent.map((m) => (
            <li key={m.id}>
              <div className="flex items-baseline gap-2 text-2xs text-chalk-faint">
                <span className="text-jade">{m.by}</span>
                <span className="tabular">{dateTime(m.at)}</span>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-chalk-dim">{m.text}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-chalk-faint">还没有回复过这位学员。</p>
      )}

      <Textarea
        rows={3}
        placeholder="给学员的答复，例如：已核对，这笔订单本周内可退，明天走打款"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex items-center gap-2">
        <Button disabled={!text.trim()} onClick={send}>
          发送给学员
        </Button>
        <span className="text-2xs text-chalk-faint">
          演示环境：回复写在同一浏览器的本地数据里，学员端刷新即可见
        </span>
      </div>
    </Section>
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
