/**
 * Invite35 Lane C — system/data/copy/studio.
 * Fail-first: host-typed story/families/dress/doors/parking/
 * children/gifts must reach the occasion renderer through the
 * feed (AUDIT S1 silent drops), copy voice per AUDIT §5 +
 * chapter names, wedding world labels Linen/Kosha/Dusk with
 * designIds unchanged, studio template switch preserves host
 * content, preview theme truth.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { emptyWeddingFilm, type WeddingFilm } from "@/lib/shared/wedding-film";
import {
  ceremonyFeedFromFilm,
  localizeCeremonyFeed,
  occasionRichFromFeed,
} from "@/lib/shared/ceremony-feed";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import {
  defaultStudioDraft,
  repickStudioOccasion,
  studioFilm,
  type StudioDraft,
} from "@/lib/shared/studio-draft";
import { studioLookPatch, studioLookPatterns } from "@/lib/shared/studio-looks";
import { WEDDING_DESIGNS } from "@/lib/shared/wedding-design";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf-8");

function film(over: Partial<WeddingFilm> = {}): WeddingFilm {
  return {
    ...emptyWeddingFilm(),
    enabled: false, // film-off: adding is the opt-in
    familiesEn: "The families of Sara and Omar",
    familiesAr: "عائلتا سارة وعمر",
    storyEn: "We met in Alexandria.",
    storyAr: "تقابلنا في الإسكندرية.",
    doorsTime: "18:30",
    dressEn: "Evening formal",
    dressAr: "ملابس سهرة",
    parkingEn: "Valet at the gate",
    parkingAr: "صفّ عند البوابة",
    childrenEn: "Children welcome",
    childrenAr: "الأطفال مرحب بيهم",
    giftsEn: "A small list, only if you like.",
    giftsAr: "قائمة صغيرة، لو حابين بس.",
    giftLinks: [{ label: "List", url: "https://gifts.example/x" }],
    ...over,
  };
}

describe("no silent drops: occasion renderer receives every host section", () => {
  it.each(["engagement", "birthday", "graduation", "wedding"])(
    "%s: story/families/dress/doors/parking/children/gifts survive feed → localize → occasionRich",
    (occasion) => {
      const feed = ceremonyFeedFromFilm(film(), occasion)!;
      expect(feed).not.toBeNull();
      const rich = occasionRichFromFeed(localizeCeremonyFeed(feed, "en"));
      expect(rich.story).toBe("We met in Alexandria.");
      expect(rich.families).toBe("The families of Sara and Omar");
      expect(rich.dress).toBe("Evening formal");
      expect(rich.doorsTime).toBe("18:30");
      expect(rich.parking).toBe("Valet at the gate");
      expect(rich.children).toBe("Children welcome");
      expect(rich.gifts).toBe("A small list, only if you like.");
      expect(rich.giftLinks).toEqual([{ label: "List", url: "https://gifts.example/x" }]);
      const richAr = occasionRichFromFeed(localizeCeremonyFeed(feed, "ar"));
      expect(richAr.story).toBe("تقابلنا في الإسكندرية.");
      expect(richAr.gifts).toBe("قائمة صغيرة، لو حابين بس.");
    },
  );

  it("gifts-only film is real content (no null feed, no ghost)", () => {
    const feed = ceremonyFeedFromFilm(
      film({
        familiesEn: "", familiesAr: "", storyEn: "", storyAr: "",
        doorsTime: "", dressEn: "", dressAr: "", parkingEn: "",
        parkingAr: "", childrenEn: "", childrenAr: "",
      }),
      "birthday",
    );
    expect(feed).not.toBeNull();
    expect(feed?.giftsEn).toBe("A small list, only if you like.");
  });

  it("privacy unchanged: showInCeremony=false hides gifts too; non-https gift links drop", () => {
    expect(ceremonyFeedFromFilm(film({ showInCeremony: false }), "wedding")).toBeNull();
    const feed = ceremonyFeedFromFilm(
      film({ giftLinks: [
        { label: "bad", url: "javascript:alert(1)" },
        { label: "ok", url: "https://gifts.example/y" },
      ] }),
      "wedding",
    )!;
    expect(feed.giftLinks).toEqual([{ label: "ok", url: "https://gifts.example/y" }]);
    const wire = JSON.stringify(feed);
    for (const key of ["hallChoice", "hallPhoto", "phaseMode", "thankYouEn", "price", "lock"]) {
      expect(feed).not.toHaveProperty(key);
    }
    expect(wire).not.toContain("javascript:");
  });

  it("empty stays empty: no gifts text/links = undefined/[] in rich, never a shell", () => {
    const feed = ceremonyFeedFromFilm(
      film({ giftsEn: "", giftsAr: "", giftLinks: [] }),
      "engagement",
    )!;
    const rich = occasionRichFromFeed(localizeCeremonyFeed(feed, "en"));
    expect(rich.gifts).toBeUndefined();
    expect(rich.giftLinks).toEqual([]);
  });
});

describe("copy voice (AUDIT §5) + chapter names, EN/AR parity", () => {
  it("traditional defaults are gone in both languages", () => {
    const bannedEn = [
      "You are warmly invited", "Your presence completes our joy",
      "A sealed invitation, made for you", "Your presence is the gift",
      "We look forward to seeing you", "Reply to the invitation",
      "request the honour of your company",
      "a joyful evening, not the wedding yet",
    ];
    const bannedAr = [
      "يسعدنا أن ندعوكم", "حضوركم يُكمل فرحتنا",
      "دعوة مختومة، أُعدّت خصيصًا لكم", "وجودكم هو الهدية",
      "نتطلع لرؤيتك", "يتشرفان بدعوتكم", "ولسه مش الفرح",
    ];
    for (const s of bannedEn) expect(JSON.stringify(en)).not.toContain(s);
    for (const s of bannedAr) expect(JSON.stringify(ar)).not.toContain(s);
  });

  it("chapter names: AR as approved, EN mirrors", () => {
    expect(ar.chapterOpen).toBe("افتحوا الليلة");
    expect(ar.chapterUs).toBe("إحنا");
    expect(ar.chapterFlow).toBe("الليلة ماشية إزاي");
    expect(ar.chapterPlace).toBe("مكانكم");
    expect(ar.chapterReply).toBe("قولولنا جايين؟");
    expect(en.chapterOpen).toBe("Open the night");
    expect(en.chapterUs).toBe("Us");
    expect(en.chapterFlow).toBe("How the night goes");
    expect(en.chapterPlace).toBe("Your place");
    expect(en.chapterReply).toBe("Tell us — are you coming?");
    // Existing heading keys speak the same chapter names.
    expect(ar.worldProgrammeTitle).toBe(ar.chapterFlow);
    expect(en.worldProgrammeTitle).toBe(en.chapterFlow);
    expect(ar.worldLocationTitle).toBe(ar.chapterPlace);
    expect(en.worldLocationTitle).toBe(en.chapterPlace);
    expect(ar.filmOurStory).toBe(ar.chapterUs);
    expect(en.filmOurStory).toBe(en.chapterUs);
    expect(ar.invitationReplyVerb).toBe(ar.chapterReply);
    expect(en.invitationReplyVerb).toBe(en.chapterReply);
  });

  it("wedding world labels: Linen / Kosha / Dusk, designIds unchanged", () => {
    expect(WEDDING_DESIGNS.map((d) => d.id)).toEqual([
      "arch-ivory", "garden-dusk", "quiet-line", "winter-arch",
    ]);
    expect(en.designArchIvory).toContain("Linen");
    expect(en.designGardenDusk).toContain("Kosha");
    expect(en.designQuietLine).toContain("Dusk");
    expect(ar.designArchIvory).toContain("الكتّان");
    expect(ar.designGardenDusk).toContain("الكوشة");
    expect(ar.designQuietLine).toContain("المغرب");
  });
});

describe("studio: template switch preserves host content; preview truth", () => {
  function draft(): StudioDraft {
    return {
      ...defaultStudioDraft("wedding", 1),
      name: "Sara & Omar", date: "2027-06-01T19:00",
      place: "The Garden Hall", inviteText: "Come as you are",
      program: [{ time: "19:00", label: "Zaffa" }],
      hiddenSections: ["gallery"],
      linkMode: "private", pickMode: "approval",
    };
  }

  it("occasion re-pick keeps every host-typed field", () => {
    const before = draft();
    const after = repickStudioOccasion(before, "engagement");
    for (const k of ["name", "date", "place", "inviteText", "program",
      "hiddenSections", "linkMode", "pickMode", "coverPhoto"] as const) {
      expect(after[k]).toEqual(before[k]);
    }
    expect(after.occasion).toBe("engagement");
  });

  it("look pick changes only pattern/design identity, film content stands", () => {
    const d = { ...draft(), occasion: "birthday" as const };
    const look = studioLookPatterns("birthday")[1];
    const patched = { ...d, ...studioLookPatch(look, d.designId) };
    const a = studioFilm(d);
    const b = studioFilm(patched);
    expect(b.program).toEqual(a.program);
    expect(b.mapQuery).toBe(a.mapQuery);
    expect(b.hiddenSections).toEqual(a.hiddenSections);
    expect(patched.name).toBe(d.name);
    expect(patched.inviteText).toBe(d.inviteText);
  });

  it("preview follows viewer dark derivation like the guest page (no fixed light theme)", () => {
    const src = read("src/components/studio/StudioPreview.tsx");
    expect(src).toContain("resolvedTheme");
    expect(src).not.toContain("theme={DEFAULT_EVENT_THEME}");
  });
});
