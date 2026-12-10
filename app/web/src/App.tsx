import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/auth/AuthContext'
import { RequirePermission } from '@/auth/RequirePermission'
import { ToastProvider } from '@/components/ui/Toast'
import { Shell } from '@/components/layout/Shell'
import { Skeleton } from '@/components/ui/primitives'
import { LoginPage } from '@/pages/LoginPage'
import { ChatPage } from '@/pages/chat/ChatPage'
import { DeskPage } from '@/pages/desk/DeskPage'
import { OpsPage } from '@/pages/ops/OpsPage'
import { OverviewPage } from '@/pages/OverviewPage'
import { UsersPage } from '@/pages/UsersPage'
import { UserDetailPage } from '@/pages/UserDetailPage'
import { RolesPage } from '@/pages/RolesPage'
import { RoleDetailPage } from '@/pages/RoleDetailPage'
import { PermissionsPage } from '@/pages/PermissionsPage'
import { AuditPage } from '@/pages/AuditPage'
import { AccountPage } from '@/pages/AccountPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import type { PermissionNo } from '@/types'

/** 未选身份一律回登录页；已选身份但加载中则给骨架，避免闪一下 403 */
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

function Page({ perm, children }: { perm?: PermissionNo | PermissionNo[]; children: ReactNode }) {
  return (
    <Shell>
      {perm ? <RequirePermission perm={perm}>{children}</RequirePermission> : children}
    </Shell>
  )
}

/**
 * 员工带侧栏，学员不带。
 *
 * 判据与首页分流同一套派生值（`isAdmin` / `isCaseWorker` / `canOps`），
 * 不另起一套判定——否则同一个账号在首页和账户页会被判成两种人。
 */
function AccountRoute() {
  const { isAdmin, isCaseWorker, canOps } = useAuth()
  const staff = isAdmin || isCaseWorker || canOps
  if (!staff) return <AccountPage standalone />
  return (
    <Page>
      <AccountPage />
    </Page>
  )
}

/**
 * 首页按身份分流。
 *
 * 四档，判据与顺序都是有意的：
 *   运营岗位                          → 运营控制台（知识库 / FAQ / 流程）
 *   有管理域入口（P047/P050/P052/P054）→ 权限后台
 *   有作业域队列（P036/P040/P044）     → 客服工作台
 *   其余（学员只有 self 域）           → 学员端对话
 *
 * **运营必须排在管理域之前**：运营同时持有 P047（用户查看）与 P052（权限点查看），
 * 按 `isAdmin` 优先会把他送进权限后台——那是管理员的落地页，不是他的。
 * 运营的主职责在需求 2.3 里写得很清楚：维护知识库、FAQ 与流程配置。
 *
 * 上一版只分了「后台 / 非后台」两档，于是客服（70004，41 点全在自助域与作业域）
 * 被当成学员塞进了对话页——他有队列要处理，界面却让他在那儿跟机器人聊天。
 */
function HomeRoute() {
  const { isAdmin, isCaseWorker, isOpsStaff } = useAuth()
  if (isOpsStaff) return <Navigate to="/ops" replace />
  if (!isAdmin) return <Navigate to={isCaseWorker ? '/desk' : '/chat'} replace />
  return (
    <Page>
      <OverviewPage />
    </Page>
  )
}

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            {/* 学员端：智能客服对话 */}
            <Route
              path="/chat"
              element={
                <RequireAuth>
                  <ChatPage />
                </RequireAuth>
              }
            />

            {/* 客服端：作业工作台（不是聊天，是队列 + 处理面板） */}
            <Route
              path="/desk"
              element={
                <RequireAuth>
                  <DeskPage />
                </RequireAuth>
              }
            />

            {/*
              运营端：知识库 / FAQ / 流程配置（需求 2.3）。
              不用 RequirePermission 守卫——知识库维护在 54 个权限点里没有对应项，
              判据是角色（见 ops/access.ts）。页面内部对无权限身份给出说明页。
            */}
            <Route
              path="/ops"
              element={
                <RequireAuth>
                  <OpsPage />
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
            <Route
              path="/users"
              element={
                <RequireAuth>
                  <Page perm="P047">
                    <UsersPage />
                  </Page>
                </RequireAuth>
              }
            />
            <Route
              path="/users/:userId"
              element={
                <RequireAuth>
                  <Page perm="P047">
                    <UserDetailPage />
                  </Page>
                </RequireAuth>
              }
            />
            <Route
              path="/roles"
              element={
                <RequireAuth>
                  <Page perm="P050">
                    <RolesPage />
                  </Page>
                </RequireAuth>
              }
            />
            <Route
              path="/roles/:roleId"
              element={
                <RequireAuth>
                  <Page perm="P050">
                    <RoleDetailPage />
                  </Page>
                </RequireAuth>
              }
            />
            <Route
              path="/permissions"
              element={
                <RequireAuth>
                  <Page perm="P052">
                    <PermissionsPage />
                  </Page>
                </RequireAuth>
              }
            />
            <Route
              path="/audit"
              element={
                <RequireAuth>
                  <Page perm="P054">
                    <AuditPage />
                  </Page>
                </RequireAuth>
              }
            />
            {/*
              我的账户：所有人都有账号。「权限面」已不做成独立页面——见
              `docs/design/account.md` §2：账号能做什么由导航与 403 就地说明，
              另开一页 54 格刻度对本人没有可操作性。
              学员不套后台侧栏——那一侧是治理导航，给学员看等于把发动机舱盖
              掀给乘客；员工版本保留侧栏，因为员工还要在几个治理页之间跳。
            */}
            <Route
              path="/account"
              element={
                <RequireAuth>
                  <AccountRoute />
                </RequireAuth>
              }
            />
            <Route
              path="*"
              element={
                <Page>
                  <NotFoundPage />
                </Page>
              }
            />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  )
}
