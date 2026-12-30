import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(f, "utf8");

/**
 * CI260 + clarity continuation: section-label eyebrows were
 * `eyebrow opacity-70` (11px faded ink) in DuplicateForm and the
 * new-event steps while every page eyebrow used the verified
 * eyebrow-gold token pair. One treatment everywhere; DuplicateForm
 * surfaces/borders tokenised so dark mode reads correctly.
 * Templates doors and /docs were wayfinding dead ends.
 */
describe("clarity2 eyebrow + wayfinding", () => {
  it("no faded eyebrow labels remain in host forms", () => {
    for (const f of [
      "src/components/DuplicateForm.tsx",
      "src/components/new-event/EventDetails.tsx",
      "src/components/new-event/StepDescribe.tsx",
    ]) {
      const src = read(f);
      expect(src, f).not.toContain('className="eyebrow opacity-70"');
      expect(src, f).toContain('className="eyebrow eyebrow-gold"');
    }
  });

  it("DuplicateForm uses token surfaces, no raw gold hex or bg-white", () => {
    const src = read("src/components/DuplicateForm.tsx");
    expect(src).not.toContain("#C9A227");
    expect(src).not.toContain("bg-white");
    expect(src).toContain("chrome-card");
    expect(src).toContain("chrome-input");
  });

  it("templates doors carry a public header above the masthead (cohesion22: signed-in spine read as app bottom-nav)", () => {
    expect(read("src/app/templates/page.tsx")).toContain("<PublicHeader"); // Detail30 one public header
    expect(read("src/app/templates/page.tsx")).not.toContain("wayfinding");
    const header = read("src/components/HostHeader.tsx");
    expect(header).toContain("wayfinding = false");
    expect(header).toContain("<NavSpine variant={spineVariant} title={title} parent={parent} />");
  });

  it("/docs has a labelled exit home in the reader's language", () => {
    const src = read("src/app/docs/page.tsx");
    expect(src).toContain('localizedHref("/home", lang)');
    expect(src).toContain("dict.navOrganizerHome");
    expect(src).toContain("hideTestRequestButton: true");
  });
});
