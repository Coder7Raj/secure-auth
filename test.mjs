import dotenv from "dotenv";
import fs from "node:fs";

const files = [".env.local", "apps/api/.env", "apps/api/.env.test"];

for (const file of files) {
  console.log(`\nChecking: ${file}`);

  if (!fs.existsSync(file)) {
    console.log("  NOT FOUND");
    continue;
  }

  const parsed = dotenv.parse(fs.readFileSync(file, "utf8"));

  for (const key of ["DATABASE_URL", "DIRECT_URL", "DATABASE_URL_UNPOOLED"]) {
    const value = parsed[key];

    if (!value) {
      console.log(`  ${key}: NOT FOUND`);
      continue;
    }

    try {
      const url = new URL(value);
      console.log(
        `  ${key}: VALID (host=${url.hostname}, database=${url.pathname.slice(1)})`,
      );
    } catch {
      console.log(`  ${key}: INVALID URL`);
    }
  }
}
