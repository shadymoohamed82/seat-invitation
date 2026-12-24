/**
 * A11y bypass + general-link preview pins (eng round slice E).
 *
 * 1. Skip link (WCAG 2.4.1): every page had a <main> landmark
 *    but no way for a keyboard user to bypass the header/nav.
 *    The root layout now renders the skip link as the first tab
 *    stop, in the active language, targeting #main-content.
 * 2. General-link OG preview: the wedding default is ONE link
 *    sent to every guest (usually WhatsApp), yet that page had
 *    no OpenGraph image/description while the private invite
 *    did — the couple's first impression was a bare link. The
 *    preview now mirrors the private shape without naming a
 *    guest and without seat/meal/code/price.
 *
 * Source-scan pins follow tests/a11y-labels.test.ts precedent;
 * rendered proof is the slice's screenshot matrix.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import { publicShareMetadata } from "@/lib/shared/seo";

const read = (rel: string) =>
  fs.readFileSync(path.join(__dirname, "..", rel), "utf8");

describe("skip link", () => {
  it("layout renders it first, targeting a focusable wrapper", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain('className="skip-link"');
    expect(layout).toContain('href="#main-content"');
    expect(layout).toContain('id="main-content"');
    expect(layout).toContain("dict.skipToContent");
    // Before the providers/children: it must be the first tab stop.
    // ThemeProvider carries the CSP nonce prop (check3), so match the
    // opening tag name, not the bare "<ThemeProvider>".
    expect(layout).toContain("<ThemeProvider nonce={nonce}>");
    expect(layout.indexOf("skip-link")).toBeLessThan(
      layout.indexOf("<ThemeProvider"),
    );
  });

  it("label exists in both dictionaries, language-pure", () => {
    expect(en.skipToContent).toBe("Skip to content");
    expect(ar.skipToContent.length).toBeGreaterThan(0);
    expect(ar.skipToContent).not.toMatch(/[A-Za-z]/);
  });

  it("is invisible until focus and mirrors under RTL", () => {
    const css = read("src/app/identity.css");
    expect(css).toContain(".skip-link:focus-visible");
    expect(css).toContain("inset-inline-start");
  });
});

describe("settings controls found unlabeled by the screen audit", () => {
  it("venue-change select and numbers-deadline input name themselves", () => {
    expect(read("src/components/settings/SettingsHallSection.tsx")).toContain(
      "aria-label={event.venueId === null ? dict.addHallTitle : dict.venueChangeTitle}",
    );
    expect(read("src/components/SettingsForm.tsx")).toContain(
      "aria-label={dict.numbersDeadline}",
    );
  });

  it("door eyebrows use the verified token pair, not raw gold hex", () => {
    for (const f of [
      "src/features/door/door-picker.tsx",
      "src/components/door/door-scan-sections.tsx",
      "src/app/not-found.tsx",
      "src/components/dashboard/HostGate.tsx",
      "src/components/DuplicateForm.tsx",
    ]) {
      const src = read(f);
      expect(src, f).toContain('className="eyebrow eyebrow-gold"');
      expect(src, f).not.toContain('eyebrow" style={{ color: "#C9A227" }}');
    }
    // The door shell's compact header carries no eyebrow at all
    // (event name is the h1); the stronger invariant there is no
    // raw gold hex in any alpha, hairlines included — tokens only.
    const shell = read("src/components/door/door-shell.tsx");
    expect(shell).not.toContain("eyebrow");
    expect(shell).not.toMatch(/#c9a227/i);
    const picker = read("src/features/door/door-picker.tsx");
    expect(picker).not.toMatch(/#c9a227/i);
  });
});

describe("general-link invitation preview", () => {
  const page = read("src/app/invite/general/[eventId]/page.tsx");

  it("carries OG + Twitter image like the private invite", () => {
    // Market-prep 2026-12-22: the card is built once by
    // publicShareMetadata and spread here — pin the helper's
    // actual returned card (stronger than source literals,
    // which a partial hand-rolled card also satisfied).
    expect(page).toContain("ogCardForOccasion(event.eventType).image"); // Design44 occasion image
    expect(page).toContain("metadataBase");
    const card = publicShareMetadata("en", "Brand", "Title", "Desc");
    expect(card.openGraph).toMatchObject({
      title: "Title", description: "Desc",
      images: [{ url: "/og-seal.png", width: 1200, height: 630 }],
    });
    expect(card.twitter).toMatchObject({
      card: "summary_large_image", title: "Title",
      images: ["/og-seal.png"],
    });
  });

  it("never exposes seat, meal, entry code or price", () => {
    const meta = page.slice(
      page.indexOf("generateMetadata"),
      page.indexOf("export default"),
    );
    expect(meta).not.toMatch(/seat|meal|entryCode|price/i);
  });

  it("unknown ids fall back to the plain title (nothing to enumerate)", () => {
    expect(page).toContain("if (!eventId) return fallback");
    expect(page).toContain("if (!event) return fallback");
  });
});
