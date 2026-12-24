/**
 * Slice E — hall-3D invite moment + feature-combination audit.
 *
 * The matrix: every first-class combination (persona-defaults skill)
 * derived through guest-journey.ts must render its own journey and
 * nothing else — hall moment iff a hall exists, meal choice iff
 * meals exist, QR iff the door is QR, no ghost progress segment for
 * a frame the guest never walks. Music/photos/programme/gifts are
 * the film/ceremony opt-ins: each section exists only when its data
 * does (filmSections + ceremonySections + the section guards).
 * Source pins keep the wiring honest: the film's twin branch renders
 * the real moment (not text promising a map), the hall-view hero
 * offers 3D with view copy (never pick copy), 3D stays tap-only and
 * lazy, and guest copy carries no price/lock/jargon.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { deriveGuestJourney, frameIndexForStep } from "@/lib/shared/guest-journey";
import { PERSONA_COMBINATIONS, isConfirmationOccasion } from "@/lib/shared/persona-defaults";
import { ceremonySections } from "@/components/invite/ceremony-logic";
import { filmSections } from "@/components/wedding-film/film-sections";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");

describe("combination matrix — each renders correctly, nothing ghost", () => {
  for (const combo of PERSONA_COMBINATIONS) {
    it(combo.key, () => {
      const j = deriveGuestJourney({
        eventType: combo.persona,
        venueId: combo.hallView ? "grand-hall" : null,
        tableCount: combo.seating ? 12 : 0,
        mealCount: combo.meals ? 2 : 0,
        doorMode: combo.qr ? "qr" : "name-list",
      });
      expect(j.hasHall).toBe(combo.hallView);
      expect(j.hasSeating).toBe(combo.seating);
      expect(j.hallViewOnly).toBe(combo.hallView && !combo.seating);
      expect(j.mealChoice).toBe(combo.meals);
      // Hall moment iff hall; mode follows the data.
      if (!combo.hallView) expect(j.hallMoment).toBeNull();
      else if (combo.seating) expect(j.hallMoment).toBe("preview-pick");
      else expect(j.hallMoment).toBe("view");
      // Frames: hall frame only when a hall exists — no ghost segment.
      expect(j.frames).toEqual(
        combo.hallView
          ? ["invite", "hall", "confirm", "card"]
          : ["invite", "confirm", "card"],
      );
      // Card: QR only for a QR door; confirmation occasions with no
      // opt-ins get the simple message, never a credential.
      if (combo.qr) expect(j.card).toBe("qr");
      else if (!combo.seating && !combo.meals && isConfirmationOccasion(combo.persona)) expect(j.card).toBe("simple");
      else expect(j.card).toBe("name-list");
      // CTA promises exactly the next frame.
      if (combo.hallView && !combo.seating) expect(j.cta).toBe("see-hall");
      else if (combo.seating) expect(j.cta).toBe("choose-seat");
      else expect(j.cta).toBe("confirm-attendance");
      // Card hall offer matches what there is to revisit.
      expect(j.cardHallOffer).toBe(
        combo.seating ? "find-my-table" : combo.hallView ? "see-hall-again" : null,
      );
    });
  }

  it("chosen seat turns the moment into see-from-your-seat", () => {
    const j = deriveGuestJourney({
      eventType: "wedding", venueId: "grand-hall", tableCount: 12,
      mealCount: 0, doorMode: "name-list", hasChosenSeat: true,
    });
    expect(j.hallMoment).toBe("from-seat");
    expect(j.cta).toBe("confirm-seat");
    // Any opt-in leaves the simple shape at once.
    expect(j.simpleConfirmation).toBe(false);
    expect(j.card).toBe("name-list");
  });

  it("hall view + meals + QR composes (no forced bundle)", () => {
    const j = deriveGuestJourney({
      eventType: "conference", venueId: "summit", tableCount: 0,
      mealCount: 2, doorMode: "qr",
    });
    expect(j).toMatchObject({
      hallMoment: "view", mealChoice: true, card: "qr", cta: "see-hall",
    });
  });

  it("frame index rides base frames within the guest's own frames", () => {
    const noHall = deriveGuestJourney({
      eventType: "wedding", venueId: null, tableCount: 0,
      mealCount: 0, doorMode: "name-list",
    }).frames;
    expect(frameIndexForStep(noHall, "invite")).toBe(0);
    expect(frameIndexForStep(noHall, "confirm")).toBe(1);
    expect(frameIndexForStep(noHall, "card")).toBe(2);
    expect(frameIndexForStep(noHall, "waiting")).toBe(0);
    const hall = deriveGuestJourney({
      eventType: null, venueId: "grand-hall", tableCount: 12,
      mealCount: 2, doorMode: "qr",
    }).frames;
    expect(frameIndexForStep(hall, "map")).toBe(1);
    expect(frameIndexForStep(hall, "change-map")).toBe(1);
    expect(frameIndexForStep(hall, "change-meal")).toBe(2);
  });
});

describe("music / photos / programme / gifts — each opt-in, no ghost shell", () => {
  it("ceremony sections exist only when their data does", () => {
    expect(ceremonySections({
      photoCount: 0, programmeCount: 0, hasVenue: false,
      hasStory: false, countdownLive: false,
    })).toEqual(["hero"]);
    expect(ceremonySections({
      photoCount: 3, programmeCount: 2, hasVenue: true,
      hasStory: true, countdownLive: true,
    })).toEqual(["hero", "countdown", "programme", "location", "story", "gallery"]);
    // One photo is the hero portrait, not a one-item gallery.
    expect(ceremonySections({
      photoCount: 1, programmeCount: 0, hasVenue: false,
      hasStory: false, countdownLive: false,
    })).toEqual(["hero"]);
  });

  it("film phases gate programme/gifts/hall; guards gate on data", () => {
    expect(filmSections("save-the-date")).toMatchObject({
      programme: false, gifts: false, hall: false,
    });
    expect(filmSections("invitation")).toMatchObject({
      programme: true, gifts: true, hall: true,
    });
    const film = read("src/components/wedding-film/WeddingFilmSection.tsx");
    expect(film).toContain("show.programme && film.program.length > 0");
    expect(film).toContain("show.gifts && (gifts || film.giftLinks.length > 0)");
    expect(film).toContain("{track && ("); // music pill only with a chosen track
  });
});

describe("hall moment wiring — twin preview, tap-only lazy 3D", () => {
  it("the film twin branch renders the real moment, not text about a map", () => {
    const film = read("src/components/wedding-film/WeddingFilmSection.tsx");
    expect(film).toContain("hallMoment");
    expect(film).toContain('hall === "twin" && hallMoment');
  });

  it("moment is look-only: no legend, no picking, one 3D entry", () => {
    const moment = read("src/components/invite/HallInviteMoment.tsx");
    expect(moment).toContain("showLegend={false}");
    expect(moment).toContain("viewOnly3D");
    expect(moment).toContain("hideThreeDPill");
    expect(moment).not.toContain("onSeatClick=");
    // Shape, not availability: other guests' states are neutralised.
    expect(moment).toContain('status: "FREE"');
    // Tap-only: 3D opens from the button's counter, never on mount.
    expect(moment).toContain("setThreeDRequest((n) => n + 1)");
    expect(moment).not.toMatch(/useEffect\([^)]*setThreeDRequest/);
  });

  it("3D chunk stays lazy behind Hall3DView's dynamic import", () => {
    const view = read("src/components/hall3d/Hall3DView.tsx");
    expect(view).toContain('import("./Hall3D")');
    const moment = read("src/components/invite/HallInviteMoment.tsx");
    expect(moment).not.toMatch(/from "[^"]*Hall3D/);
    expect(moment).not.toMatch(/from "three/);
  });

  it("hall-view step offers the 3D hero with view copy, never pick copy", () => {
    const hall = read("src/components/invite/HallStep.tsx");
    expect(hall).not.toContain("!viewOnly && threeDStatus.available");
    expect(hall).toContain("dict.view3DHeroSubView");
  });

  it("progress bar segments come from the guest's frames", () => {
    const flow = read("src/components/InviteFlow.tsx");
    expect(flow).toContain("deriveGuestJourney");
    expect(flow).toContain("journey.frames");
  });
});

describe("guest copy — no jargon, price or lock; EN/AR pure", () => {
  const keys = [
    // Design42: hallMomentStepInside + hallMomentFromSeatSub had
    // zero consumers and were deleted EN+AR; live keys stay pinned.
    "hallMomentEyebrow", "hallMomentViewSub",
    "hallMomentPreviewSub", "hallMomentFromSeat",
    "view3DHeroSubView", "seeHallAgain", "backToYourCard",
  ] as const;
  it("every new key exists in both languages, script-pure", () => {
    for (const k of keys) {
      expect(en[k], `en.${k}`).toBeTruthy();
      expect(ar[k], `ar.${k}`).toBeTruthy();
      expect(en[k]).not.toMatch(/[\u0600-\u06FF]/);
      expect(ar[k]).not.toMatch(/[A-Za-z]/);
    }
  });
  it("no price/lock/QR/internal words in the moment copy", () => {
    for (const k of keys) {
      expect(en[k].toLowerCase()).not.toMatch(/price|lock|qr|twin|seat map|dashboard/);
      expect(ar[k]).not.toMatch(/سعر|قفل/);
    }
  });
});
