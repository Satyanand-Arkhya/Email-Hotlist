import { describe, expect, it } from "vitest";
import { parseTheme, themeAttribute } from "@/lib/theme";

describe("Light / Dark / Auto choice (saved per browser)", () => {
  it("UI-050a reads the three choices", () => {
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("auto")).toBe("auto");
    expect(themeAttribute("light")).toBe("light");
    expect(themeAttribute("dark")).toBe("dark");
    expect(themeAttribute("auto")).toBeUndefined(); // Auto: the device setting decides
  });

  it("UI-052a anything else — missing, other case, padded, tampered — counts as Auto", () => {
    for (const v of [
      undefined,
      null,
      "",
      "DARK",
      " dark",
      "dark ",
      "blue",
      'dark"><script>alert(1)</script>',
      "x".repeat(5000),
    ])
      expect(parseTheme(v), String(v).slice(0, 30)).toBe("auto");
  });
});
