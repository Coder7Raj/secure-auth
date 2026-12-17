import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

// --------------------------------------------------
// TEST DATABASE SAFETY GUARD
// --------------------------------------------------

const databaseUrl = process.env.DATABASE_URL
  ? new URL(process.env.DATABASE_URL)
  : null;

if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL is required for account-deactivation integration tests.",
  );
}

const parsedDatabaseUrl = new URL(databaseUrl);

if (
  parsedDatabaseUrl.hostname !== "localhost" ||
  parsedDatabaseUrl.port !== "5540" ||
  parsedDatabaseUrl.pathname !== "/secure_auth_test"
) {
  throw new Error(
    "Account-deactivation integration tests may only run against localhost:5540/secure_auth_test.",
  );
}

// Import Prisma-dependent modules only after the database guard.
const { prisma } = await import("../../lib/prisma.js");
// const { hashRefreshToken } = await import("../../lib/refresh-token.js");
const { createSession } = await import("../auth/session/session.service.js");
const { hashPassword } = await import("../auth/services/password.service.js");
const { deactivateOwnAccount } =
  await import("./account-deactivation.service.js");

// --------------------------------------------------
// FIXTURES
// --------------------------------------------------

const TEST_PASSWORD = "Secure-test-password-123!";
let testPasswordHash;
let user;

const createdUserIds = [];

async function createTestUser() {
  const createdUser = await prisma.user.create({
    data: {
      id: randomUUID(),
      email: `account-deactivation-${randomUUID()}@example.test`,
      passwordHash: testPasswordHash,
      status: "ACTIVE",
    },
  });

  createdUserIds.push(createdUser.id);

  return createdUser;
}

async function createUserSession() {
  return createSession({
    userId: user.id,
    ipAddress: "127.0.0.1",
    userAgent: "SecureAuth account-deactivation integration test",
  });
}

async function deactivate(input = {}) {
  return deactivateOwnAccount({
    userId: user.id,
    currentPassword: TEST_PASSWORD,
    ipAddress: "127.0.0.1",
    userAgent: "SecureAuth account-deactivation integration test",
    ...input,
  });
}

async function findDeactivationAuditEvents() {
  return prisma.auditLog.findMany({
    where: {
      actorUserId: user.id,
      targetUserId: user.id,
      action: "USER_ACCOUNT_DEACTIVATED",
      resource: "USER",
      resourceId: user.id,
    },
  });
}

async function assignRole(userId, roleName) {
  const role = await prisma.role.findUnique({
    where: {
      name: roleName,
    },
    select: {
      id: true,
    },
  });

  if (!role) {
    throw new Error(`Missing seeded role: ${roleName}`);
  }

  await prisma.userRole.create({
    data: {
      userId,
      roleId: role.id,
    },
  });
}

// async function runWithOnlyOneActiveSuperAdmin(testFn) {
//   const otherActiveSuperAdmins = await prisma.user.findMany({
//     where: {
//       status: "ACTIVE",
//       roles: {
//         some: {
//           role: {
//             name: "SUPER_ADMIN",
//           },
//         },
//       },
//       id: {
//         not: user.id,
//       },
//     },
//     select: {
//       id: true,
//     },
//   });

//   const otherIds = otherActiveSuperAdmins.map(({ id }) => id);

//   try {
//     if (otherIds.length > 0) {
//       await prisma.user.updateMany({
//         where: {
//           id: {
//             in: otherIds,
//           },
//         },
//         data: {
//           status: "SUSPENDED",
//         },
//       });
//     }

//     await assignRole(user.id, "SUPER_ADMIN");

//     return await testFn();
//   } finally {
//     if (otherIds.length > 0) {
//       await prisma.user.updateMany({
//         where: {
//           id: {
//             in: otherIds,
//           },
//         },
//         data: {
//           status: "ACTIVE",
//         },
//       });
//     }
//   }
// }

// --------------------------------------------------
// SETUP AND CLEANUP
// --------------------------------------------------
async function runWithOnlyOneActiveSuperAdmin(testFn) {
  const otherActiveSuperAdmins = await prisma.user.findMany({
    where: {
      status: "ACTIVE",
      roles: {
        some: {
          role: {
            name: "SUPER_ADMIN",
          },
        },
      },
      id: {
        not: user.id,
      },
    },
    select: {
      id: true,
      status: true,
    },
  });

  const otherIds = otherActiveSuperAdmins.map(({ id }) => id);

  try {
    if (otherIds.length > 0) {
      await prisma.user.updateMany({
        where: {
          id: {
            in: otherIds,
          },
        },
        data: {
          status: "SUSPENDED",
        },
      });
    }

    await assignRole(user.id, "SUPER_ADMIN");

    // Verify the fixture before executing the test.
    const activeSuperAdminCount = await prisma.user.count({
      where: {
        status: "ACTIVE",
        roles: {
          some: {
            role: {
              name: "SUPER_ADMIN",
            },
          },
        },
      },
    });

    expect(activeSuperAdminCount).toBe(1);

    return await testFn();
  } finally {
    if (otherIds.length > 0) {
      await prisma.user.updateMany({
        where: {
          id: {
            in: otherIds,
          },
        },
        data: {
          status: "ACTIVE",
        },
      });
    }
  }
}

beforeAll(async () => {
  testPasswordHash = await hashPassword(TEST_PASSWORD);
});

beforeEach(async () => {
  user = await createTestUser();
});

afterEach(async () => {
  if (createdUserIds.length === 0) {
    return;
  }

  await prisma.auditLog.deleteMany({
    where: {
      OR: [
        {
          actorUserId: {
            in: createdUserIds,
          },
        },
        {
          targetUserId: {
            in: createdUserIds,
          },
        },
      ],
    },
  });

  await prisma.user.deleteMany({
    where: {
      id: {
        in: createdUserIds,
      },
    },
  });

  createdUserIds.length = 0;
});

afterAll(async () => {
  await prisma.$disconnect();
});

// --------------------------------------------------
// TESTS
// --------------------------------------------------

describe("deactivateOwnAccount integration", () => {
  // ----------------------------------------------
  // PASSWORD VERIFICATION
  // ----------------------------------------------

  it("should reject an incorrect current password", async () => {
    await expect(
      deactivate({
        currentPassword: "Incorrect-password-123!",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "Current password is incorrect.",
    });

    const unchangedUser = await prisma.user.findUnique({
      where: {
        id: user.id,
      },
      select: {
        status: true,
      },
    });

    expect(unchangedUser.status).toBe("ACTIVE");
    expect(await findDeactivationAuditEvents()).toHaveLength(0);
  });

  // ----------------------------------------------
  // SUCCESSFUL DEACTIVATION
  // ----------------------------------------------

  it("should deactivate the account and revoke all sessions and refresh tokens", async () => {
    const firstSession = await createUserSession();
    const secondSession = await createUserSession();

    const result = await deactivate();

    expect(result).toMatchObject({
      success: true,
      status: "DISABLED",
      revokedSessionCount: 2,
    });

    const updatedUser = await prisma.user.findUnique({
      where: {
        id: user.id,
      },
      select: {
        status: true,
      },
    });

    expect(updatedUser.status).toBe("DISABLED");

    const sessions = await prisma.session.findMany({
      where: {
        userId: user.id,
      },
    });

    expect(sessions).toHaveLength(2);

    for (const session of sessions) {
      expect(session.revokedAt).toBeInstanceOf(Date);
      expect(session.revokeReason).toBe("ADMIN_ACTION");
    }

    const tokens = await prisma.refreshToken.findMany({
      where: {
        sessionId: {
          in: [firstSession.session.id, secondSession.session.id],
        },
      },
    });

    expect(tokens).toHaveLength(2);

    for (const token of tokens) {
      expect(token.revokedAt).toBeInstanceOf(Date);
    }

    const auditEvents = await findDeactivationAuditEvents();

    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0].metadata).toMatchObject({
      previousStatus: "ACTIVE",
      newStatus: "DISABLED",
      method: "USER_REQUEST",
      revokedSessionCount: 2,
    });
  });

  it("should create an audit event even when the user has no sessions", async () => {
    const result = await deactivate();

    expect(result).toMatchObject({
      success: true,
      status: "DISABLED",
      revokedSessionCount: 0,
    });

    const auditEvents = await findDeactivationAuditEvents();

    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0].metadata).toMatchObject({
      revokedSessionCount: 0,
    });
  });

  // ----------------------------------------------
  // IDEMPOTENCY AND ACCOUNT STATUS
  // ----------------------------------------------

  it("should reject a repeated deactivation without creating another audit event", async () => {
    await deactivate();

    await expect(deactivate()).rejects.toMatchObject({
      statusCode: 400,
    });

    expect(await findDeactivationAuditEvents()).toHaveLength(1);
  });

  it("should reject deactivation for a non-active account", async () => {
    await prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        status: "SUSPENDED",
      },
    });

    await expect(deactivate()).rejects.toMatchObject({
      statusCode: 400,
    });

    expect(await findDeactivationAuditEvents()).toHaveLength(0);
  });

  // ----------------------------------------------
  // SUPER ADMIN PROTECTION
  // ----------------------------------------------

  it("should prevent the last active SUPER_ADMIN from deactivating their own account", async () => {
    await runWithOnlyOneActiveSuperAdmin(async () => {
      await createUserSession();

      await expect(deactivate()).rejects.toMatchObject({
        statusCode: 409,
        message:
          "The last active SUPER_ADMIN cannot deactivate their own account.",
      });

      const unchangedUser = await prisma.user.findUnique({
        where: {
          id: user.id,
        },
        select: {
          status: true,
        },
      });

      expect(unchangedUser.status).toBe("ACTIVE");

      const sessions = await prisma.session.findMany({
        where: {
          userId: user.id,
        },
      });

      expect(sessions).toHaveLength(1);
      expect(sessions[0].revokedAt).toBeNull();

      expect(await findDeactivationAuditEvents()).toHaveLength(0);
    });
  });

  // ----------------------------------------------
  // INPUT VALIDATION
  // ----------------------------------------------

  it("should reject an invalid user ID", async () => {
    await expect(
      deactivateOwnAccount({
        userId: "invalid-id",
        currentPassword: TEST_PASSWORD,
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("should reject an empty password", async () => {
    await expect(
      deactivate({
        currentPassword: "",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("should reject unknown input properties", async () => {
    await expect(
      deactivate({
        confirmation: true,
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});
