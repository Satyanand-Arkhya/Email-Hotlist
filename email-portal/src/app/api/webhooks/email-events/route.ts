import { db } from "@/server/db";
import { emailSender, WebhookAuthError } from "@/server/email/sender";
import { ApiError, json } from "@/server/http/errors";
import { readRawBody, route } from "@/server/http/route";
import { logger } from "@/server/logger";
import { redis } from "@/server/redis";
import { applyBounce } from "@/server/sending/bounce";

/** Each report id is remembered this long, so a report that is sent again (or replayed) is applied only once. */
const SEEN_SECONDS = 7 * 24 * 3600;

/**
 * Bounce reports from the sending service (PRD §9.1). Called server-to-server, so there is no session or
 * same-site check: instead the provider's signature over the exact body is verified before anything is read.
 * Marks the recipient Bounced and the address Bounced in its mailing lists (it is not removed).
 */
export const POST = route({ access: "public", allowCrossSite: true }, async ({ req }) => {
  const sender = emailSender();
  if (!sender.readWebhook) throw new ApiError("not_found", "Not found.");

  const raw = await readRawBody(req, 256 * 1024);
  let events;
  try {
    events = sender.readWebhook(req.headers, raw);
  } catch (err) {
    if (err instanceof WebhookAuthError) {
      logger().warn({ reason: err.message }, "bounce report refused");
      throw new ApiError("unauthenticated", "Signature check failed.");
    }
    throw err;
  }

  let applied = 0;
  for (const event of events) {
    // SET NX: only the first delivery of a report id gets through.
    const first = await redis().set(`webhook:seen:${event.id}`, "1", "EX", SEEN_SECONDS, "NX");
    if (first !== "OK") continue;
    const recipient = await db.emailRecipient.findUnique({
      where: { providerMessageId: event.providerMessageId },
      select: { id: true },
    });
    if (recipient && (await applyBounce(recipient.id, event.reason))) applied++;
  }
  // Unknown message ids are acknowledged without detail, so the provider stops retrying and learns nothing.
  return json({ received: events.length, applied });
});
