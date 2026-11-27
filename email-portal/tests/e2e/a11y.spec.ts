import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { createList, createUser, expect, passwordStep, signIn, test, uniq } from "./support";

/**
 * Accessibility (Project Plan 9.4): every screen and popup is checked with axe-core against WCAG 2.1 A/AA rules.
 * Any violation fails the test and is listed with the rule, the impact and the elements involved.
 */
async function expectAccessible(page: Page, where: string) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const problems = results.violations.map(
    (v) =>
      `${where}: [${v.impact}] ${v.id} — ${v.help}\n    ${v.nodes
        .map((n) => n.target.join(" "))
        .slice(0, 5)
        .join("\n    ")}`,
  );
  expect(problems, problems.join("\n")).toEqual([]);
}

test.describe("accessibility (WCAG 2.1 AA, axe-core)", () => {
  test("A11Y-001 sign-in screens", async ({ page }) => {
    await page.goto("/login");
    await expectAccessible(page, "Sign in");
    await page.goto("/forgot-password");
    await expectAccessible(page, "Forgot password");
    await page.goto("/reset-password#token=" + "a".repeat(43));
    await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
    await expectAccessible(page, "Set a new password");
    const user = await createUser();
    await passwordStep(page, user.email);
    await expectAccessible(page, "Sign-in code");
  });

  test("A11Y-002 User screens and popups", async ({ page }) => {
    const user = await createUser();
    await createList(user.id, `Java ${uniq()}`, ["a@x.com", "b@x.com"]);
    await signIn(page, user.email);
    await expect(page.getByRole("table", { name: "My mailing lists" }).locator("tbody tr").first()).toContainText(
      "Java",
    );
    await expectAccessible(page, "My mailing lists");
    await page.getByRole("table", { name: "My mailing lists" }).locator("tbody tr").first().click();
    await expect(page.getByRole("dialog").getByRole("table", { name: "Addresses" })).toContainText("a@x.com");
    await expectAccessible(page, "Mailing list popup");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "New mailing list" }).click();
    await expectAccessible(page, "New mailing list popup");
    await page.keyboard.press("Escape");

    await page.goto("/posting");
    await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
    await expectAccessible(page, "Posting");

    await page.goto("/status");
    await expectAccessible(page, "Status › Sent");
    await page.getByRole("tab", { name: "Failed" }).click();
    await expectAccessible(page, "Status › Failed");
    await page.getByRole("tab", { name: "Bounced" }).click();
    await expectAccessible(page, "Status › Bounced");
  });

  test("A11Y-003 Admin screens and popups", async ({ page }) => {
    const admin = await createUser({ role: "ADMIN" });
    await signIn(page, admin.email);
    await expect(page.getByRole("region", { name: "Totals" })).toBeVisible();
    await expect(page.getByRole("table", { name: "Users at a glance" }).locator("tbody tr").first()).not.toContainText(
      "Loading",
    );
    await expectAccessible(page, "Dashboard");
    await page
      .getByRole("region", { name: "Totals" })
      .getByRole("button", { name: /^Emails sent/ })
      .click();
    await expectAccessible(page, "Dashboard number popup");
    await page.keyboard.press("Escape");

    await page.goto("/admin/users");
    await expect(page.getByRole("table", { name: "Users" }).locator("tbody tr").first()).not.toContainText("Loading");
    await expectAccessible(page, "Users");
    await page.getByRole("table", { name: "Users" }).locator("tbody tr").first().click();
    await expect(page.getByRole("dialog").getByRole("tab", { name: "Activity" })).toBeVisible();
    await expectAccessible(page, "User popup");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Add user" }).click();
    await expectAccessible(page, "Add user popup");
    await page.keyboard.press("Escape");

    await page.goto("/admin/mailing-lists");
    await expect(page.getByRole("table", { name: "All mailing lists" }).locator("tbody tr").first()).not.toContainText(
      "Loading",
    );
    await expectAccessible(page, "Admin mailing lists");
    await page.getByRole("table", { name: "All mailing lists" }).locator("tbody tr").first().click();
    await expect(page.getByRole("dialog").getByRole("tab", { name: /^Addresses/ })).toBeVisible();
    await expectAccessible(page, "Admin mailing list popup");
    await page.keyboard.press("Escape");

    await page.goto("/admin/status");
    await expect(page.getByRole("table", { name: "All emails" }).locator("tbody tr").first()).not.toContainText(
      "Loading",
    );
    await expectAccessible(page, "Admin Status");
    await page.getByRole("table", { name: "All emails" }).locator("tbody tr").first().click();
    await expect(page.getByRole("dialog").getByRole("table", { name: "Recipients" })).toBeVisible();
    await expectAccessible(page, "Admin email popup");
  });
});

test.describe("accessibility in dark mode (the prototype follows the device setting)", () => {
  test("A11Y-006 User and Admin screens in dark mode: no WCAG 2.1 AA violations", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    const user = await createUser();
    await createList(user.id, `Dark ${uniq()}`, ["a@x.com"]);
    await signIn(page, user.email);
    await expect(page.getByRole("table", { name: "My mailing lists" }).locator("tbody tr").first()).toContainText(
      "Dark",
    );
    await expectAccessible(page, "Dark: My mailing lists");
    await page.goto("/posting");
    await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
    await expectAccessible(page, "Dark: Posting");
    await page.goto("/status");
    await expectAccessible(page, "Dark: Status");

    await page.context().clearCookies();
    const admin = await createUser({ role: "ADMIN" });
    await signIn(page, admin.email);
    await expect(page.getByRole("table", { name: "Users at a glance" }).locator("tbody tr").first()).not.toContainText(
      "Loading",
    );
    await expectAccessible(page, "Dark: Dashboard");
    await page.getByRole("table", { name: "Users at a glance" }).locator("tbody tr").first().click();
    await expect(page.getByRole("dialog").getByRole("tab", { name: /^Activity/ })).toBeVisible();
    await expectAccessible(page, "Dark: User popup");
  });
});
