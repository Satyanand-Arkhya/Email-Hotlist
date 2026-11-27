import "dotenv/config";
import { defineConfig } from "prisma/config";

/**
 * Migrations run as the database owner (MIGRATION_DATABASE_URL). The running app connects as the
 * least-privilege role in DATABASE_URL, which has no UPDATE/DELETE rights on ActivityLog.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env["MIGRATION_DATABASE_URL"],
  },
});
