/**
 * Invite35 Lane A — wedding worlds.
 * arch-ivory=Linen Letter, garden-dusk=Night of the Kosha,
 * quiet-line=Dusk Bank, winter-arch seasonal preserved.
 * Pins: world mapping, fact contrast ≥4.5 in light + dark
 * derivation, night worlds exact in both modes, quiet countdown
 * line logic, world resolution fallbacks, distinct material /
 * ritual / display face per world in source, fonts self-hosted.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  WEDDING_DESIGNS,
  designThemeFor,
  resolveWeddingDesign,
  weddingWorldForDesignId,
} from "@/lib/shared/wedding-design";
import {
  catalogueGuestDesign,
  guestDesignThemeFor,
} from "@/lib/shared/guest-design";
import {
  countdownTilesParts,
  weddingWorldFor,
} from "@/components/invite/ceremony-logic";
import { contrastRatio, toDarkTheme, DEFAULT_EVENT_THEME } from "@/lib/types";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("src/components/invite/wedding-ceremony.module.css");
const ceremony = read("src/components/invite/WeddingCeremony.tsx");
const sealed = read("src/components/invite/WeddingSealedEnvelope.tsx");
const worlds = read("src/components/invite/wedding-worlds.tsx");

describe("Invite35 wedding worlds — mapping", () => {
  it("designIds map to the approved worlds, winter preserved", () => {
    expect(weddingWorldForDesignId("arch-ivory")).toBe("linen");
    expect(weddingWorldForDesignId("garden-dusk")).toBe("kosha");
    expect(weddingWorldForDesignId("quiet-line")).toBe("dusk-bank");
    expect(weddingWorldForDesignId("winter-arch")).toBe("winter");
    expect(weddingWorldForDesignId(null)).toBe("linen");
    expect(WEDDING_DESIGNS.map((d) => d.world)).toEqual([
      "linen", "kosha", "dusk-bank", "winter",
    ]);
  });

  it("world resolution: id wins, catalogue shape maps, else linen", () => {
    expect(weddingWorldFor("garden-dusk")).toBe("kosha");
    expect(weddingWorldFor(null, catalogueGuestDesign("garden-dusk"))).toBe("kosha");
    expect(weddingWorldFor(null, catalogueGuestDesign("quiet-line"))).toBe("dusk-bank");
    expect(weddingWorldFor(null, catalogueGuestDesign("winter-arch"))).toBe("winter");
    expect(weddingWorldFor(null, null)).toBe("linen");
    expect(weddingWorldFor(undefined, undefined)).toBe("linen");
  });
});

describe("Invite35 wedding worlds — contrast + night exactness", () => {
  it("facts ≥4.5:1 on bg and surface, light and dark-derived", () => {
    for (const d of WEDDING_DESIGNS) {
      for (const t of [d.theme, toDarkTheme(d.theme)]) {
        for (const fg of [t.ink, t.muted]) {
          expect(contrastRatio(fg, t.bg), `${d.id} bg`).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(fg, t.surface), `${d.id} surface`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("kosha velvet + winter night are exact in both modes", () => {
    const darkIncoming = { ...DEFAULT_EVENT_THEME, bg: "#14100D", ink: "#F5EEDD" };
    for (const id of ["garden-dusk", "winter-arch"] as const) {
      const theme = resolveWeddingDesign(id).theme;
      expect(designThemeFor(id, DEFAULT_EVENT_THEME)).toBe(theme);
      expect(designThemeFor(id, darkIncoming)).toBe(theme);
      const guest = catalogueGuestDesign(id)!;
      expect(guestDesignThemeFor(guest, DEFAULT_EVENT_THEME)).toBe(guest.theme);
      expect(guestDesignThemeFor(guest, darkIncoming)).toBe(guest.theme);
    }
    // Daylight worlds follow the viewer's dark choice.
    const linenDark = designThemeFor("arch-ivory", darkIncoming);
    expect(linenDark.bg).not.toBe(resolveWeddingDesign("arch-ivory").theme.bg);
    expect(contrastRatio(linenDark.ink, linenDark.bg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("Invite35 — quiet countdown line", () => {
  it("parts, and null once begun/invalid (no ghost section)", () => {
    const now = new Date("2027-06-01T12:00:00Z");
    expect(countdownTilesParts("2027-06-18T19:30:00Z", now)).toEqual({
      days: 17, hours: 7, minutes: 30,
    });
    expect(countdownTilesParts("2027-06-01T11:00:00Z", now)).toBeNull();
    expect(countdownTilesParts("not-a-date", now)).toBeNull();
  });
  it("ceremony renders the line, not tiles", () => {
    expect(ceremony).toContain("CeremonyCountdownTiles");
    expect(ceremony).not.toContain("FilmCountdown");
    expect(ceremony).not.toContain("countdownTiles");
  });
});

describe("Invite35 — distinct composition/ritual/material per world", () => {
  it("each world has its own material + opening gesture", () => {
    for (const token of [
      "linenFlap", "BotanicalCorners", "instantPrint",
      "StageArch",
      "PalmHorizon", "LotusLine", "winterSnow",
    ]) {
      expect(css + worlds + sealed + ceremony, token).toContain(token);
    }
    // Old motif layers deleted, not stacked under the scenes.
    for (const dead of ["PressedFlower", "StringLights", "RoseArch", "VelvetPanels", "velvetPanel",
      "mashrabiya", "duskHorizon", "candleGlow", "sparkles"]) {
      expect(css + worlds + sealed + ceremony, dead).not.toContain(dead);
    }
    // Programme is a vertical timeline; chapters are named.
    expect(ceremony).toContain("styles.timeline");
    for (const id of ["programme", "location", "gallery"]) {
      expect(ceremony).toContain(`data-chapter="${id}"`);
    }
    expect(ceremony).toContain("CeremonyClosing");
  });

  it("display faces per world; facts Manrope/Plex; Arabic unspaced", () => {
    expect(css).toContain('"Fraunces"');
    expect(css).toContain('"Playfair Display"');
    expect(css).toContain('"Archivo"');
    expect(css).toContain('"Changa"');
    expect(css).toContain('"Noto Naskh Arabic"');
    expect(css).toContain('"Manrope", "IBM Plex Sans Arabic"');
    expect(css).toMatch(/html\[dir="rtl"\]\) \.names \{[^}]*letter-spacing: 0;/s);
    // Long names wrap by word.
    expect(css).toMatch(/\.names \{[^}]*overflow-wrap: normal;[^}]*word-break: normal;/s);
    // Reduced motion stills every signature move.
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*linenFlapOpening/);
    expect(css).not.toContain("mashrabiya");
  });

  it("fonts are self-hosted woff2 with licence note", () => {
    for (const f of [
      "fraunces-latin-600", "playfair-display-latin-800",
      "archivo-latin-900", "changa-arabic-800",
      "noto-naskh-arabic-arabic-700", "manrope-latin-700",
      "ibm-plex-sans-arabic-arabic-500",
    ]) {
      // Union: deduplicated flat under public/fonts/ (the five
      // lane-overlap files live once); bytes checked in as text
      // in src/lib/fonts/*-b64.ts, materialised by pretest.
      expect(existsSync(`public/fonts/${f}.woff2`), f).toBe(true);
      expect(existsSync(`src/lib/fonts/${f}-b64.ts`), f).toBe(true);
      expect(css).toContain(`/fonts/${f}.woff2`);
      expect(css).not.toContain("/fonts/wedding/");
    }
    expect(read("public/fonts/LICENSES.md")).toContain("OFL-1.1");
  });

  it("skip + returning guest + reply anchor kept", () => {
    expect(ceremony).toContain('state === "opening"');
    expect(ceremony).toContain("ceremonyOpenedKey");
    expect(ceremony).toContain("data-reply-verb");
    expect(ceremony).toMatch(/styles\.replyVerb[\s\S]{0,220}\{dict\.invitationReplyVerb\}/);
    // Preview = published: one component, preview tap only.
    expect(ceremony).toContain("onPreviewTap");
  });
});
