/**
 * 对话轨迹（需求 6.2「应能追踪每次对话的处理轨迹」）。
 *
 * 运营改完 FAQ 或话术，凭什么知道改对了？只能看学员下一句被处理成什么。
 * 一条轨迹回答六个问题：谁问的、问了什么、判成什么意图、走了哪条轨道、
 * 做了什么动作、花了多少毫秒、回了什么。
 *
 * 这里只读不写——轨迹由学员端 `useChat` 在每一轮结束时写入，运营台负责翻。
 */

import { useSyncExternalStore } from 'react'
import { Badge, EmptyState, KeyValue } from '@/components/ui/primitives'
import { getTraces, subscribe, type TraceAction, type TraceEntry } from '@/chat/trace'
import { dateTime, relative } from '@/lib/format'
import { cn } from '@/lib/cn'

/** 动作的中文名：轨迹里存的是机器码，运营看的是「他做了什么」 */
export const TRACE_ACTION_LABEL: Record<TraceAction, string> = {
  clarify: '意图不明·给入口',
  unknown: '没听懂',
  answer_course: '答课程咨询',
  answer_faq: '命中 FAQ / 知识库',
  answer_chitchat: '闲聊兜底',
  ask_slot: '追问缺失信息',
  confirm: '请用户确认',
  execute: '执行并落单',
  switch_flow: '暂存并切换任务',
  stay_flow: '流程内补充问答',
  resume: '恢复暂存任务',
  cancel: '取消当前任务',
  conflict: '上下文冲突·澄清',
  fallback: '引擎降级',
  object: '业务对象消息',
  reference: '指代回填',
}

/** 动作的好坏：答上了、还是把活推给了人。运营一眼要能分出来 */
const ACTION_TONE: Partial<Record<TraceAction, 'ok' | 'warn' | 'danger' | 'info' | 'plain'>> = {
  answer_faq: 'ok',
  answer_course: 'ok',
  answer_chitchat: 'plain',
  execute: 'ok',
  object: 'ok',
  reference: 'ok',
  ask_slot: 'info',
  confirm: 'info',
  stay_flow: 'info',
  switch_flow: 'info',
  resume: 'info',
  clarify: 'warn',
  conflict: 'warn',
  unknown: 'danger',
  fallback: 'danger',
  cancel: 'plain',
}

export function useTraces(): TraceEntry[] {
  return useSyncExternalStore(subscribe, getTraces, getTraces)
}

export function TraceList({
  entries,
  selected,
  onSelect,
}: {
  entries: TraceEntry[]
  selected: string | null
  onSelect: (id: string) => void
}) {
  if (!entries.length) {
    return (
      <div className="px-4 py-10">
        <EmptyState
          title="还没有对话轨迹"
          hint="去学员端问几句，每一轮的处理过程都会记在这里"
        />
      </div>
    )
  }
  return (
    <ul className="divide-y divide-[rgba(232,235,227,0.07)]">
      {entries.map((e) => (
        <li key={e.id}>
          <button
            type="button"
            onClick={() => onSelect(e.id)}
            className={cn(
              'flex w-full flex-col gap-1 border-l-2 px-4 py-3 text-left transition-colors',
              selected === e.id
                ? 'border-l-yellow bg-white/[0.05]'
                : 'border-l-transparent hover:bg-white/[0.03]',
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="line-clamp-2 min-w-0 text-xs text-chalk">{e.input}</span>
              <span className="shrink-0 whitespace-nowrap">
                <Badge tone={ACTION_TONE[e.action] ?? 'plain'}>
                  {TRACE_ACTION_LABEL[e.action] ?? e.action}
                </Badge>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-2xs text-chalk-faint">
              <span className="truncate">
                学员 #{e.userId} · {e.intent || '无意图'}
              </span>
              <span className="tabular shrink-0">
                {e.ms} ms · {relative(e.at)}
              </span>
            </div>
          </button>
        </li>
      ))}
    </ul>
  )
}

export function TraceDetail({ entry }: { entry: TraceEntry }) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={ACTION_TONE[entry.action] ?? 'plain'}>
            {TRACE_ACTION_LABEL[entry.action] ?? entry.action}
          </Badge>
          <span className="text-sm text-chalk">{entry.intent || '未识别出意图'}</span>
          <Badge tone={entry.confidence === 'high' ? 'ok' : 'warn'}>
            {entry.confidence === 'high' ? '高置信' : '低置信'}
          </Badge>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-chalk-dim">{entry.input}</p>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="text-2xs uppercase tracking-[0.14em] text-chalk-faint">这一轮发生了什么</h3>
        <KeyValue
          columns={2}
          items={[
            { k: '意图', v: entry.intent || '—' },
            { k: '置信度', v: entry.confidence === 'high' ? '高' : '低' },
            { k: '轨道', v: entry.track },
            { k: '动作', v: TRACE_ACTION_LABEL[entry.action] ?? entry.action },
            { k: '耗时', v: <span className="tabular">{entry.ms} ms</span> },
            { k: '时间', v: dateTime(entry.at) },
          ]}
        />
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-2xs uppercase tracking-[0.14em] text-chalk-faint">回复内容</h3>
        <p className="border border-rule bg-board-deep/40 p-3 text-xs leading-relaxed text-chalk">
          {entry.reply || '（这一轮没有文本回复）'}
        </p>
        {entry.reply.endsWith('…') || entry.reply.length >= 80 ? (
          <p className="text-2xs text-chalk-faint">回复按 80 字截断保存，完整内容在学员端会话里。</p>
        ) : null}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-2xs uppercase tracking-[0.14em] text-chalk-faint">怎么读这一条</h3>
        <ul className="flex flex-col gap-1.5 text-xs leading-relaxed text-chalk-dim">
          {entry.action === 'unknown' ? (
            <li>没听懂：说明这条说法没有任何规则接住，去「待补问题」看有没有同义的说法需要补 FAQ。</li>
          ) : null}
          {entry.action === 'clarify' ? (
            <li>低置信澄清：引擎不敢猜，给了入口让学员挑。若这类很多，说明关键词写得太宽。</li>
          ) : null}
          {entry.action === 'fallback' ? (
            <li>降级：引擎这一轮异常了，回复是兜底话术。这是缺陷信号，不是正常分支。</li>
          ) : null}
          {entry.action === 'answer_faq' ? (
            <li>命中 FAQ / 知识库：这一条对应内容里的关键词或正文命中了，改内容会影响这里的分布。</li>
          ) : null}
          {entry.action === 'ask_slot' || entry.action === 'confirm' || entry.action === 'execute' ? (
            <li>任务流程：追问、确认、执行三种动作构成一条多轮任务的骨架。</li>
          ) : null}
          {entry.ms > 200 ? (
            <li>耗时偏高：{entry.ms} ms 超过 200 ms，检查是不是命中了很长的知识库正文。</li>
          ) : null}
          {entry.ms <= 200 ? <li>耗时正常：纯规则匹配，一般在个位数到几十毫秒。</li> : null}
        </ul>
      </section>
    </div>
  )
}
