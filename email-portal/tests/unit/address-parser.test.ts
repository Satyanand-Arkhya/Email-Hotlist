import { describe, expect, it } from "vitest";
import { csvCells, parseCsv, parseTyped, planAddresses, typedPreview } from "@/lib/address-parser";

const plan = (text: string, existing: string[] = []) => planAddresses(parseTyped(text), new Set(existing));
const emails = (text: string) => plan(text).toAdd.map((a) => a.email);

describe("typed / pasted addresses (PRD F12, §5.2)", () => {
  it("ML-021 one per line", () => {
    expect(emails("a@x.com\nb@x.com\r\nc@x.com")).toEqual(["a@x.com", "b@x.com", "c@x.com"]);
  });

  it("ML-022 commas, semicolons, spaces in any mix", () => {
    expect(emails("a@x.com, b@x.com;c@x.com ;d@x.com,,;\n e@x.com")).toEqual([
      "a@x.com",
      "b@x.com",
      "c@x.com",
      "d@x.com",
      "e@x.com",
    ]);
  });

  it("ML-023 'Name <EMAIL>' keeps the name and tidies the address", () => {
    expect(plan("Kira Bell <Kira.Bell@X.com>").toAdd).toEqual([{ email: "kira.bell@x.com", name: "Kira Bell" }]);
    expect(plan('"Omar Haddad" <omar@stackhire.test>').toAdd).toEqual([
      { email: "omar@stackhire.test", name: "Omar Haddad" },
    ]);
  });

  it("ML-024 mailto: is understood", () => {
    expect(emails("mailto:Felix@X.com")).toEqual(["felix@x.com"]);
  });

  it("ML-025 quotes, brackets and trailing punctuation are removed", () => {
    expect(emails('"a@x.com". (b@x.com), [c@x.com]; <d@x.com>:')).toEqual(["a@x.com", "b@x.com", "c@x.com", "d@x.com"]);
  });

  it("ML-026 tidied addresses are reported as 'original → saved'", () => {
    expect(plan("John@X.COM\nok@x.com").tidied).toEqual(["John@X.COM → john@x.com"]);
  });

  it("ML-027 / ML-028 / ML-029 / ML-030 unreadable pieces are listed back, never guessed", () => {
    const p = plan("a@x\na@x.comb@y.com\nmaria@@x.com\n.a@x.com\na..b@x.com\nplain text");
    expect(p.toAdd).toEqual([]);
    expect(p.invalid).toEqual(["a@x", "a@x.comb@y.com", "maria@@x.com", ".a@x.com", "a..b@x.com", "plain text"]);
  });

  it("ML-033 / ML-034 repeats in the input and addresses already in the list are reported", () => {
    const p = plan("a@x.com\nA@X.com\nold@x.com", ["old@x.com"]);
    expect(p.toAdd.map((a) => a.email)).toEqual(["a@x.com"]);
    expect(p.repeated).toEqual(["a@x.com", "old@x.com"]);
  });

  it("ML-042 non-ASCII addresses can't be read (Release 1 accepts ASCII only)", () => {
    const p = plan("user@exämple.com\nüser@x.com\na@x.comé\nxa@x.com");
    expect(p.toAdd.map((a) => a.email)).toEqual(["xa@x.com"]);
    expect(p.invalid).toEqual(["user@exämple.com", "üser@x.com", "a@x.comé"]);
  });

  it("ML-040 names keep their text but lose control characters and are limited to 200 characters", () => {
    expect(plan("<script>x</script> <a@x.com>").toAdd[0]!.name).toBe("script x /script");
    expect(plan(`${"N".repeat(300)} <b@x.com>`).toAdd[0]!.name).toHaveLength(200);
  });

  it("ML-036 live count while typing", () => {
    expect(typedPreview("")).toMatch(/^Paste or type addresses/);
    expect(typedPreview("a@x.com, b@x.com\nc@x.com\nbad")).toBe(
      "Found 3 email addresses · 1 can't be read. They're saved in lower case, without spaces or brackets.",
    );
    expect(typedPreview("a@x.com")).toMatch(/^Found 1 email address\./);
  });

  it("SEC-061b hostile input is handled quickly (no slow regular expressions)", () => {
    const t0 = performance.now();
    plan("a@" + "a.".repeat(50_000) + "!");
    plan("x".repeat(500_000));
    plan(("a@b.cd" + "@".repeat(10)).repeat(2000));
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it("ML-041a 200,000 addresses are read in well under a few seconds", () => {
    const text = Array.from({ length: 200_000 }, (_, i) => `user${i}@bulk.test`).join("\n");
    const t0 = performance.now();
    expect(plan(text).toAdd).toHaveLength(200_000);
    expect(performance.now() - t0).toBeLessThan(5000);
  });
});

describe("CSV files (PRD F12)", () => {
  it("ML-061 header row skipped; email and name columns read", () => {
    const p = planAddresses(parseCsv("email,name\nkira@x.test,Kira Bell\narjun@x.test,Arjun Kapoor"));
    expect(p.toAdd).toEqual([
      { email: "kira@x.test", name: "Kira Bell" },
      { email: "arjun@x.test", name: "Arjun Kapoor" },
    ]);
  });

  it("ML-062 quoted cells, 'Name <email>' in a cell, semicolon and tab separators", () => {
    expect(csvCells('"Haddad, Omar","a ""quoted"" word",x')).toEqual(["Haddad, Omar", 'a "quoted" word', "x"]);
    const p = planAddresses(parseCsv('"Omar Haddad <OMAR@StackHire.test>",\nlena@x.test;Lena\nwei@x.test\tWei'));
    expect(p.toAdd).toEqual([
      { email: "omar@stackhire.test", name: "Omar Haddad" },
      { email: "lena@x.test", name: "Lena" },
      { email: "wei@x.test", name: "Wei" },
    ]);
  });

  it("ML-063 / ML-064 a file without a header; rows without an address are reported", () => {
    const p = planAddresses(parseCsv("a@x.test,A\nnot-an-email,Typo Row\nmaria@@x.test,Bad"));
    expect(p.toAdd.map((a) => a.email)).toEqual(["a@x.test"]);
    expect(p.invalid).toEqual(["not-an-email", "maria@@x.test"]);
  });

  it("ML-069 byte-order mark and Windows line endings", () => {
    const p = planAddresses(parseCsv("﻿email,name\r\na@x.test,A\r\nb@x.test,B\r\n"));
    expect(p.toAdd.map((a) => a.email)).toEqual(["a@x.test", "b@x.test"]);
  });

  it("ML-071 an unclosed quote doesn't break the rest of the file", () => {
    const p = planAddresses(parseCsv('"broken@x.test,Name\nok@x.test,Ok'));
    expect(p.toAdd.map((a) => a.email)).toContain("ok@x.test");
  });

  it("ML-068 formula-looking names are kept as plain text", () => {
    const p = planAddresses(parseCsv('f@x.test,"=HYPERLINK(""http://evil"")"'));
    expect(p.toAdd[0]!.name).toBe('=HYPERLINK("http://evil")');
  });
});
