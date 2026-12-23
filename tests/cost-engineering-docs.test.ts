import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const DOC = "docs/cost-engineering.md";
const CITED = [
  "docs/agent-model-costs.md",
  "docs/object-storage-r2.md",
  "docs/cloudflare-decision.md",
  "docs/connection-budget.md",
];
const read = (p: string) => readFileSync(p, "utf8");

describe("cost-engineering doc: audit pins", () => {
  it("exists and names the internal engines with file evidence that exists", () => {
    expect(existsSync(DOC)).toBe(true);
    const doc = read(DOC);
    for (const engine of [
      "agent-design",
      "hall-geometry",
      "layout-generation",
      "seating-intelligence",
      "venue-parsing",
      "photo pipeline",
      "agent-brain",
      "agent-plan",
      "parse-guest-list",
    ]) {
      expect(doc.toLowerCase(), engine).toContain(engine);
    }
    // Every backticked repo path the doc cites must exist — the audit
    // may not cite evidence that is not in the tree. (cost-ledger is
    // named in prose, never as a path. model-routing / result-cache
    // were deleted 2026-12-23 C4: zero production callers; the doc's
    // prose naming them is stale until the docs lane syncs it.)
    const paths = [...doc.matchAll(/`((?:src|docs|tests|vendor)\/[^`\s]+|vercel\.json|package\.json)`/g)].map(
      (m) => m[1],
    );
    expect(paths.length).toBeGreaterThan(20);
    for (const p of new Set(paths)) {
      expect(existsSync(p), p).toBe(true);
    }
    for (const slice of ["cost-ledger"]) {
      expect(doc, slice).toContain(slice);
    }
  });

  it("names every external dependency and its gate", () => {
    const doc = read(DOC);
    for (const dep of [
      "Gemini vision",
      "Gemini writing",
      "Gemini chat",
      "guest Q&A",
      "Vercel",
      "Neon",
      "R2",
      "Sentry",
      "budget guard",
    ]) {
      expect(doc, dep).toContain(dep);
    }
    // Prepared/off dependencies must be labelled as such, never sold
    // as live; no automatic sending; flags stay off.
    expect(doc).toContain("Prepared, OFF");
    expect(doc).toContain("OFF by default");
    expect(doc).toMatch(/nothing is ever sent automatically/i);
    expect(doc).toMatch(/flags stay OFF/i);
  });

  it("invents no price: every dollar figure appears in a cited doc", () => {
    const doc = read(DOC);
    const citedCorpus = CITED.map(read).join("\n");
    const amounts = [...doc.matchAll(/\$\d+(?:\.\d+)?/g)].map((m) => m[0]);
    expect(amounts.length).toBeGreaterThan(0);
    for (const amount of new Set(amounts)) {
      expect(citedCorpus, amount).toContain(amount);
    }
    // The cited sources themselves are named, so a reader can
    // re-verify each figure and its date.
    for (const cited of CITED) expect(doc, cited).toContain(cited);
  });

  it("carries the decision table, per-event drivers, rules, and NOT-build guard", () => {
    const doc = read(DOC);
    for (const heading of [
      "Build internal vs buy",
      "Cost drivers per event",
      "Deterministic before model",
      "Cheapest suitable model",
      "Cache before recompute",
      "Background only where safe",
      "Measure before optimizing",
      "What NOT to build",
    ]) {
      expect(doc, heading).toContain(heading);
    }
    // Polling + photo + AI drivers with their quoted shapes.
    expect(doc).toContain("300 guests");
    expect(doc).toContain("100 version requests/s");
    expect(doc).toContain("25 MiB per account");
    expect(doc).toContain("20/day per guest token");
    // Guests/door never see price or lock; no invented clients/claims.
    expect(doc).toMatch(/never\s+see price, lock/);
    expect(doc).not.toMatch(/trusted by|clients include|guaranteed/i);
  });
});
