/** Detail30 Lane D — motion grammar + states + docs truth.
 * Fail-first: identity.css carried hardcoded ms durations that
 * bypass the reduced-motion token collapse; legacy --ds-dur*
 * never collapsed; STATUS/beta/README/ARCH still pinned the
 * 2026-12-28 head as current with local/unpushed wording after
 * that work landed live. Current status must point at the
 * board + final-head CI + /api/health, never a copied head. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");

describe("motion grammar (Detail30-D)", () => {
  it("identity layer carries no hardcoded ms in transition/animation", () => {
    const css = read("src/app/identity.css");
    const bad = css.split("\n").filter((l) =>
      /(transition|animation):[^;]*\b\d+ms\b/.test(l));
    expect(bad).toEqual([]);
  });
  it("reduced motion collapses legacy ds durations too", () => {
    const t = read("src/app/tokens.css");
    const reduce = t.slice(t.indexOf("prefers-reduced-motion: reduce"));
    for (const v of ["--motion-micro", "--motion-enter", "--motion-staged",
      "--ds-dur:", "--ds-dur-fast", "--ds-dur-med"])
      expect(reduce, v).toContain(v);
  });
  it("one state-notice grammar: variants, roles, final-state default", () => {
    const c = read("src/components/shared/state-notice.tsx");
    for (const v of ["empty", "error", "success", "info"]) expect(c).toContain(`"${v}"`);
    expect(c).toContain('role={variant === "error" ? "alert" : "status"}');
    expect(c).toContain("motion-success-check");
    const css = read("src/app/identity.css");
    expect(css).toContain(".state-notice");
    // entrance only under no-preference; final state is default
    const enter = css.slice(css.indexOf(".state-notice"));
    expect(enter).toContain("prefers-reduced-motion: no-preference");
    expect(enter).toContain("var(--motion-enter)");
    expect(enter).toContain("var(--ease-enter)");
  });
});

describe("docs truth: no stale pinned head (Detail30-D)", () => {
  const docs = ["docs/STATUS.md", "docs/beta-readiness.md", "README.md", "ARCHITECTURE.md"];
  it("no local/unpushed current-state wording in status docs", () => {
    for (const f of docs) {
      const s = read(f);
      expect(s, f).not.toMatch(/local\/unpushed|local until its union push|local until union push/);
    }
  });
  it("status docs point at board + CI + health for current head", () => {
    for (const f of ["docs/STATUS.md", "docs/beta-readiness.md"]) {
      const s = read(f);
      expect(s, f).toContain("/api/health");
      expect(s, f).toMatch(/project board|project-board/);
      expect(s, f).toMatch(/final-head CI/);
    }
  });
  it("workflow note exists and is concise", () => {
    const w = read("docs/workflow.md");
    for (const k of ["spec", "research", "fail-first", "error", "board"])
      expect(w.toLowerCase()).toContain(k);
    expect(w.split("\n").length).toBeLessThan(175);
    for (const k of ["CLS","popup","autoplay","scroll","dark patterns","forced signup","dead ends","ghost copy","44px","4.5:1","form loss","recovery"])
      expect(w.toLowerCase(), k).toContain(k.toLowerCase());
  });
});

describe("Lane E primitives (Detail30-D)", () => {
  it("field-error + disabled-reason + skeleton variants exist", () => {
    const f = read("src/components/shared/field-error.tsx");
    for (const k of ["aria-invalid","aria-describedby","ErrorSummary","DisabledReason"])
      expect(f).toContain(k);
    const r = read("src/components/shared/RouteSkeleton.tsx");
    for (const v of ['"studio"','"pricing"','"events"','"invite"','"door"'])
      expect(r).toContain(v);
    const css = read("src/app/identity.css");
    expect(css).toContain(".field-error");
    expect(css).toContain(".meta-text");
    expect(read("docs/workflow.md")).toContain("Lane E audit adopted");
  });
});
