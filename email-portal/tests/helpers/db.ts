import { PrismaPg } from "@prisma/adapter-pg";
import { Client } from "pg";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@/generated/prisma/client";

/** Prisma client connected as the least-privilege app role (what the running app uses). */
export function appDb(): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
}

/** Raw SQL clients for checking database-level rules. */
export async function rawAsApp(): Promise<Client> {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  return c;
}
export async function rawAsOwner(): Promise<Client> {
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  return c;
}

/** Tests share one database and never clean up (the activity log can't be emptied), so data is made unique. */
export const uniq = () => randomBytes(6).toString("hex");

/** A user who can really sign in with `password` (Argon2id hash). */
export async function makeUserWithPassword(
  db: PrismaClient,
  password: string,
  over: Partial<{ name: string; email: string; role: "ADMIN" | "USER"; isActive: boolean }> = {},
) {
  const { hashPassword } = await import("@/server/auth/password");
  const u = await makeUser(db, over);
  return db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(password) } });
}

export async function makeUser(
  db: PrismaClient,
  over: Partial<{ name: string; email: string; role: "ADMIN" | "USER"; isActive: boolean }> = {},
) {
  return db.user.create({
    data: {
      name: over.name ?? `Test User ${uniq()}`,
      email: over.email ?? `user.${uniq()}@portal.test`,
      passwordHash: "$argon2id$v=19$m=19456,t=2,p=1$placeholder$placeholder",
      role: over.role ?? "USER",
      isActive: over.isActive ?? true,
    },
  });
}

/**
 * Builds a posting directly in the database (lists → addresses → Email → recipients, duplicates removed), the way
 * POST /api/emails will (Phase 6). Returns recipient ids by address.
 */
export async function makePosting(
  db: PrismaClient,
  opts: { ownerId: string; lists: { name?: string; addresses: string[] }[]; subject?: string; body?: string },
) {
  const lists = [];
  for (const l of opts.lists) {
    const list = await db.mailingList.create({
      data: { userId: opts.ownerId, categoryName: l.name ?? `List ${uniq()}` },
    });
    for (const address of l.addresses) {
      await db.mailingListEmail.create({ data: { mailingListId: list.id, email: address } });
    }
    lists.push(list);
  }
  const unique = [...new Set(opts.lists.flatMap((l) => l.addresses))];
  const email = await db.email.create({
    data: {
      userId: opts.ownerId,
      subject: opts.subject ?? `Subject ${uniq()}`,
      body: opts.body ?? "<p>Hello <strong>there</strong></p>",
      bodyText: "Hello there",
      recipientCount: unique.length,
      mailingLists: { create: lists.map((l) => ({ mailingListId: l.id })) },
      recipients: { create: unique.map((toAddress) => ({ toAddress })) },
    },
    include: { recipients: true },
  });
  const recipient = Object.fromEntries(email.recipients.map((r) => [r.toAddress, r.id])) as Record<string, string>;
  return { email, lists, recipient };
}
