export function hasPermission(user, permission) {
  return (
    Array.isArray(user?.permissions) && user.permissions.includes(permission)
  );
}

export function hasAnyPermission(user, permissions = []) {
  return permissions.some((permission) => hasPermission(user, permission));
}

export function hasAllPermissions(user, permissions = []) {
  return permissions.every((permission) => hasPermission(user, permission));
}

export function hasRole(user, role) {
  return Array.isArray(user?.roles) && user.roles.includes(role);
}

export function hasAnyRole(user, roles = []) {
  return roles.some((role) => hasRole(user, role));
}
