import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { localizedHref } from "@/lib/shared/public-lang";
import { FOUNDING_AMOUNTS } from "@/lib/shared/pricing";

// Lane C ElevenLabs benchmark (2026-12-22): a stranger understands
// in seconds, usage/billing is plain, nothing half-disabled/ghost.
// Defects pinned here: help links dropped the visitor's language
// (EN help -> Arabic-default app entry, since Referrer-Policy is
// no-referrer and the link itself must carry the language), and
// pricing titled its payment steps "today" while the steps say
// paid opening has not begun and no payment destination exists.
describe("lane C pricing/help clarity", () => {
  it("language-carrying hrefs are what help destinations need", () => {
    expect(localizedHref("/studio", "en")).toBe("/studio?lang=en");
    expect(localizedHref("/home#events", "en")).toBe("/home?lang=en#events");
    expect(localizedHref("/solutions", "en")).toBe("/en/solutions");
    expect(localizedHref("/docs", "ar")).toBe("/ar/docs");
  });

  it("help journey, map and API links carry the page language", () => {
    const help = readFileSync("src/app/help/page.tsx", "utf8");
    expect(help).toContain("localizedHref(journey.href, lang)");
    expect(help).not.toContain("href={journey.href}");
    expect(help).toContain('localizedHref("/docs", lang)');
    const map = readFileSync("src/components/trust/PlatformMap.tsx", "utf8");
    expect(map).toContain("localizedHref(d.href, lang)");
    expect(map).not.toContain("href={d.href as string}");
  });

  it("trust section action is a real tap target, not bare text", () => {
    const chrome = readFileSync("src/components/trust/TrustChrome.tsx", "utf8");
    expect(chrome).toMatch(/trust-action[^"]*min-h-11/);
  });

  it("pricing names who it is for in the first screen, both languages", () => {
    const page = readFileSync("src/app/pricing/page.tsx", "utf8");
    expect(page).toContain("One occasion, or every event you organize");
    expect(page).toContain("مناسبة واحدة، أو كل مناسبة بتنظّمها");
  });

  it("payment steps are future-tense while no payment is taken", () => {
    const page = readFileSync("src/app/pricing/page.tsx", "utf8");
    expect(page).not.toContain("How paying works today");
    expect(page).not.toContain("الدفع ماشي إزاي النهاردة");
    expect(page).toContain("How paying will work");
    expect(page).toContain("الدفع هيتم إزاي لما يبدأ");
    expect(page).toContain("no payment is taken here yet");
    expect(page.toLowerCase()).not.toContain("checkout");
  });

  it("amounts and billing units are untouched by this slice", () => {
    expect(FOUNDING_AMOUNTS.map((a) => [a.id, a.amountEgp, a.unit])).toEqual([
      ["entry", 699, "occasion"],
      ["complete", 1999, "occasion"],
      ["done-for-you", 4999, "total"],
      ["organizer", 2999, "event"],
      ["venue", 2499, "month-after-pilot"],
    ]);
  });
});
