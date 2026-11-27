import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { POST as forgot } from "@/app/api/auth/forgot-password/route";
import { POST as resetRoute } from "@/app/api/auth/reset-password/route";
import { POST as login } from "@/app/api/auth/login/route";
import { createSession, checkSession } from "@/server/auth/session";
import { LIMITS } from "@/server/rate-limit";
import { appDb, makeUserWithPassword, uniq } from "../helpers/db";
import { call } from "../helpers/http";
import { listMessages, waitForMessageTo, type MailpitMessage } from "../helpers/mailpit";

const PW = "Original-Pass-1";
const NEW_PW = "Brand-New-Pass-2";
const ANSWER = "If that address has an account, we've sent a reset link.";

function tokenFrom(mail: MailpitMessage): string {
  const m = /\/reset-password#token=([A-Za-z0-9_-]+)/.exec(mail.Text);
  if (!m?.[1]) throw new Error("no reset link in email");
  return m[1];
}

describe("forgot / reset password (PRD F2, §5.1)", () => {
  let db: PrismaClient;
  beforeAll(() => {
    db = appDb();
  });
  afterAll(() => db.$disconnect());

  async function requestLink(over: Parameters<typeof makeUserWithPassword>[2] = {}) {
    const user = await makeUserWithPassword(db, PW, over);
    const r = await call(forgot, { body: { email: user.email } });
    expect(r.status).toBe(200);
    const mail = await waitForMessageTo(user.email, { subjectIncludes: "Reset" });
    return { user, token: tokenFrom(mail), mail };
  }

  it("AUTH-056 known address → generic answer, link emailed (in the # part of the URL), logged", async () => {
    const { user, mail } = await requestLink();
    expect(mail.Text).toMatch(/^http:\/\/localhost:3000\/reset-password#token=/m);
    // The entry is written right after the email is handed over, so wait for it rather than racing it.
    await expect
      .poll(async () => (await db.activityLog.findMany({ where: { subjectUserId: user.id } })).map((a) => a.action))
      .toContain("PASSWORD_RESET_SENT");
  });

  it("AUTH-057 unknown address → the identical answer and no email", async () => {
    const email = `nobody.${uniq()}@portal.test`;
    const r = await call(forgot, { body: { email } });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ message: ANSWER });
    await new Promise((res) => setTimeout(res, 500));
    expect((await listMessages()).some((m) => m.To.some((t) => t.Address === email))).toBe(false);
  });

  it("AUTH-058 / AUTH-069 a valid link sets the password, ends all sessions, is logged; old password stops working", async () => {
    const { user, token } = await requestLink();
    const s = await createSession(user.id);
    const r = await call(resetRoute, { body: { token, password: NEW_PW } });
    expect(r.status).toBe(200);
    expect((await checkSession(s.token)).ok).toBe(false);
    expect((await call(login, { body: { email: user.email, password: PW } })).status).toBe(401);
    expect((await call(login, { body: { email: user.email, password: NEW_PW } })).status).toBe(200);
    const actions = (await db.activityLog.findMany({ where: { subjectUserId: user.id } })).map((a) => a.action);
    expect(actions).toContain("PASSWORD_SET");
  });

  it("AUTH-059 a link works only once", async () => {
    const { token } = await requestLink();
    expect((await call(resetRoute, { body: { token, password: NEW_PW } })).status).toBe(200);
    const again = await call(resetRoute, { body: { token, password: "Another-Pass-3" } });
    expect(again.body.error.code).toBe("link_invalid");
  });

  it("AUTH-060 a link older than 30 minutes is refused", async () => {
    const { user, token } = await requestLink();
    await db.passwordResetToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await call(resetRoute, { body: { token, password: NEW_PW } })).body.error.code).toBe("link_invalid");
  });

  it("AUTH-061 asking again makes the earlier link stop working", async () => {
    const { user, token: first } = await requestLink();
    await call(forgot, { body: { email: user.email } });
    await expect
      .poll(async () => (await listMessages()).filter((m) => m.To.some((t) => t.Address === user.email)).length)
      .toBe(2);
    expect((await call(resetRoute, { body: { token: first, password: NEW_PW } })).body.error.code).toBe("link_invalid");
  });

  it("AUTH-062 a tampered or made-up token is refused", async () => {
    const { token } = await requestLink();
    const tampered = (token[0] === "A" ? "B" : "A") + token.slice(1);
    for (const t of [tampered, "x".repeat(43), "", "a".repeat(5000)]) {
      const r = await call(resetRoute, { body: { token: t, password: NEW_PW } });
      expect([400, 413, 422]).toContain(r.status); // 413 = oversized request refused before checking
    }
  });

  it("AUTH-063 weak passwords are refused and the link stays usable", async () => {
    const { token } = await requestLink();
    for (const pw of ["123", "123456789", "          "]) {
      const r = await call(resetRoute, { body: { token, password: pw } });
      expect(r.status).toBe(422);
      expect(r.body.error.fields.password).toBe("Use 10–256 characters.");
    }
    expect((await call(resetRoute, { body: { token, password: NEW_PW } })).status).toBe(200);
  });

  it("AUTH-065 the reset token is stored only as a keyed hash", async () => {
    const { user, token } = await requestLink();
    const rows = await db.passwordResetToken.findMany({ where: { userId: user.id } });
    expect(rows[0]!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it("AUTH-066 Forgot password is limited per address (no inbox flooding)", async () => {
    const user = await makeUserWithPassword(db, PW);
    let status = 0;
    for (let i = 0; i <= LIMITS.forgotPerEmail.points; i++)
      status = (await call(forgot, { body: { email: user.email } })).status;
    expect(status).toBe(429);
  });

  it("AUTH-067 an Inactive user can set a password but still can't sign in", async () => {
    const { user, token } = await requestLink({ isActive: false });
    expect((await call(resetRoute, { body: { token, password: NEW_PW } })).status).toBe(200);
    const r = await call(login, { body: { email: user.email, password: NEW_PW } });
    expect(r.body.error.code).toBe("inactive");
  });

  it("AUTH-068 reset answers never redirect anywhere (no open redirect)", async () => {
    const { token } = await requestLink();
    const r = await call(resetRoute, {
      path: "/api/auth/reset-password?next=https://evil.test",
      body: { token, password: NEW_PW },
    });
    expect(JSON.stringify(r.body)).not.toContain("evil.test");
  });
});
