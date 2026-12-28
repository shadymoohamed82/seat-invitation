import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Owner E axe on /events/new: inactive stepper labels failed
// color-contrast (opacity 0.6) and type/hall cards failed
// label-content-name-mismatch (aria-label shorter than visible text).
describe("recovery2 union create axe", () => {
  it("stepper inactive labels use a contrast-safe ink token, not opacity", () => {
    const src = readFileSync("src/components/new-event/CreationStepper.tsx", "utf8");
    expect(src).not.toContain("opacity: current ? 1 : 0.6");
    expect(src).toContain("var(--chrome-ink-2)");
  });
  it("StepShape card buttons take their name from visible text", () => {
    const src = readFileSync("src/components/new-event/StepShape.tsx", "utf8");
    expect(src).not.toContain("aria-label={dict[eventTypeNameKey(key)]}");
    expect(src).not.toContain("aria-label={dict.customVenueCard}");
    // The no-hall button (not the section) must not shorten its name.
    expect(src.match(/aria-label=\{dict\.noHall\}/g)).toHaveLength(1);
  });
});

describe("recovery2 union reply dial reachability", () => {
  it("confirmation-only general-link organizer can reach the dial", () => {
    const section = readFileSync("src/components/settings/SettingsGuestsSection.tsx", "utf8");
    const form = readFileSync("src/components/SettingsForm.tsx", "utf8");
    expect(section).toContain("generalLink");
    expect(section).not.toContain("if (!seatingNow) return null");
    expect(form).toContain('generalLink={event.linkMode === "general"}');
  });
});
