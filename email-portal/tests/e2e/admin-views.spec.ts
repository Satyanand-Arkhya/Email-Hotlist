import type { Page } from "@playwright/test";
import { createList, createUser, expect, signIn, sql, test, uniq } from "./support";

/**
 * Plants a user with: a live list (3 addresses, one bounced), a deleted list, a removed address, and a posting with
 * 1 delivered, 1 failed and 1 bounced recipient — directly in the database (no waiting for the worker).
 */
async function seed() {
  const user = await createUser({ name: `Owner ${uniq()}` });
  const java = await createList(user.id, `Java ${uniq()}`, [
    `a.${uniq()}@portal.test`,
    `f.${uniq()}@fail.test`,
    `b.${uniq()}@nonexist.test`,
  ]);
  const old = await createList(user.id, `Old ${uniq()}`, [`o.${uniq()}@portal.test`]);
  await sql().query(`update "MailingList" set "deletedAt" = now(), "deletedById" = $2 where id = $1`, [old, user.id]);
  await sql().query(
    `insert into "MailingListEmail" (id, "mailingListId", email, "deletedAt", "deletedById") values (gen_random_uuid(), $1, $2, now(), $3)`,
    [java, `removed.${uniq()}@portal.test`, user.id],
  );
  const { rows: addrs } = await sql().query<{ email: string }>(
    `select email from "MailingListEmail" where "mailingListId" = $1 and "deletedAt" is null order by email`,
    [java],
  );
  const subject = `Admin view post ${uniq()}`;
  const { rows } = await sql().query<{ id: string }>(
    `insert into "Email" (id, "userId", subject, body, "bodyText", "recipientCount") values (gen_random_uuid(), $1, $2, '<p>Hello <strong>all</strong></p>', 'Hello all', 3) returning id`,
    [user.id, subject],
  );
  const emailId = rows[0]!.id;
  await sql().query(`insert into "EmailMailingList" ("emailId", "mailingListId") values ($1, $2)`, [emailId, java]);
  for (const { email } of addrs) {
    const status = email.includes("@fail.") ? "FAILED" : email.includes("@nonexist.") ? "BOUNCED" : "SENT";
    await sql().query(
      `insert into "EmailRecipient" (id, "emailId", "toAddress", status, error, "sentAt", "updatedAt") values (gen_random_uuid(), $1, $2, $3::"RecipientStatus", $4, $5, now())`,
      [
        emailId,
        email,
        status,
        status === "FAILED"
          ? "The recipient's mail server is busy (421). Try again later."
          : status === "BOUNCED"
            ? "Address does not exist"
            : null,
        status === "SENT" ? new Date() : null,
      ],
    );
    if (status === "BOUNCED") {
      await sql().query(
        `update "MailingListEmail" set "bouncedAt" = now(), "bounceReason" = 'NOT_FOUND' where "mailingListId" = $1 and email = $2`,
        [java, email],
      );
      await sql().query(
        `insert into "RemovedEmail" (id, "userId", "mailingListId", email, reason, "emailId") values (gen_random_uuid(), $1, $2, $3, 'NOT_FOUND', $4)`,
        [user.id, java, email, emailId],
      );
    }
  }
  return { user, java, subject, emailId };
}

/** Picks a user in the user filter: search first (there can be thousands of users), then choose. */
async function filterByUser(page: Page, user: { id: string; email: string }) {
  await page.getByRole("searchbox", { name: "Find user" }).fill(user.email);
  await expect(page.getByLabel("Filter by user").locator(`option[value="${user.id}"]`)).toHaveCount(1);
  await page.getByLabel("Filter by user").selectOption(user.id);
}

async function asAdmin(page: Page) {
  const admin = await createUser({ role: "ADMIN" });
  await signIn(page, admin.email);
}

test.describe("Admin views (PRD F7–F9)", () => {
  test("DASH-001 / DASH-002 / DASH-003 the Dashboard's five totals each open the list behind them", async ({
    page,
  }) => {
    await seed();
    await asAdmin(page);
    await expect(page).toHaveURL(/\/admin\/dashboard$/);
    const totals = page.getByRole("region", { name: "Totals" });
    // Each tile's accessible name is its visible text: the label, then the number (e.g. "Users 1,892").
    const TILES = [
      ["Users", /^Users\s?[\d,]+/],
      ["Mailing lists", /^Mailing lists\s?[\d,]+/],
      ["Emails sent", /^Emails sent\s?[\d,]+/],
      ["Failed addresses", /^Failed addresses\s?[\d,]+/],
      ["Bounced addresses", /^Bounced addresses\s?[\d,]+/],
    ] as const;
    for (const [label, name] of TILES) {
      await totals.getByRole("button", { name }).click();
      const popup = page.getByRole("dialog", { name: label });
      await expect(popup).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(1);
      await expect(popup.locator("tbody a, tbody button")).toHaveCount(0); // rows are plain text
      await page.keyboard.press("Escape");
    }
  });

  test("DASH-004 users at a glance: a user's counts open their lists; the row opens the user", async ({ page }) => {
    const { user } = await seed();
    await asAdmin(page);
    await page.getByRole("searchbox", { name: "Search users at a glance" }).fill(user.name);
    const row = page.getByRole("table", { name: "Users at a glance" }).locator("tbody tr", { hasText: user.name });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: `1 failed addresses of ${user.name}` }).click();
    await expect(page.getByRole("dialog", { name: `Failed addresses — ${user.name}` })).toContainText("busy (421)");
    await page.keyboard.press("Escape");
    await row.getByRole("button", { name: `1 emails sent by ${user.name}` }).click();
    await expect(page.getByRole("dialog", { name: `Emails sent — ${user.name}` })).toContainText("Admin view post");
    await page.keyboard.press("Escape");
    await row.click();
    await expect(page.getByRole("dialog", { name: user.name })).toBeVisible();
  });

  test("DASH-005 Needs attention lists postings nobody received and inactive users", async ({ page }) => {
    const inactive = await createUser({ isActive: false, name: `Inactive ${uniq()}` });
    await asAdmin(page);
    const attention = page.getByRole("region", { name: "Needs attention" });
    await expect(attention).toContainText("Postings nobody received");
    await expect(attention).toContainText("Inactive users");
    await attention.getByRole("button", { name: inactive.name }).click();
    await expect(page.getByRole("dialog", { name: inactive.name })).toContainText("Inactive");
  });

  test("AML-001 / AML-002 / AML-003 / AML-004 / AML-005 Mailing lists: owner, Deleted label, user filter; view-only popup", async ({
    page,
  }) => {
    const { user, java } = await seed();
    await asAdmin(page);
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Mailing lists" }).click();
    await filterByUser(page, user);
    const table = page.getByRole("table", { name: "All mailing lists" });
    await expect(table.locator("tbody tr")).toHaveCount(2);
    await expect(table.locator("tbody tr", { hasText: "Old" })).toContainText("Deleted");
    await table.locator("tbody tr", { hasText: "Java" }).click();
    const popup = page.getByRole("dialog");
    await expect(popup).toContainText(`Owner: ${user.name}`);
    await expect(popup.getByRole("table", { name: "Addresses" }).locator("tbody tr")).toHaveCount(3);
    await expect(popup.getByRole("table", { name: "Addresses" })).toContainText("Bounced");
    await popup.getByRole("tab", { name: "Emails sent" }).click();
    await expect(popup.getByRole("table", { name: "Emails sent to this list" })).toContainText("Admin view post");
    await popup.getByRole("tab", { name: /^Removed/ }).click();
    await expect(popup.getByRole("table", { name: "Removed addresses" }).locator("tbody tr")).toHaveCount(1);
    // View only: no editing controls anywhere in the popup.
    // Exact names of the owner's editing controls (the "Removed" column heading is only a sort button).
    const editing = /^(Rename|Delete|Delete mailing list|Remove .+|Add addresses|Upload a file|New posting)$/;
    await expect(popup.getByRole("button", { name: editing })).toHaveCount(0);
    await expect(popup.getByRole("link", { name: "New posting" })).toHaveCount(0);
    await expect(popup.locator("textarea")).toHaveCount(0);
    expect(java).toBeTruthy();
  });

  test("AML-004b a deleted list still opens with its addresses and a Deleted note", async ({ page }) => {
    const { user } = await seed();
    await asAdmin(page);
    await page.goto("/admin/mailing-lists");
    await filterByUser(page, user);
    await page.getByRole("table", { name: "All mailing lists" }).locator("tbody tr", { hasText: "Old" }).click();
    const popup = page.getByRole("dialog");
    await expect(popup.getByRole("note")).toContainText(`Deleted by ${user.name}`);
    await expect(popup.getByRole("table", { name: "Addresses" }).locator("tbody tr")).toHaveCount(1);
  });

  test("AST-001…006 Status: All / Sent / Failed / Bounced with a user filter; the email popup shows the sender", async ({
    page,
  }) => {
    const { user, subject } = await seed();
    await asAdmin(page);
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Status" }).click();
    await filterByUser(page, user);
    await expect(page.getByRole("table", { name: "All emails" }).locator("tbody tr")).toHaveCount(1);
    await page.getByRole("tab", { name: "Sent" }).click();
    await expect(page.getByRole("table", { name: "Sent emails" })).toContainText(
      "1 of 3 reached · 1 failed · 1 bounced",
    );
    await page.getByRole("tab", { name: "Failed" }).click();
    await expect(page.getByRole("table", { name: "Failed addresses" }).locator("tbody tr")).toHaveCount(1);
    await page.getByRole("tab", { name: "Bounced" }).click();
    const bounced = page.getByRole("table", { name: "Bounced addresses" });
    await expect(bounced).toContainText("Does not exist");
    await bounced.getByRole("button", { name: subject }).click();
    const popup = page.getByRole("dialog", { name: subject });
    await expect(popup).toContainText(`From ${user.name} <${user.email}>`);
    await expect(popup.getByRole("region", { name: "Message" })).toContainText("Hello all");
    await expect(popup.getByRole("button", { name: /Delete|Resend/ })).toHaveCount(0);
  });

  test("UI-004c a User can't open the Admin screens", async ({ page }) => {
    const user = await createUser();
    await signIn(page, user.email);
    for (const path of ["/admin/dashboard", "/admin/mailing-lists", "/admin/status"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/lists$/);
    }
  });
});
