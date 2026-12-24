import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Lane B live defects (2026-12-23): no preselected RSVP answer,
// pricing next action honest + reachable, studio continue not a
// duplicate ghost, sign-in not a marketing wall / dead submit,
// AR warm Egyptian on public surfaces (formal = invitation only).
const read = (p: string) => readFileSync(p, "utf8");

describe("RSVP preselect", () => {
  const form = read("src/components/GeneralLinkForm.tsx");
  it("attending starts unchosen and submit waits for the guest", () => {
    expect(form).toContain("useState<boolean | null>(null)");
    expect(form).not.toContain("useState(true)");
    expect(form).toContain("attending === null");
    expect(form).toContain("aria-pressed={attending === true}");
    expect(form).toContain("aria-pressed={attending === false}");
    expect(form).toContain("dict.chooseReplyFirst");
    // Choice first; party size only for guests who are coming.
    expect(form.indexOf("dict.filmComing")).toBeLessThan(form.indexOf("dict.filmHowMany"));
    expect(form).toContain("{attending === true && (");
  });
});

describe("pricing actions", () => {
  const page = read("src/app/pricing/page.tsx");
  it("start-free action is in the honesty banner, not only after refund", () => {
    const banner = page.indexOf("data-pricing-honesty");
    const firstStart = page.indexOf("copy.start");
    expect(banner).toBeGreaterThan(-1);
    expect(firstStart).toBeGreaterThan(banner);
    expect(firstStart).toBeLessThan(page.indexOf("FOUNDING_AMOUNTS.filter"));
  });
  it("sample link keeps the visitor language; no fake checkout", () => {
    expect(page).toContain('localizedHref("/templates/sample/wedding", lang)');
    expect(page).not.toMatch(/checkout|pay now|ادفع الآن/i);
  });
  it("AR register is warm Egyptian, not formal", () => {
    expect(page).not.toContain("جنيهًا");
    expect(page).not.toContain("ثوانٍ");
    expect(page).not.toContain("شهريًا");
  });
});

describe("studio continue", () => {
  it("no welcome questions to continue through; steps are the journey", () => {
    // Design43: the three-question welcome (with its skip/back
    // labels) is deleted — occasion → names → look → details →
    // share, one step open, summaries are the way back.
    const client = read("src/components/studio/StudioClient.tsx");
    expect(client).not.toMatch(/StudioWelcome|studioWelcomeSkip|setQuestion/);
    for (const anchor of ["studio-occasion", "studio-names",
      "studio-design", "studio-details", "studio-share"]) {
      expect(client).toContain(`anchor="${anchor}"`);
    }
  });
});

describe("signin", () => {
  const form = read("src/app/home/HomeSignInForm.tsx");
  const home = read("src/app/home/page.tsx");
  it("empty password cannot submit into silence", () => {
    expect(form).toContain("!password");
    expect(form).toContain("dict.enterSignInDetailsFirst");
  });
  it("start-free keeps language (account at save, not a wall)", () => {
    expect(home).toContain('localizedHref("/studio", lang)');
  });
});

describe("language register", () => {
  const ar = read("src/lib/i18n/ar.ts");
  it("public AR is warm Egyptian on owned surfaces", () => {
    expect(ar).toContain('filmComing: "هنكون موجودين"');
    expect(ar).toContain('filmCantCome: "مش هنقدر نيجي"');
    expect(ar).not.toContain("تظل لك وحدك");
    expect(ar).not.toContain("يرجى اختيار قاعتك");
    expect(ar).not.toContain("سيظهر اسمك للمضيف");
  });
});
