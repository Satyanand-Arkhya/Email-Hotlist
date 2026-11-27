import { describe, expect, it } from "vitest";
import { isReservedDomain, parseMailbox } from "@/lib/mailbox";

describe("sending address setting (PRD §5.3)", () => {
  it("SEND-030 reads 'Name <address>' and a bare address", () => {
    expect(parseMailbox("Arkhya Tech Email Portal <alerts@arkhyatech.com>")).toEqual({
      name: "Arkhya Tech Email Portal",
      address: "alerts@arkhyatech.com",
    });
    expect(parseMailbox("  ALERTS@ArkhyaTech.com ")).toEqual({ name: "", address: "alerts@arkhyatech.com" });
  });

  it("SEND-031 refuses anything that isn't exactly one clean address (header injection, two addresses, typos)", () => {
    for (const bad of [
      "",
      "alerts",
      "Portal <alerts@arkhyatech.com",
      "Portal alerts@arkhyatech.com>",
      "Portal <alerts@arkhyatech.com> extra",
      "A <a@x.com>, B <b@x.com>",
      "Portal <a@x.com><b@x.com>",
      "Portal\r\nBcc: spy@evil.com <alerts@arkhyatech.com>",
      'Port"al <alerts@arkhyatech.com>',
      "Boss, Team <alerts@arkhyatech.com>",
      "spy@evil.com <alerts@arkhyatech.com>",
      " <alerts@arkhyatech.com>",
      `${"x".repeat(101)} <alerts@arkhyatech.com>`,
      "Portal <alerts@@arkhyatech.com>",
      "Portal <alerts@arkhyatech>",
    ]) {
      expect(parseMailbox(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it("SEND-032 knows the test and documentation domains", () => {
    for (const a of [
      "x@portal.test",
      "x@arkhyatech.test",
      "x@example.com",
      "x@mail.example.org",
      "x@host.local",
      "x@localhost.localhost",
    ])
      expect(isReservedDomain(a), a).toBe(true);
    for (const a of ["alerts@arkhyatech.com", "x@testing.com", "x@mytest.io", "x@examples.com"])
      expect(isReservedDomain(a), a).toBe(false);
  });
});
