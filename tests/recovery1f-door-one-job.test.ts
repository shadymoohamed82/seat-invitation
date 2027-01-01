/**
 * P1-F door one-job + bundle margin (REC-1 final Phase 1 slice).
 * Before evidence (390 EN/AR, scratch demo): scan fold showed TWO gold
 * CTAs (scan + search), verdict landed at top≈749px (queued ≈915px,
 * below fold, name-first at 24px reading as success), entered card
 * axe color-contrast on Table/Seat labels, and /door first load
 * 148.8/150 gzip kB with the bare-door picker statically bundled
 * into the night door. Settled semantics are characterised, not
 * changed: PIN header-only, second scan = already-entered with the
 * original time, offline queue under the same operation id.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");
const exists = (p: string) => fs.existsSync(path.join(ROOT, p));

describe("P1-F door one-job", () => {
  it("bare-door picker is a lazy chunk, not in the night door first load", () => {
    expect(exists("src/features/door/lazy-picker.tsx")).toBe(true);
    const lazy = read("src/features/door/lazy-picker.tsx");
    expect(lazy).toContain("lazy(");
    expect(lazy).toContain("Suspense");
    expect(lazy).toContain("./door-picker");
    const idx = read("src/features/door/index.tsx");
    expect(idx).toContain("./lazy-picker");
    expect(idx).not.toContain('from "./door-picker"');
    // Edition mark is marketing chrome on an operational tool.
    expect(read("src/features/door/door-picker.tsx")).not.toContain("EditionMark");
  });

  it("one gold step: scan in QR mode, search only in name-list, detail demotes scan", () => {
    const guest = read("src/components/door/door-guest-sections.tsx");
    expect(guest).toMatch(/isNameList && !selected \? "btn-primary/);
    const scan = read("src/components/door/door-scan-sections.tsx");
    expect(scan).toContain('selected || typeCodeOpen ? "min-h-14 w-full rounded-full border'); // demoted once a guest/code is open
    expect(scan).toContain(': "btn-primary mx-auto block min-h-14');
  });

  it("queued verdict reads QUEUED first at hero size, never as a welcome", () => {
    const scan = read("src/components/door/door-scan-sections.tsx");
    const queuedAt = scan.indexOf('data-door-result=');
    const heroAt = scan.indexOf("dict.doorQueuedTitle", queuedAt);
    const nameAt = scan.indexOf("queuedGuest.guestName", queuedAt);
    expect(heroAt).toBeGreaterThan(queuedAt);
    expect(heroAt).toBeLessThan(nameAt);
    expect(scan.slice(heroAt - 200, heroAt)).toContain("text-4xl");
    expect(read("src/lib/i18n/en.ts")).toContain("doorQueuedTitle:");
    expect(read("src/lib/i18n/ar.ts")).toContain("doorQueuedTitle:");
  });

  it("verdict scrolls into view when it lands; table/seat labels pass contrast", () => {
    const view = read("src/features/door/door-view.tsx");
    expect(view).toContain("data-door-result");
    expect(view).toContain("scrollIntoView");
    const scan = read("src/components/door/door-scan-sections.tsx");
    expect(scan).not.toContain("text-xs font-bold opacity-75");
    // A queued manual entry closes the detail: no second gold
    // check-in inviting a duplicate queue entry under the verdict.
    const actions = read("src/components/door/use-door-guest-actions.ts");
    const queuedAt = actions.indexOf("setQueuedGuest({");
    expect(actions.slice(queuedAt, queuedAt + 400)).toContain("setSelected(null)");
  });

  it("settled door semantics unchanged (characterisation)", () => {
    const submit = read("src/components/door/use-door-submit.ts");
    // Offline: queued under the SAME operation id, never dropped,
    // queued card distinct from admitted.
    expect(submit).toContain("queueCheckIn(clean");
    expect(submit).toContain("operationId)");
    expect(submit).toContain("setQueuedCode(clean)");
    // Second scan: already-entered verdict, original entry time.
    const scan = read("src/components/door/door-scan-sections.tsx");
    expect(scan).toContain("result.alreadyEntered");
    expect(scan).toContain("dict.doorAlreadyIn");
    expect(scan).toContain("result.enteredAt");
    // PIN header-only, never in a URL, anywhere in the door surface.
    const doorSrc = [
      "src/features/door/door-view.tsx",
      "src/components/door/use-door-meta.ts",
      "src/components/door/use-door-submit.ts",
      "src/components/door/use-door-guest-actions.ts",
    ].map(read).join("\n");
    expect(doorSrc).toContain("doorPinHeaders");
    expect(doorSrc).not.toMatch(/[?&]pin=/);
    // No price/lock/registration copy keys on the door surface.
    expect(doorSrc).not.toMatch(/dict\.(price|pricing|lock|register)/);
  });
});
