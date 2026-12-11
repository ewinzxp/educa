/**
 * 学员端智能客服页面（需求第 3~5 章的交互落点）。
 *
 * 三块：会话列表、消息流、输入区。当前任务状态做成消息流顶部的一条细带——
 * 需求 5.3 要求「能取到当前激活的任务与已收集的槽位」，独立面板会挤掉对话宽度，
 * 一条细带既满足要求又不喧宾夺主。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { Badge, Button } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/Toast'
import { loadStreamPref, pendingHint, saveStreamPref, useChat } from '@/chat/useChat'
import { flowLabel } from '@/chat/flow-defs'
import { COHORTS, COURSES } from '@/chat/data'
import type { SlotKey } from '@/chat/types'
import { raiseHandoff } from '@/desk/store'
import { cn } from '@/lib/cn'
import { relative } from '@/lib/format'
import { MessageBubble, TypingBubble } from './MessageBubble'

/**
 * 流程名不再写死在这张表里——需求 6.4 允许运营通过配置新增流程，
 * 页面若只认识四种 kind，新流程一上线状态条就会显示成空的。
 * 展示名统一从 `flow-defs` 的注册表取。
 */

const SLOT_LABEL: Record<SlotKey, string> = {
  seriesId: '课程',
  cohortId: '班次',
  orderNo: '订单',
  refundReason: '原因',
  refundType: '退款类型',
  ticketType: '问题类型',
  description: '描述',
  confirm: '确认',
}

/** 槽位值存的是 id 或枚举，展示前翻译成人话 */
function slotText(key: SlotKey, value: string): string {
  if (!value || value === 'pending') return ''
  if (key === 'cohortId') return COHORTS.find((c) => c.cohortId === value)?.title ?? value
  if (key === 'seriesId') return COURSES.find((c) => c.seriesId === value)?.title ?? value
  if (key === 'refundType') return value === 'full' ? '全额' : '部分'
  if (key === 'ticketType')
    return { after_sale: '售后', complaint: '投诉', refund: '退款咨询' }[value] ?? value
  if (key === 'orderNo') return value === 'none' ? '不关联' : value
  return value
}

export function ChatPage() {
  const { me, signOut } = useAuth()
  // 需求 5.2 要求流式与非流式都能用，开关状态跨刷新保留
  const [stream, setStream] = useState(loadStreamPref)
  const chat = useChat(me?.userId ?? 0, stream)
  const toast = useToast()
  const [draft, setDraft] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const messages = chat.active.messages

  const toggleStream = () => {
    const next = !stream
    setStream(next)
    saveStreamPref(next)
  }

  /**
   * 转人工（需求 2.2）。
   *
   * 移交的不是「一个输入框」，是**这段对话的上下文**：当前意图、已收集的槽位、
   * 最近几轮原话。客服在工作台看到的就是这个快照，不必让学员从头再讲一遍。
   *
   * 措辞必须与实际能力一致：这是静态演示，客服的回复写在同一浏览器的本地数据里，
   * 换设备、换浏览器就收不到。承诺「他会在这里答复你」是做不到的承诺。
   */
  const handoff = () => {
    const flow = chat.active.flow
    const transcript = messages
      .filter((m) => m.text.trim() && !m.system)
      .slice(-6)
      .map((m) => ({
        role: (m.role === 'user' ? 'student' : 'bot') as 'student' | 'bot',
        text: m.text,
        at: m.createdAt,
      }))

    raiseHandoff({
      studentId: me?.userId ?? 0,
      studentName: me?.nickname ?? '学员',
      reason: flow ? '学员主动要求（流程进行中）' : '学员主动要求',
      intentLabel: flow ? flowLabel(flow.kind) : '未进入具体流程',
      slots: flow?.slots ?? {},
      transcript,
    })
    toast.push('已转人工：对话上下文已移交给客服工作台。演示环境下请在「客服台」代为回复', 'ok')
  }

  // 学员端沿用后台的「权限治理」标题会显得莫名其妙，按页面切换
  useEffect(() => {
    const prev = document.title
    document.title = '星辰教育 · 智能客服'
    return () => {
      document.title = prev
    }
  }, [])

  // 新消息与「正在输入」都要把视图带到最新一条。
  // 必须等下一帧：消息刚进 DOM 时 scrollHeight 还是旧值，直接赋值会差一截。
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const id = requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight
    })
    return () => cancelAnimationFrame(id)
  }, [messages.length, chat.thinking])

  const filled = useMemo(() => {
    const flow = chat.active.flow
    if (!flow) return []
    return Object.entries(flow.slots)
      .map(([k, v]) => ({ key: k as SlotKey, text: slotText(k as SlotKey, v ?? '') }))
      .filter((x) => x.text)
  }, [chat.active.flow])

  const submit = (text: string) => {
    if (!text.trim() || chat.thinking) return
    chat.send(text)
    setDraft('')
    inputRef.current?.focus()
  }

  return (
    <div className="grid h-[100dvh] grid-cols-1 overflow-hidden lg:grid-cols-[236px_1fr]">
      {/* 会话列表：需求 5.3 的「创建新会话 / 历史会话」 */}
      <aside className="hidden border-r border-rule bg-board-deep/50 lg:flex lg:flex-col">
        <div className="flex items-center gap-2 px-4 py-4">
          <span className="grid h-6 w-6 place-items-center border border-yellow/50 text-[11px] text-yellow">
            星
          </span>
          <div className="leading-tight">
            <div className="text-xs text-chalk">星辰教育</div>
            <div className="text-2xs tracking-[0.12em] text-chalk-faint">智能客服</div>
          </div>
        </div>

        <div className="px-3">
          <Button variant="primary" size="sm" className="w-full" onClick={chat.createSession}>
            + 新对话
          </Button>
        </div>

        <div className="mt-4 flex-1 overflow-y-auto px-2 pb-2">
          <div className="px-2 pb-1 text-2xs tracking-[0.12em] text-chalk-faint">最近</div>
          {chat.sessions.map((s) => (
            <div
              key={s.id}
              className={cn(
                'group flex items-center gap-1 rounded-sm px-2 py-1.5',
                s.id === chat.active.id ? 'bg-white/[0.05]' : 'hover:bg-white/[0.03]',
              )}
            >
              <button
                type="button"
                onClick={() => chat.switchSession(s.id)}
                className="min-w-0 flex-1 text-left"
              >
                <div
                  className={cn(
                    'truncate text-xs',
                    s.id === chat.active.id ? 'text-chalk' : 'text-chalk-dim',
                  )}
                >
                  {s.title}
                </div>
                <div className="text-2xs text-chalk-faint">{relative(new Date(s.updatedAt).toISOString(), Date.now())}</div>
              </button>
              <button
                type="button"
                aria-label={`删除会话 ${s.title}`}
                onClick={() => chat.removeSession(s.id)}
                className="shrink-0 text-2xs text-chalk-faint opacity-0 transition-opacity hover:text-seal group-hover:opacity-100"
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        <div className="border-t border-rule px-3 py-3">
          <div className="text-xs text-chalk">{me?.nickname ?? '未登录'}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <Badge tone="info">{me?.roleName ?? '学员'}</Badge>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="mt-2 text-2xs text-chalk-faint hover:text-yellow"
          >
            切换身份 →
          </button>
        </div>
      </aside>

      {/* 主区 */}
      <div className="flex min-h-0 min-w-0 flex-col bg-board">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-2.5 lg:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 place-items-center rounded-sm border border-yellow/40 text-xs text-yellow">
              星
            </span>
            <div className="leading-tight">
              <div className="text-sm text-chalk">星辰教育客服</div>
              <div className="flex items-center gap-1.5 text-2xs text-chalk-faint">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-jade" />
                在线 · 平均 3 秒响应
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 text-2xs text-chalk-faint">
            <span className="hidden sm:inline">对话为演示数据，不接真实业务库</span>
            <button
              type="button"
              onClick={toggleStream}
              aria-pressed={stream}
              title="需求 5.2：流式逐字输出 / 一次性输出"
              className={cn(
                'rounded-sm border px-2 py-1 text-2xs transition-colors',
                stream
                  ? 'border-yellow/40 text-yellow'
                  : 'border-rule text-chalk-faint hover:border-yellow/40 hover:text-yellow',
              )}
            >
              {stream ? '逐字输出' : '整段输出'}
            </button>
            <button
              type="button"
              onClick={handoff}
              className="rounded-sm border border-rule px-2 py-1 text-2xs text-chalk-dim transition-colors hover:border-yellow/40 hover:text-yellow"
            >
              转人工
            </button>
            <Link to="/account" className="text-chalk-dim hover:text-chalk">
              我的账户
            </Link>
          </div>
        </header>

        {/* 需求 6.1 / 8.5：存不下就要说清楚，不能让用户以为刷新后还在 */}
        {chat.storageOk ? null : (
          <div
            role="status"
            className="border-b border-rule-faint bg-seal/[0.08] px-4 py-1.5 text-2xs text-seal lg:px-6"
          >
            浏览器不允许写入本地存储，本次改动只在当前页面有效，刷新后会丢失。
          </div>
        )}

        {/* 当前任务状态：需求 5.3 */}
        {chat.active.flow ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-rule-faint bg-board-raise/40 px-4 py-1.5 lg:px-6">
            <span className="text-2xs text-yellow">进行中</span>
            <span className="text-2xs text-chalk">{flowLabel(chat.active.flow.kind)}</span>
            {filled.map((f) => (
              <span key={f.key} className="text-2xs text-chalk-faint">
                {SLOT_LABEL[f.key]}：<span className="text-chalk-dim">{f.text}</span>
              </span>
            ))}
            {chat.active.suspended ? (
              <span className="ml-auto text-2xs text-chalk-faint">
                另有「{flowLabel(chat.active.suspended.kind)}」已暂存
              </span>
            ) : null}
          </div>
        ) : null}

        <div ref={scroller} data-testid="chat-scroller" className="min-h-0 flex-1 overflow-y-auto px-4 py-4 lg:px-6">
          {/* min-h-full + justify-end：消息少时贴着输入框（像 IM），多了就正常滚动 */}
          <div className="mx-auto flex min-h-full w-full max-w-[840px] flex-col justify-end gap-4">
            {messages.map((m) => (
              <MessageBubble
                key={m.id}
                message={m}
                onPick={submit}
                onStreamed={chat.markStreamed}
                onSendObject={chat.sendObject}
              />
            ))}
            {chat.thinking ? <TypingBubble /> : null}
          </div>
        </div>

        <div className="border-t border-rule px-4 py-3 lg:px-6">
          <div className="mx-auto w-full max-w-[840px]">
            <div className="flex items-end gap-2 rounded-md border border-rule bg-board-raise/40 p-2 focus-within:border-yellow/50">
              <textarea
                ref={inputRef}
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    submit(draft)
                  }
                }}
                placeholder="说说你想问的，比如「我的学习进度」"
                aria-label="消息输入框"
                className="max-h-32 min-h-[28px] flex-1 resize-none bg-transparent px-1 text-sm text-chalk outline-none placeholder:text-chalk-faint"
              />
              <Button
                size="sm"
                variant="primary"
                disabled={!draft.trim() || chat.thinking}
                onClick={() => submit(draft)}
              >
                发送
              </Button>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-2xs text-chalk-faint">
              <span>Enter 发送 · Shift+Enter 换行 · 演示数据，刷新后新建的退款单与工单会重置</span>
              {pendingHint(chat.active.pending) ? (
                <span className="shrink-0 text-yellow">{pendingHint(chat.active.pending)}</span>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
