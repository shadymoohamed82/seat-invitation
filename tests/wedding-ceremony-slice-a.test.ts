/**
 * Wedding ceremony slice A (Shady 2026-12-15): the default wedding
 * link IS the ceremony — sealed arch card, tap to open, names/date
 * hero, countdown + calendar, programme, location/map, photos and
 * music when the couple added them, reply after the tap. Research:
 * ~/workspace/research_notes/invitation-ceremony-research-20261215/
 * (Mithaq + global, study-never-copy). Persona-true: optional
 * sections invisible when off; confirmation-only ends in a simple
 * confirmation, never QR/internal jargon on the guest surface.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { dicts } from "@/lib/i18n";
import {
  ceremonyCalendarUrl,
  ceremonyDirectionsUrl,
  ceremonyOpenedKey,
  ceremonySections,
} from "@/components/invite/ceremony-logic";

const read = (p: string) =>
  fs.readFileSync(path.join(process.cwd(), p), "utf-8");

describe("ceremony sections: rich when data exists, absent when not", () => {
  it("default wedding (no photos/programme/music added): hero, countdown, location only", () => {
    expect(
      ceremonySections({
        photoCount: 0, programmeCount: 0, hasVenue: true,
        hasStory: false, countdownLive: true,
      }),
    ).toEqual(["hero", "countdown", "location"]);
  });

  it("full ceremony keeps research order", () => {
    expect(
      ceremonySections({
        photoCount: 3, programmeCount: 4, hasVenue: true,
        hasStory: true, countdownLive: true,
      }),
    ).toEqual(["hero", "countdown", "programme", "location", "story", "gallery"]);
  });

  it("no venue, past date, one photo: no ghost location/countdown/gallery", () => {
    expect(
      ceremonySections({
        photoCount: 1, programmeCount: 0, hasVenue: false,
        hasStory: false, countdownLive: false,
      }),
    ).toEqual(["hero"]);
  });
});

describe("directions + calendar derive from real facts only", () => {
  it("host maps link wins; venue search is the fallback; nothing invented", () => {
    expect(ceremonyDirectionsUrl({ mapsUrl: "https://maps.example/x", venueName: "Hall" }))
      .toBe("https://maps.example/x");
    expect(ceremonyDirectionsUrl({ venueName: "The Grand Hall", venueCity: "Cairo" }))
      .toContain(encodeURIComponent("The Grand Hall, Cairo"));
    expect(ceremonyDirectionsUrl({})).toBeNull();
    // http upgrades to https (same host, never plain http for guests);
    // non-web schemes refuse instead of winning.
    expect(ceremonyDirectionsUrl({ mapsUrl: "http://insecure.example" }))
      .toBe("https://insecure.example/");
    expect(ceremonyDirectionsUrl({ mapsUrl: "javascript:alert(1)" })).toBeNull();
    expect(ceremonyDirectionsUrl({ mapsUrl: "https://user:pass@x.example" })).toBeNull();
  });

  it("calendar template carries name, instant and place", () => {
    const url = ceremonyCalendarUrl({
      name: "Layla & Omar",
      startUtcIso: "2027-06-18T16:00:00.000Z",
      location: "The Grand Hall, Cairo",
    });
    expect(url).toContain("calendar.google.com");
    expect(url).toContain("20270618T160000Z%2F20270618T190000Z");
    expect(ceremonyCalendarUrl({ name: "x", startUtcIso: "nope" })).toBeNull();
  });

  it("return-visit marker is per event", () => {
    expect(ceremonyOpenedKey("a")).not.toBe(ceremonyOpenedKey("b"));
  });
});

describe("wiring: wedding ceremony by default, other personas untouched", () => {
  const form = read("src/components/GeneralLinkForm.tsx");
  const screen = read("src/components/invite/InviteScreen.tsx");
  const ceremony = read("src/components/invite/WeddingCeremony.tsx")
    + read("src/components/invite/WeddingSealedEnvelope.tsx"); // envelope extracted 2026-12-20

  it("ONE link: wedding without film gets the ceremony, reply gated on the tap", () => {
    expect(form).toContain("<WeddingCeremony");
    expect(form).toContain('event.eventType === "wedding" && filmKnown && !filmPhase');
    expect(form).toContain("openingClosed ? null : declinedDone");
    // Non-wedding occasions keep the masthead; film still wins when on.
    expect(form).toContain('event.eventType !== "wedding"');
    expect(form).toContain("<InvitationMasthead");
    expect(form).toContain("<WeddingFilmSection");
  });

  it("private link: same ceremony, guest greeted by name, CTA after tap", () => {
    expect(screen).toContain("<WeddingCeremony");
    expect(screen).toContain("guestName={guest.name}");
    expect(screen).toContain("openingClosed");
  });

  it("ceremony: seal tap, return-visit skip, music only when chosen", () => {
    expect(ceremony).toContain("data-ceremony-seal");
    expect(ceremony).toContain("ceremonyOpenedKey(event.id)");
    expect(ceremony).toContain("rich?.musicSrc &&");
    // Invite35: the quiet countdown line is the ceremony's own.
    expect(ceremony).toContain("CeremonyCountdownLine");
    expect(ceremony).toContain('sections.includes("countdown")');
    expect(ceremony).toContain("dict.filmDirections");
    expect(ceremony).toContain("dict.worldProgrammeTitle"); // Coherence36 unified programme title
  });

  it("guest surface never prints QR/internal jargon", () => {
    expect(ceremony).not.toMatch(/\bQR\b|doorMode|name-list|confirmation-only/);
  });

  it("sample rendering is the real ceremony with sample data", () => {
    const sample = read("src/components/invite/WeddingSampleCeremony.tsx");
    expect(sample).toContain("<WeddingCeremony");
    expect(sample).toContain("ceremonySampleZaffa");
    // Art gate: sample honesty lives in chrome below the art
    // (SamplePreview), never as a caption printed on the invitation.
    expect(sample).not.toContain("samplePreviewBadge");
    expect(sample).not.toContain("/imagery/weddings.jpg");
    // Always sealed + catalogue design: the tap replays every
    // visit and the picked design rethemes the real ceremony.
    expect(sample).toContain("alwaysSealed");
    expect(sample).toContain("resolveWeddingDesign(designId");
    expect(ceremony).toContain("if (alwaysSealed) return;");
    expect(ceremony).toContain("if (!alwaysSealed)");
  });

  it("wedding template sample mounts the ceremony, reply gated on the seal", () => {
    const preview = read("src/components/templates/SamplePreview.tsx");
    // Mounted (not dead code), wedding-only, inside the B world frame.
    expect(preview).toContain(
      'import("@/components/invite/WeddingSampleCeremony")', // lazy: bundle budget
    );
    expect(preview).toContain("<WeddingSampleCeremony");
    expect(preview).toContain('def.key === "wedding"');
    expect(preview).toContain("data-sample-world={world.key}");
    expect(preview).toContain("designId={designId}");
    // One next step: no reply step until the seal is tapped, and
    // leaving the invitation re-seals the gate with the ceremony.
    expect(preview).toContain("ceremonyOpened");
    // Ceremony2 merge: the six occasion samples gate the same way.
    expect(preview).toContain('step === "invitation" && (def.key === "wedding" || isOccasionCeremony(def.key)) ? ceremonyOpened');
    expect(preview).toContain("<OccasionSampleCeremony");
    expect(preview).toContain("onOpened={() => setCeremonyOpened(true)}");
    // RSVP + confirmation steps stay in the same sample walk.
    expect(preview).toContain('step === "rsvp"');
    expect(preview).toContain('step === "confirmation"');
    expect(read("src/components/invite/SampleTicket.tsx")).toContain("samplePreviewConfirmationWhat"); // Coherence36 real entry card
  });
});

describe("i18n additions are language-pure", () => {
  const keys = [
    "ceremonySealedLine", "ceremonyMoments", "ceremonySampleArrival",
    "ceremonySampleZaffa", "ceremonySampleDinner", "ceremonySampleCake",
  ] as const;
  it("EN has no Arabic, AR has no Latin", () => {
    for (const key of keys) {
      expect(dicts.en[key]).not.toMatch(/[\u0600-\u06FF]/);
      expect(dicts.ar[key]).not.toMatch(/[A-Za-z]/);
    }
  });
});
