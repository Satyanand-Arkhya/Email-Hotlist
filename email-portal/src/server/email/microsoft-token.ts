import "server-only";

/**
 * Access tokens for sending through Microsoft 365 with OAuth 2.0 (client credentials, SMTP XOAUTH2).
 * Microsoft retires password sign-in for SMTP; an Entra app with the SMTP.SendAsApp permission is used instead
 * (set-up steps: deploy/README.md › Microsoft 365).
 *
 * Tokens are kept in memory only, renewed 5 minutes before they expire, and fetched once even when many sends
 * ask at the same moment. Errors never include the client secret or Microsoft's raw reply.
 */
export interface MicrosoftAppSettings {
  tenantId: string;
  clientId: string;
  clientSecret: string;
}

const SCOPE = "https://outlook.office365.com/.default";
const RENEW_EARLY_MS = 5 * 60_000;

export class MicrosoftTokenError extends Error {
  override name = "MicrosoftTokenError";
}

export class MicrosoftTokenProvider {
  private token: { value: string; expiresAt: number } | null = null;
  private pending: Promise<string> | null = null;

  constructor(
    private readonly settings: MicrosoftAppSettings,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  /** A valid token; `renew` forces a new one (the mail server refused the current one). */
  async get(renew = false): Promise<string> {
    if (!renew && this.token && this.token.expiresAt - RENEW_EARLY_MS > this.now()) return this.token.value;
    if (renew) this.token = null;
    this.pending ??= this.fetchToken().finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  private async fetchToken(): Promise<string> {
    // The tenant is checked by the settings rules (GUID or domain name), so it can't change the URL's path.
    const url = `https://login.microsoftonline.com/${encodeURIComponent(this.settings.tenantId)}/oauth2/v2.0/token`;
    let res: Response;
    try {
      res = await this.fetchFn(url, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: this.settings.clientId,
          client_secret: this.settings.clientSecret,
          scope: SCOPE,
          grant_type: "client_credentials",
        }),
        signal: AbortSignal.timeout(10_000),
        redirect: "error",
      });
    } catch {
      throw new MicrosoftTokenError("Couldn't reach Microsoft to sign in for sending. Try again later.");
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    const b = (body ?? {}) as { access_token?: unknown; expires_in?: unknown; error?: unknown };
    if (!res.ok || typeof b.access_token !== "string" || b.access_token.length === 0) {
      // Only Microsoft's short error code (e.g. invalid_client) — never the full reply, which can echo request data.
      const code = typeof b.error === "string" && /^[a-z_]{1,40}$/.test(b.error) ? ` (${b.error})` : "";
      throw new MicrosoftTokenError(
        `Microsoft refused the sign-in for sending${code}. Check the Microsoft 365 settings.`,
      );
    }
    const seconds = typeof b.expires_in === "number" && b.expires_in > 0 ? Math.min(b.expires_in, 86_400) : 3600;
    this.token = { value: b.access_token, expiresAt: this.now() + seconds * 1000 };
    return this.token.value;
  }
}
