import { NavLink, Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from '@/auth/AuthContext'
import { Badge, Button } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

/**
 * 员工侧栏。
 *
 * 初版这里挂了三组治理导航——「治理（概览/用户）·授权（角色与权限/权限点目录）
 * ·追溯（鉴权审计）」，加一条顶栏权限刻度。需求文档里没有这些页面，
 * 它们只服务 RBAC 后台；后台整体删除后，侧栏只剩员工真正会去的
 * 工作台、运营台与个人账户三个落点。
 *
 * 学员不套这层侧栏（学员端是纯对话界面），见 App.tsx 的 AccountRoute。
 */
const NAV: { to: string; label: string; end?: boolean }[] = [
  { to: '/desk', label: '客服工作台' },
  { to: '/ops', label: '运营控制台' },
  { to: '/account', label: '我的账户' },
]

export function Shell({ children }: { children: ReactNode }) {
  const { me, signOut } = useAuth()

  return (
    <div className="grid min-h-[100dvh] grid-cols-1 lg:grid-cols-[252px_1fr]">
      <aside className="border-b border-rule bg-board-deep/60 lg:sticky lg:top-0 lg:h-[100dvh] lg:border-b-0 lg:border-r">
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 px-4 py-4 lg:block">
            <Link to="/" className="block">
              <div className="flex items-center gap-2">
                <span className="grid h-6 w-6 place-items-center border border-yellow/50 text-[11px] text-yellow">
                  星
                </span>
                <div className="leading-tight">
                  <div className="text-sm text-chalk">星辰教育</div>
                  <div className="text-2xs tracking-[0.14em] text-chalk-faint">智能客服</div>
                </div>
              </div>
            </Link>
          </div>

          <nav
            aria-label="主导航"
            className="flex gap-4 overflow-x-auto px-4 pb-3 lg:flex-1 lg:flex-col lg:gap-0 lg:overflow-visible lg:px-2 lg:pb-0"
          >
            {NAV.map((item) => (
              <div key={item.to} className="min-w-max lg:mb-1 lg:min-w-0">
                <NavLink
                  to={item.to}
                  end={item.end}
                  title={item.label}
                  className={({ isActive }) =>
                    cn(
                      'relative flex items-center gap-2 whitespace-nowrap rounded-sm px-2 py-1.5 text-sm transition-colors duration-150',
                      isActive
                        ? 'bg-white/[0.05] text-chalk'
                        : 'text-chalk-dim hover:bg-white/[0.03] hover:text-chalk',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={cn(
                          'absolute left-0 top-1/2 hidden h-3 w-[2px] -translate-y-1/2 bg-yellow transition-opacity lg:block',
                          isActive ? 'opacity-100' : 'opacity-0',
                        )}
                      />
                      <span className="truncate">{item.label}</span>
                    </>
                  )}
                </NavLink>
              </div>
            ))}
          </nav>

          <div className="hidden border-t border-rule px-4 py-3 lg:block">
            {me ? (
              <div className="flex flex-col gap-1.5">
                <div className="text-sm text-chalk">{me.nickname}</div>
                <div className="flex flex-wrap gap-1">
                  <Badge tone="info">{me.roleName}</Badge>
                </div>
                <button
                  type="button"
                  onClick={signOut}
                  className="mt-1 text-left text-2xs text-chalk-faint hover:text-yellow"
                >
                  切换身份 →
                </button>
              </div>
            ) : (
              <Link to="/login">
                <Button size="sm" variant="primary">
                  选择身份
                </Button>
              </Link>
            )}
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-board/85 px-4 py-2.5 backdrop-blur-md lg:px-8">
          <div className="flex items-center gap-2 text-2xs text-chalk-faint">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-jade animate-pulseSoft" />
            <span>本地演示 · 数据刷新即复位</span>
          </div>
          <div className="flex items-center gap-3">
            {me ? (
              <>
                <span className="hidden text-2xs text-chalk-faint sm:inline">
                  {me.institutionName}
                  {me.campusName ? ` · ${me.campusName}` : ''}
                </span>
                <Link to="/account" className="text-xs text-chalk-dim hover:text-chalk">
                  {me.nickname}
                </Link>
              </>
            ) : (
              <Link to="/login" className="text-xs text-yellow">
                未登录，选择身份
              </Link>
            )}
            <Link to="/login">
              <Button size="sm" variant="quiet">
                切换身份
              </Button>
            </Link>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-5 lg:px-8 lg:py-7">{children}</main>

        <footer className="border-t border-rule px-4 py-3 text-2xs text-chalk-faint lg:px-8">
          身份与职责见需求文档第 2 章 · 学员 / 客服 / 运营
        </footer>
      </div>
    </div>
  )
}
