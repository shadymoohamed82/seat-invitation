import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Finishing lane 2/6 (2026-12-25): public/organizer/account/admin
 * whole-journey defects found walking 390px EN/AR + code.
 * Delete/merge first; pricing amounts/lock, save-as-template and
 * the teddy/pill untouched by construction (not read here).
 */
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

describe("finish2 landing", () => {
  const page = read("src/app/page.tsx");
  it("celebrating door label and destination agree (gallery, not studio)", () => {
    expect(page).toContain('localizedHref("/templates", lang)} data-entrance="invitations"');
  });
  it("organizing card has one step; halls lives in the footer worlds", () => {
    expect(page).not.toContain("venueLine");
    expect(count(page, 'data-entrance="organizing"')).toBe(1); // Detail30 entrance card
  });
  it("arrows flip in RTL and the paper carries one arch line", () => {
    // Product41: three persona doors, each arrow flips in RTL.
    expect(count(page, "rtl:-scale-x-100")).toBe(3);
    expect(read("src/components/design/TwoFaceArtefact.tsx")).toContain(
      "door-arrow h-5 w-5 shrink-0 rtl:-scale-x-100",
    );
  });
});

describe("finish2 pricing + trust public headers", () => {
  it("pricing: public header, exactly one gold, no repeated founding line", () => {
    const page = read("src/app/pricing/page.tsx");
    expect(page).toContain("<PublicHeader"); // Detail30 one public header
    expect(count(page, "btn-primary")).toBe(1);
    expect(page).not.toContain("{copy.founding}");
    expect(page).not.toContain('className="rise');
  });
  it("help/privacy shell: no signed-in spine for strangers, 44px footer, no self links", () => {
    const chrome = read("src/components/trust/TrustChrome.tsx");
    expect(chrome).not.toContain("HostHeader");
    // Identity33: the one PublicHeader, theme in the header.
    expect(chrome).toContain("<PublicHeader dict={dict} lang={lang} />");
    const header = read("src/components/design/PublicHeader.tsx");
    expect(header).toContain("data-public-header");
    expect(header).toContain("<ThemeToggle />");
    expect(chrome).not.toContain("<ThemeToggle");
    expect(chrome).toContain('currentPath !== "/help"');
    expect(chrome).not.toContain('className="quiet-link font-semibold"');
  });
  it("solutions: one step system, 44px breadcrumb/footer links", () => {
    const view = read("src/app/solutions/SolutionView.tsx");
    expect(view).not.toContain("aria-label={copy.stepsTitle}");
    expect(view).not.toContain('className="quiet-link font-semibold"');
  });
});

describe("finish2 organizer home", () => {
  it("operator link speaks the page language; preview summary is 44px", () => {
    const page = read("src/app/home/page.tsx");
    expect(page).toContain("{dict.operatorTitle}</Link>");
    expect(page).not.toContain(">Operator</Link>");
    expect(page).not.toContain('className="rise');
  });
  it("all-clear is said once (Needs-you), not in the hero too", () => {
    expect(read("src/app/home/TodayHero.tsx")).not.toContain("copy.allClear");
    expect(read("src/app/home/HomeNeedsYou.tsx")).toContain("dict.needsNone");
  });
  it("team off = absent; empty asset rows do not repeat their fact", () => {
    const business = read("src/app/home/HomeBusiness.tsx");
    expect(business).toContain("{teamEnabled && (");
    expect(business).not.toContain("homeTeamOff");
    expect(count(business, "homeCalendarEmpty")).toBe(1);
    expect(count(business, "homeClientsEmpty")).toBe(1);
    expect(count(business, "homeRepeatEmpty")).toBe(1);
  });
});

describe("finish2 admin + dashboard targets", () => {
  it("operator counters fold behind one row; needs-you stays first", () => {
    const page = read("src/app/operator/page.tsx");
    expect(page.indexOf("operatorAttentionTitle")).toBeLessThan(page.indexOf("<details"));
    expect(page).not.toContain('className="rise');
    for (const f of ["src/app/operator/OperatorClient.tsx", "src/app/operator/OperatorRecovery.tsx"]) {
      expect(read(f)).toContain('const plainBtn = "btn-secondary ');
    }
  });
  it("small raw actions carry a 44px target", () => {
    expect(read("src/components/dashboard/RoomSettings.tsx")).toContain(
      '<summary className="flex min-h-11 cursor-pointer items-center">',
    );
    expect(read("src/app/home/ClientLabelEditor.tsx")).toContain(
      "inline-flex min-h-11 items-center text-xs font-bold underline",
    );
    expect(read("src/components/Dashboard.tsx")).not.toContain("chrome-bg rise");
  });
});
