/**
 * Naming consistency (slice C): one destination, one name — and
 * scope-true qualifiers where scopes really differ.
 *
 * - "Guests" is the guests page (/events/[id]/guests). The host
 *   menu item that jumps to the dashboard group is named after
 *   that group, "Guests & replies" — the same words used to lead
 *   to two different places.
 * - Templates have three scope-true names, not four synonyms:
 *   "Templates" (the section), "Ready-made templates" (ours,
 *   the /templates gallery + picker starters), "My templates"
 *   (the account's own). No Event/Starter/Your variants.
 * - /home is "My events" everywhere it is named as a destination
 *   (nav, page title, menu, landing CTA) — not Organizer home /
 *   Your organizer page / مناسباتي beside فعالياتي.
 * - Insider words never reach a person: no "host link", "deputy"
 *   or "claim" in any EN string, no رابط المضيف / النائب /
 *   المطالبة in any AR string. The plain names are management
 *   link / helper link / save to your account. Internal role and
 *   API names are unchanged; routes are unchanged.
 */
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

describe("Guests: two destinations, two names", () => {
  it("menu item matches the dashboard place it shows (S8)", () => {
    expect(en.menuGuests).toBe("Guests & replies");
    expect(ar.menuGuests).toBe("الضيوف والردود");
    expect(en.menuShare).toBe("Share");
    expect(ar.menuShare).toBe("المشاركة");
  });
  it("the guests page keeps its own plain name", () => {
    expect(en.guests).toBe("Guests");
    expect(en.viewGuests).toBe(en.guests);
    expect(ar.viewGuests).toBe(ar.guests);
    expect(en.menuGuests).not.toBe(en.guests);
  });
});

describe("Templates: section / ready-made / mine", () => {
  it("one section name", () => {
    expect(en.templatesTitle).toBe("Templates");
    expect(ar.templatesTitle).toBe("القوالب");
    // S8: Templates is a section inside Share, not a menu label.
    expect("menuTemplates" in en).toBe(false);
  });
  it("ready-made is the only name for ours", () => {
    expect(en.galleryTitle).toBe("Ready-made templates");
    expect(en.homeReadyTemplatesTitle).toBe(en.galleryTitle);
    expect(en.templatesStartersTitle).toBe(en.galleryTitle);
    expect(ar.homeReadyTemplatesTitle).toBe(ar.galleryTitle);
    expect(ar.templatesStartersTitle).toBe(ar.galleryTitle);
  });
  it("mine is the only name for the account's own", () => {
    expect(en.homeTemplatesTitle).toBe("My templates");
    expect(en.templatesYourTitle).toBe(en.homeTemplatesTitle);
    expect(ar.templatesYourTitle).toBe(ar.homeTemplatesTitle);
  });
});

describe("/home: one name", () => {
  it("My events in EN, فعالياتي in AR, everywhere it is named", () => {
    expect(en.homeTitle).toBe("My events");
    expect(en.navOrganizerHome).toBe(en.homeTitle);
    expect(en.organizerHomeTitle).toBe(en.homeTitle);
    expect(en.menuMyEvents).toBe(en.homeTitle);
    expect(ar.navOrganizerHome).toBe(ar.homeTitle);
    expect(ar.organizerHomeTitle).toBe(ar.homeTitle);
    expect(ar.menuMyEvents).toBe(ar.homeTitle);
  });
  it("no organizer-page naming survives in either language", () => {
    for (const v of Object.values(en)) {
      expect(v).not.toMatch(/organizer (home|page)/i);
    }
    for (const v of Object.values(ar)) {
      expect(v).not.toContain("صفحة المنظّم");
    }
  });
});

describe("insider words never reach a person", () => {
  it("EN: no host link / deputy / claim in any string", () => {
    for (const [k, v] of Object.entries(en)) {
      expect(v, `en.${k}`).not.toMatch(/host link|deputy|claiming|claimed/i);
    }
  });
  it("AR: no رابط المضيف / النائب / المطالبة in any string", () => {
    for (const [k, v] of Object.entries(ar)) {
      expect(v, `ar.${k}`).not.toMatch(/رابط المضيف|النائب|المطالبة/);
    }
  });
  it("the plain names are the ones in use", () => {
    expect(en.shareHostLabel).toContain("management link");
    expect(en.shareDeputyLabel).toContain("Helper link");
    expect(en.accountClaim).toContain("account");
    expect(ar.shareHostLabel).toContain("رابط الإدارة");
    expect(ar.shareDeputyLabel).toContain("رابط المساعد");
  });
  it("language purity on the renamed keys", () => {
    const keys = [
      "menuGuests", "viewGuests", "templatesTitle",
      "homeReadyTemplatesTitle", "templatesStartersTitle",
      "templatesYourTitle", "navOrganizerHome",
      "organizerHomeTitle", "shareHostLabel", "shareDeputyLabel",
    ] as const;
    for (const k of keys) {
      expect(en[k], `en.${k}`).not.toMatch(/[\u0600-\u06FF]/);
      expect(ar[k], `ar.${k}`).toMatch(/[\u0600-\u06FF]/);
      expect(ar[k], `ar.${k}`).not.toMatch(/[A-Za-z]{3,}/);
    }
  });
});
