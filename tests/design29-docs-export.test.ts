import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("design29 docs truth + export completeness naming", () => {
  it("current-state docs carry no transient local/unpushed status", () => {
    for (const p of ["README.md", "CHANGELOG.md", "docs/STATUS.md", "docs/production-readiness.md", "docs/beta-readiness.md"]) {
      expect(read(p), p).not.toMatch(/local until|local\/unpushed/);
    }
    expect(read("docs/STATUS.md")).toContain("/api/health");
    expect(read("docs/STATUS.md")).toMatch(/project board|project-board/);
  });

  it("export names automation/webhook/agent/support as excluded, never silent", () => {
    const src = read("src/features/account-data/export.ts");
    expect(src).toContain("Automation rules/runs, webhook endpoints/deliveries, agent tasks/approvals and support-access records");
  });
});
