/**
 * Stage 1 AI — output validator (brief §9e).
 * Pure function, no DB, no model.
 */
import { describe, expect, it } from "vitest";
import { AiError, validateDraft } from "@/features/ai";

const FACTS = {
  eventName: "Annual Dinner",
  venueName: "The Grand Hall",
  dateText: "Friday, March 12, 2027",
  timeText: "7:00 PM",
  year: 2027,
  monthNameEn: "March",
};

describe("validateDraft", () => {
  it("accepts a clean invitation draft (JSON and plain text)", () => {
    const text = "Dear [Guest Name], join us for the Annual Dinner on Friday, March 12, 2027 at 7:00 PM at The Grand Hall. Your seat is waiting.";
    const fromJson = validateDraft(JSON.stringify({ text }), "invitation", "en", FACTS);
    expect(fromJson.text).toContain("[Guest Name]");
    expect(fromJson.sanitized).toBe(false);
    const fromPlain = validateDraft(text, "invitation", "en", FACTS);
    expect(fromPlain.text).toBe(text);
  });

  it("truncates an over-long draft at the last sentence boundary", () => {
    const long = Array.from({ length: 60 }, (_, i) => `Sentence number ${i + 1} is here.`).join(" ");
    const out = validateDraft(`[Guest Name] ${long}`, "reminder", "en", FACTS);
    expect(out.text.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(50);
    expect(out.text.endsWith(".")).toBe(true);
  });

  it("rejects an over-long draft with no sentence boundary (regenerate, never mid-sentence trim)", () => {
    const words = Array.from({ length: 80 }, () => "word").join(" ");
    expect(() => validateDraft(`[Guest Name] ${words}`, "reminder", "en", FACTS)).toThrow(AiError);
  });

  it("truncates an invitation draft over 200 chars at a sentence boundary", () => {
    const text =
      "[Guest Name], join us for the Annual Dinner on Friday, March 12, 2027 at 7:00 PM at The Grand Hall. " +
      "There will be good food and good company and a few surprises along the way for everyone who comes.";
    const out = validateDraft(text, "invitation", "en", FACTS);
    expect(out.text.length).toBeLessThanOrEqual(200);
    expect(out.text.endsWith(".")).toBe(true);
  });

  it("rejects mixed-script output (language purity)", () => {
    expect(() =>
      validateDraft("[Guest Name] Hello there أهلاً بك في الحفل", "invitation", "en", FACTS),
    ).toThrow(AiError);
    expect(() =>
      validateDraft("[اسم الضيف] أهلاً بك Hello friend", "invitation", "ar", FACTS),
    ).toThrow(AiError);
  });

  it("allows host-typed names as purity exceptions", () => {
    const out = validateDraft(
      "[Guest Name] Join us at The Grand Hall on March 12, 2027.",
      "invitation",
      "en",
      FACTS,
    );
    expect(out.text).toContain("The Grand Hall");
  });

  it("allows an Arabic organizer name in an EN draft (EN mirror of the AR sign-off fix)", () => {
    const facts = { ...FACTS, organizerName: "شركة ميريديان" };
    const text =
      "Dear [Guest Name], join us for the Annual Dinner on Friday, March 12, 2027 at 7:00 PM at The Grand Hall. Your seat is waiting. With warmth, شركة ميريديان";
    const out = validateDraft(text, "invitation", "en", facts);
    expect(out.text).toBe(text);
    expect(out.text).toContain("شركة ميريديان");
  });

  it("strips invented contacts and marks sanitized", () => {
    const out = validateDraft(
      "[Guest Name] Join us — call +201001234567 or see https://evil.example for details.",
      "reminder",
      "en",
      FACTS,
    );
    expect(out.text).not.toContain("01001234567");
    expect(out.text).not.toContain("evil.example");
    expect(out.sanitized).toBe(true);
  });

  it("rejects a draft that is empty after stripping", () => {
    expect(() =>
      validateDraft("https://evil.example/x", "reminder", "en", FACTS),
    ).toThrow(AiError);
  });

  it("rejects an invented date (wrong year / wrong month)", () => {
    expect(() =>
      validateDraft("[Guest Name] Join us on March 12, 2028.", "invitation", "en", FACTS),
    ).toThrow(AiError);
    expect(() =>
      validateDraft("[Guest Name] Join us on April 12, 2027.", "invitation", "en", FACTS),
    ).toThrow(AiError);
  });

  it("inserts the literal placeholder when the model dropped it", () => {
    const out = validateDraft("Join us for the Annual Dinner on March 12, 2027.", "invitation", "en", FACTS);
    expect(out.text.startsWith("[Guest Name]")).toBe(true);
  });

  it("removes emoji and collapses exclamation pile-ups to one", () => {
    const out = validateDraft(
      "[Guest Name] What a night!! 🎉 Join us on March 12, 2027!",
      "thank-you",
      "en",
      FACTS,
    );
    expect(out.text).not.toMatch(/🎉/);
    expect(out.text.match(/!/g)?.length ?? 0).toBeLessThanOrEqual(1);
  });

  it("rejects unparseable JSON and wrong shapes", () => {
    expect(() => validateDraft("{not json", "invitation", "en", FACTS)).toThrow(AiError);
    expect(() => validateDraft(JSON.stringify({ nope: 1 }), "invitation", "en", FACTS)).toThrow(AiError);
    expect(() => validateDraft("   ", "invitation", "en", FACTS)).toThrow(AiError);
  });
});

describe("validateDraft — organizer / meal names as purity exceptions (verifier FAIL fix)", () => {
  // Facts for the UX spec's Meridian demo (COPY-AND-UX.md §2.1): the
  // organizer signs off with the Latin name "Meridian Labs" and the
  // venue is the Latin "The Grand Hall" — both host-typed, both stay
  // as typed inside an AR draft.
  const AR_FACTS = {
    eventName: "Meridian Labs Annual Dinner",
    venueName: "The Grand Hall",
    organizerName: "Meridian Labs",
    dateText: "Saturday, March 14, 2027",
    timeText: "7:00 PM",
    year: 2027,
    monthNameEn: "March",
  };

  it("accepts the spec's AR example draft — the Latin 'Meridian Labs' sign-off is not a purity violation", () => {
    const text =
      "عزيزي [اسم الضيف]، الليلة اللي مستنيينها وصلت. ندعوك لقضاء أمسية جميلة معنا — طعام رائع وصحبة أجمل وبعض المفاجآت — يوم السبت ١٤ مارس ٢٠٢٧، الساعة ٧ مساءً في The Grand Hall. مقعدك بانتظارك. اضغط على دعوتك لاختياره. مع أطيب التحيات، Meridian Labs";
    // 244 chars: over the 200-char column, so the validator trims
    // at a sentence boundary — but it must NOT throw for purity.
    const out = validateDraft(text, "invitation", "ar", AR_FACTS);
    expect(out.text.length).toBeLessThanOrEqual(200);
  });

  it("keeps a Latin organizer sign-off whole in a short AR draft", () => {
    const text =
      "عزيزي [اسم الضيف]، الليلة اللي مستنيينها وصلت. ندعوك لقضاء أمسية جميلة معنا يوم السبت ١٤ مارس ٢٠٢٧ في The Grand Hall. مقعدك بانتظارك. مع أطيب التحيات، Meridian Labs";
    const out = validateDraft(text, "invitation", "ar", AR_FACTS);
    expect(out.text).toBe(text);
    expect(out.text).toContain("Meridian Labs");
  });

  it("allows meal names as purity exceptions — and only when they are in the facts", () => {
    const text =
      "عزيزي [اسم الضيف]، ندعوك للعشاء السنوي يوم السبت ١٤ مارس ٢٠٢٧ في The Grand Hall. سيكون هناك Grilled Salmon. مقعدك بانتظارك. Meridian Labs";
    const withMeal = validateDraft(text, "invitation", "ar", {
      ...AR_FACTS,
      mealOptions: ["Grilled Salmon"],
    });
    expect(withMeal.text).toBe(text);
    // The same draft without the meal in the facts is rejected:
    // the exception is scoped to names the event actually carries.
    expect(() => validateDraft(text, "invitation", "ar", AR_FACTS)).toThrow(AiError);
  });
});

describe("validateDraft — placeholder prepend respects the 200-char cap (verifier FAIL fix)", () => {
  it("never returns a 207-char invitation: a 192-char first sentence + prepend is rejected, not shipped over the column", () => {
    // The verifier's probe shape: first sentence exactly 192 chars,
    // whole draft over 200, model dropped the placeholder. Before
    // the fix this validated to 207 chars (192 + 15-char
    // "[Guest Name] — " prepend) — over the invite_text column.
    // Now the re-check after the prepend finds no sentence boundary
    // under 200 chars and rejects for regeneration instead.
    const firstSentence = `${"a ".repeat(96).trim()}.`;
    expect(firstSentence).toHaveLength(192);
    const text = `${firstSentence} Second sentence follows here, with good food and good company tonight.`;
    expect(text.length).toBeGreaterThan(200);
    expect(() => validateDraft(text, "invitation", "en", FACTS)).toThrow(AiError);
  });

  it("a draft that fits after the placeholder prepend is returned whole, within 200 chars", () => {
    const text =
      "Join us for the Annual Dinner on Friday, March 12, 2027 at 7:00 PM at The Grand Hall. Your seat is waiting for you.";
    const out = validateDraft(text, "invitation", "en", FACTS);
    expect(out.text.startsWith("[Guest Name]")).toBe(true);
    expect(out.text.length).toBeLessThanOrEqual(200);
  });
});
