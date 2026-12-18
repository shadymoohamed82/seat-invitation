/**
 * Details Wave 1, Slice 1 — copy bundle (Eng Copy).
 *
 * Evidence: Wave 0 visual report §2.4/§4/§5.1 + details audit
 * H10/H11/H12/S2/S3/S4. One true story per surface:
 * - starter/template preview rows derived from the actual snapshot
 *   (a hall-less wedding starter must not claim "Seating: On" or a
 *   seat cap — Wave 0 §4 contradiction);
 * - "7:00 PM", never "07:00 PM" (audit S4, Wave 0 §4);
 * - meal pairs labelled Meal 1 / Meal 2 EN+AR (audit H10);
 * - "Private link per guest" everywhere (audit H11 term drift);
 * - plurals 0/1/2/11 EN+AR (audit S2);
 * - busy buttons say their verb, never bare "Loading…" (audit S3);
 * - step numerals not duplicated for screen readers (audit S4);
 * - photo copy is benefit copy, not implementation-speak (H12);
 * - guest-row "· 1 seat" never wraps mid-phrase at 390px (Wave 0 §4).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  countCheckins,
  countSeats,
  dicts,
  formatEventTime,
  formatGuestCount,
  formatRulesCount,
  formatSeatCount,
  formatTableCount,
} from "@/lib/i18n";
import {
  templateHallLine,
  templatePreviewRows,
} from "@/lib/shared/template-display";
import { listBuiltinTemplates } from "@/features/templates";
import type { TemplateSnapshot, TemplateSummary } from "@/features/templates";

const en = dicts.en;
const ar = dicts.ar;
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf-8");

function starterSnapshot(key: string): TemplateSnapshot {
  const t = listBuiltinTemplates().find((x) => x.id === `builtin-${key}`);
  if (!t) throw new Error(`starter ${key} missing`);
  return t.snapshot;
}

describe("starter preview tells one true story (Wave 0 §4)", () => {
  it("wedding starter: RSVP-only, ONE general link, name-list door, no hall (persona-true default, design3)", () => {
    const rows = templatePreviewRows(starterSnapshot("wedding"), en, "en");
    const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n");
    // R2-8 (Shady 2026-12-13 19:24): wedding = cinematic invitation
    // + RSVP, one link, seating optional — so the true story is
    // seating off (no hall), no pick/seat-cap rows, general-open row.
    expect(text).toContain(en.templatesPreviewSeatingNoHall);
    expect(text).not.toContain(en.templatesPreviewSeatingOn);
    expect(rows.map(([k]) => k)).not.toContain(en.templatesPreviewPick);
    expect(rows.map(([k]) => k)).not.toContain(en.templatesPreviewSeatCap);
    expect(rows.map(([k]) => k)).toContain(en.templatesPreviewGeneralOpen);
    // Persona-true default (design3): confirmation only, no QR —
    // name-list door; QR stays an explicit opt-in chip.
    expect(text).toContain(en.doorModeNameList);
    expect(text).toContain(en.generalLink);
    expect(text).not.toContain(en.doorModeQr);
    expect(text).not.toContain(en.privatePerGuest);
  });

  it("standing reception + conference starters: same hall-less truth", () => {
    for (const key of ["standing-reception", "conference"]) {
      const rows = templatePreviewRows(starterSnapshot(key), en, "en");
      const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n");
      expect(text, key).not.toContain(en.templatesPreviewSeatingOn);
      expect(rows.map(([k]) => k), key).not.toContain(en.templatesPreviewSeatCap);
      expect(rows.map(([k]) => k), key).not.toContain(en.templatesPreviewPick);
    }
  });

  it("annual dinner starter: seating on, but no seat-cap/general rows for private links", () => {
    const rows = templatePreviewRows(starterSnapshot("annual-dinner"), en, "en");
    const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n");
    expect(text).toContain(en.templatesPreviewSeatingOn);
    expect(text).toContain(en.privatePerGuest);
    expect(rows.map(([k]) => k)).not.toContain(en.templatesPreviewSeatCap);
    expect(rows.map(([k]) => k)).not.toContain(en.templatesPreviewGeneralOpen);
  });

  it("general link WITH a hall keeps its seat-cap row (the cap is real there)", () => {
    const snap: TemplateSnapshot = {
      ...starterSnapshot("annual-dinner"),
      linkMode: "general",
      generalOpen: true,
      seatCap: 4,
    };
    const rows = templatePreviewRows(snap, en, "en");
    expect(rows).toContainEqual([en.templatesPreviewSeatCap, "4"]);
    expect(rows.map(([k]) => k)).toContain(en.templatesPreviewGeneralOpen);
  });

  it("hall with seating off says off, and hides pick/cap rows", () => {
    const base = starterSnapshot("annual-dinner");
    const snap: TemplateSnapshot = {
      ...base,
      hall: base.hall ? { ...base.hall, seatingOff: true } : null,
    };
    const rows = templatePreviewRows(snap, en, "en");
    const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n");
    expect(text).toContain(en.templatesPreviewSeatingOff);
    expect(rows.map(([k]) => k)).not.toContain(en.templatesPreviewPick);
    expect(rows.map(([k]) => k)).not.toContain(en.templatesPreviewSeatCap);
  });

  it("Arabic wedding preview is Arabic-only in its seating row", () => {
    const rows = templatePreviewRows(starterSnapshot("wedding"), ar, "ar");
    const seating = rows.find(([k]) => k === ar.templatesPreviewSeating);
    expect(seating?.[1]).toBe(ar.templatesPreviewSeatingNoHall);
    expect(seating?.[1]).not.toMatch(/[A-Za-z]/);
  });
});

describe("preview look line honesty", () => {
  it("the saved-look line renders only when a look exists", () => {
    const src = read("src/components/TemplatePreview.tsx");
    expect(src).toMatch(/\{look && \(\s*<p[^>]*>\{dict\.templatesPreviewOwnLook\}/);
  });
});

describe("time format (audit S4 / Wave 0 §4)", () => {
  it("English drops the leading zero, keeps 12-hour shape", () => {
    expect(formatEventTime(new Date(2027, 2, 12, 19, 0), "en")).toBe("7:00 PM");
    expect(formatEventTime(new Date(2027, 2, 12, 9, 30), "en")).toBe("9:30 AM");
    expect(formatEventTime(new Date(2027, 2, 12, 12, 0), "en")).toBe("12:00 PM");
    expect(formatEventTime(new Date(2027, 2, 12, 0, 5), "en")).toBe("12:05 AM");
  });

  it("Arabic drops the leading zero too", () => {
    const t = formatEventTime(new Date(2027, 2, 12, 19, 0), "ar");
    expect(t).not.toMatch(/^٠/);
    expect(t).toContain("٧");
  });
});

describe("plurals 0/1/2/11 EN+AR (audit S2)", () => {
  it("guest counts", () => {
    expect([0, 1, 2, 11].map((n) => formatGuestCount(n, "en"))).toEqual([
      "0 guests",
      "1 guest",
      "2 guests",
      "11 guests",
    ]);
    expect([0, 1, 2, 11].map((n) => formatGuestCount(n, "ar"))).toEqual([
      "0 ضيوف",
      "ضيف واحد",
      "ضيفان",
      "11 ضيفاً",
    ]);
  });

  it("seat counts agree between the two helpers, both languages", () => {
    for (const lang of ["en", "ar"] as const) {
      for (const n of [0, 1, 2, 3, 11, 120]) {
        expect(formatSeatCount(n, lang), `${lang} ${n}`).toBe(countSeats(n, lang));
      }
    }
    expect(countSeats(0, "ar")).toBe("0 مقاعد");
    expect(countSeats(1, "en")).toBe("1 seat");
    expect(countSeats(2, "ar")).toBe("مقعدان");
    expect(countSeats(11, "ar")).toBe("11 مقعداً");
  });

  it("table counts", () => {
    expect([0, 1, 2, 11].map((n) => formatTableCount(n, "en"))).toEqual([
      "0 tables",
      "1 table",
      "2 tables",
      "11 tables",
    ]);
    expect([0, 1, 2, 3, 11].map((n) => formatTableCount(n, "ar"))).toEqual([
      "0 طاولات",
      "طاولة واحدة",
      "طاولتان",
      "3 طاولات",
      "11 طاولة",
    ]);
  });

  it("check-in counts", () => {
    expect([0, 1, 2, 11].map((n) => countCheckins(n, "en"))).toEqual([
      "0 check-ins",
      "1 check-in",
      "2 check-ins",
      "11 check-ins",
    ]);
    expect(countCheckins(1, "ar")).toBe("تسجيل دخول واحد");
    expect(countCheckins(2, "ar")).toBe("تسجيلا دخول");
  });

  it("rules counts", () => {
    expect(formatRulesCount(1, 1, 0, "en")).toContain("1 rule");
    expect(formatRulesCount(2, 1, 1, "en")).toContain("2 rules");
    expect(formatRulesCount(0, 0, 0, "en")).toContain("0 rules");
  });

  it("template hall line singularizes tables and seats", () => {
    const base: TemplateSummary = {
      id: "t1",
      name: "T",
      venueName: "The Grand Hall",
      venueId: "grand-hall",
      tables: 1,
      seats: 1,
      meals: [],
      mealsAr: [],
      linkMode: "private",
      pickMode: "instant",
      seatCap: null,
      doorMode: "qr",
      rulesCarried: 0,
      rulesNotCarried: 0,
      sourceEventId: null,
      sourceEventName: null,
      createdAt: "2026-12-09T00:00:00.000Z",
      updatedAt: "2026-12-09T00:00:00.000Z",
    };
    expect(templateHallLine(base, en, "en")).toBe("The Grand Hall · 1 table · 1 seat");
    expect(templateHallLine({ ...base, tables: 10, seats: 120 }, en, "en")).toBe(
      "The Grand Hall · 10 tables · 120 seats",
    );
    expect(templateHallLine({ ...base, tables: 10, seats: 120 }, ar, "ar")).toBe(
      "القاعة الكبرى · 10 طاولات · 120 مقعداً",
    );
    expect(
      templateHallLine({ ...base, venueName: null, venueId: null, tables: 0, seats: 0 }, en, "en"),
    ).toBe(en.templatesNoHall);
  });
});

describe("copy items (audit H10/H11/H12)", () => {
  it("term drift: one name for the private link, both languages", () => {
    expect(en.privatePerGuest).toBe("A link for each guest");
    expect(ar.privatePerGuest).toBe("رابط لكل ضيف");
  });

  it("meal pairs carry a Meal N label in both languages", () => {
    expect(en.mealNumber.replace("{n}", "1")).toBe("Meal 1");
    expect(en.mealNumber.replace("{n}", "2")).toBe("Meal 2");
    expect(ar.mealNumber.replace("{n}", "1")).toBe("الوجبة 1");
    expect(ar.mealNumber.replace(/\{[^}]*\}/g, "")).not.toMatch(/[A-Za-z]/);
    for (const file of [
      "src/components/new-event/EventDetails.tsx",
      "src/components/settings/SettingsDetailsSection.tsx",
    ]) {
      expect(read(file), file).toContain("dict.mealNumber");
    }
  });

  it("photo hint is benefit copy, no implementation-speak", () => {
    expect(en.venuePhotoHint).not.toMatch(/resized|thumbnail/i);
    expect(ar.venuePhotoHint).not.toContain("مصغّرة");
    expect(en.venuePhotoHint).toMatch(/guest/i);
  });
});

describe("busy buttons say their verb (audit S3)", () => {
  it("no bare dict.loading on the copy-owned buttons", () => {
    for (const file of [
      "src/features/door/door-view.tsx",
      "src/features/door/door-picker.tsx",
      "src/components/door/door-shell.tsx",
      "src/components/door/door-scan-sections.tsx",
      "src/components/door/door-guest-sections.tsx",
      "src/components/GeneralLinkForm.tsx",
      "src/components/ResendLink.tsx",
      "src/components/TemplateManageActions.tsx",
      "src/components/invite/ChangeStep.tsx",
      "src/components/new-event/CreatedPanel.tsx",
      "src/components/new-event/StepDescribe.tsx",
      "src/components/new-event/VenuePhotoSection.tsx",
    ]) {
      expect(read(file), file).not.toMatch(/\?\s*dict\.loading\s*:/);
    }
  });

  it("the new pending verbs exist and stay language-pure", () => {
    for (const key of [
      "pendingRegistering",
      "pendingFindingLink",
      "pendingSavingName",
      "pendingDeletingTemplate",
      "pendingSavingChange",
      "pendingNamingDeputy",
    ] as const) {
      expect(en[key], key).toMatch(/…$/);
      expect(ar[key], key).toMatch(/…$/);
      expect(ar[key], key).not.toMatch(/[A-Za-z]/);
      expect(en[key], key).not.toMatch(/[\u0600-\u06FF]/);
    }
  });
});

describe("step numerals + guest-row wrap (audit S4 / Wave 0 §4)", () => {
  it("homepage journey numeral badge is decorative for screen readers", () => {
    // Journey lives in SelfServeJourney (landing dedupe); badge stays decorative there.
    const page = read("src/app/page.tsx");
    expect(page).not.toContain("<SelfServeJourney"); // S2: journey on /home
    const src = read("src/components/SelfServeJourney.tsx");
    expect(src).toMatch(/aria-hidden="true"[\s\S]*?>\s*\{i \+ 1\}/);
  });

  it("guest-row seat phrase cannot wrap mid-phrase", () => {
    const src = read("src/components/guests/GuestListSection.tsx");
    expect(src).toMatch(/whitespace-nowrap[^>]*>\s*· \{countSeats/);
  });
});
