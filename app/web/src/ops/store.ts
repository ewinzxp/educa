/**
 * 运营控制台的数据层（需求 2.3：维护知识库内容、FAQ 条目和服务流程配置）。
 *
 * 与客服台共用同一条原则：**一份事实，多个界面**。FAQ、知识库文章、流程配置
 * 都存在 `chat/data.ts` 的 `RUNTIME` 里，学员端读它来作答，运营台改它来维护。
 * 这里不存第二份——否则改完 FAQ 学员端还是旧答案，这个功能就等于没做。
 *
 * 为什么没有 `deleteFaq`：条目带着命中统计（`hits`），删掉就丢了「这句话
 * 到底有多少人在问」的证据。运营要下线用 `enabled: false`，学员端立刻匹配不到，
 * 但历史数字还在。这是知识库类系统的常规做法——下线不是删除。
 */

import { useSyncExternalStore } from 'react'
import { RUNTIME, persistRuntime, watchRuntime } from '@/chat/data'
import type { FaqCategory, FaqItem, FlowConfig, FlowKind, KbArticle, KbCategory, UnmatchedQuery } from '@/chat/types'
import { stamp } from '@/lib/format'

export interface OpsSnapshot {
  /** 每次变更 +1，仅用于让快照换引用 */
  version: number
  faqs: FaqItem[]
  articles: KbArticle[]
  flows: FlowConfig[]
  unmatched: UnmatchedQuery[]
}

let version = 0
const listeners = new Set<() => void>()

function build(): OpsSnapshot {
  return {
    version,
    faqs: [...RUNTIME.faqs],
    articles: [...RUNTIME.articles],
    flows: [...RUNTIME.flowConfigs],
    unmatched: [...RUNTIME.unmatched],
  }
}

let snapshot = build()

function commit(): void {
  version += 1
  // 运营改动也要活过刷新：改完 FAQ 关掉页面再回来，答案还是新的
  persistRuntime()
  snapshot = build()
  for (const fn of listeners) fn()
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getSnapshot(): OpsSnapshot {
  return snapshot
}

export function useOps(): OpsSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

/**
 * 学员端每次提问命中 FAQ / 知识库都会让 `hits` +1 并调 `markRuntimeDirty`，
 * 运营台的列表要跟着换引用——否则运营看着「命中 0 次」去改一条其实很热的条目。
 */
watchRuntime(() => {
  version += 1
  snapshot = build()
  for (const fn of listeners) fn()
})

function replace<T>(list: T[], index: number, next: T): void {
  list[index] = next
}

// ---------------------------------------------------------------- FAQ

export type FaqPatch = Partial<Pick<FaqItem, 'question' | 'answer' | 'keywords' | 'category' | 'enabled'>>

export function saveFaq(id: string, patch: FaqPatch): void {
  const i = RUNTIME.faqs.findIndex((f) => f.id === id)
  if (i < 0) return
  replace(RUNTIME.faqs, i, { ...RUNTIME.faqs[i], ...patch, updatedAt: stamp() })
  commit()
}

export function toggleFaq(id: string): void {
  const i = RUNTIME.faqs.findIndex((f) => f.id === id)
  if (i < 0) return
  const f = RUNTIME.faqs[i]
  replace(RUNTIME.faqs, i, { ...f, enabled: !f.enabled, updatedAt: stamp() })
  commit()
}

/** 关键词统一按中英文逗号/顿号/空格切开，顺手去重去空——运营手输时不会规整 */
export function parseKeywords(input: string): string[] {
  return Array.from(
    new Set(
      input
        .split(/[,，、\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  )
}

function nextFaqId(): string {
  const max = RUNTIME.faqs.reduce((acc, f) => {
    const n = Number(f.id.replace('FAQ', ''))
    return Number.isFinite(n) && n > acc ? n : acc
  }, 0)
  return `FAQ${String(max + 1).padStart(3, '0')}`
}

/** 按原话猜一个分类，省掉「转草稿」时必然要点的那个下拉框（运营随后可改） */
export function guessCategory(text: string): FaqCategory {
  if (/发票|开票|报销|专票/.test(text)) return '发票财务'
  if (/退|费|钱/.test(text)) return '退款政策'
  if (/开课|班次|转班|改期|学费|价格/.test(text)) return '开课政策'
  return '学习服务'
}

/**
 * 把一条漏答的问句转成 FAQ 草稿。
 *
 * 刻意建成**未启用、答案为空**的草稿：漏答的问句只说明「有人在问」，
 * 正确答案得运营来写。自动填一句「我们会尽快回复」然后启用，只是把漏答
 * 换了个地方——学员照样得不到答案，运营还以为处理完了。
 */
export function promoteUnmatched(id: string): FaqItem | null {
  const i = RUNTIME.unmatched.findIndex((u) => u.id === id)
  if (i < 0) return null
  const u = RUNTIME.unmatched[i]
  if (u.promotedFaqId) return RUNTIME.faqs.find((f) => f.id === u.promotedFaqId) ?? null

  const draft: FaqItem = {
    id: nextFaqId(),
    category: guessCategory(u.text),
    question: u.text,
    answer: '',
    // 关键词刻意留空，而不是把整句原话塞进去：学员不会整句复述「能不能分期付款」，
    // 拿整句当关键词等于永远匹配不到。留空逼运营去想「学员到底会怎么说」。
    keywords: [],
    enabled: false,
    hits: 0,
    updatedAt: stamp(),
  }
  RUNTIME.faqs.push(draft)
  replace(RUNTIME.unmatched, i, { ...u, promotedFaqId: draft.id })
  commit()
  return draft
}

export function dismissUnmatched(id: string): void {
  const i = RUNTIME.unmatched.findIndex((u) => u.id === id)
  if (i < 0) return
  replace(RUNTIME.unmatched, i, { ...RUNTIME.unmatched[i], dismissed: true })
  commit()
}

// ---------------------------------------------------------------- 知识库

export type ArticlePatch = Partial<Pick<KbArticle, 'title' | 'body' | 'keywords' | 'category' | 'enabled'>>

export function saveArticle(id: string, patch: ArticlePatch): void {
  const i = RUNTIME.articles.findIndex((a) => a.id === id)
  if (i < 0) return
  replace(RUNTIME.articles, i, { ...RUNTIME.articles[i], ...patch, updatedAt: stamp() })
  commit()
}

export function toggleArticle(id: string): void {
  const i = RUNTIME.articles.findIndex((a) => a.id === id)
  if (i < 0) return
  const a = RUNTIME.articles[i]
  replace(RUNTIME.articles, i, { ...a, enabled: !a.enabled, updatedAt: stamp() })
  commit()
}

export function createArticle(input: { title: string; category: KbCategory; body: string; keywords: string[] }): KbArticle {
  const max = RUNTIME.articles.reduce((acc, a) => {
    const n = Number(a.id.replace('KB', ''))
    return Number.isFinite(n) && n > acc ? n : acc
  }, 0)
  const created: KbArticle = {
    id: `KB${String(max + 1).padStart(3, '0')}`,
    title: input.title,
    category: input.category,
    body: input.body,
    keywords: input.keywords,
    enabled: true,
    hits: 0,
    updatedAt: stamp(),
  }
  RUNTIME.articles.push(created)
  commit()
  return created
}

// ---------------------------------------------------------------- 流程配置

/**
 * 保存流程配置。
 *
 * `prompts` 只存覆盖项：传空串表示「恢复默认」，这里把它剔掉，而不是存一个
 * 空字符串——空话术会让学员端追问时出现一片空白，比默认话术糟得多。
 */
export function saveFlow(kind: FlowKind, prompts: Record<string, string>, enabled: boolean): void {
  const i = RUNTIME.flowConfigs.findIndex((f) => f.kind === kind)
  const cleaned: FlowConfig['prompts'] = {}
  for (const [slot, text] of Object.entries(prompts)) {
    if (text.trim()) cleaned[slot as keyof FlowConfig['prompts']] = text.trim()
  }
  const next: FlowConfig = { kind, prompts: cleaned, enabled, updatedAt: stamp() }
  if (i < 0) RUNTIME.flowConfigs.push(next)
  else replace(RUNTIME.flowConfigs, i, next)
  commit()
}

export function toggleFlow(kind: FlowKind): void {
  const i = RUNTIME.flowConfigs.findIndex((f) => f.kind === kind)
  if (i < 0) return
  const f = RUNTIME.flowConfigs[i]
  replace(RUNTIME.flowConfigs, i, { ...f, enabled: !f.enabled, updatedAt: stamp() })
  commit()
}

// ---------------------------------------------------------------- 复位

/**
 * 复位到种子状态，仅供测试与演示用。
 *
 * FAQ 与文章都是深拷贝还原：`keywords` 是数组，浅拷贝会让上一个用例改过的
 * 关键词泄漏到下一个用例里。
 */
const SEED = JSON.parse(
  JSON.stringify({
    faqs: RUNTIME.faqs,
    articles: RUNTIME.articles,
    flows: RUNTIME.flowConfigs,
    unmatched: RUNTIME.unmatched,
  }),
) as Pick<OpsSnapshot, 'faqs' | 'articles' | 'flows' | 'unmatched'>

export function resetOps(): void {
  const deep = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T
  RUNTIME.faqs.splice(0, RUNTIME.faqs.length, ...deep(SEED.faqs))
  RUNTIME.articles.splice(0, RUNTIME.articles.length, ...deep(SEED.articles))
  RUNTIME.flowConfigs.splice(0, RUNTIME.flowConfigs.length, ...deep(SEED.flows))
  RUNTIME.unmatched.splice(0, RUNTIME.unmatched.length, ...deep(SEED.unmatched))
  commit()
}
