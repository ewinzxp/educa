/** 展示格式化。所有时间按 Asia/Shanghai 语义，不做时区换算（PRD 7：无时区语义）。 */

export function dateTime(v: string | null | undefined): string {
  if (!v) return '—'
  return v.length >= 16 ? v.slice(0, 16) : v
}

export function dateOnly(v: string | null | undefined): string {
  if (!v) return '—'
  return v.slice(0, 10)
}

/** 相对时间，仅用于「最近登录 / 最近操作」这类弱精度场景 */
export function relative(v: string | null | undefined, now = Date.now()): string {
  if (!v) return '从未'
  const t = new Date(v.replace(' ', 'T')).getTime()
  if (Number.isNaN(t)) return v
  const diff = Math.max(0, now - t)
  const min = Math.floor(diff / 60_000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min} 分钟前`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr} 小时前`
  const day = Math.floor(hr / 24)
  if (day < 30) return `${day} 天前`
  return dateOnly(v)
}

export function compactNumber(n: number): string {
  if (n < 1000) return String(n)
  if (n < 10_000) return `${(n / 1000).toFixed(1)}k`
  return `${Math.round(n / 1000)}k`
}

export function pct(a: number, b: number): number {
  if (b <= 0) return 0
  return Math.round((a / b) * 100)
}
