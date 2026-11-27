import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "./env";

/**
 * One Prisma client per server process, connected as the least-privilege app role (DATABASE_URL).
 * Kept on globalThis so development hot reloads don't open a new pool each time.
 */
const globalForDb = globalThis as unknown as { prisma?: PrismaClient };

function createClient(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: env().DATABASE_URL });
  return new PrismaClient({ adapter, log: ["error"] });
}

function client(): PrismaClient {
  if (!globalForDb.prisma) globalForDb.prisma = createClient();
  return globalForDb.prisma;
}

/**
 * Created on first use, not when this file is loaded: `next build` loads every route to read its settings,
 * and a build (e.g. the Docker image) must not need the database address or any secret.
 */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const c = client();
    const value: unknown = Reflect.get(c, prop, c);
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(c) : value;
  },
});
