import type { Page } from "@playwright/test";
import { createList, createUser, expect, signIn, sql, test, uniq } from "./support";

const addr = (domain: string) => `s.${uniq()}@${domain}`;

/** Posts through the real API as the signed-in page (same site, so the request is accepted). */
async function post(page: Page, listIds: string[], subject: string, body = "<p>Hello <strong>team</strong></p>") {
  const res = await page.request.post("/api/emails", {
    headers: { origin: new URL(page.url()).origin },
    data: { subject, body, mailingListIds: listIds },
  });
  expect(res.status()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

async function openStatus(page: Page, tab: "Sent" | "Failed" | "Bounced" = "Sent") {
  await page.goto("/status");
  await page.getByRole("tab", { name: tab }).click();
}

/**
 * The Failed and Bounced tabs show what has happened so far and refresh when opened (they don't poll), while the
 * worker keeps sending in the background. Re-open the tab until it shows `rows` rows.
 */
async function openWhenReady(page: Page, tab: "Failed" | "Bounced", rows: number) {
  const table = page.getByRole("table", { name: tab });
  await expect
    .poll(
      async () => {
        await openStatus(page, tab);
        // Wait until loading is over: while loading, the only row is the "Loading…" placeholder.
        await expect(table).not.toHaveAttribute("aria-busy", "true");
        await expect(table.locator("tbody tr").first()).toBeVisible();
        const text = await table.textContent();
        return text?.includes("No failed") || text?.includes("No bounced")
          ? 0
          : await table.locator("tbody tr").count();
      },
      { timeout: 30_000, intervals: [500, 1000] },
    )
    .toBe(rows);
  return table;
}

test.describe("Status (PRD F15, F16)", () => {
  test("POST-046 / POST-047 / STAT-005 / STAT-006 after Post, Status shows the new posting's progress; counts filter recipients", async ({
    page,
  }) => {
    const user = await createUser();
    const list = await createList(user.id, `Mixed ${uniq()}`, [
      addr("portal.test"),
      addr("portal.test"),
      addr("bounce.test"),
      addr("nonexist.test"),
      addr("fail.test"),
    ]);
    await signIn(page, user.email);
    await page.goto(`/posting?list=${list}`);
    await page.getByLabel("Subject").fill("Progress test");
    await page.getByRole("textbox", { name: "Message" }).click();
    await page.getByRole("textbox", { name: "Message" }).pressSequentially("Hello there");
    await page.getByRole("button", { name: "Post" }).click();

    await expect(page).toHaveURL(/\/status\?tab=sent&posting=/);
    const popup = page.getByRole("dialog", { name: "Progress test" });
    await expect(popup).toBeVisible();
    const CHIPS = { Delivered: /^Delivered/, Bounced: /^Bounced/, Failed: /^Failed/, Waiting: /^Waiting/ } as const;
    const chip = (label: keyof typeof CHIPS) =>
      popup.getByRole("group", { name: "Show recipients" }).getByRole("button", { name: CHIPS[label] });
    await expect(chip("Waiting")).toContainText(/^Waiting0$/, { timeout: 30_000 });
    await expect(chip("Delivered")).toContainText("2");
    await expect(chip("Bounced")).toContainText("2");
    await expect(chip("Failed")).toContainText("1");
    await expect(popup).toContainText("2 of 5 reached · 1 failed · 2 bounced");
    await expect(popup.getByRole("region", { name: "Message" })).toContainText("Hello there");

    await chip("Bounced").click();
    await expect(chip("Bounced")).toHaveAttribute("aria-pressed", "true");
    const rows = popup.getByRole("table", { name: "Recipients" }).locator("tbody tr");
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText("Bounced");

    await page.keyboard.press("Escape");
    await expect(page.getByRole("table", { name: "Sent" })).toContainText("Progress test");
  });

  test("STAT-007 there is no New posting button on Status", async ({ page }) => {
    const user = await createUser();
    await signIn(page, user.email);
    await openStatus(page);
    await expect(page.getByRole("heading", { name: "Status", level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "New posting" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "New posting" })).toHaveCount(0);
  });

  test("STAT-021 / STAT-027 / STAT-028 / STAT-030 / STAT-026 Failed: tick rows (no popup), cancel keeps them, confirm deletes", async ({
    page,
  }) => {
    const user = await createUser();
    const list = await createList(user.id, `Fails ${uniq()}`, [
      addr("fail.test"),
      addr("fail.test"),
      addr("portal.test"),
    ]);
    await signIn(page, user.email);
    await post(page, [list], "Failing post");
    const table = await openWhenReady(page, "Failed", 2);
    await expect(table).toContainText("The recipient's mail server is busy (421). Try again later.");

    const del = page.getByRole("button", { name: /^Delete selected/ });
    await expect(del).toBeDisabled();
    const first = table.locator("tbody tr").first().getByRole("checkbox");
    await first.check();
    await expect(page.getByRole("dialog")).toHaveCount(0); // ticking never opens the popup
    await expect(del).toHaveText("Delete selected (1)");
    await del.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
    await expect(table.locator("tbody tr")).toHaveCount(2);

    await del.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Deleted" })).toHaveText("Deleted 1 failed address.");
    await expect(table.locator("tbody tr")).toHaveCount(1);
  });

  test("STAT-029 the heading box selects every failed address on all pages", async ({ page }) => {
    const user = await createUser();
    const list = await createList(
      user.id,
      `Many fails ${uniq()}`,
      Array.from({ length: 12 }, () => addr("fail.test")),
    );
    await signIn(page, user.email);
    await post(page, [list], "Twelve failures");
    await openWhenReady(page, "Failed", 10); // first page of 10
    const pager = page.getByRole("navigation", { name: "Pages" });
    await expect
      .poll(
        async () => {
          await openStatus(page, "Failed");
          return (await pager.textContent()) ?? "";
        },
        { timeout: 30_000, intervals: [500, 1000] },
      )
      .toContain("of 12");
    await page.getByRole("checkbox", { name: "Select all failed addresses (all pages)" }).check();
    await expect(page.getByRole("button", { name: /^Delete selected/ })).toHaveText("Delete selected (12)");
    await page.getByRole("button", { name: /^Delete selected/ }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Deleted" })).toHaveText("Deleted 12 failed addresses.");
    await expect(page.getByRole("table", { name: "Failed" })).toContainText("No failed addresses.");
  });

  test("STAT-046 / STAT-048 / STAT-049 Bounced: rows with reason; the subject opens the posting", async ({ page }) => {
    const user = await createUser();
    const list = await createList(user.id, `Bounces ${uniq()}`, [addr("nonexist.test"), addr("portal.test")]);
    await signIn(page, user.email);
    await post(page, [list], "Bounce post");
    const table = await openWhenReady(page, "Bounced", 1);
    await expect(table).toContainText("Does not exist");
    await table.getByRole("button", { name: "Bounce post" }).click();
    await expect(page.getByRole("dialog", { name: "Bounce post" })).toBeVisible();
  });

  test("STAT-009 a stored message is shown cleaned: nothing in it runs", async ({ page }) => {
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs++;
      void d.dismiss();
    });
    const user = await createUser();
    const list = await createList(user.id, `XSS ${uniq()}`, [addr("portal.test")]);
    await signIn(page, user.email);
    const id = await post(page, [list], "Stored payload");
    // Simulate a message that got into the database some other way (the server would have cleaned it on save).
    await sql().query(`update "Email" set body = $2 where id = $1`, [
      id,
      '<p>Safe text</p><img src=x onerror="alert(1)"><a href="javascript:alert(2)">bad</a><svg onload="alert(3)"></svg>',
    ]);
    await page.goto(`/status?posting=${id}`);
    const message = page.getByRole("dialog", { name: "Stored payload" }).getByRole("region", { name: "Message" });
    await expect(message).toContainText("Safe text");
    await expect(message.locator("img, svg, script")).toHaveCount(0);
    await expect(message.locator('a[href^="javascript"]')).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(dialogs).toBe(0);
  });

  test("STAT-008b another user's posting can't be opened from the address bar", async ({ page }) => {
    const owner = await createUser();
    const list = await createList(owner.id, `Own ${uniq()}`, [addr("portal.test")]);
    await signIn(page, owner.email);
    const id = await post(page, [list], "Private post");
    await page.context().clearCookies();
    const other = await createUser();
    await signIn(page, other.email);
    await page.goto(`/status?posting=${id}`);
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText("That email was not found.");
  });
});
