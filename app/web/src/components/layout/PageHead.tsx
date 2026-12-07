import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function PageHead({
  crumb,
  title,
  lede,
  actions,
  meta,
}: {
  crumb?: string
  title: string
  lede?: string
  actions?: ReactNode
  meta?: ReactNode
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <div className="mb-1.5 flex items-center gap-1.5 text-2xs text-chalk-faint">
          <Link to="/" className="hover:text-chalk">
            概览
          </Link>
          {crumb ? (
            <>
              <span className="text-rule">/</span>
              <span className="text-chalk-dim">{crumb}</span>
            </>
          ) : null}
        </div>
        <h1 className="text-[22px] leading-tight tracking-[-0.01em] text-chalk">{title}</h1>
        {lede ? <p className="mt-1.5 max-w-[72ch] text-sm text-chalk-dim">{lede}</p> : null}
        {meta ? <div className="mt-2.5 flex flex-wrap items-center gap-2">{meta}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export function Section({
  title,
  hint,
  actions,
  children,
  className,
}: {
  title?: string
  hint?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={className}>
      {title ? (
        <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm tracking-tight text-chalk">{title}</h2>
            {hint ? <p className="mt-0.5 text-2xs text-chalk-faint">{hint}</p> : null}
          </div>
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  )
}
