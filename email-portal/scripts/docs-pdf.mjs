/**
 * Makes PDF copies of the project documents (kept next to the originals):
 *   Project Plan/PROJECT_PLAN.md   → Project Plan/PROJECT_PLAN.pdf
 *   Test Cases/*.md                → Test Cases/<name>.pdf, plus Test Cases/ALL_TEST_CASES.pdf (everything in one)
 *   email-portal/deploy/README.md  → email-portal/deploy/DEPLOYMENT_GUIDE.pdf
 * The PRD (.docx) is saved as PDF by Microsoft Word: see docs-pdf.ps1, which runs this script too.
 *
 *   node scripts/docs-pdf.mjs        (from email-portal; needs pandoc on PATH)
 *
 * Markdown → HTML with pandoc, HTML → PDF with the Chromium that Playwright already uses for the tests.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", ".."); // the "Email Hot list" folder
const portal = resolve(here, "..");

const CSS = `
  @page { margin: 16mm 12mm 18mm; }
  body { font-family: "Segoe UI", "IBM Plex Sans", Arial, sans-serif; font-size: 10.5pt; line-height: 1.45; color: #15171c; }
  h1 { font-size: 20pt; margin: 0 0 6pt; color: #13294b; }
  h2 { font-size: 14pt; margin: 16pt 0 6pt; color: #13294b; border-bottom: 1px solid #dfe2e8; padding-bottom: 3pt; page-break-after: avoid; }
  h3 { font-size: 12pt; margin: 12pt 0 4pt; page-break-after: avoid; }
  h4 { font-size: 11pt; margin: 10pt 0 4pt; }
  p, li { margin: 3pt 0; }
  code { font-family: Consolas, "Cascadia Mono", monospace; font-size: 9pt; background: #eef0f3; padding: 0 3px; border-radius: 3px; }
  pre { background: #eef0f3; padding: 8pt; border-radius: 6px; white-space: pre-wrap; font-size: 8.5pt; page-break-inside: avoid; }
  pre code { background: none; padding: 0; }
  table { border-collapse: collapse; width: 100%; margin: 6pt 0 10pt; font-size: 8.5pt; page-break-inside: auto; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th { background: #f4f5f7; text-align: left; font-weight: 600; }
  th, td { border: 1px solid #dfe2e8; padding: 4px 6px; vertical-align: top; }
  a { color: #c2410c; text-decoration: none; }
  hr { border: 0; border-top: 1px solid #dfe2e8; margin: 12pt 0; }
  .doc + .doc { page-break-before: always; }
`;

function mdToHtml(file) {
  return execFileSync("pandoc", [file, "-f", "gfm", "-t", "html5"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function page(title, bodies) {
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head>
<body>${bodies.map((b) => `<div class="doc">${b}</div>`).join("\n")}</body></html>`;
}

const browser = await chromium.launch();
const tmp = mkdtempSync(join(tmpdir(), "docs-pdf-"));
const made = [];

async function toPdf(title, bodies, out, landscape) {
  const htmlFile = join(tmp, basename(out, ".pdf") + ".html");
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- our own temp folder and fixed document names
  writeFileSync(htmlFile, page(title, bodies), "utf8");
  const p = await browser.newPage();
  await p.goto(pathToFileURL(htmlFile).href);
  const stamp = new Date().toISOString().slice(0, 10);
  await p.pdf({
    path: out,
    format: "A4",
    landscape,
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: `<div style="font-size:7pt;color:#5a6170;width:100%;padding:0 12mm;">Arkhya Tech Email Portal — ${title}</div>`,
    footerTemplate: `<div style="font-size:7pt;color:#5a6170;width:100%;padding:0 12mm;display:flex;justify-content:space-between;"><span>PDF copy made ${stamp} from the original document</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
    margin: { top: "16mm", bottom: "18mm", left: "12mm", right: "12mm" },
  });
  await p.close();
  made.push(out);
}

try {
  // Project Plan
  const plan = join(root, "Project Plan", "PROJECT_PLAN.md");
  await toPdf("Project Plan", [mdToHtml(plan)], join(root, "Project Plan", "PROJECT_PLAN.pdf"), false);

  // Test Cases: one PDF per file, and all of them in one
  const tcDir = join(root, "Test Cases");
  const files = readdirSync(tcDir)
    .filter((f) => f.endsWith(".md"))
    .sort((a, b) => (a === "README.md" ? -1 : b === "README.md" ? 1 : a.localeCompare(b)));
  const bodies = [];
  for (const f of files) {
    const html = mdToHtml(join(tcDir, f));
    bodies.push(html);
    const name = basename(f, ".md");
    await toPdf(`Test Cases — ${name}`, [html], join(tcDir, `${name}.pdf`), true);
  }
  await toPdf("Test Cases — all", bodies, join(tcDir, "ALL_TEST_CASES.pdf"), true);

  // Deployment guide
  const guide = join(portal, "deploy", "README.md");
  await toPdf("Deployment guide", [mdToHtml(guide)], join(portal, "deploy", "DEPLOYMENT_GUIDE.pdf"), false);
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
for (const f of made) console.log("wrote", f.replace(root, "").replace(/^[\\/]/, ""));
