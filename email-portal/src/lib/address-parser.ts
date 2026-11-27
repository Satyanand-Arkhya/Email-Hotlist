import { isValidEmail } from "./email-address";

/**
 * Reads email addresses from typed / pasted text or a CSV file (PRD F12, §5.2). Used in the browser (live count)
 * and on the server (what is saved), so both always agree.
 *
 * - Separators: new lines, commas or semicolons, with or without spaces, in any mix.
 * - "Name <EMAIL>" and "mailto:" forms are understood; the name is kept.
 * - Every address is saved in one standard form: lower case, no spaces, quotes, angle brackets, "mailto:"
 *   or trailing punctuation.
 * - Text that can't be read (two addresses stuck together, missing ".com", non-ASCII) is listed back, never guessed.
 */

export interface ParsedEntry {
  /** null = nothing readable in this piece. */
  email: string | null;
  name: string;
  /** What the person typed for this piece (shown back when it can't be read). */
  raw: string;
  /** The address as written, before tidying (to show "original → saved"). */
  orig?: string;
}

/** Longest piece of text read as one entry; longer pieces are reported as unreadable (bounds the work per piece). */
const MAX_CHUNK = 1000;
/** Flat pattern (no nested repetition, so no catastrophic backtracking); the strict rules are in isValidEmail. */
const EMAIL_FIND = /[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const CONTROL = /[\u0000-\u001f\u007f]/g;

const shorten = (s: string) => (s.length > 120 ? s.slice(0, 117) + "…" : s);

export function tidyEmail(found: string): string {
  return found
    .trim()
    .replace(/^mailto:/i, "")
    .replace(/^[<"'([]+|[>"')\].,;:]+$/g, "")
    .toLowerCase();
}

function cleanName(name: string): string {
  return name.replace(CONTROL, " ").replace(/\s+/g, " ").trim().slice(0, 200);
}

/** One piece (a line, or the part between commas / semicolons) → entries. */
export function readChunk(rawPiece: string): ParsedEntry[] {
  const raw = rawPiece.trim();
  if (!raw) return [];
  if (raw.length > MAX_CHUNK) return [{ email: null, name: "", raw: shorten(raw) }];
  const text = raw.replace(/mailto:/gi, " ").trim();
  const matches = [...text.matchAll(EMAIL_FIND)];
  const found = matches.map((m) => m[0]);
  const ats = (text.match(/@/g) ?? []).length;
  // A match glued to other letters or digits (e.g. "üser@x.com" → "ser@x.com", "a@x.comé") is part of something
  // longer that isn't a valid address: report the piece instead of guessing.
  const glued = matches.some((m) => {
    const before = text[m.index - 1] ?? "";
    const after = text[m.index + m[0].length] ?? "";
    return /[\p{L}\p{N}._%+'-]/u.test(before) || /[\p{L}\p{N}@_-]/u.test(after);
  });
  // Nothing found, more "@" than addresses (two addresses stuck together), or glued: don't guess.
  if (found.length === 0 || ats > found.length || glued) return [{ email: null, name: "", raw: shorten(raw) }];
  let name = found.length === 1 ? text.replace(found[0]!, " ").replace(/[<>"'()[\]]/g, " ") : "";
  if (name.includes("@")) name = "";
  name = cleanName(name);
  return found.map((f) => ({ email: tidyEmail(f), name, raw: shorten(found.length === 1 ? raw : f), orig: f }));
}

/** Typed or pasted text. */
export function parseTyped(text: string): ParsedEntry[] {
  return text.split(/[\r\n,;]+/).flatMap(readChunk);
}

/** Splits one CSV row into cells; quotes respected ("" inside quotes is a quote); comma, semicolon or tab. */
export function csvCells(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if ((ch === "," || ch === ";" || ch === "\t") && !quoted) {
      cells.push(cur);
      cur = "";
    } else cur += ch;
  }
  cells.push(cur);
  return cells.map((c) => c.trim());
}

/**
 * CSV file: the cell with "@" is the address, another non-empty cell is the name. A first row without any "@"
 * is a header and is skipped; later rows without an address are reported as unreadable.
 */
export function parseCsv(text: string): ParsedEntry[] {
  const out: ParsedEntry[] = [];
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (!line.trim()) return;
    if (line.length > MAX_CHUNK * 4) {
      out.push({ email: null, name: "", raw: shorten(line) });
      return;
    }
    const cells = csvCells(line);
    const withAt = cells.filter((c) => c.includes("@"));
    if (withAt.length === 0) {
      if (idx > 0) out.push({ email: null, name: "", raw: shorten(cells.find(Boolean) ?? line.trim()) });
      return;
    }
    const other = cleanName(cells.find((c) => c && !c.includes("@")) ?? "");
    for (const e of withAt.flatMap(readChunk)) out.push({ ...e, name: e.name || other });
  });
  return out;
}

export interface AddressPlan {
  /** Valid, new addresses to save (first name seen wins). */
  toAdd: { email: string; name: string }[];
  /** Pieces that couldn't be read. */
  invalid: string[];
  /** Repeated within the input, or already in the list. */
  repeated: string[];
  /** "Original → saved" for addresses that were tidied. */
  tidied: string[];
}

/** Sorts parsed entries into what to save and what to report. `existing` = addresses already in the list. */
export function planAddresses(entries: ParsedEntry[], existing: ReadonlySet<string> = new Set()): AddressPlan {
  const plan: AddressPlan = { toAdd: [], invalid: [], repeated: [], tidied: [] };
  const seen = new Set<string>();
  for (const e of entries) {
    if (!e.email || !isValidEmail(e.email)) {
      plan.invalid.push(e.raw);
      continue;
    }
    if (seen.has(e.email) || existing.has(e.email)) {
      plan.repeated.push(e.email);
      continue;
    }
    seen.add(e.email);
    plan.toAdd.push({ email: e.email, name: e.name });
    if (e.orig && e.orig !== e.email) plan.tidied.push(`${e.orig} → ${e.email}`);
  }
  return plan;
}

/** Live count under the box while typing (PRD §4.2). */
export function typedPreview(text: string): string {
  const entries = parseTyped(text);
  if (entries.length === 0) return "Paste or type addresses: one per line, or separated by commas or semicolons.";
  const ok = new Set(entries.filter((e) => e.email && isValidEmail(e.email)).map((e) => e.email));
  const bad = entries.filter((e) => !e.email || !isValidEmail(e.email)).length;
  const found = `Found ${ok.size.toLocaleString("en-US")} email ${ok.size === 1 ? "address" : "addresses"}`;
  return `${found}${bad ? ` · ${bad.toLocaleString("en-US")} can't be read` : ""}. They're saved in lower case, without spaces or brackets.`;
}
