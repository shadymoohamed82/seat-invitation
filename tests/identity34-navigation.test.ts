/**
 * Identity34 Lane B — navigation, transitions, content grammar.
 * Pins the researched grammar so it cannot silently regress:
 * named landmarks, keyboard-complete menus, 44px crumbs that
 * shorten on phones, reachable mobile public nav, safe-area
 * bottom bar, one motion scale for chrome entrances, opacity-
 * only route transition with focus management (guest/door keep
 * their own entrances), empty vs no-results, PageIntro grammar.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SPINE_COPY } from "@/components/nav-spine-model";

const read = (f: string) => readFileSync(f, "utf8");
const globals = read("src/app/globals.css");
const tokens = read("src/app/tokens.css");

describe("landmarks name their job", () => {
  it("spine main/breadcrumb labels exist EN+AR, purity kept", () => {
    expect(SPINE_COPY.en.primaryNav).toBe("Main");
    expect(SPINE_COPY.en.breadcrumbNav).toBe("Breadcrumb");
    expect(SPINE_COPY.ar.primaryNav).toMatch(/^[؀-ۿ ]+$/);
    expect(SPINE_COPY.ar.breadcrumbNav).toMatch(/^[؀-ۿ ]+$/);
  });
  it("no nav landmark is named after a destination or 'More'", () => {
    const spine = read("src/components/NavSpine.tsx");
    expect(spine).toContain("aria-label={copy.primaryNav}");
    expect(spine).toContain("aria-label={copy.breadcrumbNav}");
    expect(spine).not.toContain("aria-label={copy.today}");
    expect(read("src/components/design/PublicHeader.tsx")).not.toContain("dict.menuMore");
    expect(read("src/components/design/PublicFooter.tsx")).not.toContain("dict.menuMore");
    expect(read("src/components/trust/TrustChrome.tsx")).not.toContain("dict.menuMore");
  });
});

describe("menus are keyboard-complete", () => {
  const spine = read("src/components/NavSpine.tsx");
  it("arrows/Home/End/Escape/Tab + focus return + aria-controls/current", () => {
    for (const key of ["ArrowDown", "ArrowUp", "Home", "End", "Escape", "Tab"])
      expect(spine).toContain(`"${key}"`);
    expect(spine).toContain("closeAndRefocus");
    expect(spine).toContain("ariaControls={menuId}");
    expect(spine).toContain('aria-current={item.href === currentHref ? "page" : undefined}');
  });
  it("dashboard More closes on Escape/outside and returns focus", () => {
    const h = read("src/components/dashboard/DashboardHeader.tsx");
    expect(h).toContain('e.key === "Escape"');
    expect(h).toContain('querySelector("summary")?.focus()');
    expect(h).toContain("pointerdown");
  });
  it("studio steps wire expanded/controls/current/region", () => {
    const s = read("src/components/studio/StudioStep.tsx");
    expect(s).toContain("aria-controls={`${anchor}-panel`}");
    expect(s).toContain('aria-current={open ? "step" : undefined}');
    expect(s).toContain('aria-label={title}'); // Product41: section is the landmark, no nested region
    expect(s).not.toContain('role="region"');
  });
});

describe("wayfinding geometry", () => {
  it("crumbs are 44px and shorten to the parent on phones", () => {
    expect(globals).toContain(".wayfinding-crumbs a {");
    expect(globals).toMatch(/\.wayfinding-crumbs a \{[^}]*min-height: 44px/);
    expect(globals).toContain('.wayfinding-crumbs[data-has-parent="true"] .wayfinding-crumb-root');
  });
  it("public worlds nav is reachable on phones, current marked", () => {
    expect(globals).not.toContain(".scene-nav { display: none; }");
    expect(globals).toContain(".scene-nav a.is-current");
    expect(read("src/components/design/PublicHeader.tsx")).toContain("aria-current={item.href === currentPath");
  });
  it("dashboard bottom bar respects the safe area", () => {
    expect(read("src/components/host-menu/HostMenu.tsx"))
      .toContain("pb-[env(safe-area-inset-bottom)]");
  });
  it("footer current page is marked, never a silent self-link", () => {
    const f = read("src/components/design/PublicFooter.tsx");
    expect(f).toContain("currentPath");
    expect((f.match(/aria-current=/g) ?? []).length).toBeGreaterThanOrEqual(5);
  });
});

describe("one motion scale for chrome", () => {
  it("entrances use tokens at/below the 280ms enter budget", () => {
    expect(globals).toContain("animation: rise var(--motion-enter) var(--ease-enter) both;");
    expect(globals).toContain(".core-enter { animation: core-rise var(--motion-enter)");
    expect(globals).not.toContain("core-hero-settle 900ms");
    expect(globals).not.toContain("core-rise 560ms");
    const enter = Number(tokens.match(/--motion-enter: (\d+)ms/)?.[1]);
    expect(enter).toBeLessThanOrEqual(280);
  });
  it("route transition is opacity-only, reduced-motion still", () => {
    expect(globals).toContain(".route-enter { animation: route-enter var(--motion-enter)");
    expect(globals).toMatch(/@keyframes route-enter \{ from \{ opacity: 0; \}/);
    expect(globals).toContain("@media (prefers-reduced-motion: reduce) { .route-enter { animation: none; } }");
  });
  it("template moves focus only for plain internal-link navigation", () => {
    const t = read("src/app/template.tsx");
    expect(t).toContain("armedByLink");
    expect(t).toContain('getElementById("main-content")?.focus');
    expect(t).toContain("window.location.hash");
    // Guest/door keep their own entrances — never dimmed by chrome.
    expect(t).toContain('pathname.startsWith("/invite")');
    expect(t).toContain('pathname.startsWith("/door")');
  });
});

describe("content grammar primitives", () => {
  it("empty and no-results are different states with different remedies", () => {
    const s = read("src/components/shared/state-notice.tsx");
    expect(s).toContain('"no-results"');
    expect(s).toContain("how to widen");
  });
  it("PageIntro is eyebrow→title→why→one verb, adopted by HostHeader", () => {
    const intro = read("src/components/shared/page-intro.tsx");
    expect(intro).toContain("ONE vivid verb");
    const host = read("src/components/HostHeader.tsx");
    expect(host).toContain("<PageIntro eyebrow={eyebrow} title={title} why={subline} />");
    expect(host).toContain('<PageIntro size="slim"');
  });
});

describe("Identity34 union axe fix", () => {
  it("brand link keeps its name when the wordmark hides on phones (axe link-name)", () => {
    expect(read("src/components/NavSpine.tsx")).toContain(
      'className="wayfinding-brand" aria-label={dict.brand}',
    );
  });
});

describe("Identity34 union wiring", () => {
  it("footer callers pass currentPath so the mark is real, not dead code", () => {
    expect(read("src/app/solutions/SolutionView.tsx")).toContain('currentPath="/solutions"');
    expect(read("src/app/templates/page.tsx")).toContain('currentPath="/templates"');
    // Design40 sample: slim bar back to its own door, no footer.
    expect(read("src/app/templates/sample/[key]/page.tsx")).not.toContain("<PublicFooter");
  });
});
