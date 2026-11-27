import "server-only";
import sanitizeHtml from "sanitize-html";
import { convert } from "html-to-text";
import {
  ALLOWED_ATTRIBUTES,
  ALLOWED_STYLES,
  ALLOWED_TAGS,
  DROP_CONTENT_TAGS,
  LINK_SCHEMES,
  isSafeHref,
} from "@/lib/html-policy";

/**
 * Cleans an email message before it is saved (PRD §5.3). Disallowed tags are removed (their text kept, except for
 * script/style-like tags whose content is dropped); attributes, CSS and link schemes are limited to the policy.
 * Links open in a new tab without giving the opened page access to the email.
 */
export function cleanEmailHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTRIBUTES,
    allowedStyles: { "*": ALLOWED_STYLES },
    allowedSchemes: LINK_SCHEMES,
    allowedSchemesByTag: {},
    allowedSchemesAppliedToAttributes: ["href"],
    allowProtocolRelative: false,
    nonTextTags: DROP_CONTENT_TAGS,
    disallowedTagsMode: "discard",
    parseStyleAttributes: true,
    transformTags: {
      a: (tagName, attribs) => {
        const safe: Record<string, string> = {};
        if (attribs.href && isSafeHref(attribs.href)) {
          safe.href = attribs.href.trim();
          safe.target = "_blank";
          safe.rel = "noopener noreferrer";
        }
        return { tagName, attribs: safe };
      },
      b: "strong",
      i: "em",
      strike: "s",
      del: "s",
    },
    exclusiveFilter: (frame) => frame.tag === "span" && !frame.attribs.style && !frame.text.trim(),
  });
}

/** Plain-text version sent with every email (PRD §5.3). */
export function emailText(cleanHtml: string): string {
  return convert(cleanHtml, {
    wordwrap: 100,
    selectors: [
      { selector: "a", options: { hideLinkHrefIfSameAsText: true } },
      { selector: "ul", options: { itemPrefix: " • " } },
    ],
  }).trim();
}

/** True when the cleaned message has no visible text at all. */
export function isBlank(cleanHtml: string): boolean {
  return emailText(cleanHtml).replace(/\s+/g, "") === "";
}
