/**
 * 运营控制台（需求 2.3：维护知识库内容、FAQ 条目和服务流程配置）。
 *
 * 三栏与客服台同构，但内容完全不同：客服台处理的是**人提交的事**，
 * 运营台维护的是**系统拿去答人的东西**。所以这里没有「接单」和「结案」，
 * 只有「改内容」和「看效果」。
 *
 * 四个分区不是并列的功能，而是一条闭环：
 *
 *   待补问题（学员没被答上的句子） → 转成 FAQ 草稿 → 补答案并启用
 *        ↑                                                    ↓
 *        └──────────── 学员端下一次提问就用新答案 ────────────┘
 *
 * 少了最左边那一栏，「维护 FAQ」就退化成凭想象写问答；少了右边那一栏，
 * 改完也不知道有没有生效——这正是需求 6.2（可观测性）与 6.3（准确性）
 * 要解决的事。
 */

import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { Badge, Button, EmptyState } from '@/components/ui/primitives'
import { useOps, dismissUnmatched, promoteUnmatched } from '@/ops/store'
import { canMaintainKb } from '@/ops/access'
import { cn } from '@/lib/cn'
import { relative } from '@/lib/format'
import type { FaqItem, KbArticle, UnmatchedQuery } from '@/chat/types'
import { resetTraces } from '@/chat/trace'
import { ArticleEditor, FaqEditor, FlowEditor, GapPanel, NewArticleButton } from './Editors'
import { FLOW_META, articleStatus, faqStatus } from './labels'
import { TraceDetail, TraceList, useTraces } from './Traces'

type Section = 'faq' | 'kb' | 'flow' | 'gap' | 'trace'

interface SectionSpec {
  key: Section
  label: string
  /** 数字取什么：待办数还是总数，语义不同，不能只看「有多少条」 */
  countKind: 'pending' | 'total'
}

const SECTIONS: SectionSpec[] = [
  { key: 'gap', label: '待补问题', countKind: 'pending' },
  { key: 'faq', label: 'FAQ 条目', countKind: 'total' },
  { key: 'kb', label: '知识库文章', countKind: 'total' },
  { key: 'flow', label: '服务流程', countKind: 'total' },
  // 需求 6.2：改完内容凭什么知道改对了——看真实对话被处理成什么
  { key: 'trace', label: '对话轨迹', countKind: 'total' },
]

export function OpsPage() {
  const { me, signOut } = useAuth()
  const ops = useOps()
  const traces = useTraces()
  const [section, setSection] = useState<Section>('gap')
  const [selected, setSelected] = useState<string | null>(null)

  const allowed = me ? canMaintainKb([me.role]) : false

  /** 待补问题只算「还没处理」的：转成草稿或忽略过的都不该继续占着待办数字 */
  const pendingGaps = useMemo(
    () => ops.unmatched.filter((u) => !u.dismissed && !u.promotedFaqId),
    [ops.unmatched],
  )

  const counts: Record<Section, number> = {
    gap: pendingGaps.length,
    faq: ops.faqs.length,
    kb: ops.articles.length,
    flow: ops.flows.length,
    trace: traces.length,
  }

  const faqList = useMemo(
    () =>
      [...ops.faqs].sort((a, b) => {
        // 草稿排最前：运营打开就要看见「还有哪条没写完」
        const draftA = a.answer.trim() ? 0 : 1
        const draftB = b.answer.trim() ? 0 : 1
        if (draftA !== draftB) return draftB - draftA
        return b.hits - a.hits
      }),
    [ops.faqs],
  )

  const kbList = useMemo(() => [...ops.articles].sort((a, b) => b.hits - a.hits), [ops.articles])

  const gapList = useMemo(
    () =>
      [...ops.unmatched].sort((a, b) => {
        const openA = !a.dismissed && !a.promotedFaqId ? 0 : 1
        const openB = !b.dismissed && !b.promotedFaqId ? 0 : 1
        if (openA !== openB) return openA - openB
        return b.count - a.count
      }),
    [ops.unmatched],
  )

  function goto(next: Section) {
    setSection(next)
    setSelected(null)
  }

  if (!allowed) {
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-board px-6">
        <div className="max-w-[46ch] text-center">
          <div className="text-base text-chalk">这个页面需要运营身份</div>
          <p className="mt-2 text-xs leading-relaxed text-chalk-dim">
            你当前的身份是「{me?.roleName ?? '未登录'}」。
            知识库、FAQ 与流程话术由运营维护（需求 2.3）。
            学员与客服的入口在别处：学员咨询去对话页，客服处理案件去工作台。
          </p>
          <div className="mt-5 flex items-center justify-center gap-2">
            <a href="/chat" className="text-xs text-yellow hover:underline">
              去学员对话 →
            </a>
            <a href="/desk" className="text-xs text-yellow hover:underline">
              去客服工作台 →
            </a>
          </div>
          <Button className="mt-5" onClick={signOut}>
            切换身份
          </Button>
        </div>
      </div>
    )
  }

  const currentFaq = faqList.find((f) => f.id === selected)
  const currentArticle = kbList.find((a) => a.id === selected)
  const currentFlow = ops.flows.find((f) => f.kind === selected)
  const currentGap = gapList.find((u) => u.id === selected)
  const currentTrace = traces.find((t) => t.id === selected)

  return (
    <div className="grid h-[100dvh] grid-cols-1 overflow-hidden bg-board lg:grid-cols-[200px_300px_1fr]">
      {/* 左：分区 */}
      <aside className="hidden min-h-0 flex-col border-r border-rule bg-board-deep/60 lg:flex">
        <div className="border-b border-rule px-4 py-4">
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center border border-yellow/50 text-[11px] text-yellow">
              星
            </span>
            <div className="leading-tight">
              <div className="text-sm text-chalk">运营控制台</div>
              <div className="text-2xs tracking-[0.14em] text-chalk-faint">OPERATIONS</div>
            </div>
          </div>
        </div>

        <nav className="flex flex-col gap-0.5 px-2 py-3">
          {SECTIONS.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => goto(s.key)}
              className={cn(
                'flex items-center justify-between rounded-sm px-2 py-2 text-left text-xs transition-colors',
                section === s.key ? 'bg-white/[0.06] text-chalk' : 'text-chalk-dim hover:bg-white/[0.03]',
              )}
            >
              <span>{s.label}</span>
              <span
                className={cn(
                  'tabular text-2xs',
                  s.countKind === 'pending' && counts[s.key] > 0 ? 'text-yellow' : 'text-chalk-faint',
                )}
              >
                {counts[s.key]}
              </span>
            </button>
          ))}
        </nav>

        <div className="mx-2 mt-2 border-t border-rule-faint pt-3">
          <div className="px-2 text-2xs leading-relaxed text-chalk-faint">
            我改的是「系统拿去答人的内容」：FAQ、知识库、追问话术。
            改完学员端立刻生效，不用重启。
          </div>
        </div>

        <div className="mt-auto border-t border-rule px-3 py-3">
          <div className="text-xs text-chalk">{me?.nickname ?? '未登录'}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {me ? <Badge tone="info">{me.roleName}</Badge> : <Badge tone="plain">无身份</Badge>}
          </div>
          <div className="mt-2 flex items-center gap-3">
            {/* 账户页在治理侧栏之外，这里给一个直接入口，别让人记 URL */}
            <Link to="/account" className="text-2xs text-chalk-faint hover:text-yellow">
              我的账户
            </Link>
            <button
              type="button"
              onClick={signOut}
              className="text-2xs text-chalk-faint hover:text-yellow"
            >
              切换身份 →
            </button>
          </div>
        </div>
      </aside>

      {/* 中：条目列表 */}
      <section className="flex min-h-0 min-w-0 flex-col border-r border-rule bg-board">
        <header className="flex items-center justify-between gap-2 border-b border-rule px-4 py-3">
          <div className="text-sm text-chalk">
            {SECTIONS.find((s) => s.key === section)?.label}
            <span className="ml-2 text-2xs text-chalk-faint">
              {section === 'gap' ? `${pendingGaps.length} 条待处理` : `共 ${counts[section]} 条`}
            </span>
          </div>
          {section === 'kb' ? <NewArticleButton onCreated={(id) => setSelected(id)} /> : null}
          {section === 'trace' && traces.length ? (
            <button
              type="button"
              onClick={() => {
                resetTraces()
                setSelected(null)
              }}
              className="text-2xs text-chalk-faint hover:text-yellow"
            >
              清空轨迹
            </button>
          ) : null}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto" data-testid="ops-list">
          {section === 'faq' ? (
            <RowList
              items={faqList}
              empty={<EmptyState title="还没有 FAQ" hint="从「待补问题」里转一条草稿，就是最省事的起点" />}
              render={(f: FaqItem) => {
                const st = faqStatus(f)
                return {
                  id: f.id,
                  title: f.question,
                  meta: `${f.category} · 命中 ${f.hits} 次`,
                  status: st,
                }
              }}
              selected={selected}
              onSelect={setSelected}
            />
          ) : null}

          {section === 'kb' ? (
            <RowList
              items={kbList}
              empty={<EmptyState title="还没有文章" hint="平台规则、使用指南这类「一段讲清一件事」的内容放这里" />}
              render={(a: KbArticle) => {
                const st = articleStatus(a)
                return {
                  id: a.id,
                  title: a.title,
                  meta: `${a.category} · 命中 ${a.hits} 次`,
                  status: st,
                }
              }}
              selected={selected}
              onSelect={setSelected}
            />
          ) : null}

          {section === 'flow' ? (
            <ul className="divide-y divide-[rgba(232,235,227,0.07)]">
              {ops.flows.map((f) => {
                const meta = FLOW_META[f.kind]
                const customized = Object.keys(f.prompts).length
                return (
                  <li key={f.kind}>
                    <button
                      type="button"
                      onClick={() => setSelected(f.kind)}
                      className={cn(
                        'flex w-full flex-col gap-1 border-l-2 px-4 py-3 text-left transition-colors',
                        selected === f.kind
                          ? 'border-l-yellow bg-white/[0.05]'
                          : 'border-l-transparent hover:bg-white/[0.03]',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-chalk">{meta?.label ?? f.kind}</span>
                        <span className="shrink-0 whitespace-nowrap">
                          <Badge tone={f.enabled ? 'ok' : 'plain'}>{f.enabled ? '启用' : '暂停'}</Badge>
                        </span>
                      </div>
                      <div className="text-2xs text-chalk-faint">
                        {customized > 0 ? `${customized} 处话术已定制` : '全部默认话术'}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : null}

          {section === 'gap' ? (
            gapList.length === 0 ? (
              <div className="px-4 py-10">
                <EmptyState title="没有待补的问题" hint="学员问到没被覆盖的说法时，会自动出现在这里" />
              </div>
            ) : (
              <ul className="divide-y divide-[rgba(232,235,227,0.07)]">
                {gapList.map((u: UnmatchedQuery) => {
                  const done = Boolean(u.dismissed || u.promotedFaqId)
                  return (
                    <li key={u.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(u.id)}
                        className={cn(
                          'flex w-full flex-col gap-1 border-l-2 px-4 py-3 text-left transition-colors',
                          selected === u.id
                            ? 'border-l-yellow bg-white/[0.05]'
                            : 'border-l-transparent hover:bg-white/[0.03]',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className={cn('line-clamp-2 text-xs', done ? 'text-chalk-faint' : 'text-chalk')}>
                            {u.text}
                          </span>
                          <span className="shrink-0 whitespace-nowrap">
                            <Badge tone={u.promotedFaqId ? 'ok' : u.dismissed ? 'plain' : 'warn'}>
                              {u.promotedFaqId ? '已转草稿' : u.dismissed ? '已忽略' : `${u.count} 次`}
                            </Badge>
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-2xs text-chalk-faint">
                          <span className="truncate">学员 #{u.studentId}</span>
                          <span className="shrink-0">{relative(u.lastAt)}</span>
                        </div>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )
          ) : null}

          {section === 'trace' ? (
            <TraceList entries={traces} selected={selected} onSelect={setSelected} />
          ) : null}
        </div>
      </section>

      {/* 右：编辑面板 */}
      <section className="min-h-0 overflow-y-auto bg-board">
        <div className="mx-auto max-w-[640px] px-6 py-6">
          {section === 'faq' ? (
            currentFaq ? (
              <FaqEditor key={currentFaq.id} item={currentFaq} />
            ) : (
              <SectionIntro
                title="FAQ 条目"
                points={[
                  '一句话能答完的制度性问题放这里：退款政策、开票、转班、回放。',
                  '关键词决定学员怎么问能命中；只写学员真的会说的词，别堆同义词。',
                  '停用不删除：命中统计要留着，否则下次不知道这条该不该优化。',
                ]}
                hint="左侧选一条开始编辑"
              />
            )
          ) : null}

          {section === 'kb' ? (
            currentArticle ? (
              <ArticleEditor key={currentArticle.id} item={currentArticle} />
            ) : (
              <SectionIntro
                title="知识库文章"
                points={[
                  '一段讲清一件事的往这里放：平台规则、使用指南、请假办法。',
                  '与 FAQ 的分界是「问题能否穷举」——能列出十种问法的用 FAQ。',
                  '标题原文命中权重最高，标题要写学员会用的说法。',
                ]}
                hint="左侧选一篇开始编辑，或新建"
              />
            )
          ) : null}

          {section === 'flow' ? (
            currentFlow ? (
              <FlowEditor key={currentFlow.kind} config={currentFlow} />
            ) : (
              <SectionIntro
                title="服务流程"
                points={[
                  '流程是学员要走完的多轮任务：查订单、看进度、退款、提工单。',
                  '可改追问话术与启用状态，改完学员端下一句追问就用新话术。',
                  '槽位顺序不开放修改——需求 3.3 的切换与恢复依赖它，改错会导致状态机错乱。',
                ]}
                hint="左侧选一个流程开始配置"
              />
            )
          ) : null}

          {section === 'gap' ? (
            currentGap ? (
              <GapPanel
                item={currentGap}
                onPromote={() => {
                  const draft = promoteUnmatched(currentGap.id)
                  if (!draft) return
                  setSection('faq')
                  setSelected(draft.id)
                }}
                onDismiss={() => dismissUnmatched(currentGap.id)}
                onOpenFaq={(id) => {
                  setSection('faq')
                  setSelected(id)
                }}
              />
            ) : (
              <SectionIntro
                title="待补问题"
                points={[
                  '这里是学员问了、但引擎按当前 FAQ 与知识库答不上来的句子。',
                  '它们不是凭空造的：来自真实对话，同一句问多次只累计次数。',
                  '转成草稿后要自己写答案——草稿默认不启用，学员不会收到空回复。',
                ]}
                hint="左侧选一条查看原话与出现次数"
              />
            )
          ) : null}
          {section === 'trace' ? (
            currentTrace ? (
              <TraceDetail key={currentTrace.id} entry={currentTrace} />
            ) : (
              <SectionIntro
                title="对话轨迹"
                points={[
                  '学员端每一轮问答都会在本地留一条轨迹：说了什么、判成什么意图、走了哪条轨道、做了什么动作、花了多少毫秒。',
                  '改完 FAQ 或话术，回到这里看下一轮的动作有没有从「没听懂」变成「命中 FAQ / 知识库」——这是唯一可信的验证方式。',
                  '轨迹最多保留最近 200 条，存在浏览器本地；它服务于演示与调优，不是审计库。',
                ]}
                hint="左侧选一条看完整过程"
              />
            )
          ) : null}
        </div>
      </section>
    </div>
  )
}

function SectionIntro({ title, points, hint }: { title: string; points: string[]; hint: string }) {
  return (
    <div>
      <div className="text-base text-chalk">{title}</div>
      <ul className="mt-3 flex flex-col gap-2">
        {points.map((p) => (
          <li key={p} className="flex gap-2 text-xs leading-relaxed text-chalk-dim">
            <span className="mt-[6px] h-1 w-1 shrink-0 rounded-full bg-yellow/60" />
            <span>{p}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 border-t border-rule-faint pt-3 text-2xs text-chalk-faint">{hint}</div>
    </div>
  )
}

/** FAQ / 知识库共用的列表行：标题两行截断、状态徽章不换行，与客服台保持一致 */
function RowList<T>({
  items,
  render,
  selected,
  onSelect,
  empty,
}: {
  items: T[]
  render: (item: T) => { id: string; title: string; meta: string; status: { label: string; tone: 'ok' | 'info' | 'warn' | 'danger' | 'plain' } }
  selected: string | null
  onSelect: (id: string) => void
  empty: ReactNode
}) {
  if (items.length === 0) return <div className="px-4 py-10">{empty}</div>
  return (
    <ul className="divide-y divide-[rgba(232,235,227,0.07)]">
      {items.map((item) => {
        const r = render(item)
        return (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => onSelect(r.id)}
              className={cn(
                'flex w-full flex-col gap-1 border-l-2 px-4 py-3 text-left transition-colors',
                selected === r.id
                  ? 'border-l-yellow bg-white/[0.05]'
                  : 'border-l-transparent hover:bg-white/[0.03]',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="line-clamp-2 text-xs text-chalk">{r.title}</span>
                <span className="shrink-0 whitespace-nowrap">
                  <Badge tone={r.status.tone}>{r.status.label}</Badge>
                </span>
              </div>
              <div className="text-2xs text-chalk-faint">{r.meta}</div>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
