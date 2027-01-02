import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const count = (s: string, needle: string) => s.split(needle).length - 1;

/**
 * Design40 slices A+B — public-face reframe (plan §3.1–3.2).
 * Category in three lines (celebrations + the people who run
 * them; invitation to door; guests/hall/seats/door in the lede),
 * one two-face artefact (guest seal default / organizer
 * operations), one gold CTA whose words+destination follow the
 * face (/studio is invitation-only, so organizer face starts at
 * /home — never two gold), deletions named: theme from footer
 * (Identity33 supersedes: theme's one placement is the public
 * header, on every public page),
 * in-flow mascot, sample badge, how-it-works section, journey
 * grid, demo door links, gold door icons.
 */
describe("design40 public face: two-face artefact, deletions, one gold", () => {
  const page = read("src/app/page.tsx");
  const artefact = read("src/components/design/TwoFaceArtefact.tsx");
  const landing = page + artefact;

  it("eyebrow/H1/lede name the whole platform EN+AR, purity kept", () => {
    expect(page).toContain("Celebrations, run calmly"); // Product41 eyebrow pill, one line on phones
    expect(page).toContain("مناسبات تُدار بهدوء");
    expect(page).toContain('promiseThin: "from invitation to door."');
    expect(page).toContain('promiseThin: "من الدعوة لحد الباب."');
    expect(page).toContain("Guests need no account and feel the night from the first tap");
    expect(page).toContain("الضيوف من غير حساب، ويحسّوا بالليلة من أول دوسة");
    expect(page).toContain("Companies, conferences and halls");
    expect(page).toContain("شركات ومؤتمرات وقاعات");
  });

  it("artefact defaults to guest face; switch is labelled, pressed-state, keyboard", () => {
    expect(artefact).toContain('useState<Face>("guest")');
    expect(artefact).toContain('role="group"');
    expect(artefact).toContain("aria-label={copy.switchLabel}");
    expect(artefact).toContain("aria-pressed={selected}");
    expect(artefact).toContain('"ArrowLeft"');
    expect(artefact).toContain('"ArrowRight"');
    expect(artefact).toContain("min-h-11"); // tap targets ≥44px
    expect(page).toContain("As a guest");
    expect(page).toContain("As organizer");
    expect(page).toContain("كضيف");
    expect(page).toContain("كمنظّم");
    // Both faces mounted; hidden one leaves the a11y tree.
    expect(artefact).toContain("hidden={organizer}");
    expect(artefact).toContain("hidden={!organizer}");
  });

  it("organizer face: sample-labelled numbers, three rows, no guest names", () => {
    expect(page).toContain("Replies 84 of 120 · Seats set · Door ready");
    expect(page).toContain("الردود ٨٤ من ١٢٠ · المقاعد جاهزة · الباب جاهز");
    expect(page).not.toContain("الردود 84");
    for (const row of ["Guests & replies", "Hall & seats", "Door & team"])
      expect(page).toContain(row);
    expect(count(landing, "data-sample-caption")).toBe(1); // honesty once, under artefact
    expect(page).toContain("A sample night — try both sides; nothing is recorded.");
    expect(page).toContain("ليلة تجريبية — جرّب الناحيتين، ومفيش حاجة بتتسجّل.");
  });

  it("one gold CTA splits by face; quiet sample link; no second gold", () => {
    expect(count(landing, "btn-primary")).toBe(1);
    expect(count(landing, "data-landing-primary")).toBe(1);
    expect(artefact).toContain("organizer ? ctaOrganizerHref : ctaGuestHref");
    expect(page).toContain('ctaGuestHref={localizedHref("/studio", lang)}');
    expect(page).toContain('ctaOrganizerHref={localizedHref("/home", lang)}');
    expect(page).toContain("Start your occasion");
    expect(page).toContain("ابدأ مناسبتك");
    expect(count(landing, "data-demo-guest-cta")).toBe(1);
    expect(count(page, "world-10")).toBe(0); // gold door/journey icons deleted
  });

  it("deletions named: mascot figure, badge, how-section, journey grid, demo door links", () => {
    for (const gone of [
      "SeatMascot", "dict.mascotWelcome", "data-sample-badge",
      "data-how-beats", "howBeats", "data-organizer-journey",
      "organizerJourney", "demoTryGuest", "dict.demoTryOrganizer",
      "landing-secondary-cta",
    ]) expect(landing, gone).not.toContain(gone);
    // Nothing-sent survives once, in the hero subline.
    expect(count(page, "nothing is ever sent for you")).toBe(1);
    expect(page).toContain("مفيش حاجة بتتبعت مكانك أبدًا");
    expect(page.indexOf("nothing is ever sent for you")).toBeLessThan(page.indexOf("<PublicFooter"));
  });

  it("theme toggle in the public header only; doors equal with organizer reuse line", () => {
    // Identity33 (approved boards): theme has ONE placement —
    // the public header. Landing mounts it (brand is identity,
    // not a self-link), the page/footer carry no second toggle.
    const header = read("src/components/design/PublicHeader.tsx");
    const footer = page.slice(page.indexOf("<footer"));
    expect(page).toContain("<PublicHeader");
    expect(page).toContain("brandHome={false}");
    expect(count(header, "<ThemeToggle")).toBe(1);
    expect(page).not.toContain("<ThemeToggle");
    expect(footer).not.toContain("<ThemeToggle");
    expect(count(page, "data-entrance=")).toBe(3); // Product41: my occasion / organize / company-venue
    expect(page).toContain("Your team and halls come back with you.");
    expect(page).toContain("وفريقك وقاعاتك بيرجعوا معاك.");
    expect(page).toContain("Confirmation only is complete.");
    // Semantic headings (Rebuild38): one h1; how-it-works and
    // doors titles are the two h2s; step/door names are h3s
    // (step h3 is one mapped element in source).
    expect(count(page, "<h1")).toBe(1);
    expect(count(page, "<h2")).toBe(1); // delete-first: doors only
    expect(count(page, "<h3")).toBe(3); // 3 doors
  });
});
