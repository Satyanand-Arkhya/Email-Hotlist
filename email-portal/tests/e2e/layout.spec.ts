import { createList, createUser, expect, signIn, test, uniq } from "./support";

test.describe("layout and keyboard (PRD §4.1, Project Plan 9.1–9.4)", () => {
  test("UI-005 the top bar and side menu stay in place; only the content scrolls", async ({ page }, info) => {
    test.skip(info.project.name === "phone", "on phones the menu is a row under the top bar");
    const user = await createUser();
    for (let i = 0; i < 25; i++) await createList(user.id, `List ${String(i).padStart(2, "0")} ${uniq()}`, []);
    await signIn(page, user.email);
    await page.getByRole("navigation", { name: "Pages" }).getByLabel("Rows per page").selectOption("20");
    // Wait for the longer page, otherwise there may be nothing to scroll yet.
    await expect(page.getByRole("table", { name: "My mailing lists" }).locator("tbody tr")).toHaveCount(20);
    const header = page.getByRole("banner");
    const nav = page.getByRole("navigation", { name: "Main" });
    const before = { header: await header.boundingBox(), nav: await nav.boundingBox() };
    await page.locator("main#content").evaluate((el) => el.scrollTo(0, el.scrollHeight));
    expect(await page.locator("main#content").evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await header.boundingBox()).toEqual(before.header);
    expect(await nav.boundingBox()).toEqual(before.nav);
    expect(await page.evaluate(() => window.scrollY)).toBe(0); // the page itself never scrolls
  });

  test("UI-045 focus moves into a popup, stays inside, and returns to where it was on close", async ({ page }) => {
    const user = await createUser();
    const name = `Focus ${uniq()}`;
    await createList(user.id, name, ["a@x.com"]);
    await signIn(page, user.email);
    const row = page.getByRole("table", { name: "My mailing lists" }).locator("tbody tr", { hasText: name });
    await row.focus();
    await page.keyboard.press("Enter"); // rows open with the keyboard
    const dialog = page.getByRole("dialog", { name });
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    for (let i = 0; i < 25; i++) await page.keyboard.press("Tab"); // focus is trapped inside the popup
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(row).toBeFocused();
  });

  test("UI-046b keyboard only: sign in, open a list, add an address, post and see it on Status", async ({ page }) => {
    const user = await createUser();
    const name = `Keys ${uniq()}`;
    await createList(user.id, name, []);
    await signIn(page, user.email);
    const row = page.getByRole("table", { name: "My mailing lists" }).locator("tbody tr", { hasText: name });
    await row.focus();
    await page.keyboard.press("Enter");
    await page.getByLabel("Type or paste addresses").focus();
    await page.keyboard.type("keyboard.user@portal.test");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter"); // "Add addresses" is the next control
    await expect(page.getByRole("dialog").getByRole("table", { name: "Addresses" })).toContainText(
      "keyboard.user@portal.test",
    );
    await page.keyboard.press("Escape");

    await page.goto("/posting");
    await page.getByRole("checkbox", { name: new RegExp(`^${name}`) }).focus(); // eslint-disable-line security/detect-non-literal-regexp -- test-made name
    await page.keyboard.press("Space");
    await page.getByLabel("Subject").focus();
    await page.keyboard.type("Typed with the keyboard");
    await page.getByRole("textbox", { name: "Message" }).focus();
    await page.keyboard.type("Hello");
    await page.getByRole("button", { name: "Post" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/status\?/);
    await expect(page.getByRole("dialog", { name: "Typed with the keyboard" })).toBeVisible();
  });

  test("UI-001 / UI-007 top bar and title row: logo, product name, avatar; search and main button on the title row", async ({
    page,
  }) => {
    const user = await createUser({ name: "Priya Raman" });
    await signIn(page, user.email);
    const header = page.getByRole("banner");
    await expect(header.getByRole("img", { name: "Arkhya Tech" })).toBeVisible();
    await expect(header).toContainText("Arkhya Tech Email Portal");
    await expect(header.getByRole("button", { name: /Account menu for Priya Raman/ })).toHaveText("PR");
    const title = page.getByRole("heading", { name: "My mailing lists", level: 1 });
    const search = page.getByRole("searchbox", { name: "Search mailing lists" });
    const main = page.getByRole("button", { name: "New mailing list" });
    const s = (await search.boundingBox())!;
    const m = (await main.boundingBox())!;
    expect(m.x).toBeGreaterThan(s.x); // the main button comes last
    // Same row on wide screens: the search box sits level with the title block (title + the line under it).
    const block = (await title.locator("..").boundingBox())!;
    if (page.viewportSize()!.width >= 1024) {
      expect(s.y).toBeLessThan(block.y + block.height);
      expect(s.y + s.height).toBeGreaterThan(block.y);
    }
  });
});
