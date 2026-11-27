import { describe, expect, it } from "vitest";
import { postingStatus, reachedSummary } from "@/lib/posting-status";
import { classifySmtpError } from "@/server/email/smtp";
import { PermanentSendError, RecipientRejectedError, TemporarySendError, stripLineBreaks } from "@/server/email/sender";

describe("posting status — one rule for every screen (PRD §5.3)", () => {
  const c = (pending: number, sent: number, failed: number, bounced: number) => ({ pending, sent, failed, bounced });
  it("DATA-013a Sent when at least one person was reached, even if others failed", () => {
    expect(postingStatus(c(0, 5, 5, 0))).toBe("sent");
    expect(postingStatus(c(0, 1, 0, 9))).toBe("sent");
  });
  it("DATA-013b still sending while anyone is waiting", () => {
    expect(postingStatus(c(3, 0, 0, 0))).toBe("sending");
    expect(postingStatus(c(1, 4, 2, 0))).toBe("sending");
  });
  it("DATA-013c Failed only when nobody got it (also when every failed row was deleted)", () => {
    expect(postingStatus(c(0, 0, 5, 0))).toBe("failed");
    expect(postingStatus(c(0, 0, 0, 3))).toBe("failed");
    expect(postingStatus(c(0, 0, 0, 0))).toBe("failed");
  });
  it("STAT-002 summary text: '5 of 10 reached · 5 failed'", () => {
    expect(reachedSummary(c(0, 5, 5, 0), 10)).toBe("5 of 10 reached · 5 failed");
    expect(reachedSummary(c(2, 3, 1, 1), 7)).toBe("3 of 7 reached · 1 failed · 1 bounced · 2 waiting");
    expect(reachedSummary(c(0, 0, 0, 0), 5)).toBe("0 of 5 reached");
  });
});

describe("SMTP outcomes", () => {
  it("SEND-014 'user unknown' 550 → address does not exist (Bounced)", () => {
    const e = classifySmtpError({
      responseCode: 550,
      response: "550 5.1.1 <x@y>: Recipient address rejected: User unknown",
    });
    expect(e).toBeInstanceOf(RecipientRejectedError);
    expect((e as RecipientRejectedError).reason).toBe("NOT_FOUND");
  });
  it("SEND-015 other 5xx → permanent (Failed, not retried); 4xx and network errors → retried", () => {
    expect(classifySmtpError({ responseCode: 554, response: "554 5.7.1 spam" })).toBeInstanceOf(PermanentSendError);
    expect(classifySmtpError({ responseCode: 421, response: "421 busy" })).toBeInstanceOf(TemporarySendError);
    for (const code of ["ETIMEDOUT", "ECONNECTION", "ESOCKET", "EDNS", "EAUTH", "WHATEVER"]) {
      expect(classifySmtpError({ code })).toBeInstanceOf(TemporarySendError);
    }
  });
  it("SEND-016 error messages are friendly and never echo the server's raw text", () => {
    const e = classifySmtpError({ responseCode: 554, response: "554 secret-internal-hostname.corp rejected" });
    expect(e.message).not.toContain("secret-internal");
  });
  it("POST-010a subjects are always one line", () => {
    expect(stripLineBreaks("Hi\r\nBcc: x@y\nmore")).toBe("Hi Bcc: x@y more");
  });
});
