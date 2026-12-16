/**
 * Slice D1+L4 (lifecycle round): duplicate carries ceremony/film
 * settings as a deep copy; occasion hosts edit photos/programme/
 * music in Settings and it feeds the OccasionCeremony shape.
 * Persona-true: adding is the opt-in, showInCeremony=false stays
 * private on the copy too, occasion guests never get the wedding
 * film, other personas are not offered one. No guest data, secret
 * or door credential carries — the film shape holds none.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { useTempDb } from "./setup";
import { createEvent, getEvent } from "@/features/events";
import { duplicateEventWithFilm as duplicateEvent } from "@/app/api/events/[id]/duplicate/duplicate-composition";
import { getWeddingFilm, saveWeddingFilm } from "@/features/wedding-film";
import {
  emptyWeddingFilm,
  filmForDuplicate,
  filmHasContent,
  type WeddingFilm,
} from "@/lib/shared/wedding-film";
import { ceremonyFeedFromFilm, localizeCeremonyFeed } from "@/lib/shared/ceremony-feed";
import {
  addProgrammeRow,
  ceremonySettingsMode,
  filmForOccasionSave,
  removeProgrammeRow,
  updateProgrammeRow,
} from "@/components/settings/ceremony-settings-logic";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

await useTempDb();
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf-8");
const tinyJpeg =
  "data:image/jpeg;base64," +
  Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0, 0xff, 0xd9]).toString("base64");

function richFilm(over: Partial<WeddingFilm> = {}): WeddingFilm {
  return {
    ...emptyWeddingFilm(),
    enabled: true,
    showInCeremony: true,
    designId: "garden-dusk",
    photos: [{ dataUrl: tinyJpeg, captionEn: "By the Nile", captionAr: "على النيل" }],
    program: [{ time: "19:00", labelEn: "Zaffa", labelAr: "الزفة" }],
    musicTrackId: "golden-hour",
    storyEn: "We met in Alexandria.",
    dressEn: "Evening formal",
    mapsUrl: "https://maps.example/hall",
    giftsEn: "Registry words",
    giftLinks: [{ label: "Registry", url: "https://gifts.example/x" }],
    hallChoice: "none",
    phaseMode: "thank-you",
    saveTheDateUntil: "2025-01-01T00:00:00.000Z",
    thankYouEn: "Thank you for coming",
    showCountdown: false,
    ...over,
  };
}

describe("D1 filmForDuplicate: deep copy, date-bound phase resets", () => {
  it("carries design/showInCeremony/photos/programme/music and rebuilds every array", () => {
    const source = richFilm({ showInCeremony: false });
    const copy = filmForDuplicate(source);
    expect(copy.designId).toBe("garden-dusk");
    expect(copy.showInCeremony).toBe(false);
    expect(copy.photos).toEqual(source.photos);
    expect(copy.program).toEqual(source.program);
    expect(copy.musicTrackId).toBe("golden-hour");
    expect(copy.photos).not.toBe(source.photos);
    expect(copy.photos[0]).not.toBe(source.photos[0]);
    expect(copy.program[0]).not.toBe(source.program[0]);
    copy.photos[0].captionEn = "changed";
    expect(source.photos[0].captionEn).toBe("By the Nile");
  });
  it("resets phaseMode/saveTheDateUntil so a copy never opens as thank-you", () => {
    const copy = filmForDuplicate(richFilm());
    expect(copy.phaseMode).toBe("auto");
    expect(copy.saveTheDateUntil).toBeNull();
    expect(copy.thankYouEn).toBe("Thank you for coming"); // words stay, timing resets
  });
});

describe("D1 duplicateEventWithFilm carries the ceremony, scoped to the new event", () => {
  it("copy gets its own film row; editing it never touches the source", async () => {
    const source = await createEvent({
      name: `Henna ${Date.now()}`, date: "2025-06-01T19:00:00",
      venueId: null, linkMode: "general", eventType: "henna",
    });
    await saveWeddingFilm(source.id, richFilm());
    const { event, hostSecret } = await duplicateEvent(source.id, {
      name: "Henna next year", date: "2028-06-01T19:00:00",
    });
    expect(hostSecret).toBeTruthy();
    const copied = await getWeddingFilm(event.id);
    expect(copied?.designId).toBe("garden-dusk");
    expect(copied?.photos).toHaveLength(1);
    expect(copied?.program).toEqual([{ time: "19:00", labelEn: "Zaffa", labelAr: "الزفة" }]);
    expect(copied?.musicTrackId).toBe("golden-hour");
    expect(copied?.phaseMode).toBe("auto");
    expect(copied?.saveTheDateUntil).toBeNull();
    // Independence: rewrite the copy, source stands.
    await saveWeddingFilm(event.id, { ...copied!, photos: [], musicTrackId: null });
    const sourceAfter = await getWeddingFilm(source.id);
    expect(sourceAfter?.photos).toHaveLength(1);
    expect(sourceAfter?.musicTrackId).toBe("golden-hour");
    expect((await getEvent(event.id))?.eventType).toBe("henna");
  });

  it("private draft stays private on the copy; no film = no film row invented", async () => {
    const source = await createEvent({
      name: `Private ${Date.now()}`, date: "2025-06-01T19:00:00",
      venueId: null, linkMode: "general", eventType: "wedding",
    });
    await saveWeddingFilm(source.id, richFilm({ showInCeremony: false }));
    const { event } = await duplicateEvent(source.id, {
      name: "Private copy", date: "2028-06-01T19:00:00",
    });
    const copied = await getWeddingFilm(event.id);
    expect(copied?.showInCeremony).toBe(false);
    expect(ceremonyFeedFromFilm(copied, "wedding")).toBeNull();

    const bare = await createEvent({
      name: `Bare ${Date.now()}`, date: "2025-06-01T19:00:00",
      venueId: null, linkMode: "general",
    });
    const bareCopy = await duplicateEvent(bare.id, {
      name: "Bare copy", date: "2028-06-01T19:00:00",
    });
    expect(await getWeddingFilm(bareCopy.event.id)).toBeNull();
  });
});

describe("L4 ceremony settings mode is persona-true", () => {
  it("wedding edits film, six occasions edit their ceremony, others neither", () => {
    expect(ceremonySettingsMode("wedding", null)).toBe("wedding");
    for (const key of ["engagement", "katb-kitab", "henna", "birthday", "graduation", "baby-shower"]) {
      expect(ceremonySettingsMode(key, null)).toBe("occasion");
    }
    expect(ceremonySettingsMode("conference", null)).toBe("hidden");
    expect(ceremonySettingsMode(null, emptyWeddingFilm())).toBe("hidden");
    // Rich content is never stranded, whatever the label says now.
    expect(ceremonySettingsMode("conference", richFilm())).toBe("legacy");
    expect(filmHasContent(emptyWeddingFilm())).toBe(false);
    expect(filmHasContent(richFilm())).toBe(true);
  });

  it("occasion save forces the wedding-film switch off, preserves stored fields", () => {
    const saved = filmForOccasionSave(richFilm());
    expect(saved.enabled).toBe(false);
    expect(saved.photos).toHaveLength(1);
    expect(saved.giftsEn).toBe("Registry words"); // preserved, not erased
  });

  it("programme editor rows cap at six and edit immutably", () => {
    let program = [{ time: "19:00", labelEn: "A", labelAr: "أ" }];
    program = addProgrammeRow(program);
    program = updateProgrammeRow(program, 1, { time: "21:00", labelEn: "Dinner" });
    expect(program[1]).toEqual({ time: "21:00", labelEn: "Dinner", labelAr: "" });
    for (let i = 0; i < 10; i++) program = addProgrammeRow(program);
    expect(program).toHaveLength(6);
    expect(removeProgrammeRow(program, 0)).toHaveLength(5);
  });

  it("what an occasion host saves feeds OccasionCeremony rich props EN+AR", async () => {
    const event = await createEvent({
      name: `Birthday ${Date.now()}`, date: "2028-06-01T19:00:00",
      venueId: null, linkMode: "general", eventType: "birthday",
    });
    const hostFilm = filmForOccasionSave(richFilm({
      program: [{ time: "20:00", labelEn: "Cake", labelAr: "التورتة" }],
    }));
    const saved = await saveWeddingFilm(event.id, hostFilm);
    expect(saved.ok).toBe(true);
    const feed = ceremonyFeedFromFilm(await getWeddingFilm(event.id), "birthday");
    expect(feed).not.toBeNull();
    const richEn = localizeCeremonyFeed(feed!, "en");
    const richAr = localizeCeremonyFeed(feed!, "ar");
    expect(richEn.photos).toHaveLength(1);
    expect(richEn.programme).toEqual([{ time: "20:00", label: "Cake" }]);
    expect(richAr.programme).toEqual([{ time: "20:00", label: "التورتة" }]);
    expect(richEn.musicSrc).toBe("/music/golden-hour.mp3");
    expect(richEn.mapsUrl).toBe("https://maps.example/hall");
  });
});

describe("L4/D1 wiring + copy purity", () => {
  it("settings section gates wedding-only blocks and renders the programme editor", () => {
    const src = read("src/components/settings/WeddingFilmSection.tsx")
      + read("src/components/settings/InvitationEditorShell.tsx");
    expect(src).toContain("ceremonySettingsMode");
    expect(src).toContain("filmForOccasionSave");
    expect(src).toContain("addProgrammeRow");
    expect(src).toContain("dict.ceremonySettingsTitle");
    expect(src).toContain('mode === "hidden"');
  });
  it("duplicate review discloses the ceremony copy, counts only", () => {
    expect(read("src/components/DuplicateForm.tsx")).toContain("duplicateCeremonyWhat");
    const page = read("src/app/events/[id]/duplicate/page.tsx");
    expect(page).toContain("filmHasContent");
    expect(page).not.toContain("dataUrl");
  });
  it("new keys exist EN+AR, language-pure", () => {
    const keys = [
      "ceremonySettingsTitle", "ceremonySettingsWhat", "ceremonyPhotos",
      "ceremonyShowInCeremony", "ceremonySave", "ceremonySaved",
      "filmProgramme", "filmProgrammeWhat", "filmProgrammeAdd",
      "duplicateCeremony", "duplicateCeremonyWhat",
    ] as const;
    for (const key of keys) {
      expect(en[key], key).toBeTruthy();
      expect(ar[key], key).toBeTruthy();
      expect(en[key]).not.toMatch(/[؀-ۿ]/);
      expect(ar[key]).toMatch(/[؀-ۿ]/);
    }
  });
});
