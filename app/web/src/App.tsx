import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/auth/AuthContext'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { Shell } from '@/components/layout/Shell'
import { ToastProvider } from '@/components/ui/Toast'
import { Skeleton } from '@/components/ui/primitives'
import { LoginPage } from '@/pages/LoginPage'
import { ChatPage } from '@/pages/chat/ChatPage'
import { DeskPage } from '@/pages/desk/DeskPage'
import { OpsPage } from '@/pages/ops/OpsPage'
import { AccountPage } from '@/pages/AccountPage'
import { NotFoundPage } from '@/pages/NotFoundPage'

/**
 * 逐页错误边界（需求 6.1：单次失败不影响整体）。
 *
 * resetKey 取当前路径：切到别的页就自动清掉上一页的错误态，
 * 否则「这一页坏了」的提示会跟着人一路走到正常的页面上。
 */
function PageBoundary({ name, children }: { name: string; children: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <ErrorBoundary name={name} resetKey={pathname}>
      {children}
    </ErrorBoundary>
  )
}

/** 未选身份一律回登录页；已选身份但身份非法也给骨架，避免闪一下 */
function RequireAuth({ children }: { children: ReactNode }) {
  const { me, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="px-8 py-10">
        <Skeleton rows={6} />
      </div>
    )
  }
  if (!me) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return <>{children}</>
}

/**
 * 首页按身份分流 —— 三档，判据只有角色（需求 2.1 / 2.2 / 2.3）：
 *   运营（operations） → 运营控制台（知识库 / FAQ / 流程）
 *   客服（service）     → 客服工作台（队列 + 处理面板）
 *   学员（student）     → 学员端对话
 *
 * 初版这里用权限点编号分流（P047/P050/P052/P054 → 权限后台，
 * P036/P040/P044 → 工作台），运营同时持有管理点会被误送进治理后台。
 * 那套权限体系已整体删除，现在「角色 → 落点」是一张一一对应的表，
 * 没有优先级冲突，也不需要解释为什么某个人被送到某一端。
 */
function HomeRoute() {
  const { role } = useAuth()
  if (role === 'operations') return <Navigate to="/ops" replace />
  if (role === 'service') return <Navigate to="/desk" replace />
  return <Navigate to="/chat" replace />
}

/**
 * 我的账户：所有人都有账号。学员不带侧栏（学员端是纯对话界面），
 * 员工带侧栏，因为他们要在工作台 / 运营台 / 账户之间跳。
 */
function AccountRoute() {
  const { isStudent } = useAuth()
  if (isStudent) return <AccountPage standalone />
  return (
    <Shell>
      <AccountPage />
    </Shell>
  )
}

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            {/* 学员端：智能客服对话（需求第 3、4 章） */}
            <Route
              path="/chat"
              element={
                <RequireAuth>
                  <PageBoundary name="智能客服对话">
                    <ChatPage />
                  </PageBoundary>
                </RequireAuth>
              }
            />

            {/* 客服端：作业工作台（需求 2.2，队列 + 处理面板，不是聊天） */}
            <Route
              path="/desk"
              element={
                <RequireAuth>
                  <PageBoundary name="客服工作台">
                    <DeskPage />
                  </PageBoundary>
                </RequireAuth>
              }
            />

            {/* 运营端：知识库 / FAQ / 流程配置（需求 2.3） */}
            <Route
              path="/ops"
              element={
                <RequireAuth>
                  <PageBoundary name="运营控制台">
                    <OpsPage />
                  </PageBoundary>
                </RequireAuth>
              }
            />

            <Route
              path="/"
              element={
                <RequireAuth>
                  <HomeRoute />
                </RequireAuth>
              }
            />

            {/*
              我的账户：账号信息、我的课程、我的服务记录、切换身份。
              初版另有「我的权限」页与 /users /roles /permissions /audit
              四个治理页，需求里没有，已整体删除（见 docs/design/account.md）。
            */}
            <Route
              path="/account"
              element={
                <RequireAuth>
                  <PageBoundary name="我的账户">
                    <AccountRoute />
                  </PageBoundary>
                </RequireAuth>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  )
}
