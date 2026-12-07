import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/auth/AuthContext'
import { RequirePermission } from '@/auth/RequirePermission'
import { ToastProvider } from '@/components/ui/Toast'
import { Shell } from '@/components/layout/Shell'
import { Skeleton } from '@/components/ui/primitives'
import { LoginPage } from '@/pages/LoginPage'
import { OverviewPage } from '@/pages/OverviewPage'
import { UsersPage } from '@/pages/UsersPage'
import { UserDetailPage } from '@/pages/UserDetailPage'
import { RolesPage } from '@/pages/RolesPage'
import { RoleDetailPage } from '@/pages/RoleDetailPage'
import { PermissionsPage } from '@/pages/PermissionsPage'
import { AuditPage } from '@/pages/AuditPage'
import { MePage } from '@/pages/MePage'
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

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            <Route
              path="/"
              element={
                <RequireAuth>
                  <Page>
                    <OverviewPage />
                  </Page>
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
            <Route
              path="/me"
              element={
                <RequireAuth>
                  <Page>
                    <MePage />
                  </Page>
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
