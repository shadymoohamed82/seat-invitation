/**
 * Identity34 invitations lane: one celebration identity on the
 * guest surfaces (board 05). The action is the platform lime on
 * every occasion (gold = wedding seal accent only); names, date,
 * place, countdown and reply come before hero imagery so the
 * reply is never buried; working-step headings speak the one
 * sans voice (Montserrat/Cairo), serif kept for names, the
 * addressee, invite words and captions; Arabic tracking zero
 * with line-height air on facts.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const wedding = read("src/components/invite/WeddingCeremony.tsx");
const occasion = read("src/components/invite/OccasionCeremony.tsx");
const sealed = read("src/components/invite/WeddingSealedEnvelope.tsx");
const css = read("src/components/invite/wedding-ceremony.module.css");
const inviteScreen = read("src/components/invite/InviteScreen.tsx");

describe("Identity34 invitations — one action, facts before photo", () => {
  it("wedding tap + reply wear the seal gold inside the art", () => {
    expect(css).toMatch(
      /\.envelope \.tapPill,\s*\.replyVerb \{[^}]*background: var\(--ceremony-gold, var\(--w-accent\)\);[^}]*color: #2a1d13;/s,
    );
    expect(css).toMatch(/\.sealWax \{[^}]*background: var\(--ceremony-gold\);/s);
  });

  it("occasion tap + reply are occasion-accent filled", () => {
    expect(occasion).toContain("background: config.accentText");
  });

  it("sticky guest reply wears the invitation world and stays sticky", () => {
    // Rebuild38 lane D supersedes the lime pin: template worlds
    // are independent of platform identity, so the reply fill is
    // the theme's own deep accent (world-cta, AA-proven), never
    // platform lime inside the art.
    expect(inviteScreen).toContain("fixed inset-x-4 z-30"); // WorldClass39: reply visible in first screen, never sticky-after-content
    expect(inviteScreen).toContain("worldCtaStyle(theme)");
    expect(inviteScreen).not.toMatch(/className=(?:"|`)[^"`]*night-cta-gold/);
  });

  it("date/countdown/reply render before the hero photo (wedding)", () => {
    const date = wedding.indexOf('data-part="date-block"');
    const reply = wedding.indexOf("data-reply-verb");
    const photo = wedding.indexOf('data-part="photo"');
    expect(date).toBeGreaterThan(-1);
    expect(reply).toBeGreaterThan(date);
    expect(photo).toBeGreaterThan(reply);
  });

  it("date/countdown/reply render before the hero photo (occasions)", () => {
    const date = occasion.indexOf("dateLine}</bdi>");
    const reply = occasion.indexOf("data-reply-verb");
    const photo = occasion.indexOf('data-part="photo"');
    expect(date).toBeGreaterThan(-1);
    expect(reply).toBeGreaterThan(date);
    expect(photo).toBeGreaterThan(reply);
  });

  it("sealed tap pill cannot clip its label", () => {
    expect(sealed).not.toContain("tapPill} eyebrow");
    expect(css).not.toMatch(/\.tapPill \{[^}]*white-space: nowrap;/s);
    expect(css).toContain("text-wrap: balance");
  });

  it("working-step headings use the one sans voice, not serif", () => {
    for (const f of [
      "ConfirmStep", "ChangeStep", "HallStep", "EntryCard",
      "StatusScreens", "WaitingForApproval", "GuestAsk",
      "HallInviteMoment",
    ]) {
      const src = read(`src/components/invite/${f}.tsx`);
      expect(src, f).not.toMatch(/<h[123][^>]*font-serif/);
    }
    const general = read("src/components/GeneralLinkForm.tsx");
    expect(general).not.toContain("font-serif text-2xl");
    expect(general).toContain("text-xl font-extrabold tracking-tight\">{dict.registerName}");
  });

  it("Arabic facts: zero tracking, line-height air; dates not serif", () => {
    expect(css).toMatch(/html\[dir="rtl"\]\) \.dateBold \{[^}]*letter-spacing: 0;/s);
    expect(css).toMatch(/html\[dir="rtl"\]\) \.venueLine \{[^}]*line-height: 1\.7;/s);
    expect(occasion).not.toContain("font-serif text-base font-semibold");
    expect(occasion).not.toContain("font-serif text-xl font-semibold");
  });
});
