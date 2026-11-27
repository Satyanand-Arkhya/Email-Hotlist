// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { sanitizeForDisplay } from "@/lib/safe-html";

/** The second cleaning, right before a message is shown in the browser (DOMPurify, same policy). */
describe("message cleaning before display (DOMPurify)", () => {
  it("POST-030 XSS payloads (incl. mutation XSS) are neutralised", () => {
    const attacks = [
      "<img src=x onerror=alert(1)>",
      "<svg><script>alert(1)</script></svg>",
      "<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>",
      '<a href="javascript:alert(1)">x</a>',
      '<a href="&#106;avascript:alert(1)">x</a>',
      '<a href="//evil.test">x</a>',
      '<span style="background:url(https://evil.test/track.png)">x</span>',
      '<noscript><p title="</noscript><img src=x onerror=alert(1)>">',
      '<form><button formaction="javascript:alert(1)">x</button></form>',
    ];
    for (const a of attacks) {
      const out = sanitizeForDisplay(a);
      expect(out, a).not.toMatch(/<\s*(img|svg|script|style|form|button|math|noscript)\b/i);
      expect(out, a).not.toMatch(/\son\w+=|javascript:|url\(|href="\/\//i);
    }
  });

  it("POST-011b allowed formatting is kept and links open safely in a new tab", () => {
    const out = sanitizeForDisplay(
      '<p style="text-align:center"><span style="color:#c2410c; position:fixed">x</span> <a href="https://x.test">link</a></p>',
    );
    expect(out).toContain('style="text-align: center"');
    expect(out).toContain('style="color: #c2410c"');
    expect(out).not.toContain("position");
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
  });
});
