import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'
import { cn } from '@/lib/cn'
import type { ApiError } from '@/api/client'

/* ───────────────────────── Button ───────────────────────── */

type ButtonVariant = 'primary' | 'default' | 'quiet' | 'danger'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: 'sm' | 'md'
  loading?: boolean
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-yellow text-board border-yellow hover:bg-yellow-dim hover:border-yellow-dim',
  default: 'border-rule bg-transparent text-chalk hover:bg-white/[0.04] hover:border-rule',
  quiet: 'border-transparent bg-transparent text-chalk-dim hover:text-chalk hover:bg-white/[0.03]',
  danger: 'border-seal/45 bg-transparent text-seal hover:bg-seal/10',
}

export function Button({
  variant = 'default',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-sm border text-sm transition-all duration-150',
        'active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100',
        size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3',
        BUTTON_VARIANTS[variant],
        className,
      )}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  )
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block h-3 w-3 animate-spin rounded-full border border-current border-t-transparent',
        className,
      )}
    />
  )
}

/* ───────────────────────── Badge ───────────────────────── */

type BadgeTone = 'ok' | 'warn' | 'danger' | 'plain' | 'info'

const BADGE_TONES: Record<BadgeTone, string> = {
  ok: 'text-jade border-jade/40 bg-jade/10',
  warn: 'text-yellow border-yellow/40 bg-yellow/10',
  danger: 'text-seal border-seal/45 bg-seal/10',
  plain: 'text-chalk-faint border-rule bg-transparent',
  info: 'text-chalk-dim border-rule bg-white/[0.03]',
}

export function Badge({
  tone = 'plain',
  children,
  className,
}: {
  tone?: BadgeTone
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-2xs tracking-[0.02em]',
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

/* ───────────────────────── 表单 ───────────────────────── */

interface FieldProps {
  label: string
  htmlFor?: string
  hint?: string
  error?: string | null
  required?: boolean
  children: ReactNode
  className?: string
}

export function Field({ label, htmlFor, hint, error, required, children, className }: FieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {/*
        必填星号用 CSS 伪元素而不是真实文本节点：
        否则它会被算进 label 的可访问名称（"角色*"），屏幕阅读器会读成角色星号。
      */}
      <label
        htmlFor={htmlFor}
        className="text-xs text-chalk-dim"
        data-required={required ? 'true' : undefined}
      >
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-2xs text-seal" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-2xs text-chalk-faint">{hint}</p>
      ) : null}
    </div>
  )
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={cn('field', className)} />
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={cn('field cursor-pointer pr-6', className)}>
      {children}
    </select>
  )
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={cn('field min-h-[64px] resize-y', className)} />
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-4 w-8 shrink-0 rounded-full border transition-colors duration-200',
        checked ? 'border-yellow/60 bg-yellow/30' : 'border-rule bg-board-deep',
        disabled && 'cursor-not-allowed opacity-40',
      )}
    >
      <span
        className={cn(
          'absolute top-[2px] h-[10px] w-[10px] rounded-full transition-transform duration-200',
          checked ? 'translate-x-[18px] bg-yellow' : 'translate-x-[2px] bg-chalk-faint',
        )}
      />
    </button>
  )
}

/* ───────────────────────── 状态呈现 ───────────────────────── */

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="relative h-9 overflow-hidden rounded-sm border border-rule-faint bg-white/[0.015]"
        >
          <span className="absolute inset-y-0 left-0 w-1/3 animate-shimmer bg-gradient-to-r from-transparent via-white/[0.05] to-transparent" />
        </div>
      ))}
    </div>
  )
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string
  hint?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-2 border border-dashed border-rule px-6 py-12 text-center">
      <p className="text-base text-chalk-dim">{title}</p>
      {hint ? <p className="max-w-[46ch] text-xs text-chalk-faint">{hint}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}

export function ErrorState({
  error,
  onRetry,
}: {
  error: ApiError
  onRetry?: () => void
}) {
  const forbidden = error.status === 403
  const notFound = error.status === 404
  return (
    <div className="border border-seal/30 bg-seal/[0.04] px-5 py-5" role="alert">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="danger">{error.status || 'ERR'}</Badge>
        <code className="text-xs text-seal">{error.code}</code>
      </div>
      <p className="mt-2 text-sm text-chalk">{error.message}</p>
      <p className="mt-1 text-xs text-chalk-faint">
        {forbidden
          ? '功能权限不足：服务端在权限点判定处拒绝，未进入业务逻辑。'
          : notFound
            ? '资源不存在，或存在但不在你的数据范围内——二者对外表现一致，以避免泄露存在性。'
            : '请检查网络与后端服务状态。'}
      </p>
      {onRetry ? (
        <div className="mt-3">
          <Button size="sm" onClick={onRetry}>
            重试
          </Button>
        </div>
      ) : null}
    </div>
  )
}

/* ───────────────────────── 分页 ───────────────────────── */

export function Pagination({
  pageNo,
  pageSize,
  total,
  onChange,
}: {
  pageNo: number
  pageSize: number
  total: number
  onChange: (next: { pageNo: number; pageSize: number }) => void
}) {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)))
  const from = total === 0 ? 0 : (pageNo - 1) * pageSize + 1
  const to = Math.min(total, pageNo * pageSize)

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-chalk-faint">
      <span className="tabular">
        {from}–{to} / 共 {total} 条
      </span>
      <div className="flex items-center gap-2">
        <Select
          aria-label="每页条数"
          className="h-7 w-[86px] py-0 text-xs"
          value={String(pageSize)}
          onChange={(e) => onChange({ pageNo: 1, pageSize: Number(e.target.value) })}
        >
          {[10, 20, 50].map((n) => (
            <option key={n} value={n}>
              {n} 条/页
            </option>
          ))}
        </Select>
        <Button
          size="sm"
          variant="quiet"
          disabled={pageNo <= 1}
          onClick={() => onChange({ pageNo: pageNo - 1, pageSize })}
        >
          上一页
        </Button>
        <span className="tabular text-chalk-dim">
          {pageNo} / {pages}
        </span>
        <Button
          size="sm"
          variant="quiet"
          disabled={pageNo >= pages}
          onClick={() => onChange({ pageNo: pageNo + 1, pageSize })}
        >
          下一页
        </Button>
      </div>
    </div>
  )
}

/* ───────────────────────── 结构化展示 ───────────────────────── */

export function KeyValue({
  items,
  columns = 2,
}: {
  items: { k: string; v: ReactNode }[]
  columns?: 1 | 2 | 3
}) {
  return (
    <dl
      className={cn(
        'grid gap-x-6 gap-y-2.5',
        columns === 1 ? 'grid-cols-1' : columns === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 sm:grid-cols-3',
      )}
    >
      {items.map((it) => (
        <div key={it.k} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-2xs uppercase tracking-[0.1em] text-chalk-faint">{it.k}</dt>
          <dd className="truncate text-sm text-chalk">{it.v}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Meter({ value, max }: { value: number; max: number }) {
  const p = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0
  return (
    <div className="flex items-center gap-2">
      <div className="h-[3px] w-full overflow-hidden rounded-full bg-rule-faint">
        <i
          className="block h-full bg-yellow transition-[width] duration-500 ease-decel"
          style={{ width: `${p}%` }}
        />
      </div>
      <span className="tabular shrink-0 text-2xs text-chalk-faint">{p}%</span>
    </div>
  )
}
