/**
 * Detail30 lane C — guest/hall/door annoyance fixes (fail-first).
 * Lane E audit S1/S2/S3 owned by C + Shady 2026-12-30 detail round:
 * 1. Music never starts on the envelope tap (autoplay-with-sound);
 *    the pill visibly invites Play/Pause, 44px incl. the film pill.
 * 2. Guest field errors wired to the field (aria-invalid/describedby),
 *    field text >=16px (iOS zoom), tel keyboard, dark-safe fields.
 * 3. loading.tsx for invite/door/checkin (content-shaped, not arch card).
 * 4. Seat-hold warns before expiry keeping mm:ss, announced once.
 * 5. Tap-to-open pill text >=12px; guest note not buried in access
 *    disclosure; sticky bars clear the home indicator.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");
const wedding = read("src/components/invite/WeddingCeremony.tsx");
const occasion = read("src/components/invite/OccasionCeremony.tsx");
const film = read("src/components/wedding-film/WeddingFilmSection.tsx");

describe("music: silence by default, pill invites", () => {
  it("open handlers never play audio", () => {
    for (const src of [wedding, occasion, film]) {
      const open = src.slice(src.indexOf("const open"), src.indexOf("const toggleMusic"));
      expect(open).not.toContain(".play()");
    }
  });
  it("pill visible label is Play/Pause and film pill is 44px", () => {
    for (const src of [wedding, occasion, film]) {
      expect(src).toContain("playing ? dict.filmMusicPause : dict.filmMusicPlay");
    }
    expect(film).toMatch(/min-h-11[^"]*rounded-full border px-3\.5 py-2/);
  });
  it("toggle sets a gentle volume before playing", () => {
    expect(wedding).toContain("audio.volume = 0.55");
    expect(occasion).toContain("audio.volume = 0.55");
  });
});

describe("guest fields: errors wired, 16px, right keyboard", () => {
  const general = read("src/components/GeneralLinkForm.tsx");
  const resend = read("src/components/ResendLink.tsx");
  const ask = read("src/components/invite/GuestAsk.tsx");
  const confirm = read("src/components/invite/ConfirmStep.tsx");
  it("general-link name error is inline + aria-wired + 16px + autocomplete", () => {
    expect(general).toContain('aria-invalid={nameError || undefined}');
    expect(general).toContain('aria-describedby={nameError ? "rsvp-name-error" : undefined}');
    expect(general).toContain('id="rsvp-name-error"');
    expect(general).toContain('autoComplete="name"');
    // Invite35 chrome grammar: chrome-input, still 16px.
    expect(general).toMatch(/chrome-input mt-3 min-h-11 w-full px-4 py-3 text-base/);
  });
  it("resend fields 16px, dark-safe, tel keyboard, 44px exits", () => {
    expect(resend).not.toContain("bg-white");
    expect(resend).toContain("text-base");
    expect(resend).toContain('type="tel"');
    expect(resend).toContain('inputMode="tel"');
    expect(resend).toMatch(/recoverBackToChoices[\s\S]{0,0}/);
    expect(resend).toContain("inline-flex min-h-11 items-center");
  });
  it("ask + confirm fields are 16px; meal hint describedby", () => {
    expect(ask).toContain("chrome-input");
    expect(ask).toMatch(/chrome-input[^"]*text-base/);
    expect(confirm).not.toMatch(/rounded-xl border px-4 py-3"/);
    expect(confirm).toContain('id="meal-required-hint"');
  });
});

describe("loading shapes for guest/door routes", () => {
  it("invite + door have loading.tsx (/checkin redirects to /door)", () => {
    for (const p of [
      "src/app/invite/[token]/loading.tsx",
      "src/app/invite/general/[eventId]/loading.tsx",
      "src/app/door/loading.tsx",
    ]) expect(existsSync(p), p).toBe(true);
  });
});

describe("seat hold warning + detail polish", () => {
  const ui = read("src/components/ui.tsx");
  it("hold timer keeps mm:ss in the warning and announces it once", () => {
    expect(ui).toContain("aria-live={urgent ? \"polite\" : undefined}");
    expect(ui).toMatch(/holdOneMinuteLeft\} — \$\{mm\}:\$\{ss\}/);
  });
  it("tap pill text at least 12px", () => {
    const css = read("src/components/invite/wedding-ceremony.module.css");
    // Invite35 tap pill: 0.88rem floor = 14.08px, above the 12px bar.
    expect(css).toContain("font-size: clamp(0.88rem, 3.8vw, 1rem)");
  });
  it("guest note lives outside the access disclosure", () => {
    const confirm = read("src/components/invite/ConfirmStep.tsx");
    expect(confirm.indexOf("anythingWeShouldKnow")).toBeGreaterThan(confirm.indexOf("</details>"));
  });
  it("sticky guest bars clear safe-area", () => {
    for (const p of [
      "src/components/invite/HallStep.tsx",
      "src/components/invite/ConfirmStep.tsx",
      "src/components/invite/InviteScreen.tsx",
    ]) expect(read(p), p).toContain("env(safe-area-inset-bottom)");
  });
  it("door PIN error wired to the field", () => {
    const shell = read("src/components/door/door-shell.tsx");
    expect(shell).toContain('aria-invalid={pinError ? true : undefined}');
    expect(shell).toContain('id="door-pin-error"');
  });
});
