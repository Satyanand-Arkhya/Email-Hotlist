import { describe, expect, it, vi } from "vitest";
import { MicrosoftTokenError, MicrosoftTokenProvider } from "@/server/email/microsoft-token";

const SETTINGS = {
  tenantId: "11111111-2222-3333-4444-555555555555",
  clientId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  clientSecret: "client-secret-value-123456",
};
const ok = (token: string, expires = 3600) =>
  new Response(JSON.stringify({ access_token: token, expires_in: expires, token_type: "Bearer" }), { status: 200 });
const provider = (f: () => Promise<Response>, now?: () => number) =>
  new MicrosoftTokenProvider(SETTINGS, vi.fn(f) as unknown as typeof fetch, now);

describe("Microsoft 365 sign-in for sending (OAuth client credentials)", () => {
  it("SEND-050 asks Microsoft's token endpoint for an SMTP token with the app's credentials", async () => {
    const fetchFn = vi.fn(async (_url: string, _init: RequestInit) => ok("t1"));
    expect(await new MicrosoftTokenProvider(SETTINGS, fetchFn as unknown as typeof fetch).get()).toBe("t1");
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe(`https://login.microsoftonline.com/${SETTINGS.tenantId}/oauth2/v2.0/token`);
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("error");
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toEqual({
      client_id: SETTINGS.clientId,
      client_secret: SETTINGS.clientSecret,
      scope: "https://outlook.office365.com/.default",
      grant_type: "client_credentials",
    });
  });

  it("SEND-051 reuses the token until 5 minutes before it expires, then gets a new one", async () => {
    let now = 0;
    let n = 0;
    const p = provider(
      async () => ok(`t${++n}`, 3600),
      () => now,
    );
    expect(await p.get()).toBe("t1");
    now = 54 * 60_000;
    expect(await p.get()).toBe("t1");
    now = 55 * 60_000 + 1;
    expect(await p.get()).toBe("t2");
    expect(n).toBe(2);
  });

  it("SEND-052 renew forces a new token; many sends at once fetch only once", async () => {
    let n = 0;
    const p = provider(async () => ok(`t${++n}`));
    expect(await Promise.all([p.get(), p.get(), p.get()])).toEqual(["t1", "t1", "t1"]);
    expect(await p.get(true)).toBe("t2");
    expect(n).toBe(2);
  });

  it("SEND-053 a refusal names only Microsoft's short error code — never the secret or the raw reply", async () => {
    const reply = { error: "invalid_client", error_description: `AADSTS7000215 ${SETTINGS.clientSecret}` };
    const err = await provider(async () => new Response(JSON.stringify(reply), { status: 401 }))
      .get()
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MicrosoftTokenError);
    expect((err as Error).message).toBe(
      "Microsoft refused the sign-in for sending (invalid_client). Check the Microsoft 365 settings.",
    );
    expect((err as Error).message).not.toContain(SETTINGS.clientSecret);
  });

  it("SEND-054 odd replies are refused safely (no token, not JSON, strange error text, network down)", async () => {
    const cases: (() => Promise<Response>)[] = [
      async () => new Response(JSON.stringify({ token_type: "Bearer" }), { status: 200 }),
      async () => new Response("<html>proxy error</html>", { status: 502 }),
      async () => new Response(JSON.stringify({ error: "<script>alert(1)</script>" }), { status: 400 }),
      async () => {
        throw new TypeError("fetch failed");
      },
    ];
    for (const f of cases) {
      const err = await provider(f)
        .get()
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(MicrosoftTokenError);
      expect((err as Error).message).not.toMatch(/script|proxy error|fetch failed/);
    }
  });

  it("SEND-055 after a failure the next send tries again (no stuck error)", async () => {
    let first = true;
    const p = provider(async () => {
      if (first) {
        first = false;
        return new Response("{}", { status: 500 });
      }
      return ok("t-after");
    });
    await expect(p.get()).rejects.toBeInstanceOf(MicrosoftTokenError);
    expect(await p.get()).toBe("t-after");
  });
});
