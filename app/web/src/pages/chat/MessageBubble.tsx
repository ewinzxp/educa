/**
 * 一条消息的渲染。
 *
 * 四种形态在一处收口：普通气泡、系统提示（流程切换/取消这类不该伪装成客服发言的
 * 消息）、带业务卡片的气泡，以及带「发送此卡」的卡片（需求 5.1）。
 * 快捷选项不是独立的按钮区，而是挂在消息上——它们本来就是「客服这句话的下一步」，
 * 跟着消息走才不会在滚动后错位。
 *
 * 流式（需求 5.2）：消息带 `streaming` 标记时，文本逐字揭示，卡片等文本走完再出现。
 * 卡片不能半个半个地来——「查到了，这笔是已支付状态」说到一半挂出一张卡片，
 * 会把整段话拆成两截读。
 */

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import type {
  AgentMessage,
  ChatMessage,
  Cohort,
  CourseSeries,
  LearningProgress,
  ObjectRef,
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

function CardBody({
  card,
  onSendObject,
}: {
  card: NonNullable<ChatMessage['card']>
  onSendObject?: (object: ObjectRef, label?: string) => void
}) {
  switch (card.kind) {
    case 'courses':
      return <CoursesCard items={card.payload as CourseSeries[]} onSendObject={onSendObject} />
    case 'cohorts':
      return <CohortsCard items={card.payload as Cohort[]} onSendObject={onSendObject} />
    case 'order':
      return <OrderCard order={card.payload as Order} onSendObject={onSendObject} />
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

/**
 * 逐字揭示。
 *
 * 速度按长度自适应：短句每秒约 60 字，长段落也控制在 0.7 秒左右说完——
 * 让用户看到「在逐字」这件事，而不是真的陪它一个一个等。
 */
function StreamingText({ text, onDone }: { text: string; onDone: () => void }) {
  const [shown, setShown] = useState(0)
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  useEffect(() => {
    if (!text) {
      doneRef.current()
      return
    }
    const step = Math.max(1, Math.ceil(text.length / 42))
    let i = 0
    const timer = window.setInterval(() => {
      i += step
      if (i >= text.length) {
        setShown(text.length)
        window.clearInterval(timer)
        doneRef.current()
      } else {
        setShown(i)
      }
    }, 16)
    return () => window.clearInterval(timer)
  }, [text])

  return (
    <span data-testid="streaming-text">
      {text.slice(0, shown)}
      <span
        aria-hidden
        className="ml-0.5 inline-block h-3.5 w-[2px] translate-y-0.5 bg-yellow/70"
        style={{ animation: 'caret 0.8s step-end infinite' }}
      />
    </span>
  )
}

export function MessageBubble({
  message,
  onPick,
  onStreamed,
  onSendObject,
}: {
  message: ChatMessage
  onPick: (v: string) => void
  /** 逐字播放结束：会话层据此清掉 streaming 标记，落盘时不带它 */
  onStreamed?: (id: string) => void
  /** 需求 5.1：把卡片当业务对象发出去 */
  onSendObject?: (object: ObjectRef, label?: string) => void
}) {
  const [revealed, setRevealed] = useState(!message.streaming)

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
  const streaming = Boolean(message.streaming) && !revealed
  const finish = () => {
    setRevealed(true)
    onStreamed?.(message.id)
  }

  return (
    <div className={cn('flex gap-2.5', isUser ? 'flex-row-reverse' : 'flex-row')}>
      {isUser ? (
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-sm border border-rule text-2xs text-chalk-dim">
          我
        </span>
      ) : message.author ? (
        // 人工回复与机器人回复必须能一眼分开（需求 2.2）：同一个人格头像会让人
        // 以为「客服说的话」也是自动生成的
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-sm border border-jade/50 text-2xs text-jade">
          客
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
        {message.author ? (
          <div className="mb-1 text-2xs text-jade/80">客服 · {message.author}</div>
        ) : null}

        <div
          className={cn(
            'rounded-md px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap',
            isUser
              ? 'bg-yellow/[0.14] text-chalk'
              : message.author
                ? 'w-fit border border-jade/30 bg-jade/[0.06] text-chalk'
                : 'w-fit border border-rule-faint bg-board-raise/50 text-chalk-dim',
          )}
        >
          {streaming ? <StreamingText text={message.text} onDone={finish} /> : message.text}
        </div>

        {/* 卡片等逐字走完再挂：半句话配一张卡，读起来是两截 */}
        {!streaming && message.card ? <CardBody card={message.card} onSendObject={onSendObject} /> : null}

        {!streaming && message.options?.length ? <Options items={message.options} onPick={onPick} /> : null}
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

/** 客服回复在学员端的气泡（工厂函数，便于别处复用同一套样式） */
export function agentToMessage(reply: AgentMessage): ChatMessage {
  return {
    id: `ag-${reply.id}`,
    role: 'bot',
    text: reply.text,
    createdAt: Date.now(),
    agentId: reply.id,
    author: reply.by,
  }
}
