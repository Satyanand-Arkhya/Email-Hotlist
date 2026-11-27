import { createUser, expect, formAlert, formStatus, signIn, test, uniq, type TestUser } from "./support";
import { waitForMessageTo } from "../helpers/mailpit";
import type { Page } from "@playwright/test";

async function openUsers(page: Page) {
  const admin = await createUser({ role: "ADMIN" });
  await signIn(page, admin.email);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Users" }).click();
  await expect(page.getByRole("heading", { name: "Users", level: 1 })).toBeVisible();
  return admin;
}

const usersTable = (page: Page) => page.getByRole("table", { name: "Users" });

async function addUser(page: Page, name: string, email: string) {
  await page.getByRole("button", { name: "Add user" }).click();
  const dialog = page.getByRole("dialog", { name: "Add user" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByRole("button", { name: "Save & send" }).click();
  return dialog;
}

/**
 * Searches and returns the one matching row. Waits for a row that really contains the text: a "heading + one row"
 * count alone is also true while the table shows "Loading…", which once made a test act on the wrong user.
 */
async function findUser(page: Page, text: string) {
  await page.getByRole("searchbox", { name: "Search users" }).fill(text);
  const rows = usersTable(page).locator("tbody tr");
  const match = rows.filter({ hasText: text });
  await expect(match).toHaveCount(1);
  await expect(rows).toHaveCount(1);
  return match;
}

test.describe("Admin › Users (PRD F3–F6)", () => {
  test("ADM-001 / ADM-002 Add user takes only Name and Email; Save & send emails the login details and lists the user", async ({
    page,
  }) => {
    await openUsers(page);
    await page.getByRole("button", { name: "Add user" }).click();
    const dialog = page.getByRole("dialog", { name: "Add user" });
    await expect(dialog.getByRole("textbox")).toHaveCount(2);
    await expect(dialog.getByLabel(/password/i)).toHaveCount(0);
    await dialog.getByRole("button", { name: "Cancel" }).click();

    const email = `kim.${uniq()}@portal.test`;
    const added = await addUser(page, "Kim Lee", email);
    await expect(formStatus(page)).toContainText(`were emailed to ${email}`);
    await added.getByRole("button", { name: "Close" }).first().click();
    const mail = await waitForMessageTo(email, { subjectIncludes: "account" });
    expect(mail.Text).toMatch(/Password: [A-Za-z2-9]{20}/);
    await findUser(page, email);
    await expect(usersTable(page)).toContainText("Kim Lee");
    await expect(usersTable(page)).toContainText("Active");
  });

  test("ADM-005 an email that already has an account shows a field error", async ({ page }) => {
    await openUsers(page);
    const existing = await createUser();
    await addUser(page, "Someone", existing.email.toUpperCase());
    await expect(page.getByRole("dialog").getByText("This email already has an account.")).toBeVisible();
  });

  test("ADM-034 / ADM-037 / UI-042 clicking a user opens their popup with totals and tabs; Activity shows what happened", async ({
    page,
  }) => {
    await openUsers(page);
    const email = `popup.${uniq()}@portal.test`;
    const d = await addUser(page, "Popup Person", email);
    await d.getByRole("button", { name: "Close" }).first().click();
    await (await findUser(page, email)).click();

    const dialog = page.getByRole("dialog", { name: "Popup Person" });
    await expect(dialog).toContainText(email);
    for (const label of ["Emails sent", "People reached", "Failed", "Bounced", "Mailing lists"]) {
      await expect(dialog.getByText(label, { exact: true }).first()).toBeVisible();
    }
    // Each tab shows its name and, like the prototype, how many items it holds.
    await expect(dialog.getByRole("tab")).toHaveText([
      /^Emails\s*\d+$/,
      /^Mailing lists\s*0$/,
      /^Failed\s*0$/,
      /^Bounced\s*0$/,
      /^Activity\s*\d+$/,
    ]);
    await expect(dialog.getByRole("table", { name: "Emails" })).toContainText("No emails yet.");
    await dialog.getByRole("tab", { name: "Activity" }).click();
    const activity = dialog.getByRole("table", { name: "Activity" });
    await expect(activity).toContainText("Added user");
    await expect(activity).toContainText("Login details emailed");
    // Plain text only inside the popup: no links or buttons in the activity rows.
    await expect(activity.locator("tbody a, tbody button")).toHaveCount(0);
  });

  test("ADM-016 Edit happens inside the same popup and updates the list", async ({ page }) => {
    await openUsers(page);
    const user = await createUser({ name: `Edit Me ${uniq()}` });
    await (await findUser(page, user.email)).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Edit" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(1); // no second popup
    await dialog.getByLabel("Name").fill("Edited Name");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("dialog", { name: "Edited Name" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(usersTable(page)).toContainText("Edited Name");
  });

  test("ADM-019 / ADM-041 Make Inactive asks first, then the person can't sign in", async ({ page, browser }) => {
    await openUsers(page);
    const user: TestUser = await createUser();
    await (await findUser(page, user.email)).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Make Inactive" }).click();
    await expect(dialog.getByRole("alertdialog")).toContainText("signed out at once");
    await dialog.getByRole("alertdialog").getByRole("button", { name: "Make Inactive" }).click();
    await expect(dialog.getByText("Inactive", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Make Active" })).toBeVisible();

    const other = await browser.newPage();
    await other.goto("/login");
    await other.getByLabel("Email address").fill(user.email);
    await other.getByLabel("Password", { exact: true }).fill("E2e-Password-123");
    await other.getByRole("button", { name: "Sign in" }).click();
    await expect(formAlert(other)).toContainText("Your account is inactive");
    await other.close();
  });

  test("ADM-033 Total emails opens the address list (not the user popup)", async ({ page }) => {
    await openUsers(page);
    const user = await createUser({ name: `Count ${uniq()}` });
    const row = await findUser(page, user.email);
    await row.getByRole("button", { name: /email addresses in/ }).click();
    await expect(page.getByRole("dialog", { name: `Email addresses — ${user.name}` })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(1);
  });

  test("UI-043 a popup closes with Escape, the close button and (on wider screens) a click outside", async ({
    page,
  }, info) => {
    await openUsers(page);
    const user = await createUser();
    const row = await findUser(page, user.email);
    await row.click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await row.click();
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // On phones popups fill the screen (PRD §4.1), so there is no "outside" to click there.
    if (info.project.name !== "phone") {
      await row.click();
      await page.mouse.click(5, 5);
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    await expect(page.getByRole("searchbox", { name: "Search users" })).toHaveValue(user.email); // page kept its search
  });

  test("UI-021 / UI-031 / UI-032 / UI-033 sorting, Rows per page and custom page size", async ({ page }) => {
    await openUsers(page);
    for (let i = 0; i < 6; i++) await createUser();
    await page.reload();
    const nameHeading = usersTable(page).getByRole("columnheader", { name: "Name" });
    await expect(nameHeading).toHaveAttribute("aria-sort", "ascending");
    await nameHeading.getByRole("button").click();
    await expect(nameHeading).toHaveAttribute("aria-sort", "descending");

    const pager = page.getByRole("navigation", { name: "Pages" });
    await expect(pager).toContainText(/Showing 1–10 of \d+/);
    await pager.getByLabel("Rows per page").selectOption("5");
    await expect(pager).toContainText(/Showing 1–5 of \d+/);
    await expect(usersTable(page).locator("tbody tr")).toHaveCount(5);
    await pager.getByRole("button", { name: "Page 2", exact: true }).click(); // not "Page 2xx"
    await expect(pager).toContainText(/Showing 6–10 of/);

    await pager.getByLabel("Rows per page").selectOption("custom");
    const custom = pager.getByLabel(/Custom rows per page/);
    await custom.fill("0");
    await custom.press("Enter");
    await expect(pager.getByRole("alert")).toHaveText("Use a whole number from 1 to 500.");
    await custom.fill("3");
    await custom.press("Enter");
    await expect(usersTable(page).locator("tbody tr")).toHaveCount(3);
    await expect(pager).toContainText(/Showing 1–3 of/);
  });

  test("SEC-022c a name containing HTML is shown as text and never runs", async ({ page }) => {
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs++;
      void d.dismiss();
    });
    await openUsers(page);
    const evil = `<img src=x onerror=alert(1)> ${uniq()}`;
    await createUser({ name: evil });
    const row = await findUser(page, evil.split(" ").at(-1)!); // the unique part
    await expect(row).toContainText("<img src=x onerror=alert(1)>");
    await row.click();
    await expect(page.getByRole("dialog")).toContainText("<img src=x onerror=alert(1)>");
    expect(dialogs).toBe(0);
  });
});

test("UI-006b on phones a popup fills the screen", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "phone layout only");
  await openUsers(page);
  const user = await createUser();
  await (await findUser(page, user.email)).click();
  const box = await page.getByRole("dialog").boundingBox();
  const vp = page.viewportSize()!;
  expect(Math.round(box!.width)).toBe(vp.width);
  expect(Math.round(box!.height)).toBe(vp.height);
});
