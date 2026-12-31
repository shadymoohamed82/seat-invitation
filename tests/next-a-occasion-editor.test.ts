/**
 * Slice A — occasion editor parity (2026-12-16).
 * The six occasions get the wedding section editor (numbered,
 * remove/add, reorder, autosave, live preview) with only the
 * sections their guests actually see, and the guest ceremony
 * honours order/hidden/place/music exactly. Persona-true:
 * baby never counts down; an off section leaves no ghost;
 * content survives removal as a draft.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import {
  moveSectionWithin,
  occasionEditorSections,
  toggleSection,
} from "@/lib/shared/invitation-editor";
import { emptyWeddingFilm } from "@/lib/shared/wedding-film";
import {
  ceremonyFeedFromFilm,
  localizeCeremonyFeed,
  occasionRichFromFeed,
} from "@/lib/shared/ceremony-feed";
import { occasionSections } from "@/components/invite/occasion-ceremony-logic";
import { OCCASION_SETTINGS_KEYS } from "@/components/settings/ceremony-settings-logic";

const read = (p: string) => fs.readFileSync(p, "utf8");

describe("occasion editor section set", () => {
  it("all six occasions edit only guest-visible sections", () => {
    for (const key of OCCASION_SETTINGS_KEYS) {
      const sections = occasionEditorSections(key);
      expect(sections).toContain("programme");
      expect(sections).toContain("location");
      expect(sections).toContain("gallery");
      expect(sections).toContain("music");
      // Invite35/Coherence36: story/details/gifts render on
      // occasion ceremonies, so the host can edit them; hall
      // stays wedding-film only.
      expect(sections).toContain("story");
      expect(sections).not.toContain("hall");
      expect(sections).toContain("details");
      expect(sections).toContain("gifts");
    }
  });
  it("baby welcome has no countdown section; the others do", () => {
    expect(occasionEditorSections("baby-shower")).not.toContain("countdown");
    for (const key of OCCASION_SETTINGS_KEYS.filter((k) => k !== "baby-shower"))
      expect(occasionEditorSections(key)).toContain("countdown");
  });
  it("reorder moves within the visible list, never past a hidden wedding section", () => {
    const visible = occasionEditorSections("birthday");
    const film = { ...emptyWeddingFilm(), sectionOrder: [...visible] };
    const moved = moveSectionWithin(film, "gallery", -1, visible);
    // Visible sequence swapped; stored order keeps every section
    // so wedding-era content is never erased by an occasion move.
    expect(moved.sectionOrder.filter((id) => visible.includes(id))).toEqual([
      "countdown", "programme", "location", "gallery",
      "story", "music", "details", "gifts",
    ]);
    // Ends stay put.
    expect(moveSectionWithin(film, "countdown", -1, visible).sectionOrder)
      .toEqual(film.sectionOrder);
  });
  it("removing keeps content as a draft; adding back restores it", () => {
    const film = {
      ...emptyWeddingFilm(),
      program: [{ time: "19:00", labelEn: "Welcome", labelAr: "الاستقبال" }],
    };
    const removed = toggleSection(film, "programme");
    expect(removed.hiddenSections).toContain("programme");
    expect(removed.program).toHaveLength(1);
    expect(toggleSection(removed, "programme").hiddenSections)
      .not.toContain("programme");
  });
});

describe("guest occasion ceremony honours the editor", () => {
  const facts = {
    photoCount: 3, programmeCount: 2, hasVenue: false,
    countdownLive: true, hasPlace: true,
  };
  it("host order decides programme/location/gallery order", () => {
    expect(occasionSections("birthday", facts, {
      sectionOrder: ["gallery", "location", "programme"],
      hiddenSections: [],
    })).toEqual(["hero", "countdown", "gallery", "location", "programme"]);
  });
  it("removed sections leave no ghost; location exists from a place alone", () => {
    expect(occasionSections("henna", facts, {
      sectionOrder: [], hiddenSections: ["programme", "gallery"],
    })).toEqual(["hero", "countdown", "location"]);
    expect(occasionSections("engagement", { ...facts, hasPlace: false }, {
      sectionOrder: [], hiddenSections: [],
    })).not.toContain("location");
  });
  it("baby never counts down even when the host order asks", () => {
    expect(occasionSections("baby-shower", facts, {
      sectionOrder: ["countdown"], hiddenSections: [],
    })).not.toContain("countdown");
  });
  it("feed projects to occasion rich with order/hidden/note and the gifts chapter", () => {
    const film = {
      ...emptyWeddingFilm(),
      program: [{ time: "19:00", labelEn: "Welcome", labelAr: "الاستقبال" }],
      mapQuery: "Nile Corniche, Cairo",
      locationNoteEn: "Parking beside the gate",
      locationNoteAr: "الركنة جنب البوابة",
      giftsEn: "secret-gift-words",
      sectionOrder: ["gallery", "programme"] as never,
      hiddenSections: ["music"] as never,
    };
    const feed = ceremonyFeedFromFilm(film, "birthday");
    expect(feed).not.toBeNull();
    const rich = occasionRichFromFeed(localizeCeremonyFeed(feed!, "en"));
    expect(rich.programme[0].label).toBe("Welcome");
    expect(rich.mapQuery).toBe("Nile Corniche, Cairo");
    expect(rich.locationNote).toBe("Parking beside the gate");
    expect(rich.sectionOrder).toEqual(["gallery", "programme"]);
    expect(rich.hiddenSections).toEqual(["music"]);
    // Invite35: the gifts chapter reaches the occasion guest.
    expect(rich.gifts).toBe("secret-gift-words");
  });
});

describe("settings + guest wiring (parity, reuse, no duplication)", () => {
  it("occasions use the same editor shell with autosave + live preview", () => {
    const shell = read("src/components/settings/WeddingFilmSection.tsx")
      + read("src/components/settings/InvitationEditorShell.tsx");
    expect(shell).toContain('variant={occasion ? "occasion" : "wedding"}');
    expect(shell).toContain("filmForOccasionSave");
    expect(shell).toContain("<OccasionCeremony");
    expect(shell).toContain("editorAutosaved");
    // No second manual-save occasion form left behind.
    expect(shell).not.toContain("dict.ceremonySave");
  });
  it("editor reuses one component; occasion cover is the name only", () => {
    const editor = read("src/components/settings/InvitationEditor.tsx");
    expect(editor).toContain("occasionEditorSections");
    expect(editor).toContain("moveSectionWithin");
    expect(editor).toContain("editorCoverOccasion");
  });
  it("both guest surfaces pass the rich feed to the occasion ceremony", () => {
    for (const file of [
      "src/components/invite/InviteScreen.tsx",
      "src/components/GeneralLinkForm.tsx",
    ]) {
      const src = read(file);
      expect(src).toContain("occasionRichFromFeed");
      expect(src).toContain("rich={ceremonyFeed ? occasionRichFromFeed");
    }
  });
  it("hidden gallery/music leave no guest ghost in the ceremony", () => {
    const ceremony = read("src/components/invite/OccasionCeremony.tsx");
    expect(ceremony).toContain('hidden.has("gallery")');
    expect(ceremony).toContain('hidden.has("music")');
  });
  it("new copy exists in both languages (purity by dictionary)", () => {
    for (const file of ["src/lib/i18n/en.ts", "src/lib/i18n/ar.ts"]) {
      const dict = read(file);
      expect(dict).toContain("editorCoverOccasion");
      expect(dict).toContain("editorPreviewPrivate");
      expect(dict).toContain("ceremonyShowInCeremonyWhat");
    }
  });
});
