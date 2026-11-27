/**
 * What may appear in an email message (PRD §5.3): text styles, colours, alignment, lists and http / https / mailto
 * links. Scripts, images, other tags and unsafe links are removed when the email is saved (server, sanitize-html)
 * and again when it is shown (browser, DOMPurify). Both use this one policy.
 */

export const ALLOWED_TAGS = [
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "strike",
  "del",
  "span",
  "ul",
  "ol",
  "li",
  "a",
];

/** Tags whose content is dropped entirely (not just the tag). */
export const DROP_CONTENT_TAGS = [
  "script",
  "style",
  "textarea",
  "option",
  "noscript",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "template",
  "title",
  "head",
];

export const ALLOWED_ATTRIBUTES: Record<string, string[]> = {
  a: ["href", "target", "rel"],
  span: ["style"],
  p: ["style"],
  li: ["style"],
  ol: ["start"],
};

export const LINK_SCHEMES = ["http", "https", "mailto"];

/** Flat patterns only (no nested repetition): these run on untrusted text inside the sanitizers. */
const COLOR = [/^#[0-9a-f]{3,8}$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i];

/** Each allowed CSS property and the only values it may have (no url(), expression(), var() or anything else). */
export const ALLOWED_STYLES: Record<string, RegExp[]> = {
  color: COLOR,
  "background-color": COLOR,
  "text-align": [/^(left|right|center|justify)$/i],
  "font-size": [/^\d{1,3}(?:px|pt|em|rem|%)$/i, /^\d{1,3}\.\d{1,2}(?:px|pt|em|rem|%)$/i],
  "font-family": [/^[a-z0-9 ,"'-]{1,100}$/i],
  "font-weight": [/^(normal|bold|bolder|lighter|[1-9]00)$/i],
  "font-style": [/^(normal|italic|oblique)$/i],
  "text-decoration": [/^(none|underline|line-through|underline line-through|line-through underline)$/i],
  "text-decoration-line": [/^(none|underline|line-through|underline line-through|line-through underline)$/i],
};

/** Keeps only allowed properties with allowed values. Returns "" when nothing is left. */
export function filterStyle(style: string): string {
  const kept: string[] = [];
  for (const decl of style.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim().toLowerCase();
    const value = decl.slice(i + 1).trim();
    const rules = ALLOWED_STYLES[prop];
    if (rules && value.length <= 120 && rules.some((r) => r.test(value))) kept.push(`${prop}: ${value}`);
  }
  return kept.join("; ");
}

/** http, https or mailto only (no javascript:, data:, vbscript:, protocol-relative //host, etc.). */
export function isSafeHref(href: string): boolean {
  const v = href.trim();
  return /^(https?:\/\/[^\s/][^\s]*|mailto:[^\s]+)$/i.test(v);
}
