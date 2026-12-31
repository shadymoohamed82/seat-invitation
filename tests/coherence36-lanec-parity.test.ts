/**
 * Coherence36 Lane C — one invitation, every form.
 * Checks defined from the screenshot audit: wedding chapters
 * complete (gifts/details in the section system, hidden/order
 * respected, location-note ordered), sample steps are the real
 * guest grammar (no fake QR, no world-cta depiction), general
 * states share the private state frame, private/general share
 * one masthead, door facts in sans chrome.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ceremonySections } from "@/components/invite/ceremony-logic";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf-8");

describe("wedding chapters complete", () => {
  const facts = {
    photoCount: 2, programmeCount: 2, hasVenue: false,
    hasLocationNote: true, hasDetails: true, hasGifts: true,
    hasStory: true, countdownLive: true,
  };
  it("details, gifts and location-note are sections, closing last by order", () => {
    const sections = ceremonySections(facts);
    expect(sections).toContain("details");
    expect(sections).toContain("gifts");
    expect(sections).toContain("location");
    expect(sections.indexOf("location")).toBeLessThan(sections.indexOf("details"));
  });
  it("hidden details/gifts/location leave no ghost; showMap hides location-note", () => {
    const sections = ceremonySections(facts, {
      hiddenSections: ["details", "gifts"],
      showMap: false,
    });
    expect(sections).not.toContain("details");
    expect(sections).not.toContain("gifts");
    expect(sections).not.toContain("location");
  });
  it("editor order moves details/gifts", () => {
    const sections = ceremonySections(facts, {
      sectionOrder: ["gifts", "details", "programme"],
    });
    expect(sections.indexOf("gifts")).toBeLessThan(sections.indexOf("details"));
    expect(sections.indexOf("details")).toBeLessThan(sections.indexOf("programme"));
  });
  it("ceremony renders gifts and shared chapter titles", () => {
    const src = read("src/components/invite/WeddingCeremony.tsx");
    expect(src).toContain("CeremonyGifts");
    expect(src).toContain("dict.worldProgrammeTitle");
    expect(src).toContain("dict.worldLocationTitle");
    expect(src).not.toContain("dict.choiceProgram");
  });
});

describe("sample = published grammar", () => {
  const src = read("src/components/templates/SamplePreview.tsx");
  it("no fake QR grid, no world-cta depiction", () => {
    expect(src).not.toContain("grid-cols-4");
    expect(src).not.toContain("world-cta");
  });
  it("confirmation/entry steps are the real ticket", () => {
    expect(src).toContain("SampleTicket");
    const ticket = read("src/components/invite/SampleTicket.tsx");
    expect(ticket).toContain("EntryCard");
    expect(ticket).toContain("dict.samplePreviewBadge");
  });
  it("no motif/note wrapper inside the ceremony art", () => {
    const wedding = src.slice(src.indexOf("weddingInvitation"), src.indexOf("occasionInvitation"));
    expect(wedding).not.toContain("WorldMotif");
    expect(wedding).not.toContain("noteKey");
  });
});

describe("one state frame, one masthead", () => {
  it("general form consumes the shared state screens", () => {
    const src = read("src/components/GeneralLinkForm.tsx");
    for (const name of [
      "DeletedInviteScreen", "ClosedInviteScreen", "GeneralClosedScreen",
      "GeneralDeclinedScreen", "InviteLoadingSkeleton",
    ]) expect(src).toContain(name);
    expect(src).not.toContain("font-script mt-6 break-words text-6xl");
  });
  it("private invite renders the shared masthead, no plain duplicate", () => {
    const src = read("src/components/invite/InviteScreen.tsx");
    expect(src).toContain("<InvitationMasthead");
    expect(src).not.toContain('className="font-script mt-6 break-words text-6xl');
  });
  it("sealed general link shows language only, like private", () => {
    const src = read("src/components/GeneralLinkForm.tsx");
    expect(src).toContain("{!openingClosed && <ThemeToggle />}");
  });
});

describe("door one-job chrome", () => {
  it("door facts are sans, cards are chrome-card", () => {
    for (const f of [
      "src/components/door/door-shell.tsx",
      "src/components/door/door-scan-sections.tsx",
      "src/components/door/door-guest-sections.tsx",
      "src/components/door/DoorRush.tsx",
    ]) {
      const src = read(f);
      expect(src, f).not.toContain("font-serif");
      expect(src, f).not.toContain("color-mix(in_srgb,var(--chrome-surface)_60%");
    }
  });
});
