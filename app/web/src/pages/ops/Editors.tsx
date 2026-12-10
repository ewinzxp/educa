/**
 * 运营控制台的四个编辑面板。
 *
 * 一条贯穿的约束：**运营看到的每个可编辑字段，学员端都是真的在读**。
 * 所以每个面板底部都写清「改完会怎样」——运营不需要靠猜来判断自己动了什么。
 */

import { useState } from 'react'
import { Badge, Button, Field, Input, KeyValue, Select, Switch, Textarea } from '@/components/ui/primitives'
import { useToast } from '@/components/ui/Toast'
import type { FaqCategory, FaqItem, FlowConfig, FlowKind, KbArticle, KbCategory, UnmatchedQuery } from '@/chat/types'
import { defaultFlowPrompts } from '@/chat/engine'
import { createArticle, saveArticle, saveFaq, saveFlow, parseKeywords, toggleArticle, toggleFaq } from '@/ops/store'
import { relative } from '@/lib/format'
import { SLOT_LABEL, articleStatus, faqStatus } from './labels'

const FAQ_CATEGORIES: FaqCategory[] = ['退款政策', '开课政策', '发票财务', '学习服务']
const KB_CATEGORIES: KbCategory[] = ['平台规则', '使用指南', '常见问题']

// ---------------------------------------------------------------- FAQ

export function FaqEditor({ item }: { item: FaqItem }) {
  const toast = useToast()
  const [question, setQuestion] = useState(item.question)
  const [answer, setAnswer] = useState(item.answer)
  const [category, setCategory] = useState<FaqCategory>(item.category)
  const [keywordText, setKeywordText] = useState(item.keywords.join('、'))
  const [enabled, setEnabled] = useState(item.enabled)
  const [error, setError] = useState<string | null>(null)

  const status = faqStatus(item)
  const dirty =
    question !== item.question ||
    answer !== item.answer ||
    category !== item.category ||
    keywordText !== item.keywords.join('、') ||
    enabled !== item.enabled

  function submit() {
    const keywords = parseKeywords(keywordText)
    if (!question.trim()) return setError('规范问法不能为空——列表里靠它认出这条')
    if (keywords.length === 0) return setError('至少填一个关键词，否则学员永远匹配不到这条')
    // 空答案 + 启用 = 学员问到时收到一条空回复。这类「配置能存但跑起来是错的」
    // 组合必须在保存时拦住，而不是等学员投诉。
    if (enabled && !answer.trim()) return setError('答案还是空的。补上答案再启用，或者先存成草稿')
    setError(null)
    saveFaq(item.id, { question: question.trim(), answer: answer.trim(), category, keywords, enabled })
    toast.push(enabled ? `已保存，学员端即刻生效` : `已保存为${answer.trim() ? '下线' : '草稿'}状态`, 'ok')
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={status.tone}>{status.label}</Badge>
        <span className="text-2xs text-chalk-faint">{item.id}</span>
        <span className="text-2xs text-chalk-faint">命中 {item.hits} 次</span>
        <span className="text-2xs text-chalk-faint">更新于 {item.updatedAt}</span>
      </div>

      <Field label="规范问法" htmlFor="faq-question" hint="给运营看的一句话说法；学员怎么问由下面的关键词决定">
        <Input id="faq-question" value={question} onChange={(e) => setQuestion(e.target.value)} />
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="分类" htmlFor="faq-category">
          <Select id="faq-category" value={category} onChange={(e) => setCategory(e.target.value as FaqCategory)}>
            {FAQ_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="启用" hint="下线后学员端不再匹配，但命中统计保留">
          <div className="flex h-8 items-center gap-2">
            <Switch checked={enabled} onChange={setEnabled} label="启用该 FAQ" />
            <span className="text-xs text-chalk-dim">{enabled ? '学员端可命中' : '学员端匹配不到'}</span>
          </div>
        </Field>
      </div>

      <Field
        label="关键词"
        htmlFor="faq-keywords"
        hint="用顿号或逗号分隔。命中任一即匹配；只写学员真的会说的词"
      >
        <Input id="faq-keywords" value={keywordText} onChange={(e) => setKeywordText(e.target.value)} />
      </Field>

      <Field label="答案" htmlFor="faq-answer" hint="直接原样回复给学员，不要写「请联系客服」这类空话">
        <Textarea
          id="faq-answer"
          rows={7}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="例如：开课前 7 天（含）可全额退……"
        />
      </Field>

      {error ? <div className="text-xs text-seal">{error}</div> : null}

      <div className="flex items-center gap-2">
        <Button variant="primary" onClick={submit} disabled={!dirty}>
          保存
        </Button>
        <Button
          variant="quiet"
          onClick={() => {
            setQuestion(item.question)
            setAnswer(item.answer)
            setCategory(item.category)
            setKeywordText(item.keywords.join('、'))
            setEnabled(item.enabled)
            setError(null)
          }}
          disabled={!dirty}
        >
          放弃修改
        </Button>
        <Button variant="quiet" onClick={() => toggleFaq(item.id)}>
          {item.enabled ? '下线' : '启用'}
        </Button>
      </div>

      <p className="border-t border-rule-faint pt-3 text-2xs leading-relaxed text-chalk-faint">
        保存后学员端下一次提问就用新答案，不需要重启前端。反过来也成立：
        停用一条 FAQ，学员问相关问题时立刻变成「没听懂」并进入待补问题队列。
      </p>
    </div>
  )
}

// ---------------------------------------------------------------- 知识库

export function ArticleEditor({ item }: { item: KbArticle }) {
  const toast = useToast()
  const [title, setTitle] = useState(item.title)
  const [body, setBody] = useState(item.body)
  const [category, setCategory] = useState<KbCategory>(item.category)
  const [keywordText, setKeywordText] = useState(item.keywords.join('、'))
  const [enabled, setEnabled] = useState(item.enabled)
  const [error, setError] = useState<string | null>(null)

  const status = articleStatus(item)
  const dirty =
    title !== item.title ||
    body !== item.body ||
    category !== item.category ||
    keywordText !== item.keywords.join('、') ||
    enabled !== item.enabled

  function submit() {
    const keywords = parseKeywords(keywordText)
    if (!title.trim()) return setError('标题不能为空')
    if (!body.trim()) return setError('正文不能为空——学员匹配到文章后看到的就是这段')
    if (keywords.length === 0) return setError('至少填一个关键词，否则只能靠标题原文命中')
    setError(null)
    saveArticle(item.id, { title: title.trim(), body: body.trim(), category, keywords, enabled })
    toast.push('已保存，学员端即刻生效', 'ok')
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={status.tone}>{status.label}</Badge>
        <span className="text-2xs text-chalk-faint">{item.id}</span>
        <span className="text-2xs text-chalk-faint">命中 {item.hits} 次</span>
        <span className="text-2xs text-chalk-faint">更新于 {item.updatedAt}</span>
      </div>

      <Field label="标题" htmlFor="kb-title" hint="标题原文命中权重最高：学员问「使用指南」就会命中下面这篇">
        <Input id="kb-title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="分类" htmlFor="kb-category">
          <Select id="kb-category" value={category} onChange={(e) => setCategory(e.target.value as KbCategory)}>
            {KB_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="发布" hint="下线后不再被检索到">
          <div className="flex h-8 items-center gap-2">
            <Switch checked={enabled} onChange={setEnabled} label="发布该文章" />
            <span className="text-xs text-chalk-dim">{enabled ? '可被检索' : '不参与检索'}</span>
          </div>
        </Field>
      </div>

      <Field label="检索关键词" htmlFor="kb-keywords" hint="用顿号或逗号分隔，补充标题里没有但学员会用的说法">
        <Input id="kb-keywords" value={keywordText} onChange={(e) => setKeywordText(e.target.value)} />
      </Field>

      <Field label="正文" htmlFor="kb-body" hint="按换行分段展示。与 FAQ 的分界：FAQ 是一句话能答完的，文章是一段讲清一件事的">
        <Textarea id="kb-body" rows={10} value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>

      {error ? <div className="text-xs text-seal">{error}</div> : null}

      <div className="flex items-center gap-2">
        <Button variant="primary" onClick={submit} disabled={!dirty}>
          保存
        </Button>
        <Button variant="quiet" onClick={() => toggleArticle(item.id)}>
          {item.enabled ? '下线' : '发布'}
        </Button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- 流程配置

/** 从引擎取默认话术——运营要看到「我不改的话，学员收到的是什么」 */
function defaultPrompts(kind: FlowKind): Record<string, string> {
  return defaultFlowPrompts(kind)
}

export function FlowEditor({ config }: { config: FlowConfig }) {
  const toast = useToast()
  const meta = { order: '查询订单', progress: '学习进度', refund: '退款申请', ticket: '提交工单' }[config.kind]
  const defaults = defaultPrompts(config.kind)
  const slots = Object.keys(defaults)

  const [draft, setDraft] = useState<Record<string, string>>(() => ({ ...config.prompts }))
  const [enabled, setEnabled] = useState(config.enabled)

  const customized = Object.keys(config.prompts).length
  const dirty =
    enabled !== config.enabled ||
    JSON.stringify(draft) !== JSON.stringify(Object.fromEntries(Object.entries(config.prompts)))

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={config.enabled ? 'ok' : 'plain'}>{config.enabled ? '已启用' : '已暂停'}</Badge>
        <span className="text-2xs text-chalk-faint">
          {customized > 0 ? `${customized} 处话术已定制` : '全部使用系统默认话术'}
        </span>
        <span className="text-2xs text-chalk-faint">更新于 {config.updatedAt}</span>
      </div>

      <Field label="流程状态" hint="暂停后学员提到这件事会被告知暂停受理，并引导去提交工单">
        <div className="flex h-8 items-center gap-2">
          <Switch checked={enabled} onChange={setEnabled} label="启用该流程" />
          <span className="text-xs text-chalk-dim">{enabled ? '正常受理' : '暂停受理'}</span>
        </div>
      </Field>

      <div className="flex flex-col gap-4">
        {slots.map((slot) => (
          <div key={slot} className="rounded-sm border border-rule-faint p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs text-chalk">{SLOT_LABEL[slot] ?? slot}</span>
              {draft[slot]?.trim() ? <Badge tone="info">已定制</Badge> : <Badge tone="plain">默认</Badge>}
            </div>
            <div className="mb-2 rounded-sm bg-white/[0.02] px-2 py-1.5 text-2xs leading-relaxed text-chalk-faint">
              系统默认：{defaults[slot]}
            </div>
            <Textarea
              rows={2}
              aria-label={`${SLOT_LABEL[slot] ?? slot} 追问话术`}
              value={draft[slot] ?? ''}
              placeholder="留空表示继续用系统默认话术"
              onChange={(e) => setDraft((prev) => ({ ...prev, [slot]: e.target.value }))}
            />
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="primary"
          disabled={!dirty}
          onClick={() => {
            saveFlow(config.kind, draft, enabled)
            toast.push(`「${meta}」配置已保存，学员端即刻生效`, 'ok')
          }}
        >
          保存
        </Button>
        <Button variant="quiet" onClick={() => setDraft({})} disabled={!customized}>
          全部恢复默认
        </Button>
      </div>

      <p className="border-t border-rule-faint pt-3 text-2xs leading-relaxed text-chalk-faint">
        这里只开放追问话术与启用状态。槽位顺序与确认规则不开放修改：
        需求 3.3 的流程切换、恢复与取消都依赖这套顺序，改错会让对话状态机错乱，
        那不是配置能兜住的改动，得改代码。
      </p>
    </div>
  )
}

// ---------------------------------------------------------------- 待补问题

export function GapPanel({
  item,
  onPromote,
  onDismiss,
  onOpenFaq,
}: {
  item: UnmatchedQuery
  onPromote: () => void
  onDismiss: () => void
  onOpenFaq: (id: string) => void
}) {
  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-sm border border-rule-faint bg-white/[0.02] px-4 py-3">
        <div className="text-2xs uppercase tracking-[0.1em] text-chalk-faint">学员原话</div>
        <div className="mt-1 text-base leading-relaxed text-chalk">{item.text}</div>
      </div>

      <KeyValue
        items={[
          { k: '被问到', v: `${item.count} 次` },
          { k: '首次', v: item.firstAt },
          { k: '最近', v: `${item.lastAt}（${relative(item.lastAt)}）` },
          { k: '首次提问学员', v: `#${item.studentId}` },
        ]}
      />

      {item.promotedFaqId ? (
        <div className="rounded-sm border border-yellow/30 bg-yellow/[0.04] px-3 py-2.5">
          <div className="text-xs text-chalk">
            已生成 FAQ 草稿 <span className="tabular text-yellow">{item.promotedFaqId}</span>
          </div>
          <div className="mt-1 text-2xs text-chalk-faint">
            草稿默认不启用、答案为空——补上答案再启用，学员端才会开始用这条作答。
          </div>
          <Button size="sm" variant="quiet" className="mt-2" onClick={() => onOpenFaq(item.promotedFaqId!)}>
            去补答案 →
          </Button>
        </div>
      ) : item.dismissed ? (
        <div className="text-2xs text-chalk-faint">已忽略：这条不打算做成 FAQ（例如与业务无关的闲聊）。</div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={onPromote}>
            转成 FAQ 草稿
          </Button>
          <Button variant="quiet" onClick={onDismiss}>
            忽略
          </Button>
          <span className="text-2xs text-chalk-faint">转草稿只建骨架，答案要你来写</span>
        </div>
      )}

      <p className="border-t border-rule-faint pt-3 text-2xs leading-relaxed text-chalk-faint">
        这些句子是学员真实问过、但引擎按当前 FAQ 与知识库答不上来的。
        需求 6.3 要求「FAQ 检索优先返回最匹配的内容」——补进去就是最直接的改进，
        补完学员再问同一句，就会拿到你写的答案。
      </p>
    </div>
  )
}

// ---------------------------------------------------------------- 新建文章

export function NewArticleButton({ onCreated }: { onCreated: (id: string) => void }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [category, setCategory] = useState<KbCategory>('使用指南')
  const [keywordText, setKeywordText] = useState('')

  if (!open) {
    return (
      <Button size="sm" variant="quiet" onClick={() => setOpen(true)}>
        + 新建文章
      </Button>
    )
  }

  function submit() {
    const keywords = parseKeywords(keywordText)
    if (!title.trim() || !body.trim() || keywords.length === 0) {
      toast.push('标题、正文、关键词都要填', 'danger')
      return
    }
    const created = createArticle({ title: title.trim(), category, body: body.trim(), keywords })
    onCreated(created.id)
    setOpen(false)
    setTitle('')
    setBody('')
    setKeywordText('')
    toast.push('已创建并发布', 'ok')
  }

  return (
    <div className="w-full">
      <div className="flex flex-col gap-3">
        <Field label="标题">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：请假与补课办法" />
        </Field>
        <Field label="分类" htmlFor="kb-category">
          <Select id="kb-category" value={category} onChange={(e) => setCategory(e.target.value as KbCategory)}>
            {KB_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="关键词" htmlFor="new-kb-keywords" hint="顿号或逗号分隔">
          <Input id="new-kb-keywords" value={keywordText} onChange={(e) => setKeywordText(e.target.value)} />
        </Field>
        <Field label="正文" htmlFor="new-kb-body">
          <Textarea id="new-kb-body" rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="primary" onClick={submit}>
            创建
          </Button>
          <Button size="sm" variant="quiet" onClick={() => setOpen(false)}>
            取消
          </Button>
        </div>
      </div>
    </div>
  )
}
