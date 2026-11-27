import { z } from "zod";
import { isReservedDomain, parseMailbox } from "../lib/mailbox";
import { parseAllowlist } from "../lib/test-recipients";

/** Values people leave in by mistake. A secret containing any of these is refused. */
const PLACEHOLDERS = ["changeme", "change-me", "password", "secret", "example", "<", ">"];

const secret = (name: string) =>
  z
    .string({ error: `${name} is required` })
    .min(32, `${name} must be at least 32 characters`)
    .refine(
      (v) => !PLACEHOLDERS.some((p) => v.toLowerCase().includes(p)),
      `${name} looks like a placeholder; use a random value`,
    );

const bool = z.enum(["true", "false"]).transform((v) => v === "true");

const urlWithProtocol = (protocols: string[]) =>
  z
    .url()
    .refine((v) => protocols.includes(new URL(v).protocol), `must start with ${protocols.join(" or ")}`)
    .refine((v) => !v.includes("<") && !v.includes(">"), "still contains a <placeholder>");

const base = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: urlWithProtocol(["http:", "https:"]),
  DATABASE_URL: urlWithProtocol(["postgresql:", "postgres:"]),
  REDIS_URL: urlWithProtocol(["redis:", "rediss:"]),
  CODE_HMAC_KEY: secret("CODE_HMAC_KEY"),
  // smtp: plain SMTP (Mailpit locally). simulated: SMTP + test outcomes by domain + signed test bounce reports
  // (development and tests only). The production provider's API is added later (PRD 9.2).
  EMAIL_PROVIDER: z.enum(["smtp", "simulated"], { error: "EMAIL_PROVIDER must be one of: smtp, simulated" }),
  /** Secret for checking bounce-report signatures (needed by providers that send reports). */
  WEBHOOK_SECRET: z.string().optional(),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535),
  SMTP_SECURE: bool.default(false),
  SMTP_USER: z.string().optional().default(""),
  SMTP_PASSWORD: z.string().optional().default(""),
  /**
   * How the portal signs in to the SMTP server. password: SMTP_USER + SMTP_PASSWORD. oauth2-microsoft: Microsoft 365
   * with an Entra app (client credentials, XOAUTH2) — needed once Microsoft stops password sign-in for SMTP.
   */
  SMTP_AUTH: z.enum(["password", "oauth2-microsoft"]).default("password"),
  /** Microsoft 365 (SMTP_AUTH=oauth2-microsoft): directory (tenant) ID or domain, app (client) ID, client secret. */
  MS_TENANT_ID: z.string().optional(),
  MS_CLIENT_ID: z.string().optional(),
  MS_CLIENT_SECRET: z.string().optional(),
  /**
   * The one sending address (PRD §5.3): system emails come from it, and postings use it with the user's name,
   * with the user's own address as Reply-To. Production: Arkhya Tech Email Portal <alerts@arkhyatech.com>.
   */
  MAIL_SYSTEM_FROM: z
    .string()
    .refine(
      (v) => parseMailbox(v) !== null,
      'must be one address, e.g. "Arkhya Tech Email Portal <alerts@arkhyatech.com>"',
    ),
  ADMIN_NAME: z.string().min(1).max(200).optional(),
  ADMIN_EMAIL: z.email().optional(),
  ADMIN_INITIAL_PASSWORD: z.string().min(10).optional(),
  UPLOAD_MAX_MB: z.coerce.number().int().min(1).max(100).default(20),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  // Background sending (worker). Retries use exponential back-off starting at SEND_RETRY_BASE_MS.
  SEND_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
  SEND_RATE_PER_SECOND: z.coerce.number().int().min(1).max(1000).default(10),
  /** Optional per-minute cap, e.g. 25 for a Microsoft 365 mailbox (Microsoft allows about 30 per minute). */
  SEND_RATE_PER_MINUTE: z.coerce.number().int().min(1).max(60_000).optional(),
  /**
   * Test mode. SEND_TEST_ALLOWLIST: only these addresses / @domains can receive postings; a posting to anyone else
   * is refused. SEND_TEST_MAX_RECIPIENTS: a posting may go to at most this many people.
   */
  SEND_TEST_ALLOWLIST: z
    .string()
    .optional()
    .refine(
      (v) => v === undefined || parseAllowlist(v) !== null,
      "must be addresses or @domains, comma-separated (at most 50)",
    ),
  SEND_TEST_MAX_RECIPIENTS: z.coerce.number().int().min(1).max(100_000).optional(),
  SEND_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
  SEND_RETRY_BASE_MS: z.coerce.number().int().min(10).max(600_000).default(30_000),
});

export type Env = z.infer<typeof base>;

const isGuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
// Flat checks per label (no nested repetition, so no slow-regex risk).
const isDomainName = (v: string) => {
  const labels = v.split(".");
  return labels.length >= 2 && labels.length <= 6 && labels.every((l) => /^[a-z0-9-]{1,63}$/i.test(l));
};

/** Only this machine can reach these, so plain http / unencrypted SMTP to them is acceptable. */
const isLoopback = (host: string) => ["localhost", "127.0.0.1", "[::1]", "::1"].includes(host.toLowerCase());

const schema = base.superRefine((e, ctx) => {
  if (e.EMAIL_PROVIDER === "simulated") {
    const r = secret("WEBHOOK_SECRET").safeParse(e.WEBHOOK_SECRET);
    if (!r.success) ctx.addIssue({ code: "custom", path: ["WEBHOOK_SECRET"], message: r.error.issues[0]!.message });
  }
  if (e.SMTP_AUTH === "password" && e.SMTP_USER && !e.SMTP_PASSWORD)
    ctx.addIssue({ code: "custom", path: ["SMTP_PASSWORD"], message: "is required when SMTP_USER is set" });
  if (e.SMTP_AUTH === "oauth2-microsoft") {
    if (!e.SMTP_USER) ctx.addIssue({ code: "custom", path: ["SMTP_USER"], message: "must be the sending mailbox" });
    // A GUID or a domain such as arkhyatech.onmicrosoft.com — nothing that could change the sign-in URL.
    if (!isGuid(e.MS_TENANT_ID ?? "") && !isDomainName(e.MS_TENANT_ID ?? ""))
      ctx.addIssue({ code: "custom", path: ["MS_TENANT_ID"], message: "must be the directory (tenant) ID or domain" });
    if (!isGuid(e.MS_CLIENT_ID ?? ""))
      ctx.addIssue({ code: "custom", path: ["MS_CLIENT_ID"], message: "must be the application (client) ID" });
    if (!e.MS_CLIENT_SECRET || e.MS_CLIENT_SECRET.length < 20)
      ctx.addIssue({
        code: "custom",
        path: ["MS_CLIENT_SECRET"],
        message: "is required (the app's client secret value)",
      });
    if (isLoopback(e.SMTP_HOST))
      ctx.addIssue({
        code: "custom",
        path: ["SMTP_HOST"],
        message: "must be the Microsoft 365 server (smtp.office365.com)",
      });
  }
  // `next start` always runs as production, so local production builds (E2E tests) use http://localhost.
  if (e.NODE_ENV === "production") {
    const app = new URL(e.APP_URL);
    if (app.protocol !== "https:" && !isLoopback(app.hostname))
      ctx.addIssue({ code: "custom", path: ["APP_URL"], message: "must use https in production" });
    // A public server must sit behind a reverse proxy; otherwise clients could fake their IP for rate limits.
    if (!isLoopback(app.hostname) && e.TRUSTED_PROXY_HOPS < 1)
      ctx.addIssue({
        code: "custom",
        path: ["TRUSTED_PROXY_HOPS"],
        message: "must be at least 1 in production (the app must run behind a reverse proxy)",
      });
    // The simulated provider decides outcomes by domain; it must never run on a real (public) server.
    if (e.EMAIL_PROVIDER === "simulated" && !isLoopback(app.hostname))
      ctx.addIssue({
        code: "custom",
        path: ["EMAIL_PROVIDER"],
        message: "simulated is for development and tests only",
      });
    // A test domain as the sender on a real server would mean every email is rejected or marked as spam.
    const from = parseMailbox(e.MAIL_SYSTEM_FROM);
    if (from && !isLoopback(app.hostname) && isReservedDomain(from.address))
      ctx.addIssue({
        code: "custom",
        path: ["MAIL_SYSTEM_FROM"],
        message: "must be a real sending address in production (e.g. alerts@arkhyatech.com)",
      });
    // TLS to a remote SMTP server is always required by the sender (implicit TLS, or STARTTLS on port 587),
    // so the remaining production rule is that a remote server must be signed in to.
    if (!isLoopback(e.SMTP_HOST) && e.EMAIL_PROVIDER === "smtp" && e.SMTP_AUTH === "password" && !e.SMTP_USER)
      ctx.addIssue({
        code: "custom",
        path: ["SMTP_USER"],
        message: "is required for a remote SMTP server in production",
      });
    if (!e.SMTP_SECURE && !isLoopback(e.SMTP_HOST) && e.SMTP_PORT !== 587)
      ctx.addIssue({
        code: "custom",
        path: ["SMTP_SECURE"],
        message: "must be true for a remote SMTP server in production, unless SMTP_PORT is 587 (STARTTLS)",
      });
  }
});

export class EnvError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid environment settings:\n - ${problems.join("\n - ")}`);
    this.name = "EnvError";
  }
}

/** Parse and check settings. Error messages name the setting but never include its value. */
export function parseEnv(raw: Record<string, string | undefined>): Env {
  // Treat empty strings as "not set" so `KEY=` in .env counts as missing.
  const cleaned = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== undefined && v !== ""));
  const result = schema.safeParse(cleaned);
  if (!result.success) {
    throw new EnvError(result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`));
  }
  return result.data;
}
