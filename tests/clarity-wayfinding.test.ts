import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("clarity wayfinding frame", () => {
  it("host header carries the nav spine: brand, labelled destinations, active state, breadcrumb", () => {
    const h = read("src/components/HostHeader.tsx");
    expect(h).toContain("NavSpine");
    const spine = read("src/components/NavSpine.tsx");
    for (const s of ["wayfinding-bar", "wayfinding-brand", "aria-current", "FrameNavItem"]) {
      expect(spine).toContain(s);
    }
    // Shape S1: templates is a starting design inside Create,
    // never a top-level destination again.
    expect(spine).not.toContain("templatesTitle");
  });
  it("trust uses the public header (stranger, not signed-in spine), duplicate uses the frame, templates has no duplicate nav", () => {
    const trust = read("src/components/trust/TrustChrome.tsx");
    expect(trust).not.toContain("<HostHeader");
    // Identity33: trust mounts the ONE PublicHeader; the header
    // itself carries the marker, both localized exits, theme
    // (one placement) and language.
    expect(trust).toContain("<PublicHeader dict={dict} lang={lang} />");
    const header = read("src/components/design/PublicHeader.tsx");
    expect(header).toContain("data-public-header");
    expect(header).toContain('href={localizedHref("/", lang)}');
    expect(header).toContain('href={localizedHref("/home", lang)}');
    expect(header).toContain("<ThemeToggle />");
    expect(header).toContain("<LanguageToggle />");
    expect(read("src/components/DuplicateForm.tsx")).toContain("<HostHeader");
    expect(read("src/app/templates/page.tsx")).not.toContain("<OrganizerNav");
  });
  it("back arrows flip in RTL and toggles are 44px", () => {
    // Transform2: GuestManager's duplicate back link (and its arrow)
    // is deleted — the HostHeader parent crumb is the one back path.
    // The remaining masthead back arrow still flips in RTL.
    const gm = read("src/components/GuestManager.tsx");
    expect(gm).not.toContain("rtl:-scale-x-100");
    expect(gm).not.toContain("backToDashboard");
    // Design32 Lane C: the occasion back is the shared named
    // BackLink («‹ My events»); its chevron flips in RTL there.
    expect(read("src/components/dashboard/DashboardHeader.tsx")).toContain("BackLink");
    expect(read("src/components/shared/back-link.tsx")).toContain("rtl:-scale-x-100");
    // Detail30: ThemeToggle extracted to a leaf (pricing bundle);
    // the 44px toggle lives there, ui.tsx only re-exports it.
    expect(read("src/components/shared/ThemeToggle.tsx")).toContain("h-11 w-11");
    expect(read("src/components/ui.tsx")).toContain(
      'export { ThemeToggle } from "./shared/ThemeToggle"',
    );
    expect(read("src/components/LanguageProvider.tsx")).toContain("min-h-11");
  });
});
