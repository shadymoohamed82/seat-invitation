import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The guest invitation carries two buttons whose accessible names
// contain "choose your seat": the hall moment's 3D tap (label + sub
// line) and the primary CTA. An unanchored /choose your seat/i
// selector matches both and Playwright strict mode fails the whole
// screens run (found 2026-12-15, eng-a-ci). The CTA selector must
// stay anchored to the exact name.
describe("verify:screens guest-walk CTA selector", () => {
  it("anchors the choose-your-seat selector to the exact button name", () => {
    const script = readFileSync("scripts/verify-screens.ts", "utf8");
    expect(script).not.toContain('name: /choose your seat/i');
    expect(script.match(/name: \/\^choose your seat\$\/i/g)).toHaveLength(2);
    // Confirm CTA copy is "Confirm" (dict.confirmBooking); the old
    // /confirm booking/i selector timed out the whole run.
    expect(script).not.toContain("name: /confirm booking/i");
    expect(script.match(/name: \/\^confirm\$\/i/g)).toHaveLength(4);
    expect(script).toContain("**/_vercel/insights/**");
  });
});
