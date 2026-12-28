/**
 * R2-2 hall identity: ONE HALL = ONE NAME = ONE COLOUR IDENTITY.
 * Checks defined before code (Notes Round 2 DESIGN §1.1/§2.1/§5.2):
 * one registry record per hall; same name/colours/identity line on
 * every picker surface, EN + AR, light + dark; duplicate halls
 * distinct; retired cabaret stays retired; stale stored rows cannot
 * rename or recolour a built-in hall; invitation looks are named
 * looks, never hall names.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToString } from "react-dom/server";
Object.assign(globalThis, { React });
import {
  HALL_IDENTITIES,
  INVITATION_LOOKS,
  hallIdentity,
  invitationLookForTheme,
  offeredHallIdentities,
} from "@/lib/shared/hall-identity";
import { DEFAULT_VENUES, builtinVenueLayout } from "@/features/seating";
import { VENUE_I18N, venueName } from "@/lib/i18n-core";
import { RETIRED_VENUE_IDS } from "@/lib/shared/retired-venues";
import { contrastRatio, hexToRgb, relativeLuminance, toDarkTheme } from "@/lib/types";
import HallIdentityCard from "@/components/HallIdentityCard";
import { getDict } from "@/lib/i18n";
// SeatMap reads the language context fallback dict.
getDict("en"); getDict("ar");

const byId = (id: string) => HALL_IDENTITIES.find((h) => h.id === id)!;
const venueById = (id: string) => DEFAULT_VENUES.find((v) => v.id === id)!;

describe("one registry record per hall", () => {
  it("offered identities are exactly the seeded built-in halls, ids unchanged", () => {
    expect(offeredHallIdentities().map((h) => h.id).sort()).toEqual(
      DEFAULT_VENUES.map((v) => v.id).sort(),
    );
    expect(DEFAULT_VENUES.map((v) => v.id)).toEqual([
      "grand-hall",
      "metropolitan-ballroom",
      "garden-terrace",
      "gala-hall",
      "garden-hall",
      "banquet-hall",
    ]);
  });

  it("registry, seed row and VENUE_I18N agree on name/city/tagline/theme", () => {
    for (const venue of DEFAULT_VENUES) {
      const record = byId(venue.id);
      expect(record.nameEN).toBe(venue.name);
      expect(record.cityEN).toBe(venue.city);
      expect(record.taglineEN).toBe(venue.tagline);
      expect(record.themeLight).toEqual(venue.theme);
      expect(record.themeDark).toEqual(toDarkTheme(venue.theme));
      expect(VENUE_I18N[venue.id].name).toEqual({ en: record.nameEN, ar: record.nameAR });
      expect(VENUE_I18N[venue.id].city).toEqual({ en: record.cityEN, ar: record.cityAR });
      expect(VENUE_I18N[venue.id].tagline).toEqual({
        en: record.taglineEN,
        ar: record.taglineAR,
      });
      expect(record.identityEN.length).toBeGreaterThan(10);
      expect(record.identityAR.length).toBeGreaterThan(10);
      expect(record.identityAR).not.toMatch(/[A-Za-z]/);
      expect(record.identityEN).not.toMatch(/[\u0600-\u06FF]/);
    }
  });

  it("retired cabaret/summit keep a record for old events but are never offered", () => {
    for (const id of ["cabaret-hall", "summit-hall"]) {
      expect(RETIRED_VENUE_IDS).toContain(id);
      expect(byId(id).retired).toBe(true);
      expect(offeredHallIdentities().map((h) => h.id)).not.toContain(id);
      expect(DEFAULT_VENUES.map((v) => v.id)).not.toContain(id);
      expect(VENUE_I18N[id].name.ar).toBe(byId(id).nameAR);
    }
  });
});

describe("duplicate halls are distinct identities (§2.1)", () => {
  it("no two offered halls share a theme or a background, light or dark", () => {
    const offered = offeredHallIdentities();
    expect(new Set(offered.map((h) => JSON.stringify(h.themeLight))).size).toBe(offered.length);
    expect(new Set(offered.map((h) => h.themeLight.bg)).size).toBe(offered.length);
    expect(new Set(offered.map((h) => h.themeDark.bg)).size).toBe(offered.length);
    expect(new Set(offered.map((h) => h.identityEN)).size).toBe(offered.length);
    expect(new Set(offered.map((h) => h.identityAR)).size).toBe(offered.length);
  });

  it("Metropolitan is graphite + champagne; Gala is black + burgundy", () => {
    const metro = byId("metropolitan-ballroom").themeLight;
    const gala = byId("gala-hall").themeLight;
    const [r, g, b] = hexToRgb(metro.bg);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(14); // graphite, not brown-black
    expect(relativeLuminance(metro.bg)).toBeGreaterThan(relativeLuminance(gala.bg) * 2);
    const [gr, , gb] = hexToRgb(gala.burgundy);
    expect(gr).toBeGreaterThan(gb * 1.8); // burgundy curtain carries the gala
    expect(metro.gold).not.toBe(gala.gold);
  });

  it("Garden Terrace is dusk; Garden Hall is day sage", () => {
    const terrace = byId("garden-terrace").themeLight;
    const hall = byId("garden-hall").themeLight;
    expect(relativeLuminance(terrace.bg)).toBeLessThan(relativeLuminance(hall.bg) / 3);
    const [, tg, tb] = hexToRgb(terrace.bg);
    expect(tb).toBeGreaterThanOrEqual(tg - 12); // blue-green dusk, not sage
  });

  it("Grand is ivory/gold; Banquet is warm sand with deep-green ink", () => {
    const grand = byId("grand-hall").themeLight;
    const banquet = byId("banquet-hall").themeLight;
    expect(grand.bg).toBe("#FAF6EF");
    const [br, bgc, bb] = hexToRgb(banquet.bg);
    expect(br).toBeGreaterThan(bgc);
    expect(bgc).toBeGreaterThan(bb); // warm sand
    const [ir, ig, ib] = hexToRgb(banquet.ink);
    expect(ig).toBeGreaterThan(ir);
    expect(ig).toBeGreaterThan(ib); // deep green ink
    expect(banquet.ink).not.toBe(grand.ink);
  });

  it("every identity keeps readable text in both modes (WCAG AA)", () => {
    for (const record of offeredHallIdentities()) {
      for (const theme of [record.themeLight, record.themeDark]) {
        expect(contrastRatio(theme.ink, theme.bg), record.id).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(theme.muted, theme.surface), record.id).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(theme.ink, theme.surface), record.id).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("hallIdentity() — the one helper every surface reads", () => {
  it("a stale stored row cannot rename or recolour a built-in hall", () => {
    const stale = {
      id: "metropolitan-ballroom",
      name: "Charity Gala",
      city: "Nowhere",
      tagline: "borrowed",
      capacity: 999,
      theme: venueById("gala-hall").theme,
    };
    const en = hallIdentity(stale, "en", "light");
    expect(en.name).toBe("Metropolitan Ballroom");
    expect(en.city).toBe("Cairo");
    expect(en.theme).toEqual(byId("metropolitan-ballroom").themeLight);
    expect(en.identityLine).toBe(byId("metropolitan-ballroom").identityEN);
    const arDark = hallIdentity(stale, "ar", "dark");
    expect(arDark.name).toBe(byId("metropolitan-ballroom").nameAR);
    expect(arDark.theme).toEqual(byId("metropolitan-ballroom").themeDark);
    expect(arDark.identityLine).toBe(byId("metropolitan-ballroom").identityAR);
  });

  it("a custom hall keeps its own stored name, city, tagline and theme", () => {
    const theme = { bg: "#101820", surface: "#18222C", ink: "#F2EDE3", muted: "#C7BFAE", gold: "#D8C49A", goldDeep: "#B49B6B", burgundy: "#8E2438" };
    const custom = { id: "custom-1", name: "My Place", city: "Giza", tagline: "Ours", capacity: 40, theme };
    expect(hallIdentity(custom, "ar", "light")).toMatchObject({
      name: "My Place", city: "Giza", identityLine: "Ours", theme, isBuiltIn: false,
    });
    expect(hallIdentity(custom, "en", "dark").theme).toEqual(toDarkTheme(theme));
  });

  it("venueName and hallIdentity never disagree, EN or AR", () => {
    for (const venue of DEFAULT_VENUES) {
      for (const lang of ["en", "ar"] as const) {
        expect(hallIdentity(venue, lang, "light").name).toBe(venueName(venue, lang));
      }
    }
  });
});

describe("invitation looks are named looks, not hall names (for R2-3)", () => {
  it("looks carry EN/AR names that are no hall's name, with distinct themes", () => {
    const hallNames = new Set(HALL_IDENTITIES.flatMap((h) => [h.nameEN, h.nameAR]));
    expect(INVITATION_LOOKS.length).toBeGreaterThanOrEqual(3);
    for (const look of INVITATION_LOOKS) {
      expect(hallNames.has(look.nameEN)).toBe(false);
      expect(hallNames.has(look.nameAR)).toBe(false);
      expect(look.nameAR).not.toMatch(/[A-Za-z]/);
      expect(look.nameEN).not.toMatch(/[\u0600-\u06FF]/);
    }
    expect(new Set(INVITATION_LOOKS.map((l) => JSON.stringify(l.theme))).size).toBe(
      INVITATION_LOOKS.length,
    );
  });

  it("a stored override theme reverse-matches its look; an unknown theme matches none", () => {
    for (const look of INVITATION_LOOKS) {
      expect(invitationLookForTheme({ ...look.theme })?.id).toBe(look.id);
    }
    expect(invitationLookForTheme(null)).toBeNull();
  });
});

describe("picker card — identical on every surface", () => {
  it("renders mini-twin colours, one name, city, capacity and identity line EN/AR × light/dark", () => {
    for (const venue of DEFAULT_VENUES) {
      for (const lang of ["en", "ar"] as const) {
        for (const mode of ["light", "dark"] as const) {
          const identity = hallIdentity(venue, lang, mode);
          const html = renderToString(
            React.createElement(HallIdentityCard, {
              venue, lang, mode, capacityLabel: lang === "ar" ? "بتقعد {count} ضيف" : "seats {count} guests",
              tables: [], features: null, selected: false, onSelect: () => {},
            }),
          );
          expect(html).toContain(`data-hall-identity="${venue.id}"`);
          expect(html).toContain(identity.name);
          expect(html).toContain(identity.city);
          expect(html).toContain(String(venue.capacity));
          expect(html).toContain(identity.identityLine);
          expect(html.toLowerCase()).toContain(identity.theme.bg.toLowerCase());
          // No other hall's name rides this card.
          for (const other of DEFAULT_VENUES) {
            if (other.id !== venue.id) {
              expect(html).not.toContain(hallIdentity(other, lang, mode).name);
            }
          }
        }
      }
    }
  });

  it("owned picker surfaces read the shared card/helper, alt text is language-pure", () => {
    const read = (p: string) => readFileSync(p, "utf8");
    expect(read("src/components/new-event/StepShape.tsx")).toContain("HallIdentityCard");
    expect(read("src/components/new-event/StepLook.tsx")).toContain("HallIdentityCard");
    expect(read("src/components/new-event/StepLook.tsx")).toContain("INVITATION_LOOKS");
    expect(read("src/components/TemplatePicker.tsx")).toContain("hallIdentity(");
    expect(read("src/components/TemplatePreview.tsx")).toContain("hallIdentity(");
    expect(read("src/app/home/HomeHalls.tsx")).toContain("hallIdentity(");
    // H3 alt purity: never the raw stored (English) name in an alt.
    expect(read("src/components/settings/SettingsHallSection.tsx")).not.toContain("alt={venue?.name");
    expect(read("src/components/new-event/VenuePhotoSection.tsx")).not.toContain("alt={selected?.name");
  });
});

describe("guardrails audit — backward compat (preventive, §10/§11)", () => {
  it("stale built-in rows heal to registry identity; layout/seat data untouched; retired stays unoffered", async () => {
    const { useTempDb } = await import("./setup");
    await useTempDb();
    const { getDb } = await import("@/lib/db");
    const { getVenue, listBuiltInVenues } = await import("@/features/seating");
    const db = await getDb();
    const layout = JSON.stringify([{ label: "T-01", kind: "round", x: 50, y: 50, vip: false, seats: 10 }]);
    const oldMetroTheme = JSON.stringify({ bg: "#14100D", surface: "#1E1813", ink: "#F5EEDD", muted: "#B9A888", gold: "#D4AF37", goldDeep: "#B08D3C", burgundy: "#8E2438" });
    for (const [id, name, hallType] of [
      ["metropolitan-ballroom", "Charity Gala", null],
      ["cabaret-hall", "Cabaret Hall", "cabaret"],
    ] as const) {
      await db.prepare(
        `INSERT OR REPLACE INTO venues (id, name, city, capacity, layout, photo, tagline, theme, layout_json, features_json, hall_type, is_custom)
         VALUES (?, ?, 'Cairo', 120, 'round', '', 'stale', ?, ?, NULL, ?, 0)`,
      ).run(id, name, oldMetroTheme, layout, hallType);
    }
    const metro = await getVenue("metropolitan-ballroom");
    expect(metro?.name).toBe("Metropolitan Ballroom");
    expect(metro?.theme).toEqual(byId("metropolitan-ballroom").themeLight);
    // One hall = one map (2026-12-16): a stale Metropolitan row
    // heals to its own square-table map, never the Grand Hall's.
    // Booked seat identity lives in tables/seats rows, untouched.
    expect(metro?.layoutJson).toEqual(builtinVenueLayout("metropolitan-ballroom")?.tables);
    const cabaret = await getVenue("cabaret-hall");
    expect(cabaret?.name).toBe("Cabaret Hall"); // old event still renders
    expect(cabaret?.theme).toEqual(byId("cabaret-hall").themeLight);
    expect((await listBuiltInVenues()).map((v) => v.id)).not.toContain("cabaret-hall");
  });
});
