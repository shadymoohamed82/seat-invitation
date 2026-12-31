import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  WEDDING_DESIGNS,
  designNameClass,
  designThemeFor,
  resolveWeddingDesign,
} from "@/lib/shared/wedding-design";
import {
  OCCASION_DEFAULTS,
  OCCASION_KEYS,
  occasionDefaults,
} from "@/lib/shared/occasion-defaults";
import {
  WEDDING_TRACKS,
  emptyWeddingFilm,
  validateWeddingFilm,
  weddingTrack,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";
import { contrastRatio, toDarkTheme, DEFAULT_EVENT_THEME } from "@/lib/types";
import { getWeddingFilm, saveWeddingFilm } from "@/features/wedding-film";
import { createEvent } from "@/features/events";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => readFileSync(p, "utf8");
const film = (patch: Partial<WeddingFilm>): WeddingFilm => ({
  ...emptyWeddingFilm(),
  enabled: true,
  ...patch,
});

describe("wedding design catalogue — four own-identity looks", () => {
  it("exactly four designs, distinct palettes/ornaments/name settings", () => {
    expect(WEDDING_DESIGNS.map((d) => d.id)).toEqual([
      "arch-ivory",
      "garden-dusk",
      "quiet-line",
      "winter-arch",
    ]);
    expect(new Set(WEDDING_DESIGNS.map((d) => d.theme.bg)).size).toBe(4);
    expect(new Set(WEDDING_DESIGNS.map((d) => d.ornament)).size).toBe(4);
    expect(new Set(WEDDING_DESIGNS.map((d) => d.nameStyle)).size).toBe(3);
  });

  it("every design is a readable 60-30-10 world, light and dark", () => {
    for (const d of WEDDING_DESIGNS) {
      for (const t of [d.theme, toDarkTheme(d.theme)]) {
        expect(contrastRatio(t.ink, t.bg), d.id).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(t.muted, t.bg), d.id).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(t.ink, t.surface), d.id).toBeGreaterThanOrEqual(4.5);
      }
      // Suggested music is always an existing bundled track.
      expect(weddingTrack(d.suggestedMusicTrackId)).not.toBeNull();
    }
  });

  it("names/descriptions exist in both languages, purity held", () => {
    for (const d of WEDDING_DESIGNS) {
      expect(en[d.nameKey]).toBeTruthy();
      expect(ar[d.nameKey]).toBeTruthy();
      expect(/[؀-ۿ]/.test(en[d.nameKey])).toBe(false);
      expect(/[A-Za-z]/.test(ar[d.nameKey])).toBe(false);
    }
  });

  it("Arabic names are never letterspaced or uppercased", () => {
    for (const d of WEDDING_DESIGNS) {
      const cls = designNameClass(d, "ar", "opened");
      expect(cls).not.toContain("tracking-");
      expect(cls).not.toContain("uppercase");
    }
    expect(designNameClass(resolveWeddingDesign("quiet-line"), "en", "opened")).toContain("uppercase");
  });

  it("no choice = incoming theme untouched; explicit choice brings its palette", () => {
    const venueTheme = { ...DEFAULT_EVENT_THEME, bg: "#14100D", ink: "#F5EEDD" };
    expect(designThemeFor(null, venueTheme)).toBe(venueTheme);
    expect(designThemeFor(undefined, venueTheme)).toBe(venueTheme);
    // Invite35: garden-dusk is the Kosha night world — velvet
    // ground exact in both modes, never re-derived paler.
    expect(designThemeFor("garden-dusk", DEFAULT_EVENT_THEME).bg).toBe("#0D2A20");
    const dark = designThemeFor("garden-dusk", venueTheme);
    expect(dark.bg).toBe("#0D2A20");
    expect(contrastRatio(dark.ink, dark.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.muted, dark.bg)).toBeGreaterThanOrEqual(4.5);
    expect(resolveWeddingDesign("castle").id).toBe("arch-ivory");
  });
});

describe("catalogue persistence — per event, backward compatible", () => {
  it("old stored films without designId validate as null (legacy look)", () => {
    const old = { ...emptyWeddingFilm(), enabled: true } as Record<string, unknown>;
    delete old.designId;
    const v = validateWeddingFilm(old);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.film.designId).toBeNull();
  });

  it("unknown design is refused, never silently stored", () => {
    expect(validateWeddingFilm({ ...film({}), designId: "castle" }).ok).toBe(false);
  });

  it("round-trips per event and is changeable anytime", async () => {
    const event = await createEvent({
      name: "Lina & Karim", date: "2027-06-01T19:00:00.000Z", venueId: null,
      linkMode: "general", generalOpen: true, eventType: "wedding",
    } as never);
    expect((await saveWeddingFilm(event.id, film({ designId: "garden-dusk" }))).ok).toBe(true);
    expect((await getWeddingFilm(event.id))?.designId).toBe("garden-dusk");
    await saveWeddingFilm(event.id, film({ designId: "quiet-line" }));
    expect((await getWeddingFilm(event.id))?.designId).toBe("quiet-line");
    await saveWeddingFilm(event.id, film({ designId: null }));
    expect((await getWeddingFilm(event.id))?.designId).toBeNull();
  });

  it("guest film renders the design; tap-to-edit is host-preview only", () => {
    const guest = read("src/components/wedding-film/WeddingFilmSection.tsx");
    expect(guest).toContain("data-wedding-design={design.id}");
    expect(guest).toContain("designThemeFor(film.designId, themeProp)");
    const settings = read("src/components/settings/WeddingFilmSection.tsx");
    expect(settings).toContain("onPreviewTap={previewTap}");
    // Editor core: the design picker lives in the cover section.
    expect(read("src/components/settings/InvitationEditor.tsx")).toContain("WeddingDesignPicker");
    // No price/lock/seal copy reaches the guest film.
    expect(guest.toLowerCase()).not.toMatch(/price|paywall|locked plan/);
  });
});

describe("occasion photography + music defaults — honest per occasion", () => {
  it("only wedding carries a catalogue design; every occasion has a track", () => {
    for (const key of OCCASION_KEYS) {
      const d = OCCASION_DEFAULTS[key];
      // Coherence36: non-wedding untouched look is its occasion
      // world, designId null — never a wedding catalogue id.
      if (key === "wedding") {
        expect(resolveWeddingDesign(d.designId).id).toBe(d.designId);
      } else {
        expect(d.designId, key).toBeNull();
      }
      expect(WEDDING_TRACKS.some((t) => t.id === d.musicTrackId)).toBe(true);
    }
    expect(occasionDefaults("conference")).toBeNull();
    expect(occasionDefaults(null)).toBeNull();
  });

  it("every occasion opens on its own photo, never another persona's room", () => {
    const own: Record<string, string> = {
      wedding: "/imagery/weddings.jpg",
      engagement: "/imagery/engagement.jpg",
      "katb-kitab": "/imagery/katb-kitab.jpg",
      henna: "/imagery/henna.jpg",
      birthday: "/imagery/birthday.jpg",
      graduation: "/imagery/graduation.jpg",
      "baby-shower": "/imagery/baby-shower.jpg",
    };
    for (const key of OCCASION_KEYS) {
      const img = OCCASION_DEFAULTS[key].imagery;
      expect(img.kind).toBe("photo");
      if (img.kind === "photo") expect(img.src).toBe(own[key]);
    }
    const photo = read("src/components/design/PersonaPhoto.tsx");
    for (const src of Object.values(own)) expect(photo).toContain(src);
    // One catalogue owns the photo map (Coherence36 lane A).
    const catalogue = read("src/components/templates/template-catalogue.ts");
    expect(catalogue).toContain('"baby-shower": "baby-shower"');
    const sample = read("src/components/templates/SamplePreview.tsx");
    expect(sample).toContain("WeddingDesignPicker");
  });

  it("provenance doc names every occasion, licence and the binary gap", () => {
    const doc = read("docs/occasion-imagery-music.md");
    for (const key of OCCASION_KEYS) expect(doc).toContain(key);
    expect(doc).toContain("never stored in the DB");
    expect(doc).toContain("docs/music-licences.md");
    expect(doc).toContain("docs/imagery-licences.md");
  });
});
