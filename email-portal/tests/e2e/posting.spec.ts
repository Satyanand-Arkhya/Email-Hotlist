import { parseMailbox } from "../../src/lib/mailbox";
import type { Page } from "@playwright/test";
import { createList, createUser, expect, signIn, sql, test, uniq } from "./support";

async function setup(page: Page) {
  const user = await createUser({ name: "Priya Raman" });
  const java = await createList(user.id, `Java ${uniq()}`, ["a@x.com", "b@x.com", "dup@x.com"]);
  const react = await createList(user.id, `React ${uniq()}`, ["dup@x.com", "c@x.com"]);
  await signIn(page, user.email);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Posting" }).click();
  await expect(page.getByRole("heading", { name: "Posting", level: 1 })).toBeVisible();
  return { user, java, react };
}

const editorBox = (page: Page) => page.getByRole("textbox", { name: "Message" });

async function latestPosting(userId: string) {
  const { rows } = await sql().query<{ id: string; subject: string; body: string; recipientCount: number }>(
    `select id, subject, body, "recipientCount" from "Email" where "userId" = $1 order by "createdAt" desc limit 1`,
    [userId],
  );
  return rows[0];
}

test.describe("Posting (PRD F14)", () => {
  test("POST-001 / POST-002 From name is the user, From email ID is the portal address, replies go to the user; all read-only", async ({
    page,
  }) => {
    const { user } = await setup(page);
    const fromName = page.getByLabel("From name");
    const fromEmail = page.getByLabel("From email ID");
    const replyTo = page.getByLabel("Replies go to");
    await expect(fromName).toHaveValue("Priya Raman");
    // MAIL_SYSTEM_FROM (alerts@arkhyatech.com in production)
    await expect(fromEmail).toHaveValue(parseMailbox(process.env.MAIL_SYSTEM_FROM ?? "")!.address);
    await expect(replyTo).toHaveValue(user.email);
    for (const field of [fromName, fromEmail, replyTo]) await expect(field).toHaveAttribute("readonly", "");
  });

  test("POST-003 / POST-004 / POST-005 live count: one list, two lists (duplicate once), All locks the others", async ({
    page,
  }) => {
    const { java, react } = await setup(page);
    const count = page.getByText(/^This will go to|^Pick at least one/);
    await expect(count).toHaveText("Pick at least one mailing list.");
    const javaBox = page.getByRole("checkbox", { name: /^Java/ });
    const reactBox = page.getByRole("checkbox", { name: /^React/ });
    await javaBox.check();
    await expect(count).toContainText("This will go to 3 people.");
    await reactBox.check();
    await expect(count).toContainText("This will go to 4 people."); // dup@x.com once
    await reactBox.uncheck();
    await page.getByRole("checkbox", { name: /^All mailing lists/ }).check();
    await expect(javaBox).toBeDisabled();
    await expect(reactBox).toBeChecked();
    await expect(count).toContainText("This will go to 4 people.");
    expect(java && react).toBeTruthy();
  });

  test("ML-082b ?list= preselects one of my lists; someone else's list id is ignored", async ({ page }) => {
    const { java } = await setup(page);
    await page.goto(`/posting?list=${java}`);
    await expect(page.getByRole("checkbox", { name: /^Java/ })).toBeChecked();
    await expect(page.getByText(/This will go to 3 people/)).toBeVisible();
    const other = await createUser();
    const theirs = await createList(other.id, "Theirs", ["t@x.com"]);
    await page.goto(`/posting?list=${theirs}`);
    await expect(page.getByText("Pick at least one mailing list.")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /Theirs/ })).toHaveCount(0);
  });

  test("POST-006 / POST-007 / POST-008 missing lists, subject or message show messages", async ({ page }) => {
    await setup(page);
    await page.getByRole("button", { name: "Post" }).click();
    await expect(page.getByText("Pick at least one mailing list.").first()).toBeVisible();
    await expect(page.getByText("Enter a subject.")).toBeVisible();
    await page.getByRole("checkbox", { name: /^Java/ }).check();
    await page.getByLabel("Subject").fill("Hello");
    await page.getByRole("button", { name: "Post" }).click();
    await expect(page.getByText("Write a message.")).toBeVisible();
  });

  test("POST-011 / POST-046 formatting reaches the saved email; Post opens Status for the new posting", async ({
    page,
  }) => {
    const { user } = await setup(page);
    await page.getByRole("checkbox", { name: /^Java/ }).check();
    await page.getByLabel("Subject").fill("Open roles this week");
    const ed = editorBox(page);
    await ed.click();
    await page.keyboard.type("Important update");
    await page.keyboard.press("Control+A");
    await page.getByRole("button", { name: "Bold" }).click();
    await expect(page.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Align centre" }).click();
    // Send keys to the editor itself: on touch devices a toolbar tap can briefly move focus to the button.
    await ed.press("End");
    await ed.press("Enter");
    await page.getByRole("button", { name: "Bulleted list" }).click();
    await ed.pressSequentially("first point");
    await page.getByRole("button", { name: "Post" }).click();

    await expect(page).toHaveURL(/\/status\?tab=sent&posting=[0-9a-f-]{36}$/);
    const saved = await latestPosting(user.id);
    expect(saved?.subject).toBe("Open roles this week");
    expect(saved?.recipientCount).toBe(3);
    expect(saved?.body).toContain("<strong>Important update</strong>");
    expect(saved?.body).toContain('style="text-align:center"');
    // The new list item keeps the centring of the line above it (normal editor behaviour).
    expect(saved?.body).toMatch(/<ul><li><p[^>]*>first point<\/p><\/li><\/ul>/);
  });

  test("POST-027b a javascript: link can't be added in the editor", async ({ page }) => {
    await setup(page);
    await editorBox(page).click();
    await page.keyboard.type("click me");
    await page.keyboard.press("Control+A");
    await page.getByRole("button", { name: "Link" }).click();
    await page.getByLabel("Link address").fill("javascript:alert(1)");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Use a web address" })).toBeVisible();
    await expect(editorBox(page).locator("a")).toHaveCount(0);
    await page.getByLabel("Link address").fill("https://arkhyatech.test/jobs");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(editorBox(page).locator('a[href="https://arkhyatech.test/jobs"]')).toHaveCount(1);
  });

  test("POST-025b / SEC-022e pasting dangerous HTML into the editor runs nothing and saves nothing unsafe", async ({
    page,
  }) => {
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs++;
      void d.dismiss();
    });
    const { user } = await setup(page);
    await page.getByRole("checkbox", { name: /^Java/ }).check();
    await page.getByLabel("Subject").fill("Paste test");
    await editorBox(page).click();
    await editorBox(page).evaluate((el) => {
      const dt = new DataTransfer();
      dt.setData(
        "text/html",
        '<p>Hello <img src=x onerror="alert(1)"><a href="javascript:alert(2)">bad link</a><script>alert(3)</script><b>bold</b></p>',
      );
      dt.setData("text/plain", "Hello bad link bold");
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect(editorBox(page)).toContainText("bold");
    await expect(editorBox(page).locator("img, script")).toHaveCount(0);
    await page.getByRole("button", { name: "Post" }).click();
    await expect(page).toHaveURL(/\/status\?/);
    const saved = await latestPosting(user.id);
    expect(saved?.body).not.toMatch(/<img|<script|javascript:|onerror/i);
    expect(saved?.body).toContain("<strong>bold</strong>");
    expect(dialogs).toBe(0);
  });

  test("POST-012b a user with no mailing lists is told to create one; Post is disabled", async ({ page }) => {
    const user = await createUser();
    await signIn(page, user.email);
    await page.goto("/posting");
    await expect(page.getByText("You don't have any mailing lists yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Post" })).toBeDisabled();
  });

  test("SEC-031i the editor works under the strict CSP (no violations)", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (m) => {
      if (/content security policy/i.test(m.text())) violations.push(m.text());
    });
    await setup(page);
    await editorBox(page).click();
    await page.keyboard.type("typing works");
    await expect(editorBox(page)).toContainText("typing works");
    expect(violations).toEqual([]);
  });
});
