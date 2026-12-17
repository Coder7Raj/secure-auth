import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

// --------------------------------------------------
// TEST DATABASE SAFETY GUARD
// --------------------------------------------------

const databaseUrl = process.env.DATABASE_URL
  ? new URL(process.env.DATABASE_URL)
  : null;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required for profile integration tests.");
}

const parsedDatabaseUrl = new URL(databaseUrl);

if (
  parsedDatabaseUrl.hostname !== "localhost" ||
  parsedDatabaseUrl.port !== "5540" ||
  parsedDatabaseUrl.pathname !== "/secure_auth_test"
) {
  throw new Error(
    "Profile integration tests may only run against localhost:5540/secure_auth_test.",
  );
}

// Import Prisma-dependent modules only after the database guard.
const { prisma } = await import("../../lib/prisma.js");
const { updateOwnProfile } = await import("./profile.service.js");

// --------------------------------------------------
// FIXTURES
// --------------------------------------------------

let user;

const createdUserIds = [];

async function createTestUser() {
  const createdUser = await prisma.user.create({
    data: {
      id: randomUUID(),
      email: `profile-${randomUUID()}@example.test`,
      passwordHash: "integration-test-password-hash",
      firstName: "Original",
      lastName: "Name",
      status: "ACTIVE",
    },
  });

  createdUserIds.push(createdUser.id);

  return createdUser;
}

async function findProfileAuditEvents() {
  return prisma.auditLog.findMany({
    where: {
      actorUserId: user.id,
      targetUserId: user.id,
      action: "USER_PROFILE_UPDATED",
      resource: "USER",
      resourceId: user.id,
    },
    orderBy: {
      createdAt: "asc",
    },
  });
}

// --------------------------------------------------
// SETUP AND CLEANUP
// --------------------------------------------------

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

describe("updateOwnProfile integration", () => {
  it("updates the authenticated user's first name", async () => {
    const result = await updateOwnProfile({
      userId: user.id,
      firstName: "Updated",
      ipAddress: "127.0.0.1",
      userAgent: "Profile integration test",
    });

    expect(result).toMatchObject({
      id: user.id,
      email: user.email,
      firstName: "Updated",
      lastName: "Name",
      status: "ACTIVE",
    });

    const storedUser = await prisma.user.findUnique({
      where: {
        id: user.id,
      },
      select: {
        firstName: true,
        lastName: true,
      },
    });

    expect(storedUser).toEqual({
      firstName: "Updated",
      lastName: "Name",
    });
  });

  it("updates both profile fields", async () => {
    const result = await updateOwnProfile({
      userId: user.id,
      firstName: "New",
      lastName: "Profile",
    });

    expect(result).toMatchObject({
      firstName: "New",
      lastName: "Profile",
    });
  });

  it("records an audit event containing changed field names", async () => {
    await updateOwnProfile({
      userId: user.id,
      firstName: "Updated",
      ipAddress: "127.0.0.1",
      userAgent: "Profile integration test",
    });

    const auditEvents = await findProfileAuditEvents();

    expect(auditEvents).toHaveLength(1);

    expect(auditEvents[0]).toMatchObject({
      actorUserId: user.id,
      targetUserId: user.id,
      action: "USER_PROFILE_UPDATED",
      resource: "USER",
      resourceId: user.id,
      metadata: {
        changedFields: ["firstName"],
      },
    });

    expect(auditEvents[0].ipAddress).toBe("127.0.0.1");
  });

  it("does not create an audit event when values are unchanged", async () => {
    const result = await updateOwnProfile({
      userId: user.id,
      firstName: "Original",
      lastName: "Name",
    });

    expect(result).toMatchObject({
      firstName: "Original",
      lastName: "Name",
    });

    expect(await findProfileAuditEvents()).toHaveLength(0);
  });

  it("updates only the supplied field", async () => {
    await updateOwnProfile({
      userId: user.id,
      firstName: "Updated",
    });

    const storedUser = await prisma.user.findUnique({
      where: {
        id: user.id,
      },
      select: {
        firstName: true,
        lastName: true,
      },
    });

    expect(storedUser).toEqual({
      firstName: "Updated",
      lastName: "Name",
    });
  });

  it("rejects an unknown user", async () => {
    await expect(
      updateOwnProfile({
        userId: randomUUID(),
        firstName: "Updated",
      }),
    ).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("does not update the profile if audit persistence fails", async () => {
    await expect(
      updateOwnProfile({
        userId: user.id,
        firstName: "Must Roll Back",
        // recordAuditEvent validates the maximum IP length.
        // Its failure occurs inside the Prisma transaction.
        ipAddress: "x".repeat(46),
      }),
    ).rejects.toThrow();

    const storedUser = await prisma.user.findUnique({
      where: {
        id: user.id,
      },
      select: {
        firstName: true,
        lastName: true,
      },
    });

    expect(storedUser).toEqual({
      firstName: "Original",
      lastName: "Name",
    });

    expect(await findProfileAuditEvents()).toHaveLength(0);
  });
});
