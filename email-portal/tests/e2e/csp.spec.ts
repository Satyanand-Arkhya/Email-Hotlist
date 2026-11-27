import { expect, test } from "@playwright/test";

const nonceOf = (csp: string) => /'nonce-([^']+)'/.exec(csp)?.[1];

test("SEC-031g every page response has a CSP with a fresh nonce", async ({ request }) => {
  const [a, b] = await Promise.all([request.get("/"), request.get("/")]);
  const ca = a.headers()["content-security-policy"] ?? "";
  const cb = b.headers()["content-security-policy"] ?? "";
  expect(ca).toContain("script-src 'self' 'nonce-");
  expect(nonceOf(ca)).toBeTruthy();
  expect(nonceOf(ca)).not.toBe(nonceOf(cb));
});

test("SEC-031h the page's own scripts carry the nonce and load without CSP errors", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/content security policy/i.test(m.text())) violations.push(m.text());
  });
  const res = await page.goto("/");
  const nonce = nonceOf(res?.headers()["content-security-policy"] ?? "");
  const scripts = await page
    .locator("script")
    .evaluateAll((els) =>
      els.map((e) => ({ src: e.getAttribute("src") ?? "inline", nonce: (e as HTMLScriptElement).nonce })),
    );
  expect(scripts.length).toBeGreaterThan(0);
  for (const s of scripts) expect(s.nonce, `script ${s.src}`).toBe(nonce);
  await page.waitForLoadState("networkidle");
  expect(violations).toEqual([]);
});

test("SEC-022a scripts injected into the server's HTML (no nonce / forged nonce) are blocked", async ({ page }) => {
  // Simulates stored XSS: the HTML response is altered in transit, the real CSP header is kept.
  await page.route("**/", async (route) => {
    const res = await route.fetch();
    const html = (await res.text()).replace(
      "</body>",
      `<script>window.__noNonce = true</script><script nonce="forged">window.__forged = true</script>` +
        `<img src="data:x" onerror="window.__handler = true"></body>`,
    );
    await route.fulfill({ response: res, body: html });
  });
  const violations: string[] = [];
  await page.exposeFunction("__reportViolation", (d: string) => violations.push(d));
  await page.addInitScript(() =>
    document.addEventListener("securitypolicyviolation", (e) =>
      (window as unknown as { __reportViolation: (d: string) => void }).__reportViolation(e.effectiveDirective),
    ),
  );
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const ran = await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    return { noNonce: !!w.__noNonce, forged: !!w.__forged, handler: !!w.__handler };
  });
  expect(ran).toEqual({ noNonce: false, forged: false, handler: false });
  expect(violations.filter((v) => v.startsWith("script-src")).length).toBeGreaterThanOrEqual(3);
});

test("SEC-022b an event-handler attribute added to the page later is blocked", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const violation = new Promise<string>((resolve) =>
      document.addEventListener("securitypolicyviolation", (e) => resolve(e.effectiveDirective), { once: true }),
    );
    document.body.insertAdjacentHTML("beforeend", '<img src="data:x" onerror="window.__pwned = true">');
    const directive = await Promise.race([violation, new Promise<string>((r) => setTimeout(() => r("none"), 3000))]);
    return { directive, pwned: (window as unknown as { __pwned?: boolean }).__pwned ?? false };
  });
  expect(result.pwned).toBe(false);
  expect(result.directive).toBe("script-src-attr");
});

test("SEC-032 the app refuses to be shown inside a frame on another site", async ({ request }) => {
  const h = (await request.get("/")).headers();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
});
