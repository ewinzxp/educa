/**
 * 对话处理轨迹（需求 6.2「应能追踪每次对话的处理轨迹」）。
 *
 * 一条轨迹记录一轮问答的六件事：谁在问、问了什么、判定成什么意图、走了哪条轨道、
 * 执行了什么动作、花了多少毫秒、回了什么。这六项缺任何一项，出问题时都只能靠猜：
 *
 * - 只有「回复」没有「意图」→ 答错了不知道是识别错还是查询错
 * - 只有「动作」没有「耗时」→ 慢的时候不知道慢在识别还是执行
 * - 不记「轨道」→ 分不清是任务流程里的追问还是一次性问答
 *
 * 存储上限 200 条：演示场景不需要无限历史，但需要「刚才那几轮」能翻出来。
 * 数据落在本地（G-10 的边界），不假装它是审计库。
 */

import { TRACE_KEY, readStored, writeStored } from './persist'
import { stamp } from '@/lib/format'

/** 一轮对话里引擎做过的那件事 */
export type TraceAction =
  | 'clarify' // 意图不明，给入口让用户挑
  | 'unknown' // 没听懂，且没有可给的信息
  | 'answer_course' // 课程咨询直接作答
  | 'answer_faq' // 命中 FAQ / 知识库
  | 'answer_chitchat' // 闲聊兜底
  | 'ask_slot' // 任务流程里追问缺失槽位
  | 'confirm' // 信息齐了，请用户确认
  | 'execute' // 槽位齐了，执行并落单
  | 'switch_flow' // 暂存当前任务、切到新任务
  | 'stay_flow' // 流程内的补充问答，答完回原流程
  | 'resume' // 恢复被暂存的任务
  | 'cancel' // 用户取消当前任务
  | 'conflict' // 与上下文冲突，先澄清
  | 'fallback' // 引擎异常，降级回复
  | 'object' // 业务对象消息直接填槽
  | 'reference' // 用「刚才那个」这类指代，回填上一次的对象

export interface TraceEntry {
  id: string
  /** 本地时间，展示用；不入库所以不追求时区语义 */
  at: string
  userId: number
  /** 用户原话（对象消息会写成「[对象] 班次 xxx」） */
  input: string
  /** 意图判定结果 */
  intent: string
  /** high / low：低置信度的分支必须走澄清，这一栏能看出有没有走对 */
  confidence: 'high' | 'low'
  /** 轨道：进行中的流程（含被暂存的那个），空闲记 idle */
  track: string
  action: TraceAction
  /** 本轮处理耗时（毫秒，performance.now 差值，四舍五入到整数） */
  ms: number
  /** 回复摘要，只留开头，足够定位是哪一句 */
  reply: string
}

const LIMIT = 200

type Listener = () => void
const listeners = new Set<Listener>()

let entries: TraceEntry[] = readStored<TraceEntry[]>(TRACE_KEY, [])

let snapshot: TraceEntry[] = entries
let version = 0

function commit(): void {
  version += 1
  snapshot = entries
  for (const fn of listeners) fn()
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getTraces(): TraceEntry[] {
  return snapshot
}

export function traceVersion(): number {
  return version
}

let seq = 0

/** 记一轮。最新的排在最前，超出上限丢最旧的 */
export function recordTrace(entry: Omit<TraceEntry, 'id' | 'at'>): void {
  seq += 1
  const full: TraceEntry = {
    ...entry,
    id: `T${Date.now().toString(36)}${seq}`,
    // 与库内时间同为 `YYYY-MM-DD HH:mm:ss`：字符串比较即可排序，
    // 界面上的 `relative()` 也才能解析（本地化格式带斜杠，解析不了）
    at: stamp(),
  }
  entries = [full, ...entries].slice(0, LIMIT)
  writeStored(TRACE_KEY, entries)
  commit()
}

/** 清空轨迹。演示前重置、测试之间隔离都用它 */
export function resetTraces(): void {
  entries = []
  writeStored(TRACE_KEY, entries)
  commit()
}
