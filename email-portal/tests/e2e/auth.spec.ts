import {
  countLoginCodes,
  createUser,
  expect,
  formAlert,
  formStatus,
  latestCode,
  passwordStep,
  PASSWORD,
  setActive,
  signIn,
  test,
  uniq,
} from "./support";
import { waitForMessageTo } from "../helpers/mailpit";

test.describe("sign-in screens (PRD F1, §4.2)", () => {
  test("UI-008 / AUTH-017 sign-in screen: heading, fields, forgot link; eye button shows/hides the password", async ({
    page,
  }, info) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Arkhya Tech Email Portal" })).toBeVisible();
    await expect(page.getByRole("img", { name: /Arkhya Tech/ }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Forgot password?" })).toBeVisible();
    const pw = page.getByLabel("Password", { exact: true });
    await pw.fill("secret-value");
    await expect(pw).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(pw).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(pw).toHaveAttribute("type", "password");
    // Phones: only the logo and the form; desktop: illustration too.
    const art = page.locator('img[src="/sign-in-art.svg"]');
    if (info.project.name === "phone") await expect(art).toBeHidden();
    else await expect(art).toBeVisible();
  });

  test("AUTH-002 / AUTH-022 / UI-003 a User signs in with the emailed code and lands on My mailing lists", async ({
    page,
  }) => {
    const user = await createUser();
    await passwordStep(page, user.email);
    await expect(page.getByText(user.email)).toBeVisible();
    await page.getByLabel("Sign-in code").fill(await latestCode(user.email));
    await page.getByRole("button", { name: "Verify and sign in" }).click();
    await expect(page).toHaveURL(/\/lists$/);
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link")).toHaveText(["My mailing lists", "Posting", "Status"]);
  });

  test("AUTH-001 / UI-004 the Admin lands on the Dashboard and can't open User pages", async ({ page }) => {
    const admin = await createUser({ role: "ADMIN" });
    await signIn(page, admin.email);
    await expect(page).toHaveURL(/\/admin\/dashboard$/);
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link")).toHaveText(["Dashboard", "Users", "Mailing lists", "Status"]);
    await page.goto("/lists");
    await expect(page).toHaveURL(/\/admin\/dashboard$/);
  });

  test("UI-004b a User can't open Admin pages", async ({ page }) => {
    const user = await createUser();
    await signIn(page, user.email);
    await page.goto("/admin/users");
    await expect(page).toHaveURL(/\/lists$/);
  });

  test("UI-002 / AUTH-041 account menu shows name, email, role; Log out ends the session", async ({ page }) => {
    const user = await createUser({ name: "Priya Raman" });
    await signIn(page, user.email);
    await page.getByRole("button", { name: /Account menu/ }).click();
    const menu = page.getByRole("menu");
    await expect(menu).toContainText("Priya Raman");
    await expect(menu).toContainText(user.email);
    await expect(menu).toContainText("User");
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(page.getByRole("button", { name: /Account menu/ })).toHaveText("PR");

    await page.getByRole("button", { name: /Account menu/ }).click();
    await page.getByRole("menuitem", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/login\?reason=signed_out/);
    await expect(page.getByText("You have been signed out.")).toBeVisible();
    await page.goto("/lists");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("AUTH-004 wrong password shows the generic error and clears the password", async ({ page }) => {
    const user = await createUser();
    await page.goto("/login");
    await page.getByLabel("Email address").fill(user.email);
    await page.getByLabel("Password", { exact: true }).fill("Not-The-Password-1");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(formAlert(page)).toHaveText("Email or password is incorrect.");
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  });

  test("AUTH-009 an Inactive user sees the inactive message", async ({ page }) => {
    const user = await createUser({ isActive: false });
    await page.goto("/login");
    await page.getByLabel("Email address").fill(user.email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(formAlert(page)).toHaveText("Your account is inactive. Ask your admin to make it Active again.");
  });

  test("AUTH-023 / AUTH-024 wrong codes show tries left; the 5th sends the person back to sign in", async ({
    page,
  }) => {
    const user = await createUser();
    await passwordStep(page, user.email);
    const real = await latestCode(user.email);
    const wrong = real === "000000" ? "111111" : "000000";
    const code = page.getByLabel("Sign-in code");
    for (const left of [4, 3, 2, 1]) {
      await code.fill(wrong);
      await page.getByRole("button", { name: "Verify and sign in" }).click();
      await expect(formAlert(page)).toContainText(`${left} ${left === 1 ? "try" : "tries"} left`);
    }
    await code.fill(wrong);
    await page.getByRole("button", { name: "Verify and sign in" }).click();
    await expect(page).toHaveURL(/\/login\?reason=too_many_codes/);
    await expect(formAlert(page)).toHaveText("Too many wrong codes. Please sign in again.");
  });

  test("AUTH-027 Resend code: a new code arrives and works", async ({ page }) => {
    const user = await createUser();
    await passwordStep(page, user.email);
    await waitForMessageTo(user.email, { subjectIncludes: "sign-in code" });
    await page.getByRole("button", { name: "Resend code" }).click();
    await expect(formStatus(page)).toContainText("We've emailed a new code");
    await expect.poll(() => countLoginCodes(user.id)).toBe(2);
    await page.getByLabel("Sign-in code").fill(await latestCode(user.email));
    await page.getByRole("button", { name: "Verify and sign in" }).click();
    await expect(page).toHaveURL(/\/lists$/);
  });

  test("AUTH-037 Back to sign in leaves the code screen and the code screen can't be reopened", async ({ page }) => {
    const user = await createUser();
    await passwordStep(page, user.email);
    await page.getByRole("button", { name: "Back to sign in" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/login/code");
    await expect(page).toHaveURL(/\/login\?reason=sign_in_again/);
  });

  test("AUTH-051 / AUTH-052 pages need a session; a signed-in person opening /login goes home", async ({ page }) => {
    await page.goto("/posting");
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    const user = await createUser();
    await signIn(page, user.email);
    await page.goto("/login");
    await expect(page).toHaveURL(/\/lists$/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/lists$/);
  });

  test("AUTH-046 made Inactive while signed in → next page goes to sign-in with the inactive message", async ({
    page,
  }) => {
    const user = await createUser();
    await signIn(page, user.email);
    await setActive(user.id, false);
    await page.goto("/status");
    await expect(page).toHaveURL(/\/login\?reason=inactive/);
    await expect(formAlert(page)).toContainText("Your account is inactive");
  });

  test("SEC-014 / SEC-013 the session cookie can't be read by page scripts and is SameSite=Strict", async ({
    page,
    context,
  }) => {
    const user = await createUser();
    await signIn(page, user.email);
    expect(await page.evaluate(() => document.cookie)).not.toContain("ep_session");
    const cookie = (await context.cookies()).find((c) => c.name === "ep_session");
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("Strict");
    expect(cookie?.path).toBe("/");
  });
});

test.describe("forgot and reset password (PRD F2)", () => {
  test("AUTH-056 / AUTH-058 / AUTH-064 full reset: link from the email, token hidden from the address bar, mismatch caught", async ({
    page,
  }) => {
    const user = await createUser();
    await page.goto("/login");
    await page.getByRole("link", { name: "Forgot password?" }).click();
    // The sign-in page has a field with the same label: wait until the new page is showing before typing.
    await expect(page.getByRole("heading", { name: "Forgot your password?" })).toBeVisible();
    await page.getByLabel("Email address").fill(user.email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(formStatus(page)).toHaveText("If that address has an account, we've sent a reset link.");

    const mail = await waitForMessageTo(user.email, { subjectIncludes: "Reset" });
    const link = /https?:\/\/[^/\s]+(\/reset-password#token=[A-Za-z0-9_-]+)/.exec(mail.Text)![1]!;
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
    await expect(page).toHaveURL(/\/reset-password$/); // token removed from the URL bar

    await page.getByLabel("New password", { exact: true }).fill("Fresh-Password-77");
    await page.getByLabel("Confirm new password").fill("Different-Password-77");
    await page.getByRole("button", { name: "Set password" }).click();
    await expect(page.getByText("The two passwords don't match.")).toBeVisible();

    await page.getByLabel("Confirm new password").fill("Fresh-Password-77");
    await page.getByRole("button", { name: "Set password" }).click();
    await expect(page).toHaveURL(/\/login\?reason=password_changed/);
    await expect(page.getByText("Your password has been changed.")).toBeVisible();
    await passwordStep(page, user.email, "Fresh-Password-77");
  });

  test("AUTH-057 unknown address gets the same answer", async ({ page }) => {
    await page.goto("/forgot-password");
    await page.getByLabel("Email address").fill(`nobody.${uniq()}@portal.test`);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(formStatus(page)).toHaveText("If that address has an account, we've sent a reset link.");
  });

  test("AUTH-062b opening the reset page without a token explains what to do", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(formAlert(page)).toContainText("This link is not complete.");
    await page.goto("/reset-password#token=not valid!");
    await expect(formAlert(page)).toContainText("This link is not complete.");
  });
});

test.describe("form safety", () => {
  test("SEC-062 before the page's script runs, forms can't submit and never use GET (no password in a URL)", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    for (const path of ["/login", "/forgot-password"]) {
      await page.goto(path);
      const form = page.locator("form");
      await expect(form).toHaveAttribute("method", "post");
      await expect(form.locator('button[type="submit"]')).toBeDisabled();
    }
    await page.goto("/login");
    await page.getByLabel("Email address").fill("someone@portal.test");
    await page.getByLabel("Password", { exact: true }).fill("Secret-Password-1");
    await page.getByLabel("Password", { exact: true }).press("Enter");
    await expect(page).toHaveURL(/\/login$/); // nothing submitted, nothing in the URL
    await ctx.close();
  });

  test("AUTH-015 the sign-in API only accepts POST", async ({ request }) => {
    expect((await request.get("/api/auth/login")).status()).toBe(405);
  });
});

test.describe("layout on phones", () => {
  for (const role of ["ADMIN", "USER"] as const) {
    test(`UI-006 ${role}: the page is never wider than the screen and the account menu opens`, async ({ page }) => {
      const person = await createUser({ role });
      await signIn(page, person.email);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await page.getByRole("button", { name: /Account menu/ }).click();
      await expect(page.getByRole("menuitem", { name: "Log out" })).toBeVisible();
    });
  }
});
