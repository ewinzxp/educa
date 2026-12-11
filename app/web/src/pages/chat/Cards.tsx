/**
 * 对话里的业务卡片。
 *
 * 为什么不用纯文本回复：需求 4.2 要求订单返回「状态、课程、金额、支付时间」四项，
 * 4.3 要求进度返回四个维度——塞进一段话里既难读、又不好核对。卡片是这些数据的
 * 自然形态，也让「这是个客服系统」这件事一眼能看出来。
 */

import { Badge, Meter } from '@/components/ui/primitives'
import { dateOnly, money, pct } from '@/lib/format'
import { COHORTS, COURSES } from '@/chat/data'
import type {
  Cohort,
  CourseSeries,
  LearningProgress,
  ObjectRef,
  Order,
  RefundRequest,
  Ticket,
} from '@/chat/types'

export type SendObjectHandler = ((object: ObjectRef, label?: string) => void) | undefined

/**
 * 「发送此卡」（需求 5.1）。
 *
 * 需求原文是「支持接收业务对象消息（如学员发送一个班次或订单对象）」。
 * 只做只读卡片是不够的——学员手上拿着这张班次卡，却没有办法把它交给对话，
 * 只能重新打一遍「第 5 期」；而「第 5 期」在别的课程下重名。
 * 发出去的必须是 id，不是标题。
 *
 * `aria-label` 带上对象名字：一屏里可能有七八个「发送此卡」，
 * 读屏用户听到一串同名按钮等于没有标签。
 */
function SendCard({
  onClick,
  text = '发送此卡',
  target,
}: {
  onClick: () => void
  text?: string
  target: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${text}：${target}`}
      className="shrink-0 rounded-sm border border-rule px-1.5 py-0.5 text-2xs text-chalk-faint transition-colors hover:border-yellow/50 hover:text-yellow"
      title="把这张卡作为业务对象发给客服"
    >
      {text}
    </button>
  )
}

const ORDER_STATUS: Record<Order['status'], { text: string; tone: 'ok' | 'warn' | 'plain' }> = {
  pending: { text: '待支付', tone: 'warn' },
  paid: { text: '已支付', tone: 'ok' },
  cancelled: { text: '已取消', tone: 'plain' },
  refunded: { text: '已退款', tone: 'plain' },
}

const COHORT_STATUS: Record<Cohort['status'], { text: string; tone: 'ok' | 'warn' | 'plain' }> = {
  open: { text: '在售', tone: 'ok' },
  full: { text: '已满员', tone: 'plain' },
  started: { text: '已开课', tone: 'warn' },
}

const TICKET_TYPE: Record<Ticket['type'], string> = {
  after_sale: '售后问题',
  complaint: '投诉',
  refund: '退款咨询',
}

const TICKET_STATUS: Record<Ticket['status'], string> = {
  open: '待响应',
  processing: '处理中',
  resolved: '已处理',
}

/** 卡片外壳：统一圆角、边框、间距，内部只管内容 */
function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="mt-2 w-full overflow-hidden rounded-md border border-rule bg-board-raise/70">
      {title ? (
        <div className="border-b border-rule-faint px-3 py-1.5 text-2xs tracking-[0.1em] text-chalk-faint">
          {title}
        </div>
      ) : null}
      <div className="px-3 py-2.5">{children}</div>
    </div>
  )
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-0.5">
      <span className="shrink-0 text-2xs text-chalk-faint">{k}</span>
      <span className="text-right text-xs text-chalk">{v}</span>
    </div>
  )
}

// ---------------------------------------------------------------- 课程

export function CoursesCard({
  items,
  onSendObject,
}: {
  items: CourseSeries[]
  onSendObject?: SendObjectHandler
}) {
  return (
    <Card title={items.length > 1 ? '课程一览' : '课程详情'}>
      <div className="flex flex-col gap-3">
        {items.map((c) => (
          <div key={c.seriesId} className={items.length > 1 ? 'border-b border-rule-faint pb-3 last:border-0 last:pb-0' : ''}>
            <div className="flex items-center gap-2">
              <span className="text-sm text-chalk">{c.title}</span>
              <Badge tone="plain">{c.category}</Badge>
              {onSendObject ? (
                <span className="ml-auto">
                  <SendCard
                    onClick={() => onSendObject({ kind: 'series', id: c.seriesId }, c.title)}
                    target={c.title}
                  />
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-chalk-dim">{c.summary}</p>
            {items.length === 1 ? (
              <div className="mt-2 flex flex-col gap-1">
                <Row k="适合谁" v={c.audience} />
                <div className="mt-1">
                  <div className="text-2xs text-chalk-faint">学完能做到</div>
                  <ul className="mt-1 flex flex-col gap-0.5">
                    {c.outcomes.map((o) => (
                      <li key={o} className="text-xs text-chalk-dim">
                        · {o}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------- 班次

export function CohortsCard({
  items,
  onSendObject,
}: {
  items: Cohort[]
  onSendObject?: SendObjectHandler
}) {
  return (
    <Card title={`班次 ${items.length} 个`}>
      <div className="flex flex-col divide-y divide-rule-faint">
        {items.map((c) => {
          const st = COHORT_STATUS[c.status]
          return (
            <div key={c.cohortId} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-xs text-chalk">{c.title}</span>
                  <Badge tone={st.tone}>{st.text}</Badge>
                </div>
                <div className="mt-0.5 text-2xs text-chalk-faint">
                  {c.campusName} · {dateOnly(c.startDate)} 开课
                  {c.status === 'open' ? ` · 余 ${c.seats} 席` : ''}
                </div>
                {onSendObject ? (
                  <div className="mt-1">
                    <SendCard
                      onClick={() => onSendObject({ kind: 'cohort', id: c.cohortId }, c.title)}
                      target={c.title}
                    />
                  </div>
                ) : null}
              </div>
              <div className="tabular shrink-0 text-sm text-yellow">{money(c.price)}</div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------- 订单

export function OrderCard({ order, onSendObject }: { order: Order; onSendObject?: SendObjectHandler }) {
  const st = ORDER_STATUS[order.status]
  // 订单里存的是 id，展示要换成名字——学员不认识 py-fullstack
  const series = COURSES.find((c) => c.seriesId === order.seriesId)
  const cohort = COHORTS.find((c) => c.cohortId === order.cohortId)
  return (
    <Card title="订单">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-xs text-chalk">{order.orderNo}</span>
        <div className="flex items-center gap-2">
          <Badge tone={st.tone}>{st.text}</Badge>
          {onSendObject ? (
            <SendCard
              onClick={() => onSendObject({ kind: 'order', id: order.orderNo }, `订单 ${order.orderNo}`)}
              text="发送订单"
              target={`订单 ${order.orderNo}`}
            />
          ) : null}
        </div>
      </div>
      <div className="mt-2 flex flex-col gap-1">
        <Row k="课程" v={series?.title ?? order.seriesId} />
        <Row k="班次" v={cohort?.title ?? order.cohortId} />
        <Row k="金额" v={<span className="tabular text-yellow">{money(order.amount)}</span>} />
        <Row k="下单" v={order.createdAt.slice(0, 16)} />
        <Row k="支付" v={order.paidAt ? order.paidAt.slice(0, 16) : '未支付'} />
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------- 学习进度

export function ProgressCard({ cohort, progress }: { cohort: Cohort; progress: LearningProgress }) {
  const dims = [
    {
      label: '出勤',
      text: `${progress.attendance.present}/${progress.attendance.total} 次，缺勤 ${progress.attendance.absent}`,
      value: progress.attendance.present,
      max: progress.attendance.total,
    },
    {
      label: '视频',
      text: `${progress.video.finished}/${progress.video.total} 节`,
      value: progress.video.finished,
      max: progress.video.total,
    },
    {
      label: '作业',
      text: `${progress.homework.submitted}/${progress.homework.total} 次`,
      value: progress.homework.submitted,
      max: progress.homework.total,
    },
    {
      label: '考试',
      text: `${progress.exam.taken}/${progress.exam.total} 场`,
      value: progress.exam.taken,
      max: progress.exam.total,
    },
  ]
  const overall = pct(
    progress.video.finished + progress.homework.submitted + progress.exam.taken,
    progress.video.total + progress.homework.total + progress.exam.total,
  )

  return (
    <Card title={cohort.title}>
      <div className="mb-3 flex items-baseline gap-2">
        <span className="tabular text-2xl text-yellow">{overall}%</span>
        <span className="text-2xs text-chalk-faint">整体完成度</span>
      </div>
      <div className="flex flex-col gap-2.5">
        {dims.map((d) => (
          <div key={d.label}>
            <div className="flex items-baseline justify-between">
              <span className="text-2xs text-chalk-faint">{d.label}</span>
              <span className="tabular text-2xs text-chalk-dim">{d.text}</span>
            </div>
            <Meter value={d.value} max={d.max} />
          </div>
        ))}
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------- 退款

export function RefundCard({ refund }: { refund: RefundRequest }) {
  return (
    <Card title="退款申请">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-xs text-chalk">{refund.refundNo}</span>
        <Badge tone="warn">审核中</Badge>
      </div>
      <div className="mt-2 flex flex-col gap-1">
        <Row k="订单" v={refund.orderNo} />
        <Row k="原因" v={refund.reason} />
        <Row k="类型" v={refund.type === 'full' ? '全额退款' : '部分退款'} />
        <Row k="预计退回" v={<span className="tabular text-yellow">{money(refund.amount)}</span>} />
      </div>
      <p className="mt-2 border-t border-rule-faint pt-2 text-2xs leading-relaxed text-chalk-faint">
        {refund.eta}
      </p>
    </Card>
  )
}

// ---------------------------------------------------------------- 工单

export function TicketCard({ ticket }: { ticket: Ticket }) {
  return (
    <Card title="工单">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-xs text-chalk">{ticket.ticketNo}</span>
        <Badge tone="info">{TICKET_STATUS[ticket.status]}</Badge>
      </div>
      <div className="mt-2 flex flex-col gap-1">
        <Row k="类型" v={TICKET_TYPE[ticket.type]} />
        <Row k="关联订单" v={ticket.orderNo ?? '未关联'} />
        <Row k="提交" v={ticket.createdAt.slice(0, 16)} />
      </div>
      <p className="mt-2 border-t border-rule-faint pt-2 text-2xs leading-relaxed text-chalk-dim">
        {ticket.description}
      </p>
      <p className="mt-1 text-2xs text-chalk-faint">{ticket.eta}</p>
    </Card>
  )
}
