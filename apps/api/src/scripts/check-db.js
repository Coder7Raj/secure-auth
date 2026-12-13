import { prisma } from "../lib/prisma.js";

try {
  await prisma.$connect();

  const result = await prisma.$queryRaw`SELECT NOW() AS current_time`;

  console.log("Database connection successful!");
  console.log("Database time:", result[0].current_time);
} catch (error) {
  console.error("Database connection failed:", error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}

// test script to check database connection and record counts
// import { prisma } from "../lib/prisma.js";

// try {
//   await prisma.$connect();

//   const result = await prisma.$queryRaw`
//     SELECT
//       current_database() AS database,
//       current_schema() AS schema,
//       current_user AS database_user,
//       inet_server_port() AS server_port,
//       NOW() AS current_time
//   `;

//   const counts = await prisma.$queryRaw`
//     SELECT
//       (SELECT COUNT(*) FROM users) AS users,
//       (SELECT COUNT(*) FROM audit_logs) AS audit_logs,
//       (SELECT COUNT(*) FROM login_attempts) AS login_attempts,
//       (SELECT COUNT(*) FROM login_throttles) AS login_throttles,
//       (SELECT COUNT(*) FROM sessions) AS sessions,
//       (SELECT COUNT(*) FROM refresh_tokens) AS refresh_tokens
//   `;

//   console.log("\nDATABASE CONNECTION:");
//   console.table(result);

//   console.log("\nDATABASE RECORD COUNTS:");
//   console.table(counts);
// } catch (error) {
//   console.error("Database check failed:", error);
//   process.exitCode = 1;
// } finally {
//   await prisma.$disconnect();
// }
