/* global describe, it, expect */

import {
  hasAllPermissions,
  hasAnyPermission,
  hasAnyRole,
  hasPermission,
  hasRole,
} from "./authorization.js";

const user = {
  permissions: ["profile:read:self", "users:read:any", "roles:read:any"],
  roles: ["USER", "ADMIN"],
};

describe("Authorization utilities", () => {
  describe("hasPermission", () => {
    it("returns true when the user has the permission", () => {
      expect(hasPermission(user, "users:read:any")).toBe(true);
    });

    it("returns false when the user lacks the permission", () => {
      expect(hasPermission(user, "users:delete:any")).toBe(false);
    });

    it("handles null users safely", () => {
      expect(hasPermission(null, "users:read:any")).toBe(false);
    });
  });

  describe("hasAnyPermission", () => {
    it("returns true when at least one permission matches", () => {
      expect(
        hasAnyPermission(user, ["users:delete:any", "roles:read:any"]),
      ).toBe(true);
    });

    it("returns false when no permissions match", () => {
      expect(
        hasAnyPermission(user, ["users:delete:any", "roles:delete:any"]),
      ).toBe(false);
    });
  });

  describe("hasAllPermissions", () => {
    it("returns true when all permissions match", () => {
      expect(
        hasAllPermissions(user, ["users:read:any", "roles:read:any"]),
      ).toBe(true);
    });

    it("returns false when at least one permission is missing", () => {
      expect(
        hasAllPermissions(user, ["users:read:any", "users:delete:any"]),
      ).toBe(false);
    });
  });

  describe("hasRole", () => {
    it("returns true when the user has the role", () => {
      expect(hasRole(user, "ADMIN")).toBe(true);
    });

    it("returns false when the user lacks the role", () => {
      expect(hasRole(user, "SUPER_ADMIN")).toBe(false);
    });
  });

  describe("hasAnyRole", () => {
    it("returns true when at least one role matches", () => {
      expect(hasAnyRole(user, ["SUPER_ADMIN", "ADMIN"])).toBe(true);
    });

    it("returns false when no roles match", () => {
      expect(hasAnyRole(user, ["SUPER_ADMIN", "MODERATOR"])).toBe(false);
    });
  });
});
