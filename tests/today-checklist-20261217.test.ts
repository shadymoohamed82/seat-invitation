/**
 * Today-checklist pin (2026-12-17). Shady's whole day of details must
 * stay one auditable list: every topic named, every row classified
 * in exactly the five classes, randomness root causes named, and no
 * claim this tree cannot evidence (push/CI/live/design PASS/price).
 * If a topic is dropped or a class renamed, this fails.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const doc = readFileSync(
  join(process.cwd(), "docs/today-checklist-20261217.md"),
  "utf8",
);
const lower = doc.toLowerCase();

const TOPICS = [
  "cheapest", "open source", "locks", "cloudflare", "passkeys",
  "pricing", "alphacode", "maturity", "comprehension", "platform map",
  "worlds", "editor", "preview", "seo", "geo", "aeo", "agent design",
  "mcp", "chatgpt", "landing", "photos", "excel", "halls", "twin",
  "privacy", "all formats", "architecture", "cost", "saas",
  "business", "ux / ia", "quality", "account-first", "activation",
  "well-architected", "azure", "3.0.0-beta.1",
] as const;

const CLASSES = [
  "done-visible", "done-invisible", "partial",
  "blocked-external", "not done",
] as const;

describe("today checklist 2026-12-17", () => {
  it("names every topic from today", () => {
    for (const topic of TOPICS) expect(lower).toContain(topic);
  });

  it("classifies rows in exactly the five classes, all used", () => {
    for (const cls of CLASSES) expect(lower).toContain(cls);
    const rows = doc.match(/^\| TC-\d+ \|/gm) ?? [];
    expect(rows.length).toBeGreaterThanOrEqual(35);
    for (const line of doc.split("\n").filter((l) => /^\| TC-/.test(l))) {
      const cells = line.split("|").map((c) => c.trim());
      expect(CLASSES).toContain(cells[3] as (typeof CLASSES)[number]);
    }
  });

  it("names randomness root causes", () => {
    expect(lower).toContain("root causes");
    expect(lower).toContain("invisible-by-design");
    expect(lower).toContain("version drift");
  });

  it("claims nothing the tree cannot evidence", () => {
    expect(lower).toContain("not pushed, not ci-green, not live-verified");
    expect(lower).toContain("no design pass");
    expect(lower).toContain("prepared, not exposed");
  });
});
