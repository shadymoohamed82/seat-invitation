/**
 * Editor core (2026-12-15): section add/remove/reorder, status
 * badges, no-ghost guest sections, and the wrong-map fix.
 * Persona-true: hiding keeps content, empty renders nothing,
 * cover is never a removable section, directions never search a
 * fictional sample-hall name.
 */
import { describe, expect, it } from "vitest";
import {
  emptyWeddingFilm,
  validateWeddingFilm,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";
import {
  guestSections,
  moveSection,
  resolveSectionOrder,
  sectionStatus,
  toggleSection,
} from "@/lib/shared/invitation-editor";
import { ceremonyFeedFromFilm, localizeCeremonyFeed } from "@/lib/shared/ceremony-feed";
import {
  ceremonyDirectionsUrl,
  ceremonySections,
} from "@/components/invite/ceremony-logic";
import { HALL_IDENTITIES } from "@/lib/shared/hall-identity";

const film = (patch: Partial<WeddingFilm> = {}): WeddingFilm => ({
  ...emptyWeddingFilm(),
  ...patch,
});
const facts = { hasVenue: true, countdownLive: true };

describe("editor sections", () => {
  it("default order is the ceremony order; partial order completes", () => {
    expect(resolveSectionOrder([])).toEqual([
      "countdown", "programme", "location", "hall", "story",
      "gallery", "music", "details", "gifts",
    ]);
    expect(resolveSectionOrder(["gallery", "programme"]).slice(0, 2)).toEqual([
      "gallery", "programme",
    ]);
    expect(resolveSectionOrder(["gallery", "programme"])).toHaveLength(9);
  });

  it("remove keeps content and leaves no guest ghost; add back restores", () => {
    const withStory = film({ storyEn: "We met by the sea." });
    const removed = toggleSection(withStory, "story");
    expect(removed.storyEn).toBe("We met by the sea.");
    expect(guestSections(removed, facts)).not.toContain("story");
    expect(sectionStatus(removed, "story", facts)).toBe("hidden");
    const back = toggleSection(removed, "story");
    expect(guestSections(back, facts)).toContain("story");
  });

  it("empty visible sections render nothing for guests", () => {
    expect(guestSections(film(), facts)).toEqual(["countdown", "location", "hall"]);
    expect(guestSections(film(), { hasVenue: false, countdownLive: false })).toEqual([]);
  });

  it("reorder moves one step and ends stay put", () => {
    const moved = moveSection(film(), "gallery", -1);
    expect(resolveSectionOrder(moved.sectionOrder).indexOf("gallery")).toBe(4);
    expect(moveSection(film(), "countdown", -1).sectionOrder).toEqual([]);
  });

  it("status badges: automatic countdown, filled vs to-fill", () => {
    expect(sectionStatus(film(), "countdown", facts)).toBe("automatic");
    expect(sectionStatus(film(), "gallery", facts)).toBe("to-fill");
    expect(sectionStatus(film({ musicTrackId: "golden-hour" }), "music", facts)).toBe("filled");
  });

  it("hiding countdown/location flips the legacy switches both ways", () => {
    const hidden = toggleSection(film(), "countdown");
    expect(hidden.showCountdown).toBe(false);
    const validated = validateWeddingFilm({ ...film(), showMap: false });
    expect(validated.ok && validated.film.hiddenSections).toContain("location");
  });

  it("validation drops unknown sections, collapses duplicates, keeps mapQuery", () => {
    const v = validateWeddingFilm({
      ...film(),
      sectionOrder: ["gallery", "gallery", "nope"],
      hiddenSections: ["music", "bogus"],
      mapQuery: "  Nile Hall, Zamalek  ",
    });
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.film.sectionOrder).toEqual(["gallery"]);
      expect(v.film.hiddenSections).toEqual(["music"]);
      expect(v.film.mapQuery).toBe("Nile Hall, Zamalek");
    }
  });

  it("legacy rows without editor fields validate to defaults", () => {
    const legacy = { ...film() } as Record<string, unknown>;
    delete legacy.sectionOrder;
    delete legacy.hiddenSections;
    delete legacy.mapQuery;
    const v = validateWeddingFilm(legacy);
    expect(v.ok && v.film.sectionOrder).toEqual([]);
    expect(v.ok && v.film.mapQuery).toBe("");
  });
});

describe("ceremony honours the editor", () => {
  const ceremonyFacts = {
    photoCount: 3, programmeCount: 2, hasVenue: true,
    hasStory: true, countdownLive: true,
  };
  it("hidden sections and legacy switches leave no ghost", () => {
    expect(ceremonySections(ceremonyFacts, { hiddenSections: ["story", "gallery"] }))
      .toEqual(["hero", "countdown", "programme", "location"]);
    expect(ceremonySections(ceremonyFacts, { showCountdown: false, showMap: false }))
      .toEqual(["hero", "programme", "story", "gallery"]);
  });
  it("couple order is the guest order", () => {
    expect(ceremonySections(ceremonyFacts, { sectionOrder: ["gallery", "story"] }))
      .toEqual(["hero", "gallery", "story", "countdown", "programme", "location"]);
  });
  it("feed carries order/hidden/mapQuery; hiding alone still feeds", () => {
    const feed = ceremonyFeedFromFilm(
      film({ hiddenSections: ["countdown"], mapQuery: "Nile Hall, Zamalek" }),
      "wedding",
    );
    expect(feed?.hiddenSections).toEqual(["countdown"]);
    expect(feed && localizeCeremonyFeed(feed, "en").mapQuery).toBe("Nile Hall, Zamalek");
  });
});

describe("wrong-map fix", () => {
  const sampleId = HALL_IDENTITIES[0].id;
  it("never searches a fictional built-in hall name", () => {
    expect(ceremonyDirectionsUrl({
      venueId: sampleId, venueName: "Sample Hall", venueCity: "Cairo",
    })).toBeNull();
  });
  it("host place name wins over venue search; link wins over both", () => {
    expect(ceremonyDirectionsUrl({
      venueId: sampleId, venueName: "Sample Hall", mapQuery: "Nile Hall, Zamalek",
    })).toContain(encodeURIComponent("Nile Hall, Zamalek"));
    expect(ceremonyDirectionsUrl({
      mapsUrl: "https://maps.example/place", mapQuery: "Nile Hall",
    })).toBe("https://maps.example/place");
  });
  it("real custom venue still searches name + city", () => {
    expect(ceremonyDirectionsUrl({
      venueId: "custom-123", venueName: "Nile Hall", venueCity: "Cairo",
    })).toContain(encodeURIComponent("Nile Hall, Cairo"));
  });
  it("http link upgrades to https, non-web schemes never win", () => {
    // Normalization (all-inputs): the host-typed destination is kept
    // but the scheme is upgraded — guests are never sent over plain
    // http, and script/data/credential URLs refuse outright.
    expect(ceremonyDirectionsUrl({ mapsUrl: "http://x.example" }))
      .toBe("https://x.example/");
    expect(ceremonyDirectionsUrl({ mapsUrl: "javascript:alert(1)" })).toBeNull();
    expect(ceremonyDirectionsUrl({ mapsUrl: "data:text/html,hi" })).toBeNull();
    expect(ceremonyDirectionsUrl({ mapsUrl: "https://user:pass@x.example" })).toBeNull();
  });
});
