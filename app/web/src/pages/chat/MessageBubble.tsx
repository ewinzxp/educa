/**
 * 一条消息的渲染。
 *
 * 三种形态在一处收口：普通气泡、系统提示（流程切换/取消这类不该伪装成客服发言的
 * 消息）、以及带业务卡片的气泡。快捷选项不是独立的按钮区，而是挂在消息上——
 * 它们本来就是「客服这句话的下一步」，跟着消息走才不会在滚动后错位。
 */

import { cn } from '@/lib/cn'
import type {
  ChatMessage,
  Cohort,
  CourseSeries,
  LearningProgress,
  Order,
  QuickOption,
  RefundRequest,
  Ticket,
} from '@/chat/types'
import {
  CohortsCard,
  CoursesCard,
  OrderCard,
  ProgressCard,
  RefundCard,
  TicketCard,
} from './Cards'

function CardBody({ card }: { card: NonNullable<ChatMessage['card']> }) {
  switch (card.kind) {
    case 'courses':
      return <CoursesCard items={card.payload as CourseSeries[]} />
    case 'cohorts':
      return <CohortsCard items={card.payload as Cohort[]} />
    case 'order':
      return <OrderCard order={card.payload as Order} />
    case 'progress': {
      const p = card.payload as { cohort: Cohort; progress: LearningProgress }
      return <ProgressCard cohort={p.cohort} progress={p.progress} />
    }
    case 'refund':
      return <RefundCard refund={card.payload as RefundRequest} />
    case 'ticket':
      return <TicketCard ticket={card.payload as Ticket} />
    default:
      return null
  }
}

function Options({ items, onPick }: { items: QuickOption[]; onPick: (v: string) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {items.map((o) => (
        <button
          key={`${o.value}-${o.label}`}
          type="button"
          onClick={() => onPick(o.value)}
          className="group max-w-full rounded-full border border-rule bg-board-raise/60 px-3 py-1 text-left text-xs text-chalk-dim transition-colors hover:border-yellow/60 hover:text-chalk"
          title={o.hint}
        >
          <span className="truncate">{o.label}</span>
          {o.hint ? (
            <span className="ml-1.5 text-2xs text-chalk-faint group-hover:text-yellow-dim">{o.hint}</span>
          ) : null}
        </button>
      ))}
    </div>
  )
}

export function MessageBubble({
  message,
  onPick,
}: {
  message: ChatMessage
  onPick: (v: string) => void
}) {
  if (message.system) {
    return (
      <div className="my-3 flex items-center gap-3">
        <span className="h-px flex-1 bg-rule-faint" />
        <span className="shrink-0 text-2xs text-chalk-faint">{message.text}</span>
        <span className="h-px flex-1 bg-rule-faint" />
      </div>
    )
  }

  const isUser = message.role === 'user'

  return (
    <div className={cn('flex gap-2.5', isUser ? 'flex-row-reverse' : 'flex-row')}>
      {isUser ? (
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-sm border border-rule text-2xs text-chalk-dim">
          我
        </span>
      ) : (
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-sm border border-yellow/40 text-2xs text-yellow">
          星
        </span>
      )}

      <div
        className={cn(
          'min-w-0',
          // 机器人这一侧给足宽度，卡片才不会被缩成一条；
          // 文字气泡用 w-fit 贴住文字，不会因为容器变宽而拉成一整行
          isUser ? 'flex max-w-[min(560px,82%)] flex-col items-end' : 'w-full max-w-[min(620px,86%)]',
        )}
      >
        <div
          className={cn(
            'rounded-md px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap',
            isUser
              ? 'bg-yellow/[0.14] text-chalk'
              : 'w-fit border border-rule-faint bg-board-raise/50 text-chalk-dim',
          )}
        >
          {message.text}
        </div>

        {message.card ? <CardBody card={message.card} /> : null}

        {message.options?.length ? <Options items={message.options} onPick={onPick} /> : null}
      </div>
    </div>
  )
}

/** 机器人「正在输入」：三点呼吸，不用 spinner——它不是加载失败，是在说话 */
export function TypingBubble() {
  return (
    <div className="flex gap-2.5">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-sm border border-yellow/40 text-2xs text-yellow">
        星
      </span>
      <div className="flex items-center gap-1 rounded-md border border-rule-faint bg-board-raise/50 px-3 py-3">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-chalk-faint"
            style={{ animation: `typing 1.2s ${i * 0.16}s infinite ease-in-out` }}
          />
        ))}
      </div>
    </div>
  )
}
