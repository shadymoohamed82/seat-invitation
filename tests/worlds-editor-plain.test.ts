/**
 * Worlds/editor slice C — plain-language doc pin.
 * docs/worlds-editor-plain.md explains locks/flags + account
 * steps to Shady in plain Arabic first, then English, with no
 * jargon left unexplained and no invented price or claim.
 * This test pins that shape so a later edit cannot quietly
 * drop a section, flip the language order, or sneak in a
 * price, a promise, or a secret-looking value. It reads the
 * doc only; it flips no flag and touches no src.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const doc = readFileSync("docs/worlds-editor-plain.md", "utf8");
const arabic = doc.slice(0, doc.indexOf("## English"));
const english = doc.slice(doc.indexOf("## English"));

describe("worlds-editor plain doc — Arabic first, plain sections", () => {
  it("Arabic half comes before the English half", () => {
    expect(doc.indexOf("## الخلاصة الأول")).toBeGreaterThanOrEqual(0);
    expect(doc.indexOf("## الخلاصة الأول")).toBeLessThan(
      doc.indexOf("## English"),
    );
    // The Arabic half is genuinely Arabic, not a stub.
    expect(arabic.match(/[؀-ۿ]/g)?.length ?? 0).toBeGreaterThan(1500);
    expect(english.length).toBeGreaterThan(3000);
  });

  it("carries every plain section in both languages", () => {
    for (const heading of [
      "يعني إيه «قفل» ويعني إيه «مفتاح تشغيل»؟",
      "الأقفال اللي عندنا، واحد واحد",
      "ليه التشغيل على مراحل أحسن من التشغيل مرة واحدة؟",
      "يعني إيه «أقل صلاحية ممكنة»؟",
      "يعني إيه «خطوات حسابات»؟ وليه صاحب الحساب بس؟",
      "ليه البصمة تستنى اسم الموقع الخاص؟",
      "إحنا نخلّص إيه بنفسنا، وإنت تعمل إيه؟",
      "إيه اللي نتعلمه من سهولة Higgsfield؟",
      "إيه اللي مش هيحصل",
    ]) {
      expect(arabic, heading).toContain(heading);
    }
    for (const heading of [
      "Summary first",
      'What "lock" and "flag" mean',
      "Our locks, one by one",
      "Why staged switch-on beats all-at-once",
      'What "least privilege" means',
      'What "account steps" mean, and why only the owner',
      "Why the passkey waits for the custom domain",
      "What we finish ourselves, and what only Shady does",
      "What we learn from Higgsfield's ease",
      "What will not happen",
    ]) {
      expect(english, heading).toContain(heading);
    }
  });

  it("names every staged flag in plain words, all off", () => {
    for (const flag of [
      "ACCESS_LOCK_MODE",
      "AUTH_BETTER_ENABLED",
      "TEAM_WORKSPACES",
      "ORGANIZER_ACCOUNT_AUTHORITY",
      "LINK_LIFETIME_MODE",
      "PHOTO_OBJECT_STORAGE",
    ]) {
      expect(arabic, flag).toContain(flag);
      expect(english, flag).toContain(flag);
    }
    expect(arabic).toContain("كلها مطفية دلوقتي");
    expect(english).toContain("All of them are off today");
  });

  it("explains each technical word where it first appears", () => {
    // Flag, shadow, least privilege, scopes, console, secret,
    // OAuth, passkey, domain, R2 — each with its plain meaning.
    for (const phrase of [
      "مفتاح تشغيل",
      "وضع المراقبة",
      "أقل صلاحية ممكنة",
      "الأذونات",
      "لوحة التحكم",
      "مفاتيح سرية",
      "تفويض",
      "البصمة",
      "اسم الموقع",
      "مخزن الصور",
      "وسيلة دفع",
      "جهازين",
    ]) {
      expect(arabic, phrase).toContain(phrase);
    }
    for (const phrase of [
      "feature flag",
      "Shadow mode",
      "least privilege",
      "scopes",
      "console",
      "secret",
      "OAuth",
      "passkey",
      "domain",
      "R2",
      "payment method",
      "two devices",
    ]) {
      expect(english.toLowerCase(), phrase).toContain(phrase.toLowerCase());
    }
  });

  it("keeps the constants: flags off, no automatic sending, guest/door clean", () => {
    expect(arabic).toContain("مفيش إرسال تلقائي أبداً");
    expect(arabic).toContain("الضيف وفريق الباب");
    expect(english).toContain("No automatic sending, ever");
    expect(english).toContain("Guests and the door team never see a lock");
    // Owner-only reasons stay named: consent, payment, secrets.
    expect(arabic).toContain("الهوية والموافقة");
    expect(arabic).toContain("المفاتيح السرية ما بتسافرش");
    expect(english).toContain("Identity and consent");
    expect(english).toContain("Secrets never travel");
  });

  it("Higgsfield lessons are study-never-copy, all four named", () => {
    expect(arabic).toContain("مش بننسخ شكلها ولا ألوانها ولا");
    expect(english).toContain("we do not copy its shape, colours or words");
    for (const lesson of [
      "شاشة عمل واحدة",
      "قوالب جاهزة تبدأ منها",
      "المعاينة هي النتيجة",
      "اختيارات قليلة وواضحة",
    ]) {
      expect(arabic, lesson).toContain(lesson);
    }
    for (const lesson of [
      "One work screen",
      "Ready templates to start from",
      "Preview is the output",
      "Few, clear choices",
    ]) {
      expect(english, lesson).toContain(lesson);
    }
  });

  it("invents no price, promise, or proof claim", () => {
    // No currency amount in any spelling, Arabic or English.
    expect(doc).not.toMatch(/\$\s?\d|\d\s?\$|€\s?\d|£\s?\d/);
    expect(doc).not.toMatch(/\d+\s*(USD|EGP|dollars?|pounds?|جنيه|دولار)/i);
    expect(doc).not.toMatch(/(USD|EGP)\s*\d+/i);
    // No forever-free / guaranteed / best-in-market style claims,
    // and no invented social proof.
    expect(doc).not.toMatch(
      /free forever|مجاني للأبد|guaranteed|مضمون|الأسرع|الأفضل في السوق|best in (the )?market|fastest/i,
    );
    expect(doc).not.toMatch(/testimonial|شهادة عميل|عملاؤنا يقولون|our customers say/i);
    // The doc says plainly that it states no price.
    expect(arabic).toContain("مفيش سعر مكتوب هنا");
    expect(english).toContain("No price is stated here");
  });

  it("carries no secret-looking value and points at the technical docs", () => {
    expect(doc).not.toMatch(/sk-[A-Za-z0-9]{10,}|re_[A-Za-z0-9]{10,}|GOCSPX-/);
    for (const ref of [
      "docs/flag-on-readiness.md",
      "docs/provider-setup-checklist.md",
      "docs/auth-passkeys-providers.md",
      "docs/object-storage-r2.md",
      "docs/decisions-plain.md",
    ]) {
      expect(doc, ref).toContain(ref);
    }
  });
});
