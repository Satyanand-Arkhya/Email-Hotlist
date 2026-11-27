import { describe, expect, it } from "vitest";
import { cleanEmailHtml, emailText, isBlank } from "@/server/html";
import { filterStyle, isSafeHref } from "@/lib/html-policy";

/** Payloads from public XSS cheat sheets; none may survive (PRD §5.3, POST-025…030). */
const ATTACKS = [
  "<script>alert(1)</script>",
  "<img src=x onerror=alert(1)>",
  "<svg onload=alert(1)><circle/></svg>",
  "<iframe src=https://evil.test></iframe>",
  '<a href="javascript:alert(1)">x</a>',
  '<a href="JaVaScRiPt:alert(1)">x</a>',
  '<a href="  javascript:alert(1)">x</a>',
  '<a href="java&#x09;script:alert(1)">x</a>',
  '<a href="&#106;avascript:alert(1)">x</a>',
  '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">x</a>',
  '<a href="vbscript:msgbox(1)">x</a>',
  '<a href="//evil.test/x">x</a>',
  '<p onclick="alert(1)" onmouseover="alert(1)">x</p>',
  '<span style="background:url(javascript:alert(1))">x</span>',
  '<span style="color: expression(alert(1))">x</span>',
  "<form action=https://evil.test><input name=p></form>",
  "<object data=x></object><embed src=x>",
  "<style>body{display:none}</style>",
  "<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>",
  '<noscript><p title="</noscript><img src=x onerror=alert(1)>">',
  "<base href=https://evil.test/>",
  "<meta http-equiv=refresh content=0;url=https://evil.test>",
  '<div id="x"><p>ok</p></div>',
];

function assertNothingDangerous(out: string) {
  expect(out).not.toMatch(/<\s*(script|img|svg|iframe|object|embed|form|input|style|base|meta|math|div)\b/i);
  expect(out).not.toMatch(/\son\w+\s*=/i);
  expect(out).not.toMatch(/javascript:|vbscript:|data:|expression\(|url\(/i);
  expect(out).not.toMatch(/href="\/\//i);
}

describe("message cleaning on the server (sanitize-html)", () => {
  it("POST-025…030 known XSS payloads are removed", () => {
    for (const a of ATTACKS) assertNothingDangerous(cleanEmailHtml(a));
  });

  it("POST-011a allowed formatting is kept: bold, italic, underline, strike, colours, highlight, sizes, fonts, alignment, lists, links", () => {
    const html =
      '<p style="text-align: center"><strong>B</strong> <em>I</em> <u>U</u> <s>S</s> ' +
      '<span style="color: #c2410c; background-color: rgb(255, 240, 0); font-size: 18px; font-family: Georgia, serif">styled</span></p>' +
      '<ul><li>one</li></ul><ol start="3"><li>three</li></ol>' +
      '<p><a href="https://arkhyatech.test/jobs">jobs</a> <a href="mailto:hr@arkhyatech.test">mail</a></p>';
    const out = cleanEmailHtml(html);
    expect(out).toContain('<p style="text-align:center"><strong>B</strong> <em>I</em> <u>U</u> <s>S</s>');
    expect(out).toContain("color:#c2410c");
    expect(out).toContain("background-color:rgb(255, 240, 0)");
    expect(out).toContain("font-size:18px");
    expect(out).toContain("font-family:Georgia, serif");
    expect(out).toContain('<ol start="3">');
    expect(out).toContain('<a href="https://arkhyatech.test/jobs" target="_blank" rel="noopener noreferrer">jobs</a>');
    expect(out).toContain('<a href="mailto:hr@arkhyatech.test" target="_blank" rel="noopener noreferrer">mail</a>');
  });

  it("POST-026b old tags are normalised (b → strong, i → em, strike/del → s); unknown tags keep their text", () => {
    expect(cleanEmailHtml("<b>a</b><i>b</i><strike>c</strike><del>d</del>")).toBe(
      "<strong>a</strong><em>b</em><s>c</s><s>d</s>",
    );
    expect(cleanEmailHtml("<h1>Title</h1><table><tr><td>cell</td></tr></table>")).toBe("Titlecell");
  });

  it("POST-029a only allowed CSS properties with safe values survive", () => {
    expect(filterStyle("color: red; position: fixed; top: 0")).toBe("");
    expect(filterStyle("color: #fff; position: fixed; font-size: 12px")).toBe("color: #fff; font-size: 12px");
    expect(filterStyle("font-family: Arial; behavior: url(x.htc)")).toBe("font-family: Arial");
    expect(filterStyle("font-family: a(b)")).toBe("");
  });

  it("POST-027a links: http, https, mailto only", () => {
    for (const ok of ["https://x.test", "http://x.test/a?b=c", "mailto:a@x.test"]) expect(isSafeHref(ok)).toBe(true);
    for (const bad of [
      "javascript:alert(1)",
      "data:text/html,x",
      "//x.test",
      "ftp://x.test",
      "/relative",
      "https://",
      "mailto:",
    ]) {
      expect(isSafeHref(bad)).toBe(false);
    }
  });

  it("POST-024a plain-text version: readable text with link addresses", () => {
    const text = emailText(
      cleanEmailHtml(
        '<p>Hello <strong>team</strong></p><ul><li>one</li></ul><p><a href="https://x.test/j">Jobs</a></p>',
      ),
    );
    expect(text).toContain("Hello team");
    expect(text).toContain("• one");
    expect(text).toContain("Jobs [https://x.test/j]");
  });

  it("POST-008a a message with no visible text counts as empty", () => {
    expect(isBlank(cleanEmailHtml("<p></p><p><br></p>"))).toBe(true);
    expect(isBlank(cleanEmailHtml("<script>x</script>"))).toBe(true);
    expect(isBlank(cleanEmailHtml("<p>Hi</p>"))).toBe(false);
  });

  it("SEC-063 a very large message is cleaned quickly", () => {
    const big = "<p>" + "<strong>word</strong> ".repeat(50_000) + "</p>";
    const t0 = performance.now();
    cleanEmailHtml(big);
    expect(performance.now() - t0).toBeLessThan(5000);
  });
});
