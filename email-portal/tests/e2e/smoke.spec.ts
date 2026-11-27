import { expect, test } from "@playwright/test";

test("INFRA-010 app starts and shows the product name (/ sends visitors to sign in)", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page).toHaveTitle("Sign in · Arkhya Tech Email Portal");
  await expect(page.getByRole("heading", { name: "Arkhya Tech Email Portal" })).toBeVisible();
});

test("SEC-031a / SEC-033 security headers present, framework not advertised", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["cross-origin-opener-policy"]).toBe("same-origin");
  expect(h["permissions-policy"]).toContain("camera=()");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("SEC-033a unknown route returns 404 without stack traces", async ({ request }) => {
  const res = await request.get("/no-such-page-" + Date.now());
  expect(res.status()).toBe(404);
  const body = await res.text();
  expect(body).not.toMatch(/at .*\.(js|ts):\d+/); // no stack frames
  expect(body).not.toMatch(/node_modules/);
});

test("INFRA-031 health endpoint answers ok on the real server, without details, not cached", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: "ok" });
  expect(res.headers()["cache-control"]).toBe("no-store");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
});

test("SEC-015 changing request from another site is refused by the real server", async ({ request }) => {
  const res = await request.post("/api/health", { headers: { origin: "https://evil.test" } });
  expect([403, 405]).toContain(res.status());
});
