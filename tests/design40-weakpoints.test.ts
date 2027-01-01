import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

/** Design40 remaining weak points: teddy docked in chrome,
 * one h1 on /docs, one-row public header on phone, compact
 * event header + hall intro, dead dictionary keys deleted. */
describe("design40 weak points", () => {
  it("teddy rests in a reserved dock, never over scroll content", () => {
    const css = read("src/app/globals.css");
    expect(css).toContain("teddy reserved dock");
    expect(css).toContain("body:has(.wayfinding) .wayfinding-links");
    expect(css).toContain("body:has(.host-menu-bar) .host-menu-bar");
    expect(css).toContain("padding-bottom: calc(92px");
  });
  it("docs page owns the one h1; Scalar heading demoted", () => {
    const ref = read("src/app/docs/DocsReference.tsx");
    expect(ref).toContain('querySelectorAll("h1")');
    expect(ref).toContain('document.createElement("h2")');
    expect(read("src/app/docs/page.tsx")).toContain("<h1");
  });
  it("public header is one row on phone (no second nav row)", () => {
    const header = read("src/components/design/PublicHeader.tsx");
    expect(header).not.toContain("data-public-nav-mobile");
    expect(header).toContain("data-public-nav");
    expect(header).toContain("min-[641px]:inline");
  });
  it("event header: title and meta share one row", () => {
    const header = read("src/components/dashboard/DashboardHeader.tsx");
    expect(header).toContain('className="flex min-h-11 w-full items-center gap-x-3"');
    // Product41 stronger: meta wraps anywhere at 13/18 — a long
    // venue/name is never truncated away on the organizer's bar.
    expect(header).toContain("break-words text-[13px] leading-[18px] [overflow-wrap:anywhere]");
    expect(header).not.toContain("truncate");
  });
  it("hall builder intro is slim, builder starts sooner", () => {
    expect(read("src/app/halls/new/page.tsx")).toContain("slim");
    expect(read("src/app/halls/new/HallBuilder.tsx"))
      .toContain('<div className="mt-4 space-y-4">');
  });
  it("dead demoBannerBody keys are deleted EN and AR", () => {
    expect(read("src/lib/i18n/en.ts")).not.toContain("demoBannerBody");
    expect(read("src/lib/i18n/ar.ts")).not.toContain("demoBannerBody");
  });
});
