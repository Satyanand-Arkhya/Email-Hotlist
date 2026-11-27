import "server-only";
import type { NextResponse } from "next/server";
import { env } from "../env";
import { PENDING_MINUTES } from "./login";
import { sessionCookieName, sessionCookieOptions } from "./session";

const https = () => new URL(env().APP_URL).protocol === "https:";

/** Short-lived cookie that links the code step to the browser that passed the password step. */
export function pendingCookieName(): string {
  return https() ? "__Host-ep_pending" : "ep_pending";
}

export function setPendingCookie(res: NextResponse, token: string): void {
  res.cookies.set(pendingCookieName(), token, {
    httpOnly: true,
    secure: https(),
    sameSite: "strict",
    path: "/",
    maxAge: PENDING_MINUTES * 60,
  });
}

export function clearPendingCookie(res: NextResponse): void {
  res.cookies.set(pendingCookieName(), "", {
    httpOnly: true,
    secure: https(),
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
}

export function setSessionCookie(res: NextResponse, token: string, expires: Date): void {
  res.cookies.set(sessionCookieName(), token, sessionCookieOptions(expires));
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(sessionCookieName(), "", { ...sessionCookieOptions(new Date(0)), maxAge: 0 });
}

/** Where each role lands after signing in (PRD §4.1). */
export function homeFor(role: "ADMIN" | "USER"): string {
  return role === "ADMIN" ? "/admin/dashboard" : "/lists";
}
