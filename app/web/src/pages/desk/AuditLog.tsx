/**
 * 审计日志视图（需求 6.2「工单处理过程应支持日志记录与审计」）。
 *
 * 处理记录本来就存在——每次客服动作都会往案件上追加一条 `CaseNote`。
 * 但那是**按案件**存的：想回答「今天谁做了什么」，得把每个案件逐个点开看一遍，
 * 那不叫审计，叫翻旧账。
 *
 * 这里不制造第二份数据，只把三处 `notes` 摊平成一条按时间倒序的时间线
 * （`auditLog()` 就是这么实现的），任何一条都能跳回原案。
 */

import { useMemo } from 'react'
import { Badge, EmptyState } from '@/components/ui/primitives'
import { auditLog, useDesk, type AuditKind } from '@/desk/store'
import { dateTime, relative } from '@/lib/format'
import { ACTION_LABEL } from './labels'

const KIND_TONE: Record<AuditKind, 'info' | 'warn' | 'plain'> = {
  ticket: 'info',
  refund: 'warn',
  handoff: 'plain',
}

const KIND_LABEL: Record<AuditKind, string> = {
  ticket: '工单',
  refund: '退款',
  handoff: '移交',
}

export function AuditLog({ onOpen }: { onOpen: (kind: AuditKind, id: string) => void }) {
  // 订阅运行时快照：客服这边做了任何动作，日志要立刻反映出来
  const desk = useDesk()
  const entries = useMemo(() => auditLog(), [desk])

  return (
    <div className="flex min-h-0 flex-col bg-board">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-3">
        <div className="text-sm text-chalk">
          审计日志
          <span className="ml-2 text-2xs text-chalk-faint">共 {entries.length} 条</span>
        </div>
        <span className="text-2xs text-chalk-faint">
          工单 / 退款 / 移交的全部处理动作，按时间倒序
        </span>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto" data-testid="audit-log">
        {entries.length === 0 ? (
          <div className="px-4 py-10">
            <EmptyState
              title="还没有任何处理动作"
              hint="接入、指派、跟进、审批、驳回、打款、结案都会在这里留一条记录"
            />
          </div>
        ) : (
          <ul className="divide-y divide-[rgba(232,235,227,0.07)]">
            {entries.map((e, i) => (
              <li key={`${e.at}-${e.targetId}-${i}`}>
                <button
                  type="button"
                  onClick={() => onOpen(e.kind, e.targetId)}
                  className="flex w-full flex-col gap-1 px-4 py-2.5 text-left transition-colors hover:bg-white/[0.025]"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={KIND_TONE[e.kind]} className="shrink-0">
                      {KIND_LABEL[e.kind]}
                    </Badge>
                    <span className="text-xs text-chalk">{ACTION_LABEL[e.action] ?? e.action}</span>
                    <span className="text-2xs text-chalk-faint">{e.by}</span>
                    <span className="ml-auto tabular shrink-0 text-2xs text-chalk-faint">
                      {relative(e.at)}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 text-2xs text-chalk-faint">
                    <span className="shrink-0 font-mono">{e.targetId}</span>
                    <span className="truncate">{e.summary}</span>
                  </div>
                  {e.text ? (
                    <p className="text-xs leading-relaxed text-chalk-dim">{e.text}</p>
                  ) : null}
                  <div className="tabular text-2xs text-chalk-faint">{dateTime(e.at)}</div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
