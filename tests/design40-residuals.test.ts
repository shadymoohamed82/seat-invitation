import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

/** Design40 residuals — root patterns from the self-audit:
 * one vivid primary (page, not nav), one h1 (print blocks are
 * not headings), 44px checkboxes everywhere, teddy corner
 * reserved, RTL root overflow clipped, studio header calm. */
describe("design40 residuals", () => {
  it("nav chrome never carries the vivid primary", () => {
    expect(read("src/components/NavSpine.tsx")).not.toContain("vividNext");
    expect(read("src/components/NavSpine.tsx")).not.toContain("next={");
    const css = read("src/components/organizer/organizer-identity.module.css");
    expect(css).not.toContain("wayfinding-link.is-next");
  });
  it("print blocks are not page headings", () => {
    const print = read("src/components/dashboard/PrintSection.tsx");
    expect(print).not.toContain("<h1");
    expect(print).toContain('className="print-title"');
  });
  it("every checkbox is a 44px target with a 20px box", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain('input[type="checkbox"] {');
    expect(css).toContain("width: 44px; height: 44px; margin: -10px;");
    expect(css).toContain('input[type="checkbox"]:checked::after');
  });
  it("teddy hint stacks above the disc; corner reserved on phone", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain("body:has(.wayfinding) .ai-icon-hint:not([data-side])");
    expect(css).toContain("[data-work-row] { padding-inline-end: 76px; }");
    expect(css).toContain('[data-sys="studio"] [data-studio-preview]');
  });
  it("RTL root overflow is clipped, sticky preserved", () => {
    expect(read("src/app/globals.css")).toContain("html, body { overflow-x: clip; }");
  });
  it("studio header stacks title over sub; hint yields on phone (Defects42 alignment)", () => {
    expect(read("src/components/studio/StudioClient.tsx"))
      .toContain('<header className="max-w-3xl">');
    // Product41: hint yields on phone, exact class pinned.
    expect(read("src/components/studio/StudioPreview.tsx"))
      .toContain('className="sys-small sys-muted hidden sm:inline"');
  });
});
