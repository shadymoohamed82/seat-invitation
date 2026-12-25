/**
 * Visible gaps (disjoint from landing/home/agent surfaces):
 * check12-b root-doc failures fixed at the source, and the app
 * version + system map / "I want to…" journeys are reachable
 * from the trust footer (/help, /privacy) instead of living only
 * in internal docs and the operator metrics snapshot.
 */
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_VERSION } from "@/lib/version";

const read = (p: string) => readFileSync(p, "utf8");

describe("visible gaps: root docs tell the current truth", () => {
  it("no deputy prose or save-into-account insider claim phrases in root *.md", () => {
    for (const f of readdirSync(".").filter((x) => x.endsWith(".md"))) {
      const s = read(f).replaceAll("created-host-link-scroll", "").replaceAll("manageDeputy", "");
      expect(s, f).not.toMatch(/\bdeput(y|ies)\b/i);
      expect(s, f).not.toMatch(/until claim|unclaimed|claim path/i);
    }
  });

  it("ARCHITECTURE/SECURITY state migrations 000-053 and default-ON core flags", () => {
    for (const f of ["ARCHITECTURE.md", "SECURITY.md"]) {
      expect(read(f), f).toContain("000`–`053");
      expect(read(f), f).not.toContain("000`–`047");
      expect(read(f), f).not.toMatch(/all flags OFF|team still flag-OFF/);
    }
    const arch = read("ARCHITECTURE.md");
    expect(arch).toContain("047 scale indexes, 048 event design revisions, 049 automation inbox");
    expect(arch).toContain("050 webhook delivery, 051 reminder default triggers");
    expect(arch).toContain("048 = event design revisions");
    expect(arch).toContain("deterministic core default-ON");
    expect(read("SECURITY.md")).toContain("until saved into an account");
  });
});

describe("visible gaps: version + map/journeys on the trust footer", () => {
  const chrome = read("src/components/trust/TrustChrome.tsx");
  const help = read("src/app/help/page.tsx");

  it("footer shows the single-source app version, never a copied literal", () => {
    expect(chrome).toContain('import { APP_VERSION } from "@/lib/version"');
    expect(chrome).toContain("data-app-version={APP_VERSION}");
    expect(chrome).not.toContain(APP_VERSION);
  });

  it("footer links the system map and the journeys anchors", () => {
    // Transform6: public links carry the language prefix end-to-end
    // (CI #454 — the unprefixed pin went stale); never regress to a
    // bare /help href that would flip language one click in.
    expect(chrome).toContain('localizedHref("/help#system-map", lang)');
    expect(chrome).toContain('localizedHref("/help#journeys", lang)');
    expect(chrome).not.toContain('href="/help#');
    expect(read("src/components/trust/PlatformMap.tsx")).toContain('id="system-map"');
    expect(help).toContain('id="journeys"');
  });

  it("journeys replace the checklist: bilingual, real destinations (S10)", () => {
    const journeys = read("src/lib/help-journeys.ts");
    for (const href of ["/studio", "/home#events"])
      expect(journeys).toContain(`href: "${href}"`);
    expect(journeys).toContain("I want to make my invitation");
    expect(journeys).toContain("عايز أعمل دعوتي");
    expect(help).not.toContain("getting-started-checklist");
    // Footer copy is bilingual too; version word never mixes languages.
    expect(chrome).toContain("System map");
    expect(chrome).toContain("خريطة المنصة");
  });

  it("help and privacy pass lang (and privacy its currentPath) to the shell", () => {
    expect(help).toContain('currentPath="/help" lang={lang}');
    expect(read("src/app/privacy/page.tsx")).toContain('currentPath="/privacy" lang={lang}');
  });
});
