/**
 * 会话状态：多会话、消息追加、打字延迟、本地持久化（需求 5.3）。
 *
 * 持久化只存「消息 + 流程状态」，不存 `RUNTIME` 里的退款单/工单——
 * 那些在模块内存里。刷新后会话还在，但刚提交的退款单查不到，这是静态演示
 * 的已知边界，界面上有提示，不假装它是真库。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { respond, welcome } from './engine'
import type { ChatMessage, ChatSession } from './types'

const VERSION = 'v1'
const keyOf = (userId: number) => `edu.chat.${VERSION}.${userId}`
const MAX_SESSIONS = 12

let seq = 0
const nextId = () => `m${Date.now().toString(36)}${++seq}`

function newSession(): ChatSession {
  const now = Date.now()
  const id = `s${now.toString(36)}${Math.floor(Math.random() * 1000)}`
  return {
    id,
    title: '新对话',
    createdAt: now,
    updatedAt: now,
    flow: null,
    suspended: null,
    lastOrderNo: null,
    messages: welcome().map((d) => ({
      ...d,
      id: nextId(),
      role: 'bot' as const,
      createdAt: now,
    })),
  }
}

function load(userId: number): ChatSession[] {
  try {
    const raw = localStorage.getItem(keyOf(userId))
    if (!raw) return [newSession()]
    const parsed = JSON.parse(raw) as ChatSession[]
    if (!Array.isArray(parsed) || parsed.length === 0) return [newSession()]
    return parsed.slice(0, MAX_SESSIONS)
  } catch {
    return [newSession()]
  }
}

function save(userId: number, sessions: ChatSession[]) {
  try {
    localStorage.setItem(keyOf(userId), JSON.stringify(sessions.slice(0, MAX_SESSIONS)))
  } catch {
    // 隐私模式或超配额：会话退化为内存态，不影响对话本身
  }
}

/** 用第一条用户消息给会话起名，比「新对话」有用 */
function titleFrom(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ')
  return t.length > 16 ? `${t.slice(0, 16)}…` : t
}

export interface ChatController {
  sessions: ChatSession[]
  active: ChatSession
  /** 机器人正在「输入」 */
  thinking: boolean
  send: (text: string) => void
  createSession: () => void
  switchSession: (id: string) => void
  removeSession: (id: string) => void
  reset: () => void
}

export function useChat(userId: number): ChatController {
  // 只 load 一次：分成两次 useState 惰性初始化会各自造一个 session，id 对不上
  const [boot] = useState(() => load(userId))
  const [sessions, setSessions] = useState<ChatSession[]>(boot)
  const [activeId, setActiveId] = useState<string>(boot[0].id)
  const [thinking, setThinking] = useState(false)
  const timers = useRef<number[]>([])

  /** 上一次的 userId。用来区分「换身份」与「首次挂载」——
   *  首次挂载时 boot 已经 load 过了，effect 若再 load 一次会得到一批新 id 的
   *  会话，欢迎消息的 DOM 被整个重建：首屏闪一下，消息引用也失效。 */
  const prevUser = useRef(userId)

  // 换身份时重新载入该账号的会话，避免串台
  useEffect(() => {
    if (prevUser.current === userId) return
    prevUser.current = userId
    const list = load(userId)
    setSessions(list)
    setActiveId(list[0].id)
    setThinking(false)
  }, [userId])

  useEffect(() => {
    save(userId, sessions)
  }, [userId, sessions])

  // 删除当前会话后，把指针挪到还存在的那个上
  useEffect(() => {
    if (!sessions.some((s) => s.id === activeId)) setActiveId(sessions[0].id)
  }, [sessions, activeId])

  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t))
    },
    [],
  )

  const active = useMemo(
    () => sessions.find((s) => s.id === activeId) ?? sessions[0],
    [sessions, activeId],
  )

  const send = useCallback(
    (text: string) => {
      const content = text.trim()
      if (!content || thinking) return

      const session = sessions.find((s) => s.id === activeId) ?? sessions[0]
      const now = Date.now()

      const userMessage: ChatMessage = {
        id: nextId(),
        role: 'user',
        text: content,
        createdAt: now,
      }

      // 引擎是同步纯函数，先算出结果再决定延迟多久「打」出来
      const turn = respond(
        content,
        { flow: session.flow, suspended: session.suspended, lastOrderNo: session.lastOrderNo },
        userId,
      )
      const replyDelay = 380 + Math.min(900, content.length * 18)

      setSessions((prev) =>
        prev.map((s) =>
          s.id === session.id
            ? {
                ...s,
                title: s.messages.some((m) => m.role === 'user') ? s.title : titleFrom(content),
                updatedAt: now,
                messages: [...s.messages, userMessage],
              }
            : s,
        ),
      )
      setThinking(true)

      const timer = window.setTimeout(() => {
        const botMessages: ChatMessage[] = turn.messages.map((d, i) => ({
          ...d,
          id: nextId(),
          role: 'bot' as const,
          createdAt: Date.now() + i,
        }))
        setSessions((prev) =>
          prev.map((s) =>
            s.id === session.id
              ? {
                  ...s,
                  updatedAt: Date.now(),
                  messages: [...s.messages, ...botMessages],
                  flow: turn.flow,
                  suspended: turn.suspended,
                  lastOrderNo: turn.lastOrderNo,
                }
              : s,
          ),
        )
        setThinking(false)
      }, replyDelay)

      timers.current.push(timer)
    },
    [activeId, sessions, thinking, userId],
  )

  const createSession = useCallback(() => {
    const s = newSession()
    setSessions((prev) => [s, ...prev].slice(0, MAX_SESSIONS))
    setActiveId(s.id)
  }, [])

  const switchSession = useCallback((id: string) => {
    setActiveId(id)
  }, [])

  const removeSession = useCallback((id: string) => {
    setSessions((prev) => {
      const rest = prev.filter((s) => s.id !== id)
      return rest.length > 0 ? rest : [newSession()]
    })
  }, [])

  const reset = useCallback(() => {
    const s = newSession()
    setSessions([s])
    setActiveId(s.id)
  }, [])

  return { sessions, active, thinking, send, createSession, switchSession, removeSession, reset }
}
