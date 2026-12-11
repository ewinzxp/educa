/**
 * 会话状态：多会话、消息追加、逐字流式、本地持久化、人工回复合并。
 *
 * 对应需求：
 *   5.1 业务对象消息 —— `sendObject` 把卡片当消息发出去
 *   5.2 流式响应     —— 文本按帧逐字呈现（`stream` 可关）
 *   5.3 会话管理     —— 新建 / 切换 / 历史 / 当前状态 / 恢复
 *   2.2 人工承接     —— 客服的回复会被合并进对话
 *   6.2 可观测性     —— 每一轮写一条处理轨迹
 *
 * 数据落在浏览器：会话按账号分开存，运行时业务数据在 `data.ts` 里统一落盘。
 * 这是「静态演示」的边界，不假装它是服务端会话。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RUNTIME, watchRuntime } from './data'
import { respond, welcome } from './engine'
import { PREF_KEY, readStored, sessionKey, writeStored } from './persist'
import { recordTrace } from './trace'
import type { ChatMessage, ChatSession, ObjectRef, PendingChoice } from './types'

const MAX_SESSIONS = 12

let seq = 0
const nextId = () => `m${Date.now().toString(36)}${++seq}`

const OBJECT_LABEL: Record<ObjectRef['kind'], string> = {
  cohort: '班次',
  order: '订单',
  series: '课程',
}

/** 流式 / 非流式偏好（需求 5.2 两种模式都要支持） */
export function loadStreamPref(): boolean {
  const prefs = readStored<{ stream?: boolean }>(PREF_KEY, {})
  return prefs.stream !== false
}

export function saveStreamPref(stream: boolean): void {
  writeStored(PREF_KEY, { ...readStored<Record<string, unknown>>(PREF_KEY, {}), stream })
}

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
    pending: null,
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
  const saved = readStored<ChatSession[]>(sessionKey(userId), [])
  if (!Array.isArray(saved) || saved.length === 0) return [newSession()]
  // 只认形状对的：缺 messages 的会话渲染出来就是一片空白，不如重建
  const usable = saved.filter((s) => s && typeof s.id === 'string' && Array.isArray(s.messages))
  return usable.length ? usable.slice(0, MAX_SESSIONS) : [newSession()]
}

/**
 * 存盘前把「正在流式」标记清掉。
 *
 * 不清的话，刷新后每条历史消息都会重新逐字播放一遍——历史不是正在发生的事。
 * 正文是完整的，`streaming` 只影响渲染方式。
 */
function save(userId: number, sessions: ChatSession[]): boolean {
  const clean = sessions.slice(0, MAX_SESSIONS).map((s) => ({
    ...s,
    messages: s.messages.map(({ streaming: _streaming, ...rest }) => rest),
  }))
  return writeStored(sessionKey(userId), clean)
}

/** 用第一条用户消息给会话起名，比「新对话」有用 */
function titleFrom(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ')
  return t.length > 16 ? `${t.slice(0, 16)}…` : t
}

/** 对象消息在界面上要显示成一句人能读的话，而不是一串 id */
function objectText(object: ObjectRef): string {
  return `发送了${OBJECT_LABEL[object.kind]}：${object.id}`
}

export interface ChatController {
  sessions: ChatSession[]
  active: ChatSession
  /** 机器人正在「输入」 */
  thinking: boolean
  /** 本地存储是否可写；false 时界面上要说明「本次改动只在当前页面有效」 */
  storageOk: boolean
  send: (text: string) => void
  /** 发一条业务对象消息（需求 5.1） */
  sendObject: (object: ObjectRef, label?: string) => void
  /** 某条消息逐字播放结束，清掉流式标记 */
  markStreamed: (messageId: string) => void
  createSession: () => void
  switchSession: (id: string) => void
  removeSession: (id: string) => void
  reset: () => void
}

export function useChat(userId: number, stream = true): ChatController {
  // 只 load 一次：分成两次 useState 惰性初始化会各自造一个 session，id 对不上
  const [boot] = useState(() => load(userId))
  const [sessions, setSessions] = useState<ChatSession[]>(boot)
  const [activeId, setActiveId] = useState<string>(boot[0].id)
  const [thinking, setThinking] = useState(false)
  const [storageOk, setStorageOk] = useState(true)
  const timers = useRef<number[]>([])
  const activeIdRef = useRef(activeId)
  activeIdRef.current = activeId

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
    setStorageOk(save(userId, sessions))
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

  /**
   * 合并客服的人工回复（需求 2.2）。
   *
   * 客服在另一个界面打字，学员这边不会收到推送——所以订阅运行时数据，
   * 一有新回复就合进当前会话。`agentId` 去重：同一句回复在多次触发时
   * 不会被塞进来两遍。
   */
  useEffect(() => {
    const merge = () => {
      const mine = RUNTIME.agentMessages.filter((m) => m.studentId === userId)
      if (!mine.length) return
      setSessions((prev) => {
        const known = new Set(
          prev.flatMap((s) => s.messages.map((m) => m.agentId).filter(Boolean) as string[]),
        )
        const fresh = mine.filter((m) => !known.has(m.id))
        if (!fresh.length) return prev
        const targetId = activeIdRef.current
        return prev.map((s) => {
          if (s.id !== targetId) return s
          const appended: ChatMessage[] = fresh.map((m) => ({
            id: `ag-${m.id}`,
            role: 'bot' as const,
            text: m.text,
            createdAt: Date.now(),
            agentId: m.id,
            author: m.by,
          }))
          return { ...s, updatedAt: Date.now(), messages: [...s.messages, ...appended] }
        })
      })
    }
    merge()
    return watchRuntime(merge)
  }, [userId])

  const active = useMemo(
    () => sessions.find((s) => s.id === activeId) ?? sessions[0],
    [sessions, activeId],
  )

  /** 一轮对话的公共收尾：追加用户消息 + 延迟追加机器人消息 + 记轨迹 */
  const runTurn = useCallback(
    (userMessage: ChatMessage | null, input: string, object?: ObjectRef) => {
      const session = sessions.find((s) => s.id === activeId) ?? sessions[0]
      const now = Date.now()
      const state = {
        flow: session.flow,
        suspended: session.suspended,
        lastOrderNo: session.lastOrderNo,
        pending: session.pending ?? null,
      }

      // 引擎是同步纯函数，先算出结果再决定「打」多久
      const turn = respond(input, state, userId, object)
      const replyDelay = 380 + Math.min(900, input.length * 18 || 320)
      const shownInput = input || (object ? objectText(object) : '')

      recordTrace({
        userId,
        input: shownInput,
        intent: turn.trace.intent,
        confidence: turn.trace.confidence,
        track: turn.trace.track,
        action: turn.trace.action,
        ms: turn.trace.ms,
        reply: turn.messages.map((m) => m.text).join(' ').slice(0, 80),
      })

      setSessions((prev) =>
        prev.map((s) =>
          s.id === session.id
            ? {
                ...s,
                title: s.messages.some((m) => m.role === 'user') ? s.title : titleFrom(shownInput),
                updatedAt: now,
                pending: turn.pending ?? null,
                messages: userMessage ? [...s.messages, userMessage] : s.messages,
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
          // 需求 5.2：流式模式下逐字呈现，非流式一次到位
          streaming: stream && d.text ? true : undefined,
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
                  pending: turn.pending ?? null,
                  lastOrderNo: turn.lastOrderNo,
                }
              : s,
          ),
        )
        setThinking(false)
      }, replyDelay)

      timers.current.push(timer)
    },
    [activeId, sessions, stream, userId],
  )

  const send = useCallback(
    (text: string) => {
      const content = text.trim()
      if (!content || thinking) return
      const userMessage: ChatMessage = {
        id: nextId(),
        role: 'user',
        text: content,
        createdAt: Date.now(),
      }
      runTurn(userMessage, content)
    },
    [runTurn, thinking],
  )

  const sendObject = useCallback(
    (object: ObjectRef, label?: string) => {
      if (thinking) return
      const userMessage: ChatMessage = {
        id: nextId(),
        role: 'user',
        text: label ? `发送了${OBJECT_LABEL[object.kind]}：${label}` : objectText(object),
        createdAt: Date.now(),
        object,
      }
      runTurn(userMessage, '', object)
    },
    [runTurn, thinking],
  )

  const markStreamed = useCallback((messageId: string) => {
    setSessions((prev) =>
      prev.map((s) => {
        const hit = s.messages.some((m) => m.id === messageId && m.streaming)
        if (!hit) return s
        return {
          ...s,
          messages: s.messages.map((m) => (m.id === messageId ? { ...m, streaming: undefined } : m)),
        }
      }),
    )
  }, [])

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

  return {
    sessions,
    active,
    thinking,
    storageOk,
    send,
    sendObject,
    markStreamed,
    createSession,
    switchSession,
    removeSession,
    reset,
  }
}

/** 会话里正在等用户做的选择，给界面提示用 */
export function pendingHint(pending: PendingChoice | null | undefined): string | null {
  if (!pending) return null
  return pending.kind === 'choose_intent' ? '等你选一件先办' : '等你确认用哪一条'
}
