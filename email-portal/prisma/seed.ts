/**
 * Creates the first Admin from ADMIN_NAME / ADMIN_EMAIL / ADMIN_INITIAL_PASSWORD, only if no Admin exists.
 * There is no default password in the code. Safe to run again.
 *
 *   pnpm db:seed
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword, isAcceptablePassword } from "../src/server/auth/password";
import { isValidEmail, normaliseEmail } from "../src/lib/email-address";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const existing = await db.user.count({ where: { role: "ADMIN" } });
    if (existing > 0) {
      console.log("An Admin already exists; nothing to do.");
      return;
    }
    const name = (process.env.ADMIN_NAME ?? "").trim();
    const email = normaliseEmail(process.env.ADMIN_EMAIL ?? "");
    const password = process.env.ADMIN_INITIAL_PASSWORD ?? "";
    if (!name || name.length > 200) throw new Error("ADMIN_NAME must be 1–200 characters");
    if (!isValidEmail(email)) throw new Error("ADMIN_EMAIL is not a valid email address");
    if (!isAcceptablePassword(password)) throw new Error("ADMIN_INITIAL_PASSWORD must be at least 10 characters");

    await db.$transaction(async (tx) => {
      const admin = await tx.user.create({
        data: { name, email, passwordHash: await hashPassword(password), role: "ADMIN" },
      });
      await tx.activityLog.create({
        data: {
          actorId: null,
          subjectUserId: admin.id,
          action: "USER_ADDED",
          details: `created the first Admin ${name} (${email})`,
          entityType: "User",
          entityId: admin.id,
        },
      });
    });
    console.log(`Admin ${email} created. Change the password after the first login (Forgot password).`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
