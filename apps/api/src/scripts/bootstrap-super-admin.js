import "dotenv/config";

import { prisma } from "../lib/prisma.js";

const emailArgument = process.argv[2];
const confirmed = process.argv.includes("--confirm");

function validateEnvironment() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required.");
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("Bootstrap is disabled in production.");
  }

  if (process.env.NODE_ENV === "test") {
    throw new Error("Bootstrap cannot run against the test environment.");
  }

  const databaseUrl = new URL(process.env.DATABASE_URL);
  const databaseName = decodeURIComponent(
    databaseUrl.pathname.replace(/^\/+/, ""),
  );

  const localHosts = ["localhost", "127.0.0.1", "::1"];

  if (!localHosts.includes(databaseUrl.hostname)) {
    throw new Error("Bootstrap is restricted to a local development database.");
  }

  if (databaseName.toLowerCase().includes("test")) {
    throw new Error("Bootstrap cannot run against a test database.");
  }

  return { databaseName, hostname: databaseUrl.hostname };
}

async function bootstrapSuperAdmin(email) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        status: true,
      },
    });

    if (!user) {
      throw new Error(`No account found for ${email}.`);
    }

    if (user.status !== "ACTIVE") {
      throw new Error(
        `Account ${email} must be ACTIVE. Current status: ${user.status}.`,
      );
    }

    const role = await tx.role.findUnique({
      where: { name: "SUPER_ADMIN" },
      select: {
        id: true,
        name: true,
        isSystem: true,
      },
    });

    if (!role || !role.isSystem) {
      throw new Error(
        "System SUPER_ADMIN role not found. Run npm run db:seed first.",
      );
    }

    const existingAssignment = await tx.userRole.findUnique({
      where: {
        userId_roleId: {
          userId: user.id,
          roleId: role.id,
        },
      },
    });

    if (existingAssignment) {
      return {
        assigned: false,
        alreadyAssigned: true,
        user: {
          id: user.id,
          email: user.email,
        },
        role: role.name,
      };
    }

    await tx.userRole.create({
      data: {
        userId: user.id,
        roleId: role.id,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: null,
        targetUserId: user.id,
        action: "SUPER_ADMIN_BOOTSTRAPPED",
        resource: "USER",
        resourceId: user.id,
        metadata: {
          role: "SUPER_ADMIN",
          source: "one_time_bootstrap",
        },
      },
    });

    return {
      assigned: true,
      alreadyAssigned: false,
      user: {
        id: user.id,
        email: user.email,
      },
      role: role.name,
    };
  });
}

async function main() {
  if (!emailArgument || !confirmed) {
    throw new Error(
      "Usage: npm run admin:bootstrap -- user@example.com --confirm",
    );
  }

  const email = emailArgument.trim().toLowerCase();

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("A valid email address is required.");
  }

  const database = validateEnvironment();

  console.log("Starting SUPER_ADMIN bootstrap.");
  console.log(`Database host: ${database.hostname}`);
  console.log(`Database name: ${database.databaseName}`);
  console.log(`Target account: ${email}`);

  const result = await bootstrapSuperAdmin(email);

  console.log("\nBootstrap result:");
  console.log(JSON.stringify(result, null, 2));
}

try {
  await main();
} catch (error) {
  console.error("\nSUPER_ADMIN bootstrap failed:");
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
