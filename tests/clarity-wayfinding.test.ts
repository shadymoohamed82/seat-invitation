import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
describe("clarity wayfinding frame", () => {
  it("host header carries brand, labelled icon destinations, active state, breadcrumb", () => {
    const h = read("src/components/HostHeader.tsx");
    for (const s of ["wayfinding-bar","aria-current","breadcrumb","dict.navOrganizerHome","dict.templatesTitle","dict.newEvent","dict.trustFooterHelp"]) expect(h).toContain(s);
  });
  it("trust and duplicate pages use the frame, templates has no duplicate nav", () => {
    expect(read("src/components/trust/TrustChrome.tsx")).toContain("<HostHeader");
    expect(read("src/components/DuplicateForm.tsx")).toContain("<HostHeader");
    expect(read("src/app/templates/page.tsx")).not.toContain("<OrganizerNav");
  });
  it("back arrows flip in RTL and toggles are 44px", () => {
    expect(read("src/components/GuestManager.tsx")).toContain("rtl:-scale-x-100");
    expect(read("src/components/ui.tsx")).toContain("h-11 w-11");
    expect(read("src/components/LanguageProvider.tsx")).toContain("min-h-11");
  });
});
