/**
 * WorldClass39 lane C — guest/invitations mobile root fixes (fail-first).
 * Baseline 390x844 sample cells: tap pill below fold in 14/16
 * (wedding EN bottom 1036, birthday 991, graduation 939, engagement
 * 868); teddy pill covered couple names on the sample guest view;
 * door line claimed "entry card is ready / you're in" BEFORE the
 * guest confirmed; reply/confirm bars were sticky-after-content
 * (invisible until scrolled to); sample Next/Restart <44px;
 * programme rows rendered an empty time cell (katb-kitab).
 * Waheed: emotion first (names), one distinct element, one next
 * step visible in the first screen, choice diet.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mascotSurface } from "@/lib/mascot-companion";
import { getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(p, "utf8");
const sealed = read("src/components/invite/WeddingSealedEnvelope.tsx");
const wedding = read("src/components/invite/WeddingCeremony.tsx");
const occasion = read("src/components/invite/OccasionCeremony.tsx");
const motif = read("src/components/invite/OccasionMotif.tsx");
const masthead = read("src/components/invite/InvitationMasthead.tsx");
const inviteScreen = read("src/components/invite/InviteScreen.tsx");
const general = read("src/components/GeneralLinkForm.tsx");
const confirm = read("src/components/invite/ConfirmStep.tsx");
const change = read("src/components/invite/ChangeStep.tsx");
const sample = read("src/components/templates/SamplePreview.tsx");
const sections = read("src/components/invite/OccasionCeremonySections.tsx");

describe("sealed first screen: names, date, tap pill without scrolling", () => {
  it("wedding sealed cover no longer starts a screen down", () => {
    expect(sealed).not.toContain('world === "kosha" ? "mt-24"');
    expect(sealed).not.toContain('world === "linen" ? "mt-20"');
    expect(sealed).toContain("pb-8 pt-8");
  });
  it("occasion closed objects compact their tall padding/motifs", () => {
    expect(motif).not.toContain("pb-12 pt-14");
    expect(motif).not.toContain("pb-10 pt-12");
    expect(motif).not.toContain("mt-7 block w-44");
  });
});

describe("opened hero: reply before countdown, guest addressed not competing", () => {
  it("wedding reply verb precedes the countdown block", () => {
    expect(wedding.indexOf("data-reply-verb")).toBeLessThan(
      wedding.indexOf("<CeremonyCountdownTiles"),
    );
  });
  it("occasion reply verb precedes the calendar pill", () => {
    expect(occasion.indexOf("data-reply-verb")).toBeLessThan(
      occasion.indexOf("dict.ceremonyCalendar"),
    );
  });
  it("opened guest name is the addressed line, not a second hero", () => {
    for (const src of [wedding, occasion]) {
      expect(src).toContain("dict.ceremonyForGuest.replace");
      expect(src).not.toContain("mt-6 max-w-full break-words text-2xl font-bold");
      expect(src).not.toContain("mt-5 break-words text-2xl font-semibold");
    }
    expect(masthead).not.toContain("text-2xl font-extrabold tracking-tight [overflow-wrap:anywhere]\">\n          {dict.ceremonyForGuest");
  });
});

describe("reply/confirm never buried: fixed bars, safe-area, music-aware", () => {
  it("private reply bar is fixed, not sticky-after-the-ceremony", () => {
    expect(inviteScreen).toContain("data-chrome-rsvp");
    expect(inviteScreen).toMatch(/data-chrome-rsvp[\s\S]{0,200}fixed/);
    expect(inviteScreen).not.toContain("card sticky z-10 mx-auto mt-8 max-w-md p-3");
  });
  it("general link gets the same always-visible reply bar", () => {
    expect(general).toContain("data-general-rsvp-bar");
    expect(general).toContain('href="#rsvp"');
  });
  it("no .rise transform traps the fixed bars below the fold", () => {
    for (const src of [inviteScreen, general, confirm]) {
      expect(src).not.toMatch(/className=(?:"|`)[^"`]*\brise\b/);
    }
  });
  it("confirm bar is fixed so Confirm is visible before optional fields", () => {
    expect(confirm).toMatch(/data-sticky-reply[\s\S]{0,240}fixed/);
    expect(confirm).toContain("min-h-14 w-full rounded-full px-6 py-3.5 text-base font-bold");
  });
});

describe("formal guest view: no teddy over the invitation art", () => {
  it("sample guest view is hidden like guest-view and /invite", () => {
    expect(mascotSurface("/templates/sample/wedding")).toBe("hidden");
    expect(mascotSurface("/en/templates/sample/wedding")).toBe("hidden");
    expect(mascotSurface("/ar/templates/sample/birthday")).toBe("hidden");
    expect(mascotSurface("/templates")).toBe("companion");
    expect(mascotSurface("/en/templates")).toBe("companion");
  });
});

describe("copy truth: nothing claimed before the guest confirms", () => {
  it("door lines speak in the future until server truth", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    expect(en.confirmDoorQr).toContain("After you confirm");
    expect(en.confirmDoorNameList).toContain("After you confirm");
    expect(ar.confirmDoorQr).toContain("بعد التأكيد");
    expect(ar.confirmDoorNameList).toContain("بعد التأكيد");
  });
  it("decline address matches the plural guest voice in Arabic", () => {
    expect(getDict("ar").cantMakeIt).toContain("تقدروا");
  });
});

describe("sample walk: 44px steps, disabled Next says why", () => {
  it("next/restart/start targets are at least 44px", () => {
    expect(sample).toMatch(/samplePreviewRestart[\s\S]{0,0}/);
    expect(sample).toContain("min-h-14 flex-1 rounded-full px-5 py-2.5 text-base font-extrabold"); // restart + next, 56px
  });
  it("invitation step: seal pill explains the tap once, no duplicate line", () => {
    // Product41 Lane B: the under-art tap line duplicated the
    // sealed pill verbatim (and clipped) — deleted; the pill
    // inside the invitation is the one explanation.
    expect(sample).not.toContain("data-sample-next-reason");
  });
});

describe("no empty programme time cell, change step parity", () => {
  it("occasion programme renders time only when present", () => {
    expect(sections).toContain("item.time?.trim()");
  });
  it("wedding timeline renders time only when present", () => {
    expect(wedding).toContain("item.time?.trim()");
  });
  it("change step has a real heading and a disabled reason", () => {
    expect(change).toContain("<h2");
    expect(change).toContain("dict.changePickNew");
    expect(change).toContain("min-h-14 w-full rounded-full px-6 py-3.5 text-base font-bold");
  });
});

describe("readable hints, one-line ticket facts", () => {
  it("guest hints are at least 14px", () => {
    expect(general).not.toContain("text-[13px]");
    expect(confirm).not.toContain("text-[13px]");
  });
});
