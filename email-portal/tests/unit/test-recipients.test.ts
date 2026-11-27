import { describe, expect, it } from "vitest";
import { isAllowed, parseAllowlist } from "@/lib/test-recipients";

describe("test mode recipient list (SEND_TEST_ALLOWLIST)", () => {
  it("SEND-040 reads addresses and @domains, any case and spacing", () => {
    const l = parseAllowlist(" Alice@ArkhyaTech.com , @Partner.co.uk,bob@x.com ")!;
    expect([...l.addresses]).toEqual(["alice@arkhyatech.com", "bob@x.com"]);
    expect([...l.domains]).toEqual(["partner.co.uk"]);
    expect(isAllowed("ALICE@arkhyatech.com", l)).toBe(true);
    expect(isAllowed("anyone@partner.co.uk", l)).toBe(true);
  });

  it("SEND-041 nothing else is allowed (other people, sub-domains, look-alikes)", () => {
    const l = parseAllowlist("alice@arkhyatech.com, @partner.co.uk")!;
    for (const a of [
      "bob@arkhyatech.com",
      "alice@arkhyatech.com.evil.io",
      "x@mail.partner.co.uk",
      "x@evilpartner.co.uk",
      "x@partner.co.uk.evil",
    ])
      expect(isAllowed(a, l), a).toBe(false);
  });

  it("SEND-042 a bad entry or too many entries refuses the whole setting", () => {
    for (const bad of ["", " , ", "alice", "@", "@nodot", "alice@x.com, not an address", "a@b.com;c@d.com"])
      expect(parseAllowlist(bad), bad).toBeNull();
    expect(parseAllowlist(Array.from({ length: 51 }, (_, i) => `u${i}@x.com`).join(","))).toBeNull();
    expect(parseAllowlist(Array.from({ length: 50 }, (_, i) => `u${i}@x.com`).join(","))).not.toBeNull();
  });
});
