import { Navigate, Outlet } from "react-router-dom";

import { hasPermission } from "../../../lib/authorization.js";
import { useAuth } from "../context/auth-context.js";

export default function PermissionRoute({ permission }) {
  const { user } = useAuth();

  if (!hasPermission(user, permission)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
