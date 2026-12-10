import { NavLink, Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from '@/auth/AuthContext'
import { API_BASE, IS_MOCK } from '@/api/mode'
import { Badge, Button } from '@/components/ui/primitives'
import { scopeLabel } from '@/constants/roles'
import { cn } from '@/lib/cn'
import type { PermissionNo } from '@/types'

interface NavItem {
  to: string
  label: string
  perm: PermissionNo | null
  end?: boolean
}

const NAV: { title: string; items: NavItem[] }[] = [
  {
    title: '治理',
    items: [
      { to: '/', label: '概览', perm: null, end: true },
      { to: '/users', label: '用户', perm: 'P047' },
    ],
  },
  {
    title: '授权',
    items: [
      { to: '/roles', label: '角色与权限', perm: 'P050' },
      { to: '/permissions', label: '权限点目录', perm: 'P052' },
    ],
  },
  {
    title: '追溯',
    items: [{ to: '/audit', label: '鉴权审计', perm: 'P054' }],
  },
  /**
   * 只有「我的账户」，没有「我的权限」。
   *
   * 权限面曾经是独立一页：54 格刻度、按域列出的点位表、`32/54`。对那些数据
   * 是真的，但它回答的是治理侧的问题（我能看哪个菜单、能调哪个接口）。
   * 本人看自己这份刻度做不了任何事——能做什么已经由导航渲染出来，进不去
   * 的地方由 403 页就地说明缺哪个权限点。真正要对照矩阵的是管理员，
   * 那条路是「角色与权限」与「权限点目录」。
   */
  {
    title: '账号',
    items: [{ to: '/account', label: '我的账户', perm: null }],
  },
]

export function Shell({ children }: { children: ReactNode }) {
  const { me, has } = useAuth()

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
                  <div className="text-2xs tracking-[0.14em] text-chalk-faint">权限治理</div>
                </div>
              </div>
            </Link>
          </div>

          <nav
            aria-label="主导航"
            className="flex gap-4 overflow-x-auto px-4 pb-3 lg:flex-1 lg:flex-col lg:gap-0 lg:overflow-visible lg:px-2 lg:pb-0"
          >
            {NAV.map((group) => {
              // 只渲染拿得到的入口。之前把无权限项灰着挂在导航里「演示拦截」，
              // 对真实用户只是噪音：他既点不进去，也不知道该找谁要权限。
              // 越权的判定仍由后端与 RequirePermission 兜住，不靠隐藏菜单。
              const items = group.items.filter((item) => item.perm === null || has(item.perm))
              if (items.length === 0) return null
              return (
                <div key={group.title} className="min-w-max lg:mb-4 lg:min-w-0">
                  <div className="mb-1 hidden px-2 text-2xs uppercase tracking-[0.14em] text-chalk-faint lg:block">
                    {group.title}
                  </div>
                  <div className="flex gap-1 lg:flex-col">
                    {items.map((item) => (
                      <NavLink
                        key={item.to}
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
                    ))}
                  </div>
                </div>
              )
            })}
          </nav>

          <div className="hidden border-t border-rule px-4 py-3 lg:block">
            {me ? (
              <div className="flex flex-col gap-1.5">
                <div className="text-sm text-chalk">{me.nickname}</div>
                <div className="flex flex-wrap gap-1">
                  {me.roleNames.length > 0 ? (
                    me.roleNames.map((r) => (
                      <Badge key={r} tone="info">
                        {r}
                      </Badge>
                    ))
                  ) : (
                    <Badge tone="danger">无角色</Badge>
                  )}
                  <Badge tone="plain">{scopeLabel(me.scopeType)}</Badge>
                </div>
                <Link to="/login" className="mt-1 text-2xs text-chalk-faint hover:text-yellow">
                  切换身份 →
                </Link>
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
            <span
              className={cn(
                'inline-block h-1.5 w-1.5 rounded-full',
                IS_MOCK ? 'bg-jade animate-pulseSoft' : 'bg-yellow',
              )}
            />
            <span>{IS_MOCK ? '模拟数据 · MSW 拦截' : '真实后端 · src/ FastAPI'}</span>
            <span className="hidden text-rule sm:inline">|</span>
            <span className="hidden sm:inline">接口前缀 {API_BASE}</span>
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
          权限判定依据 PROJECT_PRD_V3 第 5 章 · 54 个权限点 / 8 个角色 / 四档数据范围
        </footer>
      </div>
    </div>
  )
}
