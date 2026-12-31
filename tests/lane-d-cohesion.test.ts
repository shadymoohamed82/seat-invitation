/**
 * Lane D cohesion pins (2026-12-29): guest states, door verdicts and
 * hall arrival share one framed-scene grammar. Source-level pins in
 * the house style — the visual proof is the 390 EN/AR screenshot pass.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const read = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), rel), "utf8");

describe("lane D guest/door/hall cohesion", () => {
  it("every guest state screen renders inside the chrome StateFrame with an h1", () => {
    const src = read("src/components/invite/InviteFlowStates.tsx");
    expect(src).toContain("function StateFrame");
    // Invite35 Lane D: one neutral chrome frame — no arch, no
    // diamond-seal loading ghost, neutral loading words.
    expect(src).toContain("chrome-card");
    expect(src).not.toContain("10rem 10rem");
    expect(src).not.toContain("rotate-45");
    expect(src).toContain("dict.invitationOnItsWay");
    expect(src).toContain("<h1");
    // No bare opacity body text on state screens (contrast pair instead).
    expect(src).not.toContain("opacity-80");
    // Exits are 44px+.
    expect(src).toContain("min-h-11");
    expect(src).toContain("min-h-12");
  });

  it("door refusal verdict is hero-size like queued/already-entered", () => {
    const src = read("src/components/door/door-scan-sections.tsx");
    expect(src).toContain(
      'className="break-words text-4xl font-extrabold leading-tight [overflow-wrap:anywhere]">{notice.title}',
    );
    expect(src).not.toContain("text-3xl font-extrabold");
  });

  it("pending-only offline queue is visible in the door sync section", () => {
    const src = read("src/components/door/door-shell.tsx");
    expect(src).toContain("outbox.pending > 0 || outbox.rejected > 0");
  });

  it("hall capacity is one chip with units and the map is framed, not cropped", () => {
    const src = read("src/components/invite/HallStep.tsx");
    expect(src).toContain("tabular-nums");
    expect(src).toContain('outline: "1px solid var(--gold-hairline)"');
    expect(src).toContain("dict.seatsHeldProgress");
  });
});
