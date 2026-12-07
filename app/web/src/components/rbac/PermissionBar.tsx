import { useMemo } from 'react'
import { useAuth } from '@/auth/AuthContext'
import { PERMISSIONS } from '@/constants/permissions'
import { cn } from '@/lib/cn'

/**
 * 54 格权限条——本模块唯一的记忆点。
 * 每一格对应一个权限点编号，颜色表示它在当前身份下的状态：
 *   实心黄 = 角色授予；虚线青 = anonymous 公开；暗色 = 未持有。
 * 它把「这个人能做什么」压缩成一条 54 像素宽的读数，比任何文字摘要都快。
 */
export function PermissionBar({ compact = false }: { compact?: boolean }) {
  const { me, has, isAnonymousOnly } = useAuth()

  const cells = useMemo(
    () =>
      PERMISSIONS.map((p, i) => {
        const granted = has(p.no)
        const anon = isAnonymousOnly(p.no)
        return {
          no: p.no,
          code: p.code,
          name: p.name,
          granted,
          anon,
          title: `${p.no} ${p.code} · ${p.name}${anon ? '（公开）' : granted ? '（已授予）' : '（未授予）'}`,
          delay: i * 6,
        }
      }),
    [has, isAnonymousOnly],
  )

  const count = me ? me.permissions.length : 0

  return (
    <div className={cn('flex flex-col gap-2', compact && 'gap-1.5')}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-2xs uppercase tracking-[0.14em] text-chalk-faint">权限刻度</span>
        <span className="tabular text-2xs text-chalk-dim" data-testid="perm-ratio">
          <b className="text-yellow">{count}</b>/54
        </span>
      </div>
      <div
        className="flex items-end gap-[2px]"
        role="img"
        aria-label={`已授予 ${count} 个权限点，共 54 个`}
      >
        {cells.map((c) => (
          <i
            key={c.no}
            title={c.title}
            className={cn(
              'block w-[3px] rounded-[1px] transition-colors duration-300',
              c.granted ? 'bg-yellow' : c.anon ? 'border border-dashed border-jade/60' : 'bg-rule',
              compact ? 'h-3' : 'h-4',
            )}
            style={{
              animation: `tick 420ms cubic-bezier(0.16,1,0.3,1) ${c.delay}ms both`,
              transformOrigin: 'bottom',
            }}
          />
        ))}
      </div>
    </div>
  )
}
