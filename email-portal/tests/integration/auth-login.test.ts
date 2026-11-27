import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as verify } from "@/app/api/auth/verify-code/route";
import { POST as resend } from "@/app/api/auth/resend-code/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as me } from "@/app/api/auth/me/route";
import { LIMITS } from "@/server/rate-limit";
import { appDb, makeUserWithPassword, uniq } from "../helpers/db";
import { call, randomIp } from "../helpers/http";
import { extractCode, listMessages, waitForMessageTo } from "../helpers/mailpit";

const PW = "Correct-Horse-42";
const pendingOf = (r: { setCookies: Record<string, { value: string }> }) => r.setCookies.ep_pending?.value;
const sessionOf = (r: { setCookies: Record<string, { value: string }> }) => r.setCookies.ep_session?.value;

describe("sign-in (PRD F1, §5.1)", () => {
  let db: PrismaClient;
  beforeAll(() => {
    db = appDb();
  });
  afterAll(() => db.$disconnect());

  /** Step 1 for a fresh user; returns the user, the pending cookie and the emailed code. */
  async function passwordStep(over: Parameters<typeof makeUserWithPassword>[2] = {}) {
    const user = await makeUserWithPassword(db, PW, over);
    const r = await call(login, { body: { email: user.email, password: PW } });
    expect(r.status).toBe(200);
    const mail = await waitForMessageTo(user.email, { subjectIncludes: "sign-in code" });
    return { user, pending: pendingOf(r)!, code: extractCode(mail), r };
  }

  describe("step 1: email and password", () => {
    it("AUTH-001 / AUTH-002 correct details → code emailed, pending cookie set, no session yet", async () => {
      for (const role of ["ADMIN", "USER"] as const) {
        const { r, user, code } = await passwordStep({ role });
        expect(r.body).toEqual({ next: "code", email: user.email });
        expect(r.setCookies.ep_pending?.raw).toMatch(/HttpOnly/i);
        expect(r.setCookies.ep_pending?.raw).toMatch(/SameSite=strict/i);
        expect(sessionOf(r)).toBeUndefined();
        expect(code).toMatch(/^\d{6}$/);
      }
    });

    it("AUTH-003 email in mixed case with spaces is accepted", async () => {
      const user = await makeUserWithPassword(db, PW);
      const r = await call(login, { body: { email: `  ${user.email.toUpperCase()} `, password: PW } });
      expect(r.status).toBe(200);
    });

    it("AUTH-004 / AUTH-005 / AUTH-044 wrong password and unknown email get the identical answer; no email sent", async () => {
      const user = await makeUserWithPassword(db, PW);
      const wrong = await call(login, { body: { email: user.email, password: "Wrong-password-1" } });
      const unknown = await call(login, { body: { email: `nobody.${uniq()}@portal.test`, password: PW } });
      expect(wrong.status).toBe(401);
      expect(unknown.status).toBe(401);
      expect(wrong.body).toEqual(unknown.body);
      expect(wrong.body.error.message).toBe("Email or password is incorrect.");
      expect(pendingOf(wrong)).toBeUndefined();
      await new Promise((r) => setTimeout(r, 300));
      expect((await listMessages()).some((m) => m.To.some((t) => t.Address === user.email))).toBe(false);
    });

    it("AUTH-010 unknown email takes about as long as a wrong password (password hashing still runs)", async () => {
      const user = await makeUserWithPassword(db, PW);
      const time = async (email: string) => {
        const t0 = performance.now();
        await call(login, { body: { email, password: "Wrong-password-1" } });
        return performance.now() - t0;
      };
      const known = await time(user.email);
      const unknown = await time(`nobody.${uniq()}@portal.test`);
      expect(unknown).toBeGreaterThan(known * 0.4);
    });

    it("AUTH-006 / AUTH-007 empty or malformed fields → 422 with field messages", async () => {
      const empty = await call(login, { body: { email: "", password: "" } });
      expect(empty.status).toBe(422);
      expect(Object.keys(empty.body.error.fields)).toEqual(expect.arrayContaining(["email", "password"]));
      for (const email of ["abc", "a@b", "a@@b.com"]) {
        expect((await call(login, { body: { email, password: PW } })).status).toBe(422);
      }
    });

    it("AUTH-008 over-long input → 422 (never hashed)", async () => {
      const r = await call(login, { body: { email: "a".repeat(10_000) + "@x.com", password: "p".repeat(10_000) } });
      expect([413, 422]).toContain(r.status);
    });

    it("AUTH-009 Inactive user with the right password → inactive message, no code emailed", async () => {
      const user = await makeUserWithPassword(db, PW, { isActive: false });
      const r = await call(login, { body: { email: user.email, password: PW } });
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe("inactive");
      expect(r.body.error.message).toBe("Your account is inactive. Ask your admin to make it Active again.");
      expect(pendingOf(r)).toBeUndefined();
    });

    it("AUTH-011 after 5 tries for one email, even the right password is refused (429)", async () => {
      const user = await makeUserWithPassword(db, PW);
      for (let i = 0; i < LIMITS.loginPerEmail.points; i++) {
        await call(login, { body: { email: user.email, password: "Wrong-password-1" } });
      }
      const r = await call(login, { body: { email: user.email, password: PW } });
      expect(r.status).toBe(429);
      expect(r.body.error.message).toBe("Too many attempts. Try again in a few minutes.");
    });

    it("AUTH-012 one IP trying many emails is limited", async () => {
      const ip = randomIp();
      let last = 0;
      for (let i = 0; i <= LIMITS.loginPerIp.points; i++) {
        last = (await call(login, { ip, body: { email: `x${i}.${uniq()}@portal.test`, password: "whatever-1" } }))
          .status;
      }
      expect(last).toBe(429);
    });

    it("AUTH-013 injection strings are just wrong input", async () => {
      for (const email of ["' OR 1=1 --", '{"$ne":null}']) {
        const r = await call(login, { body: { email, password: "' OR '1'='1" } });
        expect(r.status).toBe(422);
        expect(JSON.stringify(r.body)).not.toMatch(/prisma|sql|postgres/i);
      }
      const r = await call(login, { body: { email: { $ne: null }, password: PW } });
      expect(r.status).toBe(422);
    });

    it("AUTH-016 the password never appears in a response", async () => {
      const user = await makeUserWithPassword(db, PW);
      const r = await call(login, { body: { email: user.email, password: PW } });
      expect(JSON.stringify(r)).not.toContain(PW);
    });

    it("AUTH-018 sign-in POST from another site → 403", async () => {
      const user = await makeUserWithPassword(db, PW);
      const r = await call(login, { origin: "https://evil.test", body: { email: user.email, password: PW } });
      expect(r.status).toBe(403);
    });
  });

  describe("step 2: sign-in code", () => {
    it("AUTH-021 / AUTH-036 right code → session cookie (HttpOnly, SameSite=Strict), pending cleared, role's home page; logged", async () => {
      const { user, pending, code } = await passwordStep({ role: "ADMIN" });
      const r = await call(verify, { cookies: { ep_pending: pending }, body: { code } });
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ redirectTo: "/admin/dashboard" });
      expect(r.setCookies.ep_session?.raw).toMatch(/HttpOnly/i);
      expect(r.setCookies.ep_session?.raw).toMatch(/SameSite=strict/i);
      expect(r.setCookies.ep_session?.raw).toMatch(/Path=\//);
      expect(r.setCookies.ep_pending?.value).toBe("");
      const log = await db.activityLog.findMany({ where: { subjectUserId: user.id }, orderBy: { createdAt: "asc" } });
      expect(log.map((l) => l.action)).toEqual(["LOGIN_CODE_SENT", "LOGIN"]);
      expect(log[0]!.actorId).toBeNull();

      const who = await call(me, { method: "GET", cookies: { ep_session: sessionOf(r) } });
      expect(who.body).toEqual({ name: user.name, email: user.email, role: "ADMIN" });
    });

    it("AUTH-021b a User lands on My mailing lists", async () => {
      const { pending, code } = await passwordStep();
      const r = await call(verify, { cookies: { ep_pending: pending }, body: { code } });
      expect(r.body).toEqual({ redirectTo: "/lists" });
    });

    it("AUTH-023 wrong code → tries left shown, no session", async () => {
      const { pending, code } = await passwordStep();
      const wrong = code === "000000" ? "111111" : "000000";
      const r = await call(verify, { cookies: { ep_pending: pending }, body: { code: wrong } });
      expect(r.status).toBe(400);
      expect(r.body.error).toMatchObject({ code: "wrong_code", extra: { triesLeft: 4 } });
      expect(r.body.error.message).toBe("That code isn't right. You have 4 tries left.");
      expect(sessionOf(r)).toBeUndefined();
    });

    it("AUTH-024 after 5 wrong codes, even the right code fails and the person must sign in again", async () => {
      const { pending, code } = await passwordStep();
      const wrong = code === "000000" ? "111111" : "000000";
      const statuses: string[] = [];
      for (let i = 0; i < 5; i++) {
        statuses.push(
          (await call(verify, { cookies: { ep_pending: pending }, body: { code: wrong } })).body.error.code,
        );
      }
      expect(statuses).toEqual(["wrong_code", "wrong_code", "wrong_code", "wrong_code", "too_many_codes"]);
      const r = await call(verify, { cookies: { ep_pending: pending }, body: { code } });
      expect(r.body.error.code).toBe("sign_in_again");
      expect(sessionOf(r)).toBeUndefined();
    });

    it("AUTH-025 expired code → 'expired' message, no session", async () => {
      const { user, pending, code } = await passwordStep();
      await db.loginCode.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      const r = await call(verify, { cookies: { ep_pending: pending }, body: { code } });
      expect(r.body.error.code).toBe("code_expired");
      expect(sessionOf(r)).toBeUndefined();
    });

    it("AUTH-026 a code works only once", async () => {
      const { pending, code } = await passwordStep();
      expect((await call(verify, { cookies: { ep_pending: pending }, body: { code } })).status).toBe(200);
      const again = await call(verify, { cookies: { ep_pending: pending }, body: { code } });
      expect(again.body.error.code).toBe("sign_in_again");
    });

    it("AUTH-026b two simultaneous uses of one code start only one session", async () => {
      const { user, pending, code } = await passwordStep();
      const results = await Promise.all(
        Array.from({ length: 5 }, () => call(verify, { cookies: { ep_pending: pending }, body: { code } })),
      );
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(await db.session.count({ where: { userId: user.id } })).toBe(1);
    });

    it("AUTH-027 / AUTH-028 Resend code: new code works, the old one doesn't", async () => {
      const { user, pending, code: oldCode } = await passwordStep();
      const r = await call(resend, { cookies: { ep_pending: pending } });
      expect(r.status).toBe(200);
      const newPending = pendingOf(r)!;
      expect(newPending).not.toBe(pending);
      const mails = (await listMessages()).filter((m) => m.To.some((t) => t.Address === user.email));
      expect(mails.length).toBe(2);
      const newCode = extractCode(await waitForMessageTo(user.email, { subjectIncludes: "sign-in code" }));

      expect((await call(verify, { cookies: { ep_pending: pending }, body: { code: oldCode } })).body.error.code).toBe(
        "sign_in_again",
      );
      if (newCode !== oldCode) {
        const wrong = await call(verify, { cookies: { ep_pending: newPending }, body: { code: oldCode } });
        expect(wrong.body.error.code).toBe("wrong_code");
      }
      expect((await call(verify, { cookies: { ep_pending: newPending }, body: { code: newCode } })).status).toBe(200);
    });

    it("AUTH-029 non-numeric or wrong-length codes → 422", async () => {
      const { pending } = await passwordStep();
      for (const code of ["abc123", "12345", "1234567", "", " 12 34 "]) {
        expect((await call(verify, { cookies: { ep_pending: pending }, body: { code } })).status).toBe(422);
      }
    });

    it("AUTH-030 code step without the password step → sign in again", async () => {
      const r = await call(verify, { body: { code: "123456" } });
      expect(r.body.error.code).toBe("sign_in_again");
      const forged = await call(verify, { cookies: { ep_pending: "x".repeat(43) }, body: { code: "123456" } });
      expect(forged.body.error.code).toBe("sign_in_again");
    });

    it("AUTH-031 made Inactive between the two steps → refused", async () => {
      const { user, pending, code } = await passwordStep();
      await db.user.update({ where: { id: user.id }, data: { isActive: false } });
      const r = await call(verify, { cookies: { ep_pending: pending }, body: { code } });
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe("inactive");
      expect(sessionOf(r)).toBeUndefined();
    });

    it("AUTH-032 the code is stored only as a keyed hash", async () => {
      const { user, code } = await passwordStep();
      const rows = await db.loginCode.findMany({ where: { userId: user.id } });
      expect(rows[0]!.codeHash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(rows)).not.toContain(code);
    });

    it("AUTH-034 Resend code is limited (3 per 10 minutes)", async () => {
      let { pending } = await passwordStep();
      let status = 0;
      for (let i = 0; i <= LIMITS.resendPerEmail.points; i++) {
        const r = await call(resend, { cookies: { ep_pending: pending } });
        status = r.status;
        if (r.status === 200) pending = pendingOf(r)!;
      }
      expect(status).toBe(429);
    });

    it("AUTH-035 one person's code can't complete another person's sign-in", async () => {
      const a = await passwordStep();
      const b = await passwordStep();
      const r = await call(verify, { cookies: { ep_pending: a.pending }, body: { code: b.code } });
      if (a.code !== b.code) expect(r.body.error.code).toBe("wrong_code");
    });
  });

  describe("sessions and log out", () => {
    async function signIn() {
      const { user, pending, code } = await passwordStep();
      const r = await call(verify, { cookies: { ep_pending: pending }, body: { code } });
      return { user, session: sessionOf(r)! };
    }

    it("AUTH-041 / AUTH-042 log out ends the session, clears the cookie, is logged; the old cookie is refused", async () => {
      const { user, session } = await signIn();
      const r = await call(logout, { cookies: { ep_session: session } });
      expect(r.status).toBe(200);
      expect(r.setCookies.ep_session?.value).toBe("");
      expect((await call(me, { method: "GET", cookies: { ep_session: session } })).status).toBe(401);
      const actions = (await db.activityLog.findMany({ where: { subjectUserId: user.id } })).map((l) => l.action);
      expect(actions).toContain("LOGOUT");
    });

    it("AUTH-041b log out without a session still succeeds (no error, nothing logged)", async () => {
      expect((await call(logout, {})).status).toBe(200);
    });

    it("AUTH-046 made Inactive while signed in → next request refused with the inactive message", async () => {
      const { user, session } = await signIn();
      await db.user.update({ where: { id: user.id }, data: { isActive: false } });
      const r = await call(me, { method: "GET", cookies: { ep_session: session } });
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe("inactive");
    });

    it("AUTH-047 made Active again → can sign in", async () => {
      const user = await makeUserWithPassword(db, PW, { isActive: false });
      await db.user.update({ where: { id: user.id }, data: { isActive: true } });
      expect((await call(login, { body: { email: user.email, password: PW } })).status).toBe(200);
    });

    it("AUTH-050 each sign-in gets a brand-new session token", async () => {
      const a = await signIn();
      const { pending, code } = await (async () => {
        const r = await call(login, { body: { email: a.user.email, password: PW } });
        const mail = await waitForMessageTo(a.user.email, { subjectIncludes: "sign-in code" });
        return { pending: pendingOf(r)!, code: extractCode(mail) };
      })();
      const second = await call(verify, { cookies: { ep_pending: pending, ep_session: a.session }, body: { code } });
      expect(sessionOf(second)).not.toBe(a.session);
    });
  });
});
