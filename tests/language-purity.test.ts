/**
 * Language purity (v1.3.1 — Shady's rule).
 *
 * The English UI shows English words ONLY; the Arabic UI shows Arabic
 * words ONLY. No mixing anywhere in the UI copy. This test scans both
 * dictionaries and everything that renders in place of dictionary
 * copy, so a mixed string can never come back unnoticed.
 *
 * ALLOWED in the scan (the exceptions Shady set):
 * - Numbers and dates — Latin digits, Arabic-Indic digits (٠-٩) and
 *   the unified date format are not words.
 * - {placeholders} in message templates (remindMessage) — replaced at
 *   render with user data / a URL, never shown as words.
 * - File-format codes: .xlsx / .xls / .xlsb / .ods / .csv / .tsv /
 *   .txt / .pdf / .ics and JPG / PNG / WebP
 *   — technical identifiers, not words (the words around them, like
 *   "Excel" or "CSV", must still be translated). QR is the same
 *   class: the machine-readable code format (design-door-mode §2).
 * - The language toggle itself (EN | عربي) — it must show both, by
 *   design. It is a component, not a dictionary string, so it is not
 *   scanned here; it is covered by the screenshot check instead.
 * - WhatsApp, entry codes, URLs and user-entered data — none of those
 *   live in the dictionaries (WhatsApp is transliterated to واتساب in
 *   the Arabic dictionary; codes and URLs are rendered, not copied).
 * - The brand name "Google" in the AI disclosure (Direction 3, stage
 *   1, D-AI1): the copy spec mandates "Google stays Google in AR
 *   (brand name, allowed exception)" — the disclosure names the
 *   provider, and transliterating it would hide who reviews the
 *   drafts. Only this one brand, only in the AI disclosure keys.
 */
import { describe, expect, it } from "vitest";
import {
  dicts,
  featureLabel,
  formatGuestCount,
  formatRulesCount,
  guestStatusLabel,
  mealDisplayName,
  mealOptionsLine,
  translateKnownMessage,
  VENUE_I18N,
  type Dict,
} from "@/lib/i18n";
import { parseGuestListText } from "@/lib/shared/parse-guest-list";
import { useTempDb, makeEvent } from "./setup";

await useTempDb();

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const LATIN = /[A-Za-z]/;
// Digits in either script are numbers, not words.
const DIGITS = /[0-9٠-٩]/g;
// Template placeholders ({name}, {event}, …) are replaced at render.
const PLACEHOLDERS = /\{[^}]*\}/g;
// File-format codes — technical identifiers, not words. QR is the
// same class: the machine-readable code format (design-door-mode §2
// Arabic confirm line names it: "ورّي رمز الـQR عند الباب").
const FORMAT_CODES = /\.(xlsx|xlsb|xls|ods|csv|tsv|txt|pdf|ics)\b|\b(JPG|PNG|WebP|QR)\b/g;
// Entry-code shapes (QW-XXXX-XX) — code shapes, not words (v2.5, A7:
// the invalid-code message shows the shape as an example, and the
// entry-code input's placeholder IS the shape).
const ENTRY_CODES = /\b[A-Z]{2}-[A-Z0-9]{4}-[A-Z0-9]{2}\b/g;
// Hex colour values (#C9A227) — a machine value shown as a format
// example, not words (Step 4: profileColourHex names the format
// with the gold example in both languages).
const HEX_COLOURS = /#[0-9A-Fa-f]{6}\b/g;
// Brand name "Google" — the AI disclosure ONLY (see the header:
// the copy spec mandates the Latin brand in AR). Nothing else in
// the AR dictionary may carry Latin letters, and the key check in
// stripAllowed enforces that — the exception is not a blanket
// strip of the word from every value.
const BRAND_GOOGLE = /\bGoogle\b/g;
const BRAND_MICROSOFT = /\bMicrosoft\b/g;
// Track B auth: the social sign-in buttons name the providers —
// "Continue with Google/Microsoft" keeps the Latin brand in AR for
// the same reason as the AI disclosure (transliterating hides who
// the account is with). Key-scoped, never a blanket strip.
const GOOGLE_EXCEPTION_KEYS = new Set(["aiWriteDisclosure", "authBetterGoogle"]);
const MICROSOFT_EXCEPTION_KEYS = new Set(["authBetterMicrosoft"]);

function stripAllowed(value: string, key?: string): string {
  // Hex colours first: DIGITS below would eat the numerals inside
  // #C9A227 and leave "#CA", which the hex pattern can no longer match.
  const cleaned = value
    .replace(PLACEHOLDERS, "")
    .replace(HEX_COLOURS, "")
    .replace(DIGITS, "")
    .replace(FORMAT_CODES, "")
    .replace(ENTRY_CODES, "");
  // "Google" is stripped only for the disclosure key. Any other AR
  // value carrying it still fails the purity scan below.
  let out = cleaned;
  if (key !== undefined && GOOGLE_EXCEPTION_KEYS.has(key)) out = out.replace(BRAND_GOOGLE, "");
  if (key !== undefined && MICROSOFT_EXCEPTION_KEYS.has(key)) out = out.replace(BRAND_MICROSOFT, "");
  return out;
}

function assertPure(value: string, dict: Dict, key: string, lang: string): void {
  const cleaned = stripAllowed(value, key);
  if (lang === "en") {
    expect(cleaned, `EN[${key}] mixes Arabic: ${JSON.stringify(value)}`).not.toMatch(ARABIC);
  } else {
    expect(cleaned, `AR[${key}] mixes Latin: ${JSON.stringify(value)}`).not.toMatch(LATIN);
  }
}

describe("dictionary purity", () => {
  it("EN dictionary: no Arabic characters in any string", async () => {
    for (const [key, value] of Object.entries(dicts.en)) {
      assertPure(value, dicts.en, key, "en");
    }
  });

  it("AR dictionary: no Latin letters in any string (minus the allowed codes)", async () => {
    for (const [key, value] of Object.entries(dicts.ar)) {
      assertPure(value, dicts.ar, key, "ar");
    }
  });

  it("the Google exception is scoped to the AI disclosure key only", async () => {
    // The disclosure itself passes with its Latin brand name …
    expect(dicts.ar.aiWriteDisclosure).toContain("Google");
    assertPure(dicts.ar.aiWriteDisclosure, dicts.ar, "aiWriteDisclosure", "ar");
    // … but the same word under any other key is a purity failure —
    // the exception is enforced by the key check, not by a blanket
    // strip of the word from every value.
    expect(() =>
      assertPure("نص عربي من Google", dicts.ar, "someOtherKey", "ar"),
    ).toThrow();
    expect(() =>
      assertPure("نص عربي من Google", dicts.ar, "aiWriteQuotaBody", "ar"),
    ).toThrow();
  });

  it("both dictionaries carry exactly the same keys", async () => {
    expect(Object.keys(dicts.ar).sort()).toEqual(Object.keys(dicts.en).sort());
  });

  it("venue translations are pure in both languages", async () => {
    for (const [id, v] of Object.entries(VENUE_I18N)) {
      assertPure(v.name.en, dicts.en, `venue:${id}.name`, "en");
      assertPure(v.city.en, dicts.en, `venue:${id}.city`, "en");
      assertPure(v.tagline.en, dicts.en, `venue:${id}.tagline`, "en");
      assertPure(v.name.ar, dicts.ar, `venue:${id}.name`, "ar");
      assertPure(v.city.ar, dicts.ar, `venue:${id}.city`, "ar");
      assertPure(v.tagline.ar, dicts.ar, `venue:${id}.tagline`, "ar");
    }
  });
});

describe("guest status badges", () => {
  it("every stored status code renders as a pure word in both languages", async () => {
    for (const status of ["INVITED", "CONFIRMED", "DECLINED", "PENDING_APPROVAL", "ARRIVED"]) {
      assertPure(guestStatusLabel(status, dicts.en), dicts.en, `status:${status}`, "en");
      assertPure(guestStatusLabel(status, dicts.ar), dicts.ar, `status:${status}`, "ar");
    }
    // No raw code ever leaks through, in either language.
    expect(guestStatusLabel("INVITED", dicts.ar)).not.toBe("INVITED");
    expect(guestStatusLabel("PENDING_APPROVAL", dicts.ar)).not.toContain("PENDING");
  });
});

describe("messages produced outside the dictionary", () => {
  // Every English string a producer can hand the UI — the parser, the
  // server and the photo validator. If a producer gains a new message,
  // add it here AND to translateKnownMessage in src/lib/i18n.ts, or
  // the Arabic UI will show the English original again.
  const KNOWN_ENGLISH = [
    // Guest-list parser (src/lib/shared/parse-guest-list.ts).
    "Could not read a name from this line.",
    "This line is only a number — no name found.",
    "Name looks too short — please check it.",
    // Guest-file refusals/warnings (all-inputs B).
    "Guest file is empty.",
    "Guest file expands too large to import safely.",
    "Unsupported guest file format: expected a spreadsheet (.xlsx, .xls, .xlsb, .ods), CSV, TSV or a text list.",
    "That file is damaged and could not be read.",
    "No guests found in that file — check it holds the guest list.",
    "That workbook is password-protected. Remove the password, or export it as CSV, and try again.",
    "That is an Apple Numbers file, which we cannot read yet. In Numbers, export it as Excel (.xlsx) or CSV and try again.",
    "That is a PDF file, not a guest list. Export the list as a spreadsheet or CSV and try again.",
    "That is a photo, not a guest list. Choose a spreadsheet, CSV or text file instead.",
    "Guest file has too many rows (limit 10,000). Split the list and import in parts.",
    "This file has more than one sheet with guests — only the first was read. Import the other sheets separately.",
    "Some columns or very long cells were cut to fit — check the imported rows.",
    "Too many rows — only the first 10,000 lines were read. Paste the rest separately.",
    "This name looks like a spreadsheet formula — check it before saving.",
    "The seats value could not be read — counted as 1 seat.",
    // Guest import, skipped rows (src/app/api/events/[id]/guests/route.ts).
    "The name is empty or unreadable after removing markup — fix it on the review screen.",
    // General-link registration (src/features/guests/guests.ts).
    "General link is closed for this event",
    "This event is full",
    "Event not found",
    // Venue photo (src/lib/photo.ts, src/app/api/venues/[id]/photo/route.ts).
    "No photo was uploaded. Choose a JPG, PNG or WebP image.",
    "That file is not a photo. Please choose a JPG, PNG or WebP image.",
    "That file is not a photo. Please upload a JPG, PNG or WebP image.",
    "That photo is over 5 MB. Please choose a smaller one.",
    "That photo is too big (over 2 MB). Please choose a smaller one.",
    "Could not process this photo.",
    // All-inputs A (src/lib/photo.ts, organizer-logo-server.ts):
    // empty/bomb/format-naming refusals + raised logo source cap.
    "That photo file is empty. Please choose another one.",
    "That photo is too large to open here. Please choose a smaller one.",
    "That DNG file can't be opened here. Please export it as JPG or PNG first.",
    "That HEIC photo could not be opened in this browser. Please export it as JPG or PNG and try again.",
    "That file is over 25 MB. Choose a smaller one.",
    // Custom venue (v2.3): the description parser + the generator.
    "That description is too long — at most 500 characters.",
    "No dance floor fits with this many tables.",
    // v2.5 (A1) refusal reasons — the generator's specific errors.
    "Long tables do not fit beside 17 or more round tables — the five columns fill the room. Use 16 round tables or fewer, or drop the long tables.",
    // v2.24 (F34): the draw-failure notice itself — title, generic
    // why, action. drawHall stores these in English; the render
    // sites translate them, so they must be in this table.
    "We couldn't draw that hall",
    "Check the numbers — the hall may be too big for this version, or the long tables may not fit beside the round ones.",
    "Change the numbers below and draw again.",
    // Step 4 (integration round): the organizer-profile save's
    // server messages (organizer-profiles.ts + sanitize.ts meal
    // schemas). 15 distinct messages reach the client; "Name is too
    // long — at most 120 characters" was already covered above by
    // the guest-import entry, the other 14 are listed here.
    "The brand colour must be a hex colour like #C9A227",
    "That colour is too dark on black — pick a brighter accent",
    "The English name must use English letters — Arabic text would show up in the English invitation.",
    "The Arabic name must use Arabic letters — English text would show up in the Arabic invitation.",
    "Contact is too long — at most 120 characters",
    "Logo is too large — at most 400,000 characters",
    "Logo must be an image data URL",
    "That default hall could not be found — pick it from the list.",
    "A meal option needs a name",
    "A meal option is too long — at most 40 characters",
    "The English meal name must use English letters — Arabic text would show up in the English invitation.",
    "An Arabic meal name is too long — at most 40 characters",
    "The Arabic meal name must use Arabic letters — English text would show up in the Arabic invitation.",
    "Too many meal options (max 8)",
    // Step 4, server-side logo gates (organizer-logo-server.ts):
    // the dimension / type / unreadable refusals, in the editor's
    // own dict sentences.
    "That logo is too small — at least 256 px on the short side, or it turns blurry.",
    "That logo is too wide or too tall to read as a mark — a square-ish image works best.",
    "That file is not an image. Choose a PNG, JPG, WebP or SVG file.",
    "That image could not be read. Try another file.",
  ];

  it("every known English message translates to pure copy in both languages", async () => {
    for (const text of KNOWN_ENGLISH) {
      // The English rendering need not be the identical string (some
      // map to a fuller dict sentence) — it must be pure English.
      assertPure(translateKnownMessage(text, dicts.en), dicts.en, `known-en:${text}`, "en");
      const ar = translateKnownMessage(text, dicts.ar);
      expect(ar, `no Arabic translation for: ${text}`).not.toBe(text);
      assertPure(ar, dicts.ar, `known:${text}`, "ar");
    }
  });

  it("the parser's real warnings translate (no stale copies in this test)", async () => {
    // Each input triggers one of the parser's warnings for real.
    const rows = parseGuestListText(["1234567", "123", "A"].join("\n"));
    const warnings = rows.map((r) => r.warning).filter((w): w is string => !!w);
    expect(warnings).toHaveLength(3);
    for (const w of warnings) {
      assertPure(translateKnownMessage(w, dicts.ar), dicts.ar, `parser:${w}`, "ar");
    }
  });

  it("v2.24 (F34): the draw-failure notice translates whole — title, reason, action", async () => {
    expect(translateKnownMessage("We couldn't draw that hall", dicts.ar)).toBe(
      dicts.ar.customDrawFailed,
    );
    expect(
      translateKnownMessage(
        "Long tables do not fit beside 17 or more round tables — the five columns fill the room. Use 16 round tables or fewer, or drop the long tables.",
        dicts.ar,
      ),
    ).toBe(dicts.ar.hallLongNoFit17);
    expect(
      translateKnownMessage("Change the numbers below and draw again.", dicts.ar),
    ).toBe(dicts.ar.customDrawFailedNext);
  });

  it("v2.24 (F34): a string already in the current dictionary passes through unchanged", async () => {
    // The render sites translate stored errors at render time; most
    // stored errors were translated when they were set. Without this
    // guard an Arabic reason would fall through to the generic
    // message (it matches no English pattern).
    expect(translateKnownMessage(dicts.ar.customDrawFailed, dicts.ar)).toBe(
      dicts.ar.customDrawFailed,
    );
    expect(translateKnownMessage(dicts.ar.customDrawFailedWhy, dicts.ar)).toBe(
      dicts.ar.customDrawFailedWhy,
    );
    expect(translateKnownMessage(dicts.en.customDrawFailed, dicts.en)).toBe(
      dicts.en.customDrawFailed,
    );
  });
});

describe("hall feature labels (v2.23 keys, v2.24 wiring)", () => {
  // SeatMap renders featureLabel() for the visible label, the title
  // and the aria-label — an English label in the AR UI (or an empty
  // dashed box where مزاد should be) is a language-purity failure.
  const ALL: Array<[string, string, string]> = [
    ["STAGE", "Stage", "المسرح"],
    ["DANCE FLOOR", "Dance floor", "حلبة الرقص"],
    ["ENTRANCE", "Entrance", "المدخل"],
    ["AUCTION", "Auction", "مزاد"],
    ["SCREEN", "Screen", "شاشة"],
    ["PERFORMANCE FLOOR", "Performance floor", "ساحة العرض"],
    ["TREES", "Trees", "أشجار"],
    ["PATH", "Path", "ممر"],
    ["COVERED AREA", "Covered area", "منطقة مغطاة"],
  ];
  it.each(ALL)("feature %s reads in both languages", (label, en, ar) => {
    expect(featureLabel(label, dicts.en)).toBe(en);
    expect(featureLabel(label, dicts.ar)).toBe(ar);
    assertPure(featureLabel(label, dicts.en), dicts.en, `feature:${label}`, "en");
    assertPure(featureLabel(label, dicts.ar), dicts.ar, `feature:${label}`, "ar");
  });
  it("an unknown label passes through unchanged, never vanishes", async () => {
    expect(featureLabel("BALCONY", dicts.en)).toBe("BALCONY");
    expect(featureLabel("BALCONY", dicts.ar)).toBe("BALCONY");
  });
});

describe("default meals carry their Arabic name", () => {
  it("an event created without Arabic meal names still reads Arabic", async () => {
    const event = await makeEvent(`Meals ${Date.now()}`);
    expect(event.mealOptions).toEqual(["Meat dish", "Vegetarian dish"]);
    expect(event.mealOptionsAr).toEqual(["طبق لحم", "طبق نباتي"]);
  });

  it("meal names render pure in both languages — the v2.28 duplicate/door leak", async () => {
    // Regression: DuplicateForm rendered "Meat (لحوم)" in BOTH
    // languages, and DoorView rendered the stored meal raw. Both now
    // go through mealDisplayName / mealOptionsLine.
    const en = ["Meat dish", "Vegetarian dish"];
    const ar = ["طبق لحم", "طبق نباتي"];
    for (const meal of en) {
      assertPure(mealDisplayName(en, ar, meal, "en"), dicts.en, `meal-en:${meal}`, "en");
      assertPure(mealDisplayName(en, ar, meal, "ar"), dicts.ar, `meal-ar:${meal}`, "ar");
    }
    expect(mealOptionsLine(en, ar, "en")).toBe("Meat dish · Vegetarian dish");
    expect(mealOptionsLine(en, ar, "ar")).toBe("طبق لحم · طبق نباتي");
    assertPure(mealOptionsLine(en, ar, "en"), dicts.en, "meal-line:en", "en");
    assertPure(mealOptionsLine(en, ar, "ar"), dicts.ar, "meal-line:ar", "ar");
  });
});

describe("guest count words (v1.5 P1-7)", () => {
  it("English: one plural form, numbers always Latin", async () => {
    expect(formatGuestCount(0, "en")).toBe("0 guests");
    expect(formatGuestCount(1, "en")).toBe("1 guest");
    expect(formatGuestCount(2, "en")).toBe("2 guests");
    expect(formatGuestCount(120, "en")).toBe("120 guests");
  });

  it("Arabic: 1 and 2 have their own words, 3–10 the plural, 11+ the accusative", async () => {
    expect(formatGuestCount(0, "ar")).toBe("0 ضيوف");
    expect(formatGuestCount(1, "ar")).toBe("ضيف واحد");
    expect(formatGuestCount(2, "ar")).toBe("ضيفان");
    expect(formatGuestCount(3, "ar")).toBe("3 ضيوف");
    expect(formatGuestCount(10, "ar")).toBe("10 ضيوف");
    expect(formatGuestCount(11, "ar")).toBe("11 ضيفاً");
    expect(formatGuestCount(120, "ar")).toBe("120 ضيفاً");
  });

  it("both languages stay pure in every count form", async () => {
    for (const n of [0, 1, 2, 3, 10, 11, 120]) {
      assertPure(formatGuestCount(n, "en"), dicts.en, `count:${n}`, "en");
      assertPure(formatGuestCount(n, "ar"), dicts.ar, `count:${n}`, "ar");
    }
  });
});

describe("Wave 4 D3 + D4 copy", () => {
  it("numbers-deadline helper says the kitchen gets its final numbers — no garbled 'the product froze'", async () => {
    expect(dicts.en.numbersDeadlineWhy).toBe(
      "After this date and time, meal options and guest seat and meal changes freeze — the kitchen gets its final numbers.",
    );
    expect(dicts.ar.numbersDeadlineWhy).toBe(
      "بعد التاريخ والوقت ده، خيارات الوجبات وتغييرات مقاعد ووجبات الضيوف بتتجمد — والمطبخ بياخد الأعداد النهائية.",
    );
    expect(dicts.en.numbersDeadlineWhy).not.toMatch(/froze|frozen/i);
    expect(dicts.ar.numbersDeadlineWhy).not.toMatch(/جمّده/);
    assertPure(dicts.en.numbersDeadlineWhy, dicts.en, "numbersDeadlineWhy", "en");
    assertPure(dicts.ar.numbersDeadlineWhy, dicts.ar, "numbersDeadlineWhy", "ar");
  });

  it("rules count has a real singular: 1 rule, 0 rules, 2 rules (EN + AR)", async () => {
    expect(formatRulesCount(0, 0, 0, "en")).toBe("0 rules — 0 hard, 0 soft");
    expect(formatRulesCount(1, 1, 0, "en")).toBe("1 rule — 1 hard, 0 soft");
    expect(formatRulesCount(2, 1, 1, "en")).toBe("2 rules — 1 hard, 1 soft");
    expect(formatRulesCount(0, 0, 0, "ar")).toBe("0 قواعد — 0 ملزمة، 0 تفضيلية");
    expect(formatRulesCount(1, 1, 0, "ar")).toBe("قاعدة واحدة — 1 ملزمة، 0 تفضيلية");
    expect(formatRulesCount(2, 1, 1, "ar")).toBe("2 قواعد — 1 ملزمة، 1 تفضيلية");
    for (const n of [0, 1, 2]) {
      assertPure(formatRulesCount(n, 1, 0, "en"), dicts.en, `rulesCount:${n}`, "en");
      assertPure(formatRulesCount(n, 1, 0, "ar"), dicts.ar, `rulesCount:${n}`, "ar");
    }
  });
});
