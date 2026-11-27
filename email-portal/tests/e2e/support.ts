import { test as base, expect, type Page } from "@playwright/test";
import { Pool } from "pg";
import { randomBytes, randomInt } from "node:crypto";
import { hashPassword } from "../../src/server/auth/password";
import { extractCode, waitForMessageTo } from "../helpers/mailpit";

/**
 * End-to-end helpers. Tests create their own users (unique emails) directly in the local database and read
 * sign-in codes / reset links from Mailpit. Each test gets its own simulated client IP so per-IP rate limits
 * don't spill between tests (possible locally only because there's no reverse proxy — see client-ip.ts).
 */
let pool: Pool | undefined;
/**
 * Plain SQL (parameterised) as the app's database account. Playwright loads tests as CommonJS, which the
 * generated Prisma client (ES modules only) can't run in, so the e2e helpers use `pg` directly.
 */
export function sql() {
  pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  return pool;
}

export const PASSWORD = "E2e-Password-123";
export const uniq = () => randomBytes(5).toString("hex");

export interface TestUser {
  id: string;
  name: string;
  email: string;
}

export async function createUser(
  over: { role?: "ADMIN" | "USER"; isActive?: boolean; name?: string } = {},
): Promise<TestUser> {
  const id = uniq();
  const name = over.name ?? `E2E ${over.role === "ADMIN" ? "Admin" : "User"} ${id}`;
  const email = `e2e.${id}@portal.test`;
  const { rows } = await sql().query<{ id: string }>(
    `insert into "User" (id, name, email, "passwordHash", role, "isActive", "updatedAt")
     values (gen_random_uuid(), $1, $2, $3, $4::"Role", $5, now()) returning id`,
    [name, email, await hashPassword(PASSWORD), over.role ?? "USER", over.isActive ?? true],
  );
  return { id: rows[0]!.id, name, email };
}

/** A mailing list owned by `userId` with the given addresses (plain SQL; see the note on sql()). */
export async function createList(userId: string, name: string, addresses: string[]): Promise<string> {
  const { rows } = await sql().query<{ id: string }>(
    `insert into "MailingList" (id, "userId", "categoryName", "updatedAt") values (gen_random_uuid(), $1, $2, now()) returning id`,
    [userId, name],
  );
  const listId = rows[0]!.id;
  for (const email of addresses) {
    await sql().query(
      `insert into "MailingListEmail" (id, "mailingListId", email) values (gen_random_uuid(), $1, $2)`,
      [listId, email],
    );
  }
  return listId;
}

export async function setActive(userId: string, active: boolean) {
  await sql().query(`update "User" set "isActive" = $2, "updatedAt" = now() where id = $1`, [userId, active]);
}

export async function countLoginCodes(userId: string): Promise<number> {
  const { rows } = await sql().query<{ n: string }>(`select count(*) as n from "LoginCode" where "userId" = $1`, [
    userId,
  ]);
  return Number(rows[0]!.n);
}

export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    await page.setExtraHTTPHeaders({ "x-forwarded-for": `198.51.${randomInt(0, 255)}.${randomInt(1, 254)}` });
    await use(page);
  },
});
export { expect };

/** The portal's own message box (Next.js also has a hidden role="alert" route announcer). */
export const formAlert = (page: Page) => page.locator('[data-slot="alert"][role="alert"]');
export const formStatus = (page: Page) => page.locator('[data-slot="alert"][role="status"]');

export async function latestCode(email: string): Promise<string> {
  return extractCode(await waitForMessageTo(email, { subjectIncludes: "sign-in code" }));
}

/** Fills email + password and waits for the code screen. */
export async function passwordStep(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Enter your sign-in code" })).toBeVisible();
}

/** Full sign-in through the real screens with the code from the real email. */
export async function signIn(page: Page, email: string) {
  await passwordStep(page, email);
  await page.getByLabel("Sign-in code").fill(await latestCode(email));
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page.getByRole("button", { name: /Account menu/ })).toBeVisible();
}
