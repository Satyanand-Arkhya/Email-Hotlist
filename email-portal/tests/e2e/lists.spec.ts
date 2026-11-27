import type { Page } from "@playwright/test";
import { createUser, expect, formAlert, signIn, sql, test, uniq } from "./support";

async function openMyLists(page: Page) {
  const user = await createUser();
  await signIn(page, user.email);
  await expect(page.getByRole("heading", { name: "My mailing lists", level: 1 })).toBeVisible();
  return user;
}

async function createList(page: Page, name: string) {
  await page.getByRole("button", { name: "New mailing list" }).click();
  const d = page.getByRole("dialog", { name: "New mailing list" });
  await d.getByLabel("Category name").fill(name);
  await d.getByRole("button", { name: "Create" }).click();
  const popup = page.getByRole("dialog", { name });
  await expect(popup).toBeVisible();
  return popup;
}

test.describe("My mailing lists (PRD F11–F13)", () => {
  test("ML-001 / ML-002 New mailing list opens the new list straight away; it appears with its address count", async ({
    page,
  }) => {
    await openMyLists(page);
    await expect(page.getByRole("table", { name: "My mailing lists" })).toContainText("No mailing lists yet");
    const name = `Java Developers ${uniq()}`;
    const popup = await createList(page, name);
    await expect(popup).toContainText("0 addresses");
    await page.keyboard.press("Escape");
    const table = page.getByRole("table", { name: "My mailing lists" });
    await expect(table).toContainText(name);
    await expect(table.getByRole("button", { name: `0 addresses in ${name}` })).toBeVisible();
  });

  test("ML-003 a name you already use is refused", async ({ page }) => {
    await openMyLists(page);
    const name = `Vendors ${uniq()}`;
    await createList(page, name);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "New mailing list" }).click();
    const d = page.getByRole("dialog", { name: "New mailing list" });
    await d.getByLabel("Category name").fill(name.toLowerCase());
    await d.getByRole("button", { name: "Create" }).click();
    await expect(d.getByText("You already have a mailing list with this name.")).toBeVisible();
  });

  test("ML-036 / ML-037 typing shows a live count; adding reports added, tidied and skipped; the table shows them", async ({
    page,
  }) => {
    await openMyLists(page);
    const popup = await createList(page, `Typed ${uniq()}`);
    const box = popup.getByLabel("Type or paste addresses");
    await box.fill("Kira Bell <Kira.Bell@X.com>\nmailto:felix@x.com; a@x.com, A@X.COM\nmaria@@x.com");
    // 3 different valid addresses (A@X.COM is the same as a@x.com) and 1 unreadable piece.
    await expect(popup.getByText(/^Found 3 email addresses · 1 can't be read\./)).toBeVisible();
    await popup.getByRole("button", { name: "Add addresses" }).click();
    const status = popup.getByRole("status").filter({ hasText: "Added" });
    await expect(status).toContainText("Added 3 addresses · 1 already there or repeated · 1 can't be read.");
    await status.getByText("Tidied (1)").click();
    await expect(status).toContainText("Kira.Bell@X.com → kira.bell@x.com");
    const table = popup.getByRole("table", { name: "Addresses" });
    await expect(table.locator("tbody tr")).toHaveCount(3);
    await expect(table).toContainText("Kira Bell");
    await expect(popup).toContainText("3 addresses");
    // The box is cleared after adding; typing more enables the button again.
    await expect(box).toHaveValue("");
    await expect(popup.getByRole("button", { name: "Add addresses" })).toBeDisabled();
    await box.fill("more@x.com");
    await expect(popup.getByRole("button", { name: "Add addresses" })).toBeEnabled();
  });

  test("ML-061 a CSV file is read; ML-065 a non-CSV file is refused", async ({ page }) => {
    await openMyLists(page);
    const popup = await createList(page, `CSV ${uniq()}`);
    const csv = 'email,name\nkira@x.test,Kira Bell\n"Omar Haddad <OMAR@StackHire.test>",\nnot-an-email,Typo Row';
    await popup
      .getByLabel("Upload a CSV or text file")
      .setInputFiles({ name: "contacts.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await expect(popup.getByRole("status").filter({ hasText: "Added" })).toContainText(
      "Added 2 addresses · 1 can't be read.",
    );
    await expect(popup.getByRole("table", { name: "Addresses" })).toContainText("omar@stackhire.test");

    await popup
      .getByLabel("Upload a CSV or text file")
      .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from([1, 2, 3]) });
    await expect(formAlert(page)).toHaveText("Upload a CSV or text file.");
  });

  test("ML-076 / ML-081 filter and remove an address", async ({ page }) => {
    await openMyLists(page);
    const popup = await createList(page, `Remove ${uniq()}`);
    await popup.getByLabel("Type or paste addresses").fill("ann@x.com\nbob@x.com\ncarl@y.com");
    await popup.getByRole("button", { name: "Add addresses" }).click();
    const table = popup.getByRole("table", { name: "Addresses" });
    await expect(table.locator("tbody tr")).toHaveCount(3);
    await popup.getByRole("searchbox", { name: "Filter addresses" }).fill("bob");
    await expect(table.locator("tbody tr")).toHaveCount(1);
    await table.getByRole("button", { name: "Remove bob@x.com" }).click();
    await expect(popup.getByRole("status").filter({ hasText: "Removed" })).toHaveText("Removed bob@x.com.");
    await expect(table).toContainText("No addresses match the filter.");
    await expect(popup).toContainText("2 addresses");
  });

  test("ML-009 / ML-011 / ML-012 rename; delete asks first (cancel keeps it), then the list disappears", async ({
    page,
  }) => {
    await openMyLists(page);
    const popup = await createList(page, `Old ${uniq()}`);
    await popup.getByRole("button", { name: "Rename" }).click();
    const newName = `New ${uniq()}`;
    await popup.getByLabel("New name").fill(newName);
    await popup.getByRole("button", { name: "Save name" }).click();
    const renamed = page.getByRole("dialog", { name: newName });
    await expect(renamed).toBeVisible();

    await renamed.getByRole("button", { name: "Delete", exact: true }).click();
    await renamed.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
    await expect(renamed).toBeVisible();
    await renamed.getByRole("button", { name: "Delete", exact: true }).click();
    await renamed.getByRole("button", { name: "Delete mailing list" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("table", { name: "My mailing lists" })).not.toContainText(newName);
  });

  test("ML-080 a bounced address keeps its Bounced label until removed", async ({ page }) => {
    const user = await openMyLists(page);
    const listName = `Bounced ${uniq()}`;
    const popup = await createList(page, listName);
    await popup.getByLabel("Type or paste addresses").fill("bad@x.com\ngood@x.com");
    await popup.getByRole("button", { name: "Add addresses" }).click();
    await expect(popup.getByRole("table", { name: "Addresses" }).locator("tbody tr")).toHaveCount(2);
    await sql().query(
      `update "MailingListEmail" a set "bouncedAt" = now(), "bounceReason" = 'NOT_FOUND'
       from "MailingList" l where l.id = a."mailingListId" and l."userId" = $1 and a.email = 'bad@x.com'`,
      [user.id],
    );
    await page.keyboard.press("Escape");
    // Click the row that holds this list (not "row 1", which can be the "Loading…" row).
    await page.getByRole("table", { name: "My mailing lists" }).locator("tbody tr", { hasText: listName }).click();
    const reopened = page.getByRole("dialog");
    await expect(reopened.getByRole("row", { name: /bad@x.com/ })).toContainText("Bounced");
    await expect(reopened.getByRole("row", { name: /good@x.com/ })).not.toContainText("Bounced");
    // While a popup is open the page underneath is hidden from assistive technology; close it and refresh.
    await page.keyboard.press("Escape");
    await page.reload();
    await expect(page.getByRole("table", { name: "My mailing lists" })).toContainText("1 bounced");
  });

  test("ML-082 New posting from a list opens Posting with that list chosen", async ({ page }) => {
    await openMyLists(page);
    const popup = await createList(page, `Post ${uniq()}`);
    await popup.getByRole("link", { name: "New posting" }).click();
    await expect(page).toHaveURL(/\/posting\?list=[0-9a-f-]{36}$/);
  });

  test("ML-008 / SEC-022d a list name with HTML is shown as text", async ({ page }) => {
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs++;
      void d.dismiss();
    });
    await openMyLists(page);
    const name = `<img src=x onerror=alert(1)> ${uniq()}`;
    await createList(page, name);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("table", { name: "My mailing lists" })).toContainText("<img src=x onerror=alert(1)>");
    expect(dialogs).toBe(0);
  });
});
