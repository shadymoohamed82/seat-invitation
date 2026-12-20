/**
 * Studio live-preview slice — checks defined before code
 * (2026-12-17, Global Vision S2). The Studio is the named place
 * where an invitation is made: occasion (launch-4 only) → design
 * → edit names/date/place/text/photo/sections with the guest
 * preview updating on every edit → RSVP choices → account
 * save/publish → manual share. Explore before signup is a LOCAL
 * draft only: no anonymous server row, no claim token, no
 * secret-link authority — after signup the same creation path
 * (buildCreateBody → POST /api/events) claims it.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  STUDIO_OCCASIONS,
  claimPlan,
  defaultStudioDraft,
  parseStudioDraft,
  serializeStudioDraft,
  sharePlan,
  studioCreateBody,
  studioFilm,
  studioPreviewEvent,
} from "@/lib/shared/studio-draft";
import { getDict } from "@/lib/i18n";
import { guestSections, occasionEditorSections } from "@/lib/shared/invitation-editor";

const dict = getDict("en");
const NOW = Date.parse("2026-12-17T12:00:00Z");

describe("studio occasions — launch-4 only, persona-true defaults", () => {
  it("offers exactly wedding, engagement, birthday, graduation", () => {
    expect(STUDIO_OCCASIONS.map((o) => o.id)).toEqual([
      "wedding",
      "engagement",
      "birthday",
      "graduation",
    ]);
  });

  it("defaults confirmation-only: one link, instant reply, name-list door", () => {
    for (const o of STUDIO_OCCASIONS) {
      const d = defaultStudioDraft(o.id, NOW);
      expect(d.linkMode).toBe("general");
      expect(d.pickMode).toBe("instant");
      expect(d.occasion).toBe(o.id);
    }
  });
});

describe("live preview updates on edit", () => {
  // S-B one editor: the preview is the real guest renderer fed
  // by studioPreviewEvent + studioFilm; sections follow the
  // same guestSections law the ceremony renders.
  const sectionsOf = (d: ReturnType<typeof defaultStudioDraft>) =>
    guestSections(studioFilm(d), {
      hasVenue: d.place.trim() !== "",
      countdownLive: d.date !== "",
    }).filter((x) => occasionEditorSections(d.occasion).includes(x));

  it("names, place, text and sections flow into the guest model", () => {
    const base = defaultStudioDraft("wedding", NOW);
    expect(studioPreviewEvent(base, "Sample Names").name).toBe("Sample Names");

    const edited = {
      ...base,
      name: "Layla & Omar",
      date: "2027-06-12T19:00",
      place: "The Palm Court, Cairo",
      inviteText: "We cannot wait to celebrate with you.",
      program: [{ time: "19:00", label: "Welcome" }],
    };
    const after = studioPreviewEvent(edited, "Sample Names");
    expect(after.name).toBe("Layla & Omar");
    expect(after.inviteText).toContain("celebrate");
    expect(studioFilm(edited).mapQuery).toBe("The Palm Court, Cairo");
    expect(sectionsOf(edited)).toContain("countdown");
    expect(sectionsOf(edited)).toContain("programme");
    expect(sectionsOf(edited)).toContain("location");
    expect(sectionsOf({ ...edited, hiddenSections: ["countdown" as const] }))
      .not.toContain("countdown");
  });

  it("an empty section leaves no guest ghost", () => {
    const d = { ...defaultStudioDraft("birthday", NOW), name: "Mina" };
    expect(sectionsOf(d)).not.toContain("programme");
    expect(sectionsOf(d)).not.toContain("gallery");
    expect(sectionsOf(d)).not.toContain("location");
  });
});

describe("local draft — explore before signup, no anon server row", () => {
  it("round-trips through local storage shape and drops junk", () => {
    const d = { ...defaultStudioDraft("engagement", NOW), name: "Nour & Karim" };
    expect(parseStudioDraft(serializeStudioDraft(d), NOW)).toEqual(d);
    expect(parseStudioDraft("not json", NOW)).toBeNull();
    expect(parseStudioDraft(null, NOW)).toBeNull();
    const baby = JSON.stringify({ v: 1, ...d, occasion: "baby-shower" });
    expect(parseStudioDraft(baby, NOW)).toBeNull();
    const stale = serializeStudioDraft({ ...d, savedAt: NOW - 15 * 86400_000 });
    expect(parseStudioDraft(stale, NOW)).toBeNull();
  });

  it("signed-out claim plan is sign-in with a safe next, never a token", () => {
    const plan = claimPlan(false);
    expect(plan.action).toBe("signin");
    if (plan.action === "signin") {
      expect(plan.href).toContain("/home");
      expect(plan.href).toContain(encodeURIComponent("/studio"));
      expect(plan.href).not.toMatch(/token|secret/i);
    }
    expect(claimPlan(true)).toEqual({ action: "create" });
  });

  it("creation body reuses the one creation path, account-claimed, no hall forced", () => {
    const d = {
      ...defaultStudioDraft("wedding", NOW),
      name: "Layla & Omar",
      date: "2027-06-12T19:00",
    };
    const body = studioCreateBody(d, dict, "en");
    expect(body.eventType).toBe("wedding");
    expect(body.linkMode).toBe("general");
    expect(body.doorMode).toBe("name-list");
    expect(body.saveToAccount).toBe(true);
    expect(body.designId).toBe(d.designId);
    expect("venueId" in body).toBe(false);
    expect("customVenue" in body).toBe(false);
  });
});

describe("film + share — same editor document, manual share only", () => {
  it("draft becomes the existing invitation film, sections honoured", () => {
    const d = {
      ...defaultStudioDraft("graduation", NOW),
      place: "Grand Hall, Giza",
      hiddenSections: ["music" as const],
      program: [{ time: "18:00", label: "Ceremony" }],
    };
    const film = studioFilm(d);
    expect(film.designId).toBe(d.designId);
    expect(film.mapQuery).toBe("Grand Hall, Giza");
    expect(film.hiddenSections).toContain("music");
    expect(film.program[0].labelEn).toBe("Ceremony");
    expect(film.showInCeremony).toBe(true);
  });

  it("share is a manual WhatsApp/copy plan, never an auto-send", () => {
    const plan = sharePlan("general", "evt-1", "https://example.test", "You are invited: {link}");
    expect(plan?.guestLink).toBe("https://example.test/invite/general/evt-1");
    expect(plan?.whatsappHref.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(plan!.whatsappHref)).toContain(plan!.guestLink);
  });

  it("studio sources carry no auto-send and no dict edits are needed", () => {
    const src = readFileSync(
      join(process.cwd(), "src/lib/shared/studio-draft.ts"),
      "utf8",
    );
    expect(src).not.toMatch(/sendMessage|autoSend|fetch\(/);
  });
});
