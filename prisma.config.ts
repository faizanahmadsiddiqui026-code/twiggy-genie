import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";

// Load Next.js local env first, then fallback .env if present
loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

function withConnectTimeout(url: string): string {
  if (!url || url.includes("connect_timeout=")) {
    return url;
  }
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}connect_timeout=30`;
}

const rawDatasourceUrl =
  process.env.DIRECT_URL ??
  process.env.DATABASE_URL_UNPOOLED ??
  process.env.DATABASE_URL ??
  "";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Use DIRECT_URL for schema migrations and Prisma CLI operations (bypasses pooler)
    url: withConnectTimeout(rawDatasourceUrl),
  },
});
