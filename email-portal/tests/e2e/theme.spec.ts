import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { createUser, expect, signIn, test } from "./support";

/** Light / Dark / Auto in the account menu (PRD §4.1). Page colours: light #f4f5f7, dark #101216. */
const LIGHT_BG = "rgb(244, 245, 247)";
const DARK_BG = "rgb(16, 18, 22)";
const pageBg = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const htmlTheme = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("data-theme"));

async function pick(page: Page, label: "Light" | "Dark" | "Auto") {
  await page.getByRole("button", { name: /Account menu/ }).click();
  const item = page.getByRole("menuitemradio", { name: label });
  await item.click();
  await expect(item).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
}

test.describe("Appearance: Light / Dark / Auto", () => {
  test("UI-050 picking Dark on a light device turns the portal dark, and it stays dark after reload", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    const user = await createUser();
    await signIn(page, user.email);
    expect(await pageBg(page)).toBe(LIGHT_BG); // Auto on a light device
    await pick(page, "Dark");
    expect(await htmlTheme(page)).toBe("dark");
    expect(await pageBg(page)).toBe(DARK_BG);
    await page.reload();
    expect(await htmlTheme(page)).toBe("dark"); // drawn dark by the server: no flash of light
    expect(await pageBg(page)).toBe(DARK_BG);
    await page.getByRole("button", { name: /Account menu/ }).click();
    await expect(page.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
  });

  test("UI-051 on a dark device: Light overrides it; Auto follows the device again", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    const user = await createUser();
    await signIn(page, user.email);
    expect(await pageBg(page)).toBe(DARK_BG); // Auto on a dark device
    await pick(page, "Light");
    expect(await htmlTheme(page)).toBe("light");
    expect(await pageBg(page)).toBe(LIGHT_BG);
    await page.reload();
    expect(await pageBg(page)).toBe(LIGHT_BG);
    await pick(page, "Auto");
    expect(await htmlTheme(page)).toBeNull();
    expect(await pageBg(page)).toBe(DARK_BG);
    await page.reload();
    expect(await htmlTheme(page)).toBeNull();
  });

  test("UI-052 a tampered appearance cookie is ignored (Auto), and nothing from it reaches the page", async ({
    page,
  }) => {
    const user = await createUser();
    await signIn(page, user.email);
    const url = new URL(page.url());
    for (const value of ['dark"><img src=x onerror=alert(1)>', "DARK", "blue"]) {
      await page.context().addCookies([{ name: "ep_theme", value: encodeURIComponent(value), url: url.origin }]);
      await page.reload();
      expect(await htmlTheme(page)).toBeNull();
      expect(await page.locator("img[src=x]").count()).toBe(0);
    }
  });

  test("UI-053 the choice is per browser: another browser keeps its own", async ({ page, browser }) => {
    const user = await createUser();
    await signIn(page, user.email);
    await pick(page, "Dark");
    const other = await browser.newContext({ colorScheme: "light" });
    const page2 = await other.newPage();
    await signIn(page2, user.email);
    expect(await htmlTheme(page2)).toBeNull();
    expect(await pageBg(page2)).toBe(LIGHT_BG);
    await other.close();
  });

  test("A11Y-007 Dark picked in the menu: no WCAG 2.1 AA violations", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    const admin = await createUser({ role: "ADMIN" });
    await signIn(page, admin.email);
    await pick(page, "Dark");
    await expect(page.getByRole("table", { name: "Users at a glance" }).locator("tbody tr").first()).not.toContainText(
      "Loading",
    );
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    await page.getByRole("button", { name: /Account menu/ }).click();
    const menu = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(menu.violations.map((v) => v.id)).toEqual([]);
  });
});
