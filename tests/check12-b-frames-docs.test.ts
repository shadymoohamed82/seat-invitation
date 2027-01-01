import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");

describe("check12-b frames markup merge: one item, every frame", () => {
  it("FrameNavItem owns variant classes, one active language, 44px, RTL, reduced motion", () => {
    expect(existsSync("src/components/design/FrameNavItem.tsx")).toBe(true);
    const f = read("src/components/design/FrameNavItem.tsx");
    for (const v of ["wayfinding", "rail", "bar", "sheet", "pill"]) expect(f).toContain(`"${v}"`);
    // Legacy classes kept so check10 frame-unify.css keeps settling the cascade.
    for (const c of ["wayfinding-link", "host-rail-item", "host-rail-item-on", "host-action-pill", "frame-item", "is-active", "is-next"])
      expect(f).toContain(c);
    // One active language in markup: is-active + aria-current, never colour alone.
    expect(f).toContain('"aria-current": active ? (variant === "wayfinding" ? "page" : "true") : undefined');
    expect(f).toContain('aria-hidden="true"');
    // 44px floor even where the pill sheet says 2.5rem (unlayered CSS beats utilities).
    expect(f).toContain("minHeight: 44");
    expect(f).toContain("motion-reduce:transition-none");
    expect(f).not.toMatch(/\b(ml-|mr-|pl-|pr-|text-left|text-right|left-|right-)/);
  });
  it("wayfinding, rail/bar/sheet and dashboard pills all render through it", () => {
    const h = read("src/components/NavSpine.tsx");
    const m = read("src/components/host-menu/HostMenu.tsx");
    const d = read("src/components/dashboard/DashboardHeader.tsx");
    for (const s of [h, m]) expect(s).toContain("FrameNavItem");
    // Design transformation B deleted the dashboard masthead/pills:
    // the occasion bar is 48px with one quiet More, no frame pills.
    expect(d).not.toContain("FrameNavItem");
    // No hand-rolled frame item markup left in the frames.
    expect(h).not.toMatch(/wayfinding-link(?![\w-])/);
    expect(m).not.toContain("host-rail-item");
    expect(d).not.toContain("host-action-pill");
    // Single-gold + icon pins from check11-c survive the merge;
    // the occasion bar itself carries no gold (the room's own
    // action owns the filled button).
    expect(h).not.toContain("vividNext"); // Design40: nav is quiet chrome, page owns vivid
    expect(d.match(/btn-primary/g)).toBeNull();
  });
  it("rail brand draws the same ArchMark as the wayfinding bar", () => {
    const m = read("src/components/host-menu/HostMenu.tsx");
    expect(m).toContain("ArchMark");
    expect(m).not.toContain("M5 21V11");
  });
});

describe("check12-b root docs insider purge + release reality", () => {
  const rootMd = readdirSync(".").filter((f) => f.endsWith(".md"));
  it("no host link / deputy prose in root *.md (identifiers kept verbatim)", () => {
    for (const f of rootMd) {
      const s = read(f).replaceAll("created-host-link-scroll", "").replaceAll("manageDeputy", "");
      expect(s, f).not.toMatch(/host[- ]link/i);
      expect(s, f).not.toMatch(/\bdeput(y|ies)\b/i);
    }
  });
  it("no save-into-account insider claim phrases (generic assertion claim stays)", () => {
    for (const f of rootMd) {
      const s = read(f);
      expect(s, f).not.toMatch(/until claim|at claim|claim retires|claiming never|unclaimed|claim path|account claim|failed claim|failed-claim|claim mechanism|claims cleanly|can never be claimed|after claim|before claim/i);
    }
  });
  it("current-state lines match package version, migrations 000-055", () => {
    const version = JSON.parse(read("package.json")).version as string;
    for (const f of ["README.md", "ARCHITECTURE.md", "SECURITY.md", "DESIGN.md", "DEPLOYMENT.md"]) {
      expect(read(f), f).toContain(version);
      expect(read(f), f).not.toContain("8a16536");
      expect(read(f), f).not.toContain("CI #302");
    }
    for (const f of ["README.md", "ARCHITECTURE.md", "SECURITY.md", "DEPLOYMENT.md"])
      expect(read(f), f).not.toMatch(/000[–-]043/);
    expect(read("ARCHITECTURE.md")).toContain("next free number is `056`");
    // Migrations ceiling is tree truth, not a copied claim: the
    // highest shipped number is 055 and every current-state doc
    // that states a range states that ceiling.
    const shipped = readdirSync("migrations")
      .map((f) => Number(f.slice(0, 3)))
      .filter((n) => Number.isInteger(n));
    expect(Math.max(...shipped)).toBe(55);
    expect(read("ARCHITECTURE.md")).not.toMatch(/000[`–-]041/);
    // The agentic flags are part of current reality everywhere
    // flags are inventoried with their activated/staged state. AGENT_AUTOMATION
    // is separate from AGENT_TOOLS (automation core + durable
    // outbox, migration 045, no wiring/worker/route).
    for (const f of ["README.md", "ARCHITECTURE.md", "SECURITY.md", "DEPLOYMENT.md", "docs/production-readiness.md"]) {
      expect(read(f), f).toContain("AGENT_TOOLS");
      expect(read(f), f).toContain("AGENT_AUTOMATION");
    }
    for (const f of ["README.md", "ARCHITECTURE.md", "DEPLOYMENT.md", "docs/production-readiness.md"]) {
      expect(read(f), f).toContain("PHOTO_OBJECT_STORAGE");
      expect(read(f), f).toContain("AI_ORG_QUERY_PHRASING");
    }
    // Insider prose purge extends to current docs: the legacy
    // per-event link is a "management link" in prose (identifiers
    // like manageDeputy / x-host-secret stay verbatim). Dated
    // history (CHANGELOG entries, REVIEW-*, dated audits) keeps
    // its own wording.
    for (const f of ["README.md", "ARCHITECTURE.md", "SECURITY.md", "DEPLOYMENT.md",
      "docs/account-data-erasure.md", "docs/activation-runbook.md",
      "docs/flag-on-readiness.md", "docs/team-workspaces-design.md"])
      expect(read(f), f).not.toMatch(/secret[- ]link/i);
  });
});
