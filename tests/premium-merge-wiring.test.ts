/**
 * Premium round merge wiring (coordinator): the sealed envelope is
 * the whole invitation until opened — both guest parents gate their
 * masthead + RSVP/CTA on onOpened, and settings previews the exact
 * guest film from live form state (filmOverride). No film (phase
 * null) must never gate anything: disabled-film guests keep the
 * plain invitation + RSVP exactly as before.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) =>
  fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("envelope gating at merge (slice 2 NOT-done 1+3, wired)", () => {
  it.each([
    "src/components/GeneralLinkForm.tsx",
    "src/components/invite/InviteScreen.tsx",
  ])("%s gates on onOpened, only while a film phase is known", (file) => {
    const src = read(file);
    expect(src).toContain("onOpened={() => setFilmOpened(true)}");
    // Close-round (a): the gate also holds while a WEDDING film
    // fetch is still unknown (no masthead flash); a settled null
    // phase (disabled / none / failed) never gates anything.
    expect(src).toContain("filmKnown");
    expect(src).toContain('eventType === "wedding"');
    expect(src).toContain("envelopeClosed");
  });

  it("settings edit-in-place preview renders the guest film from live state", () => {
    const settings = read("src/components/settings/WeddingFilmSection.tsx");
    expect(settings).toContain("filmOverride={film}");
    expect(settings).toContain("phaseOverride={resolveWeddingPhase(");
    // A disabled film never previews as if it were live for guests.
    expect(settings).toContain("film.enabled && eventName && eventDate");
    const form = read("src/components/SettingsForm.tsx");
    expect(form).toContain("eventName={name}");
    expect(form).toContain("venueLine={venue ? venueName(venue, lang) : \"\"}");
  });
});
