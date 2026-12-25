import { config as loadEnv } from "dotenv";

// Load Next.js local environment variables before importing Prisma client
loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

interface DbHealthRow {
  ok: number;
  current_database: string;
  postgres_version: string;
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.error(
      "Database connection test skipped/failed: DATABASE_URL is not configured in .env.local or .env.",
    );
    process.exitCode = 1;
    return;
  }

  const { prisma } = await import("../src/lib/prisma");

  try {
    await prisma.$connect();
    const rows = await prisma.$queryRaw<DbHealthRow[]>`
      SELECT
        1 AS ok,
        current_database() AS current_database,
        version() AS postgres_version
    `;

    const result = rows[0];
    if (!result || result.ok !== 1) {
      throw new Error("Unexpected query result from PostgreSQL health check.");
    }

    console.log("PostgreSQL connection test succeeded:");
    console.log(`- Database: ${result.current_database}`);
    console.log(`- Server: ${result.postgres_version.split(",")[0] ?? result.postgres_version}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`PostgreSQL connection test failed: ${message}`);
  process.exitCode = 1;
});
