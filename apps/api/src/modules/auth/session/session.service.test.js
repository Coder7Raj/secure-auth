import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { hashRefreshToken } from "../../../lib/refresh-token.js";

// Fail safely if the test database is not selected.
const databaseUrl = process.env.DATABASE_URL
  ? new URL(process.env.DATABASE_URL)
  : null;

if (
  !databaseUrl ||
  databaseUrl.hostname !== "localhost" ||
  databaseUrl.port !== "5540" ||
  databaseUrl.pathname !== "/secure_auth_test"
) {
  throw new Error(
    "Integration tests require secure_auth_test on localhost:5540",
  );
}

// Import database-dependent modules only after the guard.
const { prisma } = await import("../../../lib/prisma.js");
const {
  createSession,
  createSessionInTransaction,
  rotateRefreshToken,
  listActiveSessions,
  revokeSession,
  revokeOtherSessions,
  revokeAllSessions,
} = await import("./session.service.js");

describe("Session service integration tests", () => {
  let testUser;

  // Shared test user for all test suites.
  beforeAll(async () => {
    testUser = await prisma.user.create({
      data: {
        id: randomUUID(),
        email: `session-test-${randomUUID()}@example.com`,
        passwordHash: "integration-test-password-hash",
        status: "ACTIVE",
      },
      select: {
        id: true,
      },
    });
  });

  // Clean up only after all nested test suites finish.
  afterAll(async () => {
    try {
      if (testUser) {
        // Delete audit history before deleting the test user.
        await prisma.auditLog.deleteMany({
          where: {
            OR: [{ actorUserId: testUser.id }, { targetUserId: testUser.id }],
          },
        });

        await prisma.user.delete({
          where: { id: testUser.id },
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  });
  beforeEach(async () => {
    if (!testUser) return;

    await prisma.refreshToken.deleteMany({
      where: {
        session: {
          userId: testUser.id,
        },
      },
    });

    await prisma.session.deleteMany({
      where: {
        userId: testUser.id,
      },
    });

    await prisma.auditLog.deleteMany({
      where: {
        OR: [{ actorUserId: testUser.id }, { targetUserId: testUser.id }],
      },
    });
  });

  it("should rotate a valid refresh token", async () => {
    const initial = await createSession({
      userId: testUser.id,
    });

    const rotated = await rotateRefreshToken({
      token: initial.refreshToken,
    });

    expect(rotated.refreshToken).toEqual(expect.any(String));

    expect(rotated.refreshToken).not.toBe(initial.refreshToken);

    expect(rotated.session.id).toBe(initial.session.id);

    expect(rotated.session.userId).toBe(testUser.id);

    const oldToken = await prisma.refreshToken.findUnique({
      where: {
        tokenHash: hashRefreshToken(initial.refreshToken),
      },
    });

    expect(oldToken.consumedAt).not.toBeNull();

    const newToken = await prisma.refreshToken.findUnique({
      where: {
        tokenHash: hashRefreshToken(rotated.refreshToken),
      },
    });

    expect(newToken).not.toBeNull();
    expect(newToken.consumedAt).toBeNull();

    expect(newToken.familyId).toBe(oldToken.familyId);
  });

  it("should revoke the entire session when a consumed refresh token is reused", async () => {
    const initial = await createSession({
      userId: testUser.id,
    });

    // First use: rotation succeeds and consumes the original token.
    const rotated = await rotateRefreshToken({
      token: initial.refreshToken,
    });

    // Second use: presenting the consumed token must trigger reuse detection.
    await expect(
      rotateRefreshToken({
        token: initial.refreshToken,
      }),
    ).rejects.toThrow(/reuse/i);

    // The entire session must now be revoked.
    const session = await prisma.session.findUnique({
      where: { id: initial.session.id },
    });

    expect(session.revokedAt).not.toBeNull();
    expect(session.revokeReason).toBe("REFRESH_TOKEN_REUSE");

    // Every refresh token belonging to this session must be revoked.
    const tokens = await prisma.refreshToken.findMany({
      where: { sessionId: initial.session.id },
    });

    expect(tokens.length).toBe(2);

    for (const token of tokens) {
      expect(token.revokedAt).not.toBeNull();
    }

    // Confirm that the replacement token was also invalidated.
    const replacementToken = await prisma.refreshToken.findUnique({
      where: {
        tokenHash: hashRefreshToken(rotated.refreshToken),
      },
    });

    expect(replacementToken.revokedAt).not.toBeNull();

    const reuseAuditEvents = await prisma.auditLog.findMany({
      where: {
        actorUserId: testUser.id,
        resourceId: initial.session.id,
        action: {
          in: ["REFRESH_TOKEN_REUSE_DETECTED", "SESSION_REVOKED"],
        },
      },
    });

    expect(reuseAuditEvents).toHaveLength(2);

    expect(reuseAuditEvents.map((event) => event.action)).toEqual(
      expect.arrayContaining([
        "REFRESH_TOKEN_REUSE_DETECTED",
        "SESSION_REVOKED",
      ]),
    );

    const reuseEvent = reuseAuditEvents.find(
      (event) => event.action === "REFRESH_TOKEN_REUSE_DETECTED",
    );

    expect(reuseEvent.resource).toBe("SESSION");
    expect(reuseEvent.targetUserId).toBe(testUser.id);
    expect(reuseEvent.metadata).toEqual({
      revokeReason: "REFRESH_TOKEN_REUSE",
      revokedTokenCount: 2,
      sessionRevoked: true,
    });

    expect(reuseEvent.metadata).not.toHaveProperty("token");
    expect(reuseEvent.metadata).not.toHaveProperty("tokenHash");
  });

  it("should roll back session and refresh-token creation when the outer transaction fails", async () => {
    const sessionsBefore = await prisma.session.count({
      where: { userId: testUser.id },
    });

    const tokensBefore = await prisma.refreshToken.count({
      where: {
        session: {
          userId: testUser.id,
        },
      },
    });

    await expect(
      prisma.$transaction(async (tx) => {
        await createSessionInTransaction(tx, {
          userId: testUser.id,
          ipAddress: "127.0.0.1",
          userAgent: "Transaction Rollback Test",
        });

        throw new Error("Simulated login-attempt persistence failure");
      }),
    ).rejects.toThrow("Simulated login-attempt persistence failure");

    const sessionsAfter = await prisma.session.count({
      where: { userId: testUser.id },
    });

    const tokensAfter = await prisma.refreshToken.count({
      where: {
        session: {
          userId: testUser.id,
        },
      },
    });

    expect(sessionsAfter).toBe(sessionsBefore);
    expect(tokensAfter).toBe(tokensBefore);
  });

  describe("Active session listing", () => {
    it("should list active sessions belonging to the user", async () => {
      const first = await createSession({
        userId: testUser.id,
        deviceName: "Desktop",
      });

      const second = await createSession({
        userId: testUser.id,
        deviceName: "Mobile",
      });

      const sessions = await listActiveSessions({
        userId: testUser.id,
      });

      expect(sessions).toHaveLength(2);

      expect(sessions.map((session) => session.id)).toEqual(
        expect.arrayContaining([first.session.id, second.session.id]),
      );
    });

    it("should exclude revoked sessions", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      await prisma.session.update({
        where: {
          id: initial.session.id,
        },
        data: {
          revokedAt: new Date(),
          revokeReason: "USER_LOGOUT",
        },
      });

      const sessions = await listActiveSessions({
        userId: testUser.id,
      });

      expect(
        sessions.some((session) => session.id === initial.session.id),
      ).toBe(false);
    });

    it("should exclude expired sessions", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      await prisma.session.update({
        where: {
          id: initial.session.id,
        },
        data: {
          expiresAt: new Date(Date.now() - 60_000),
        },
      });

      const sessions = await listActiveSessions({
        userId: testUser.id,
      });

      expect(
        sessions.some((session) => session.id === initial.session.id),
      ).toBe(false);
    });

    it("should not expose refresh-token information", async () => {
      await createSession({
        userId: testUser.id,
      });

      const sessions = await listActiveSessions({
        userId: testUser.id,
      });

      expect(sessions.length).toBeGreaterThan(0);

      for (const session of sessions) {
        expect(session).not.toHaveProperty("tokenHash");
        expect(session).not.toHaveProperty("familyId");
        expect(session).not.toHaveProperty("consumedAt");
      }
    });

    it("should reject an invalid user ID", async () => {
      await expect(
        listActiveSessions({
          userId: "invalid-user-id",
        }),
      ).rejects.toThrow();
    });
  });

  // ==========================================
  // SESSION CREATION TESTS
  // ==========================================

  describe("Session creation", () => {
    it("should create a session and its initial refresh token", async () => {
      const result = await createSession({
        userId: testUser.id,
      });

      expect(result.session.userId).toBe(testUser.id);
      expect(result.session.id).toBeTruthy();
      expect(result.refreshToken).toEqual(expect.any(String));

      const storedToken = await prisma.refreshToken.findFirst({
        where: {
          sessionId: result.session.id,
        },
      });

      expect(storedToken).not.toBeNull();

      expect(storedToken.tokenHash).toBe(hashRefreshToken(result.refreshToken));

      expect(storedToken.tokenHash).not.toBe(result.refreshToken);
    });

    it("should create a session with seven-day absolute expiration", async () => {
      const result = await createSession({
        userId: testUser.id,
      });

      const expectedDuration =
        Number(process.env.SESSION_MAX_AGE_DAYS ?? 7) * 24 * 60 * 60 * 1000;

      const actualDuration =
        result.session.expiresAt.getTime() - result.session.createdAt.getTime();

      expect(actualDuration).toBe(expectedDuration);
    });

    it("should use the same expiration for the session and refresh token", async () => {
      const result = await createSession({
        userId: testUser.id,
      });

      const storedToken = await prisma.refreshToken.findFirst({
        where: {
          sessionId: result.session.id,
        },
      });

      expect(storedToken).not.toBeNull();

      expect(storedToken.expiresAt.getTime()).toBe(
        result.session.expiresAt.getTime(),
      );
    });

    it("should persist session metadata", async () => {
      const metadata = {
        ipAddress: "127.0.0.1",
        userAgent: "SecureAuth Integration Test",
        deviceName: "Test Browser",
      };

      const result = await createSession({
        userId: testUser.id,
        ...metadata,
      });

      expect(result.session.ipAddress).toBe(metadata.ipAddress);
      expect(result.session.userAgent).toBe(metadata.userAgent);
      expect(result.session.deviceName).toBe(metadata.deviceName);
    });

    it("should generate a unique refresh-token family for each session", async () => {
      const first = await createSession({
        userId: testUser.id,
      });

      const second = await createSession({
        userId: testUser.id,
      });

      const firstToken = await prisma.refreshToken.findFirst({
        where: {
          sessionId: first.session.id,
        },
      });

      const secondToken = await prisma.refreshToken.findFirst({
        where: {
          sessionId: second.session.id,
        },
      });

      expect(firstToken).not.toBeNull();
      expect(secondToken).not.toBeNull();

      expect(firstToken.familyId).not.toBe(secondToken.familyId);
    });

    it("should reject an invalid user ID", async () => {
      await expect(
        createSession({
          userId: "not-a-uuid",
        }),
      ).rejects.toThrow();
    });

    it("should reject a nonexistent user", async () => {
      await expect(
        createSession({
          userId: randomUUID(),
        }),
      ).rejects.toThrow();
    });

    it("should reject an IP address exceeding the database limit", async () => {
      await expect(
        createSession({
          userId: testUser.id,
          ipAddress: "1".repeat(46),
        }),
      ).rejects.toThrow();
    });

    it("should roll back the session if the transaction fails", async () => {
      const userId = testUser.id;

      const sessionsBefore = await prisma.session.count({
        where: { userId },
      });

      await expect(
        prisma.$transaction(async (tx) => {
          await tx.session.create({
            data: {
              userId,
              expiresAt: new Date(Date.now() + 60_000),
            },
          });

          throw new Error("Simulated refresh-token creation failure");
        }),
      ).rejects.toThrow("Simulated refresh-token creation failure");

      const sessionsAfter = await prisma.session.count({
        where: { userId },
      });

      expect(sessionsAfter).toBe(sessionsBefore);
    });
  });

  // ==========================================
  // REFRESH-TOKEN ROTATION TESTS
  // ==========================================

  describe("Refresh-token rotation", () => {
    it("should rotate a valid refresh token", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      const rotated = await rotateRefreshToken({
        token: initial.refreshToken,
      });

      expect(rotated.refreshToken).toEqual(expect.any(String));

      expect(rotated.refreshToken).not.toBe(initial.refreshToken);

      expect(rotated.session.id).toBe(initial.session.id);
      expect(rotated.session.userId).toBe(testUser.id);

      const oldToken = await prisma.refreshToken.findUnique({
        where: {
          tokenHash: hashRefreshToken(initial.refreshToken),
        },
      });

      const newToken = await prisma.refreshToken.findUnique({
        where: {
          tokenHash: hashRefreshToken(rotated.refreshToken),
        },
      });

      expect(oldToken).not.toBeNull();
      expect(oldToken.consumedAt).toBeInstanceOf(Date);

      expect(newToken).not.toBeNull();
      expect(newToken.consumedAt).toBeNull();
      expect(newToken.revokedAt).toBeNull();

      expect(newToken.tokenHash).not.toBe(rotated.refreshToken);
    });

    it("should preserve the original token family and session expiration", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      const originalToken = await prisma.refreshToken.findUnique({
        where: {
          tokenHash: hashRefreshToken(initial.refreshToken),
        },
      });

      const rotated = await rotateRefreshToken({
        token: initial.refreshToken,
      });

      const replacementToken = await prisma.refreshToken.findUnique({
        where: {
          tokenHash: hashRefreshToken(rotated.refreshToken),
        },
      });

      expect(replacementToken.familyId).toBe(originalToken.familyId);

      expect(replacementToken.expiresAt.getTime()).toBe(
        initial.session.expiresAt.getTime(),
      );

      expect(rotated.session.expiresAt.getTime()).toBe(
        initial.session.expiresAt.getTime(),
      );
    });

    it("should reject reuse of a consumed refresh token", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      const rotated = await rotateRefreshToken({
        token: initial.refreshToken,
      });

      await expect(
        rotateRefreshToken({
          token: initial.refreshToken,
        }),
      ).rejects.toThrow("Refresh token reuse detected");

      const session = await prisma.session.findUnique({
        where: {
          id: initial.session.id,
        },
      });

      const tokens = await prisma.refreshToken.findMany({
        where: {
          sessionId: initial.session.id,
        },
      });

      expect(session.revokedAt).toBeInstanceOf(Date);

      expect(session.revokeReason).toBe("REFRESH_TOKEN_REUSE");

      expect(tokens.length).toBe(2);

      for (const token of tokens) {
        expect(token.revokedAt).toBeInstanceOf(Date);
      }

      expect(
        tokens.some(
          (token) => token.tokenHash === hashRefreshToken(rotated.refreshToken),
        ),
      ).toBe(true);
    });

    it("should reject an unknown refresh token", async () => {
      await expect(
        rotateRefreshToken({
          token: randomUUID(),
        }),
      ).rejects.toThrow("Invalid refresh token");
    });

    it("should reject an expired refresh token", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      await prisma.refreshToken.update({
        where: {
          tokenHash: hashRefreshToken(initial.refreshToken),
        },
        data: {
          expiresAt: new Date(Date.now() - 60_000),
        },
      });

      await expect(
        rotateRefreshToken({
          token: initial.refreshToken,
        }),
      ).rejects.toThrow("Invalid refresh token");

      const session = await prisma.session.findUnique({
        where: {
          id: initial.session.id,
        },
      });

      expect(session.revokedAt).toBeNull();
    });

    it("should reject a refresh token belonging to a revoked session", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      await prisma.session.update({
        where: {
          id: initial.session.id,
        },
        data: {
          revokedAt: new Date(),
          revokeReason: "USER_LOGOUT",
        },
      });

      await expect(
        rotateRefreshToken({
          token: initial.refreshToken,
        }),
      ).rejects.toThrow("Invalid refresh token");
    });

    it("should reject refresh tokens belonging to an inactive user", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      await prisma.user.update({
        where: {
          id: testUser.id,
        },
        data: {
          status: "SUSPENDED",
        },
      });

      try {
        await expect(
          rotateRefreshToken({
            token: initial.refreshToken,
          }),
        ).rejects.toThrow("Invalid refresh token");
      } finally {
        await prisma.user.update({
          where: {
            id: testUser.id,
          },
          data: {
            status: "ACTIVE",
          },
        });
      }
    });
  });

  // ==========================================
  // CONCURRENT REFRESH REQUEST TESTS
  // ==========================================

  describe("Concurrent refresh requests", () => {
    it("should detect reuse when two requests use the same refresh token", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      const results = await Promise.allSettled([
        rotateRefreshToken({
          token: initial.refreshToken,
        }),
        rotateRefreshToken({
          token: initial.refreshToken,
        }),
      ]);

      const successfulRequests = results.filter(
        (result) => result.status === "fulfilled",
      );

      const failedRequests = results.filter(
        (result) => result.status === "rejected",
      );

      expect(successfulRequests).toHaveLength(1);
      expect(failedRequests).toHaveLength(1);

      const session = await prisma.session.findUnique({
        where: {
          id: initial.session.id,
        },
      });

      expect(session.revokedAt).toBeInstanceOf(Date);

      expect(session.revokeReason).toBe("REFRESH_TOKEN_REUSE");

      const tokens = await prisma.refreshToken.findMany({
        where: {
          sessionId: initial.session.id,
        },
      });

      for (const token of tokens) {
        expect(token.revokedAt).toBeInstanceOf(Date);
      }

      const reuseAuditCount = await prisma.auditLog.count({
        where: {
          actorUserId: testUser.id,
          action: "REFRESH_TOKEN_REUSE_DETECTED",
          resourceId: initial.session.id,
        },
      });

      expect(reuseAuditCount).toBe(1);
    });

    it("should record only one reuse incident for concurrent replays of a consumed token", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      // Consume the original token first.
      await rotateRefreshToken({
        token: initial.refreshToken,
      });

      // Now replay the already-consumed token concurrently.
      const results = await Promise.allSettled([
        rotateRefreshToken({
          token: initial.refreshToken,
        }),
        rotateRefreshToken({
          token: initial.refreshToken,
        }),
      ]);

      expect(
        results.filter((result) => result.status === "rejected"),
      ).toHaveLength(2);

      const reuseAuditCount = await prisma.auditLog.count({
        where: {
          actorUserId: testUser.id,
          action: "REFRESH_TOKEN_REUSE_DETECTED",
          resourceId: initial.session.id,
        },
      });

      const revocationAuditCount = await prisma.auditLog.count({
        where: {
          actorUserId: testUser.id,
          action: "SESSION_REVOKED",
          resourceId: initial.session.id,
        },
      });

      expect(reuseAuditCount).toBe(1);
      expect(revocationAuditCount).toBe(1);
    });
  });

  describe("Session revocation", () => {
    it("should revoke a session and all its refresh tokens", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      const rotated = await rotateRefreshToken({
        token: initial.refreshToken,
      });

      const result = await revokeSession({
        userId: testUser.id,
        sessionId: initial.session.id,
      });

      expect(result).toEqual({
        success: true,
        alreadyRevoked: false,
      });

      const session = await prisma.session.findUnique({
        where: {
          id: initial.session.id,
        },
      });

      const tokens = await prisma.refreshToken.findMany({
        where: {
          sessionId: initial.session.id,
        },
      });

      expect(session.revokedAt).toBeInstanceOf(Date);
      expect(session.revokeReason).toBe("USER_LOGOUT");

      expect(tokens).toHaveLength(2);

      for (const token of tokens) {
        expect(token.revokedAt).toBeInstanceOf(Date);
      }

      await expect(
        rotateRefreshToken({
          token: rotated.refreshToken,
        }),
      ).rejects.toThrow("Invalid refresh token");
    });

    it("should reject revocation by a different user", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      const result = await revokeSession({
        userId: randomUUID(),
        sessionId: initial.session.id,
      });

      expect(result).toEqual({
        success: false,
      });

      const session = await prisma.session.findUnique({
        where: {
          id: initial.session.id,
        },
      });

      expect(session.revokedAt).toBeNull();
    });

    it("should return false for a nonexistent session", async () => {
      const result = await revokeSession({
        userId: testUser.id,
        sessionId: randomUUID(),
      });

      expect(result).toEqual({
        success: false,
      });
    });

    it("should be idempotent when revoking an already-revoked session", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      const firstResult = await revokeSession({
        userId: testUser.id,
        sessionId: initial.session.id,
      });

      const originalSession = await prisma.session.findUnique({
        where: {
          id: initial.session.id,
        },
      });

      const secondResult = await revokeSession({
        userId: testUser.id,
        sessionId: initial.session.id,
      });

      const updatedSession = await prisma.session.findUnique({
        where: {
          id: initial.session.id,
        },
      });

      expect(firstResult.alreadyRevoked).toBe(false);
      expect(secondResult.alreadyRevoked).toBe(true);

      expect(updatedSession.revokedAt.getTime()).toBe(
        originalSession.revokedAt.getTime(),
      );

      expect(updatedSession.revokeReason).toBe("USER_LOGOUT");
    });

    it("should reject an invalid session ID", async () => {
      await expect(
        revokeSession({
          userId: testUser.id,
          sessionId: "invalid-session-id",
        }),
      ).rejects.toThrow();
    });

    it("should create a USER_LOGOUT audit event when logging out", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      const result = await revokeSession({
        userId: testUser.id,
        sessionId: initial.session.id,
        revokeReason: "USER_LOGOUT",
        auditAction: "USER_LOGOUT",
        ipAddress: "127.0.0.1",
        userAgent: "Logout Integration Test",
      });

      expect(result).toEqual({
        success: true,
        alreadyRevoked: false,
      });

      const auditEvent = await prisma.auditLog.findFirst({
        where: {
          actorUserId: testUser.id,
          action: "USER_LOGOUT",
          resourceId: initial.session.id,
        },
      });

      expect(auditEvent).not.toBeNull();
      expect(auditEvent.targetUserId).toBe(testUser.id);
      expect(auditEvent.resource).toBe("SESSION");
      expect(auditEvent.ipAddress).toBe("127.0.0.1");
      expect(auditEvent.userAgent).toBe("Logout Integration Test");
      expect(auditEvent.metadata).toEqual({
        revokeReason: "USER_LOGOUT",
      });
    });

    it("should not create duplicate audit events when a session is already revoked", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      await revokeSession({
        userId: testUser.id,
        sessionId: initial.session.id,
      });

      await revokeSession({
        userId: testUser.id,
        sessionId: initial.session.id,
      });

      const auditCount = await prisma.auditLog.count({
        where: {
          actorUserId: testUser.id,
          action: "SESSION_REVOKED",
          resourceId: initial.session.id,
        },
      });

      expect(auditCount).toBe(1);
    });

    it("should roll back session revocation when audit persistence fails", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      await expect(
        prisma.$transaction(async (tx) => {
          await tx.session.update({
            where: {
              id: initial.session.id,
            },
            data: {
              revokedAt: new Date(),
              revokeReason: "USER_LOGOUT",
            },
          });

          throw new Error("Simulated audit persistence failure");
        }),
      ).rejects.toThrow("Simulated audit persistence failure");

      const session = await prisma.session.findUnique({
        where: {
          id: initial.session.id,
        },
      });

      expect(session.revokedAt).toBeNull();
    });
  });

  describe("Revoke other sessions", () => {
    it("should keep the current session active and revoke all other sessions", async () => {
      const first = await createSession({ userId: testUser.id });
      const second = await createSession({ userId: testUser.id });
      const third = await createSession({ userId: testUser.id });

      const result = await revokeOtherSessions({
        userId: testUser.id,
        currentSessionId: first.session.id,
      });

      expect(result).toEqual({
        success: true,
        revokedCount: 2,
      });

      const sessions = await prisma.session.findMany({
        where: {
          userId: testUser.id,
          id: {
            in: [first.session.id, second.session.id, third.session.id],
          },
        },
      });

      const currentSession = sessions.find(
        (session) => session.id === first.session.id,
      );

      const otherSessions = sessions.filter(
        (session) => session.id !== first.session.id,
      );

      expect(currentSession.revokedAt).toBeNull();

      for (const session of otherSessions) {
        expect(session.revokedAt).toBeInstanceOf(Date);
        expect(session.revokeReason).toBe("USER_LOGOUT");
      }
    });

    it("should revoke associated refresh tokens while keeping the current token usable", async () => {
      const first = await createSession({ userId: testUser.id });
      const second = await createSession({ userId: testUser.id });
      const third = await createSession({ userId: testUser.id });

      const result = await revokeOtherSessions({
        userId: testUser.id,
        currentSessionId: first.session.id,
      });

      expect(result).toEqual({
        success: true,
        revokedCount: 2,
      });

      const tokens = await prisma.refreshToken.findMany({
        where: {
          sessionId: {
            in: [first.session.id, second.session.id, third.session.id],
          },
        },
      });

      const currentTokens = tokens.filter(
        (token) => token.sessionId === first.session.id,
      );

      const otherTokens = tokens.filter(
        (token) => token.sessionId !== first.session.id,
      );

      expect(currentTokens.length).toBeGreaterThan(0);
      expect(otherTokens.length).toBeGreaterThan(0);

      for (const token of currentTokens) {
        expect(token.revokedAt).toBeNull();
      }

      for (const token of otherTokens) {
        expect(token.revokedAt).toBeInstanceOf(Date);
      }

      const rotated = await rotateRefreshToken({
        token: first.refreshToken,
      });

      expect(rotated.session.id).toBe(first.session.id);
      expect(rotated.refreshToken).toEqual(expect.any(String));
    });

    it("should not affect sessions belonging to another user", async () => {
      const anotherUser = await prisma.user.create({
        data: {
          id: randomUUID(),
          email: `session-test-${randomUUID()}@example.com`,
          passwordHash: "integration-test-password-hash",
          status: "ACTIVE",
        },
        select: { id: true },
      });

      try {
        const current = await createSession({ userId: testUser.id });

        const anotherUserSession = await createSession({
          userId: anotherUser.id,
        });

        const result = await revokeOtherSessions({
          userId: testUser.id,
          currentSessionId: current.session.id,
        });

        expect(result).toEqual({
          success: true,
          revokedCount: 0,
        });

        const otherSession = await prisma.session.findUnique({
          where: { id: anotherUserSession.session.id },
        });

        expect(otherSession.revokedAt).toBeNull();
      } finally {
        await prisma.auditLog.deleteMany({
          where: {
            OR: [
              { actorUserId: anotherUser.id },
              { targetUserId: anotherUser.id },
            ],
          },
        });

        await prisma.user.delete({
          where: { id: anotherUser.id },
        });
      }
    });

    it("should handle a user with only one session", async () => {
      const current = await createSession({ userId: testUser.id });

      const result = await revokeOtherSessions({
        userId: testUser.id,
        currentSessionId: current.session.id,
      });

      expect(result).toEqual({
        success: true,
        revokedCount: 0,
      });

      const session = await prisma.session.findUnique({
        where: { id: current.session.id },
      });

      expect(session.revokedAt).toBeNull();
    });

    it("should reject a nonexistent current session without revoking anything", async () => {
      const first = await createSession({ userId: testUser.id });
      const second = await createSession({ userId: testUser.id });

      const result = await revokeOtherSessions({
        userId: testUser.id,
        currentSessionId: randomUUID(),
      });

      expect(result).toEqual({
        success: false,
        revokedCount: 0,
      });

      const sessions = await prisma.session.findMany({
        where: {
          userId: testUser.id,
          id: {
            in: [first.session.id, second.session.id],
          },
        },
      });

      for (const session of sessions) {
        expect(session.revokedAt).toBeNull();
      }
    });

    it("should handle repeated calls idempotently", async () => {
      const current = await createSession({ userId: testUser.id });
      const second = await createSession({ userId: testUser.id });
      const third = await createSession({ userId: testUser.id });

      const firstResult = await revokeOtherSessions({
        userId: testUser.id,
        currentSessionId: current.session.id,
      });

      expect(firstResult).toEqual({
        success: true,
        revokedCount: 2,
      });

      const originalSessions = await prisma.session.findMany({
        where: {
          id: {
            in: [current.session.id, second.session.id, third.session.id],
          },
        },
      });

      const originalRevocationTimes = new Map(
        originalSessions.map((session) => [
          session.id,
          session.revokedAt?.getTime() ?? null,
        ]),
      );

      const secondResult = await revokeOtherSessions({
        userId: testUser.id,
        currentSessionId: current.session.id,
      });

      expect(secondResult).toEqual({
        success: true,
        revokedCount: 0,
      });

      const updatedSessions = await prisma.session.findMany({
        where: {
          id: {
            in: [current.session.id, second.session.id, third.session.id],
          },
        },
      });

      for (const session of updatedSessions) {
        expect(session.revokedAt?.getTime() ?? null).toBe(
          originalRevocationTimes.get(session.id),
        );
      }
    });

    it("should reject invalid UUID inputs", async () => {
      const current = await createSession({ userId: testUser.id });

      await expect(
        revokeOtherSessions({
          userId: "invalid-user-id",
          currentSessionId: current.session.id,
        }),
      ).rejects.toThrow();

      await expect(
        revokeOtherSessions({
          userId: testUser.id,
          currentSessionId: "invalid-session-id",
        }),
      ).rejects.toThrow();
    });

    it("should create one audit event for bulk session revocation", async () => {
      const current = await createSession({
        userId: testUser.id,
      });

      await createSession({
        userId: testUser.id,
      });

      await createSession({
        userId: testUser.id,
      });

      const result = await revokeOtherSessions({
        userId: testUser.id,
        currentSessionId: current.session.id,
        ipAddress: "127.0.0.1",
        userAgent: "Bulk Revocation Integration Test",
      });

      expect(result.revokedCount).toBe(2);

      const auditEvents = await prisma.auditLog.findMany({
        where: {
          actorUserId: testUser.id,
          action: "OTHER_SESSIONS_REVOKED",
        },
      });

      expect(auditEvents).toHaveLength(1);

      expect(auditEvents[0].metadata).toEqual({
        revokedCount: 2,
        preservedSessionId: current.session.id,
      });
    });
  });

  describe("Revoke all sessions", () => {
    it("should revoke all active sessions belonging to a user", async () => {
      const first = await createSession({
        userId: testUser.id,
      });

      const second = await createSession({
        userId: testUser.id,
      });

      const third = await createSession({
        userId: testUser.id,
      });

      const result = await revokeAllSessions({
        userId: testUser.id,
      });

      expect(result).toEqual({
        success: true,
        revokedCount: 3,
      });

      const sessions = await prisma.session.findMany({
        where: {
          id: {
            in: [first.session.id, second.session.id, third.session.id],
          },
        },
      });

      for (const session of sessions) {
        expect(session.revokedAt).toBeInstanceOf(Date);
        expect(session.revokeReason).toBe("USER_LOGOUT");
      }
    });

    it("should revoke all associated refresh tokens", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      const rotated = await rotateRefreshToken({
        token: initial.refreshToken,
      });

      await revokeAllSessions({
        userId: testUser.id,
      });

      const tokens = await prisma.refreshToken.findMany({
        where: {
          sessionId: initial.session.id,
        },
      });

      expect(tokens).toHaveLength(2);

      for (const token of tokens) {
        expect(token.revokedAt).toBeInstanceOf(Date);
      }

      await expect(
        rotateRefreshToken({
          token: rotated.refreshToken,
        }),
      ).rejects.toThrow("Invalid refresh token");
    });

    it("should not revoke another user's sessions", async () => {
      const otherUser = await prisma.user.create({
        data: {
          email: `other-session-${randomUUID()}@example.com`,
          passwordHash: "integration-test-password-hash",
          status: "ACTIVE",
        },
      });

      try {
        const otherSession = await createSession({
          userId: otherUser.id,
        });

        await revokeAllSessions({
          userId: testUser.id,
        });

        const session = await prisma.session.findUnique({
          where: {
            id: otherSession.session.id,
          },
        });

        expect(session.revokedAt).toBeNull();
      } finally {
        await prisma.auditLog.deleteMany({
          where: {
            OR: [{ actorUserId: otherUser.id }, { targetUserId: otherUser.id }],
          },
        });

        await prisma.user.delete({
          where: {
            id: otherUser.id,
          },
        });
      }
    });

    it("should return zero when no active sessions exist", async () => {
      const result = await revokeAllSessions({
        userId: randomUUID(),
      });

      expect(result).toEqual({
        success: true,
        revokedCount: 0,
      });
    });

    it("should respect a custom revocation reason", async () => {
      const initial = await createSession({
        userId: testUser.id,
      });

      await revokeAllSessions({
        userId: testUser.id,
        revokeReason: "SECURITY_EVENT",
      });

      const session = await prisma.session.findUnique({
        where: {
          id: initial.session.id,
        },
      });

      expect(session.revokeReason).toBe("SECURITY_EVENT");
    });

    it("should reject an invalid user ID", async () => {
      await expect(
        revokeAllSessions({
          userId: "invalid-user-id",
        }),
      ).rejects.toThrow();
    });
  });
});
