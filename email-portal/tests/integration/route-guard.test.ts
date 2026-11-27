import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { createSession } from "@/server/auth/session";
import { json } from "@/server/http/errors";
import { route } from "@/server/http/route";
import { appDb, makeUser } from "../helpers/db";

const APP = "http://localhost:3000";
const SAME = { origin: APP, "sec-fetch-site": "same-origin" };

function req(
  method: string,
  path: string,
  opts: { cookie?: string; headers?: Record<string, string>; body?: BodyInit } = {},
) {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.cookie) headers.cookie = `ep_session=${opts.cookie}`;
  return new NextRequest(APP + path, { method, headers, body: opts.body });
}

/** Test routes built with the same wrapper every real route uses. */
const publicGet = route({ access: "public" }, async () => json({ ok: true }));
const signedIn = route({ access: "signed-in" }, async ({ user }) => json({ id: user!.id }));
const adminOnly = route({ access: "admin" }, async () => json({ ok: true }));
const userOnly = route({ access: "user" }, async () => json({ ok: true }));
const withBody = route(
  { access: "user", body: z.object({ name: z.string().min(1).max(10) }), maxBodyBytes: 1024 },
  async ({ body }) => json({ received: body }),
);
const withQuery = route(
  { access: "public", query: z.object({ page: z.coerce.number().int().min(1) }) },
  async ({ query }) => json(query),
);
const crashes = route({ access: "public" }, async () => {
  throw new Error("db password is hunter2 at /srv/app/secret.ts:12");
});
const withParams = route({ access: "public" }, async ({ params }) => json(params));

describe("route guard", () => {
  let db: PrismaClient;
  let userToken: string;
  let adminToken: string;
  let inactiveToken: string;

  beforeAll(async () => {
    db = appDb();
    userToken = (await createSession((await makeUser(db)).id)).token;
    adminToken = (await createSession((await makeUser(db, { role: "ADMIN" })).id)).token;
    const inactiveUser = await makeUser(db);
    inactiveToken = (await createSession(inactiveUser.id)).token;
    await db.user.update({ where: { id: inactiveUser.id }, data: { isActive: false } });
  });
  afterAll(() => db.$disconnect());

  it("public routes need no session; every API answer is no-store", async () => {
    const res = await publicGet(req("GET", "/api/x"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("SEC-001 no session → 401", async () => {
    const res = await signedIn(req("GET", "/api/x"));
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthenticated");
  });

  it("SEC-002 a User calling an Admin route → 403", async () => {
    expect((await adminOnly(req("GET", "/api/admin/x", { cookie: userToken }))).status).toBe(403);
    expect((await adminOnly(req("GET", "/api/admin/x", { cookie: adminToken }))).status).toBe(200);
  });

  it("SEC-003 the Admin calling a User-only route → 403 (Admin is view-only)", async () => {
    expect((await userOnly(req("GET", "/api/x", { cookie: adminToken }))).status).toBe(403);
    expect((await userOnly(req("GET", "/api/x", { cookie: userToken }))).status).toBe(200);
  });

  it("SEC-005 an Inactive user's still-valid cookie → 401 'inactive' with the PRD message", async () => {
    const res = await signedIn(req("GET", "/api/x", { cookie: inactiveToken }));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error.code).toBe("inactive");
    expect(body.error.message).toMatch(/Your account is inactive/);
  });

  describe("changing requests (CSRF)", () => {
    const body = JSON.stringify({ name: "ok" });
    const jsonHeaders = { "content-type": "application/json" };

    it("SEC-011 foreign Origin → 403", async () => {
      const res = await withBody(
        req("POST", "/api/x", { cookie: userToken, body, headers: { ...jsonHeaders, origin: "https://evil.test" } }),
      );
      expect(res.status).toBe(403);
    });

    it("SEC-012 no Origin and no Referer → 403", async () => {
      const res = await withBody(req("POST", "/api/x", { cookie: userToken, body, headers: jsonHeaders }));
      expect(res.status).toBe(403);
    });

    it("same-origin request passes", async () => {
      const res = await withBody(
        req("POST", "/api/x", { cookie: userToken, body, headers: { ...jsonHeaders, ...SAME } }),
      );
      expect(res.status).toBe(200);
    });

    it("SEC-018 the CSRF check runs before the session check (no information about sessions leaks)", async () => {
      const res = await withBody(
        req("POST", "/api/x", { body, headers: { ...jsonHeaders, origin: "https://evil.test" } }),
      );
      expect(res.status).toBe(403);
    });
  });

  describe("request bodies", () => {
    const send = (payload: string, headers: Record<string, string> = { "content-type": "application/json" }) =>
      withBody(req("POST", "/api/x", { cookie: userToken, body: payload, headers: { ...headers, ...SAME } }));

    it("AUTH-014 / SEC-006 extra fields are dropped and never reach the handler", async () => {
      const res = await send(JSON.stringify({ name: "ok", role: "ADMIN", userId: "x", deletedAt: "now" }));
      expect(await res.json()).toEqual({ received: { name: "ok" } });
    });

    it("SEC-026 __proto__ in JSON has no effect", async () => {
      const res = await send('{"name":"ok","__proto__":{"isAdmin":true}}');
      expect(res.status).toBe(200);
      expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
      expect(await res.json()).toEqual({ received: { name: "ok" } });
    });

    it("AUTH-006 invalid values → 422 with field messages that don't echo the input", async () => {
      const secret = "<script>alert('x')</script>";
      const res = await send(JSON.stringify({ name: secret }));
      expect(res.status).toBe(422);
      const out = await res.json();
      expect(out.error.code).toBe("validation_failed");
      expect(out.error.fields.name).toBeTruthy();
      expect(JSON.stringify(out)).not.toContain("script");
    });

    it("malformed JSON → 400", async () => {
      expect((await send("{not json")).status).toBe(400);
    });

    it("not JSON content type → 415", async () => {
      expect((await send("name=ok", { "content-type": "application/x-www-form-urlencoded" })).status).toBe(415);
    });

    it("SEC-042 body over the limit → 413 (even when Content-Length lies)", async () => {
      const big = JSON.stringify({ name: "x".repeat(5000) });
      expect((await send(big)).status).toBe(413);
      expect((await send(big, { "content-type": "application/json", "content-length": "10" })).status).toBe(413);
    });
  });

  it("query parameters are validated → 422", async () => {
    expect((await withQuery(req("GET", "/api/x?page=0"))).status).toBe(422);
    expect(await (await withQuery(req("GET", "/api/x?page=2"))).json()).toEqual({ page: 2 });
  });

  it("INFRA-032 routes without URL parameters work however Next.js passes the context", async () => {
    expect((await publicGet(req("GET", "/api/x"), {})).status).toBe(200);
    expect((await publicGet(req("GET", "/api/x"), { params: Promise.resolve(undefined) })).status).toBe(200);
    expect((await publicGet(req("GET", "/api/x"), undefined)).status).toBe(200);
  });

  it("route params are passed through", async () => {
    const res = await withParams(req("GET", "/api/x/abc"), { params: Promise.resolve({ id: "abc" }) });
    expect(await res.json()).toEqual({ id: "abc" });
  });

  it("SEC-033 unexpected errors → 500 with a generic message (no details, paths or secrets)", async () => {
    const res = await crashes(req("GET", "/api/x"));
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toMatch(/hunter2|secret\.ts|\/srv/);
    expect(JSON.parse(text).error.message).toBe("Something went wrong. Please try again.");
  });
});
