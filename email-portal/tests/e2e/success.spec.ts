import { PASSWORD, createList, createUser, expect, latestCode, signIn, test, uniq } from "./support";

/**
 * PRD §6.2 success measures (Project Plan 10.7). Measure 2 (≥ 95% of emails end up in Sent) depends on the real
 * provider and real lists, so it is measured after go-live from the Admin dashboard totals.
 */
test.describe("PRD §6.2 success measures", () => {
  test("SM-001 a user goes from the login page to a sent email in under 2 minutes", async ({ page }) => {
    const user = await createUser();
    const list = `Success ${uniq()}`;
    await createList(user.id, list, [`a.${uniq()}@portal.test`, `b.${uniq()}@portal.test`]);
    const started = Date.now();

    await page.goto("/login");
    await page.getByLabel("Email address").fill(user.email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByLabel("Sign-in code").fill(await latestCode(user.email));
    await page.getByRole("button", { name: "Verify and sign in" }).click();
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Posting" }).click();
    await page.getByRole("checkbox", { name: new RegExp(`^${list}`) }).check(); // eslint-disable-line security/detect-non-literal-regexp -- test-made name
    await page.getByLabel("Subject").fill("Two-minute check");
    await page.getByRole("textbox", { name: "Message" }).click();
    await page.getByRole("textbox", { name: "Message" }).pressSequentially("Hello");
    await page.getByRole("button", { name: "Post" }).click();
    const popup = page.getByRole("dialog", { name: "Two-minute check" });
    await expect(popup).toContainText("2 of 2 reached", { timeout: 60_000 });

    const seconds = (Date.now() - started) / 1000;
    test.info().annotations.push({ type: "login → sent", description: `${seconds.toFixed(1)} s` });
    expect(seconds).toBeLessThan(120);
  });

  test("SM-003 / SM-004 the Admin sees each user's sent count and what they did, without asking anyone", async ({
    page,
  }) => {
    const user = await createUser({ name: `Measured ${uniq()}` });
    const list = `Measured list ${uniq()}`;
    await createList(user.id, list, [`c.${uniq()}@portal.test`]);
    await signIn(page, user.email);
    await page.goto("/posting");
    await page.getByRole("checkbox", { name: new RegExp(`^${list}`) }).check(); // eslint-disable-line security/detect-non-literal-regexp -- test-made name
    await page.getByLabel("Subject").fill("Counted post");
    await page.getByRole("textbox", { name: "Message" }).click();
    await page.getByRole("textbox", { name: "Message" }).pressSequentially("Hi");
    await page.getByRole("button", { name: "Post" }).click();
    await expect(page.getByRole("dialog", { name: "Counted post" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /Account menu/ }).click();
    await page.getByRole("menuitem", { name: "Log out" }).click();

    const admin = await createUser({ role: "ADMIN" });
    await signIn(page, admin.email);
    const glance = page.getByRole("table", { name: "Users at a glance" });
    await page.getByRole("searchbox", { name: "Search users at a glance" }).fill(user.name);
    const row = glance.locator("tbody tr", { hasText: user.name });
    await expect(row).toHaveCount(1);
    // The sent count is right there on the dashboard row.
    await expect(row.getByRole("button", { name: `1 emails sent by ${user.name}` })).toHaveText("1");
    await row.getByText(user.name).click();
    const popup = page.getByRole("dialog", { name: user.name });
    await popup.getByRole("tab", { name: "Activity" }).click();
    await expect(popup.getByRole("tabpanel")).toContainText("Counted post");
    await expect(popup.getByRole("tabpanel")).toContainText(list);
  });
});
