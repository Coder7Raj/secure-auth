import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import AdminAuditLogsPage from "./features/admin/pages/AdminAuditLogsPage.jsx";
import AdminDashboardRoute from "./features/admin/pages/AdminDashboardPage";
import AdminRolesPermissionsPage from "./features/admin/pages/AdminRolesPermissionsPage.jsx";
import AdminUserDetailsPage from "./features/admin/pages/AdminUserDetailsPage.jsx";
import AdminUsersPage from "./features/admin/pages/AdminUsersPage.jsx";
import PermissionRoute from "./features/auth/components/PermissionRoute.jsx";
import ProtectedRoute from "./features/auth/components/ProtectedRoute.jsx";
import ForgotPasswordPage from "./features/auth/pages/ForgotPasswordPage.jsx";
import LoginPage from "./features/auth/pages/LoginPage.jsx";
import RegisterPage from "./features/auth/pages/RegisterPage.jsx";
import ResendVerificationPage from "./features/auth/pages/ResendVerificationPage.jsx";
import ResetPasswordPage from "./features/auth/pages/ResetPasswordPage.jsx";
import VerifyEmailPage from "./features/auth/pages/VerifyEmailPage.jsx";
import AppLayout from "./features/dashboard/components/AppLayout.jsx";
import AccountSettingsPage from "./features/dashboard/pages/AccountSettingsPage.jsx";
import DashboardPage from "./features/dashboard/pages/DashboardPage.jsx";

function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50">
      <h1 className="text-3xl font-bold text-slate-900">404</h1>
      <p className="mt-2 text-slate-500">Page not found.</p>
      <a href="/login" className="mt-4 text-indigo-600 hover:underline">
        Go to login
      </a>
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public routes */}
        <Route path="/" element={<Navigate to="/register" replace />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          path="/resend-verification"
          element={<ResendVerificationPage />}
        />

        {/* Authenticated application */}
        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/settings" element={<AccountSettingsPage />} />

            {/* Administration */}
            {/* Administration: user management */}
            <Route element={<PermissionRoute permission="users:read:any" />}>
              <Route
                path="/admin"
                element={<Navigate to="/admin/dashboard" replace />}
              />
              <Route
                path="/admin/dashboard"
                element={<AdminDashboardRoute />}
              />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route
                path="/admin/users/:userId"
                element={<AdminUserDetailsPage />}
              />
            </Route>

            {/* Administration: audit logs */}
            <Route
              element={<PermissionRoute permission="audit-logs:read:any" />}
            >
              <Route
                path="/admin/audit-logs"
                element={<AdminAuditLogsPage />}
              />
            </Route>

            {/* Administration: roles and permissions */}
            <Route element={<PermissionRoute permission="roles:read:any" />}>
              <Route
                path="/admin/roles-permissions"
                element={<AdminRolesPermissionsPage />}
              />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
