import {
  hasAllPermissions,
  hasAnyPermission,
} from "../../../lib/authorization.js";
import { useAuth } from "../context/auth-context.js";

export default function PermissionGate({
  permission,
  permissions = [],
  requireAll = false,
  children,
  fallback = null,
}) {
  const { user } = useAuth();

  const allowed = permission
    ? hasAnyPermission(user, [permission])
    : requireAll
      ? hasAllPermissions(user, permissions)
      : hasAnyPermission(user, permissions);

  return allowed ? children : fallback;
}
