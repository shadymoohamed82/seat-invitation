/**
 * WorldClass39 Lane D — mobile-first rejection pass.
 * Shady's phone verdict is binding: these pin the phone defects the
 * audit found (invented orientation labels, sub-44px compare
 * controls, cropped photo, unexplained disabled builder actions,
 * no photo removal, vision/draw race, one wrong next-step button
 * for every door exception, reason-less offline refusals, stale 3D
 * seat sheet, white editor panels in dark mode). Source pins follow
 * the repo's existing style for client surfaces without a DOM
 * harness; behaviour maths already has its own suites.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) =>
  fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("orientation labels never invent a stage/entrance", () => {
  it("2D zoom chips are gated on the twin boxes", () => {
    const src = read("src/components/SeatMap.tsx");
    expect(src).toContain("zoomedTable && stageBox && zoomedTable.y > 40");
    expect(src).toContain("zoomedTable && entranceBox && zoomedTable.y < 60");
  });
  it("3D labels are gated on resolved twin features", () => {
    const src = read("src/components/hall3d/Hall3DView.tsx");
    expect(src).toContain("resolveTwinFeatures(tables, features)");
    expect(src).toContain("twin.stage && viewMode");
    expect(src).toContain("twin.entrance && (viewMode");
  });
});

describe("photo compare is honest and thumb-sized", () => {
  const src = read("src/components/hall-twin/PhotoTwinCompare.tsx");
  it("photo is never cropped to the twin aspect", () => {
    expect(src).toContain("object-contain");
    expect(src).not.toContain("object-cover");
  });
  it("controls clear 44px and labels never lie at wipe extremes", () => {
    expect(src).toContain("min-h-11");
    expect(src).toContain("h-11 w-full");
    expect(src).toContain("wipe > 8");
    expect(src).toContain("wipe < 92");
  });
  it("hidden twin is inert, not focusable under the photo", () => {
    expect(src).toContain("inert={wipe > 95}");
  });
});

describe("hall builder: no dead ends on a phone", () => {
  const src = read("src/app/halls/new/HallBuilder.tsx");
  it("disabled draw/save say why, beside the button", () => {
    expect(src).toContain("dict.hallDescribeFirst");
    expect(src).toContain("dict.hallNameFirst");
  });
  it("photo can be changed or removed; same file can be re-picked", () => {
    expect(src).toContain("dict.hallChangePhoto");
    expect(src).toContain("dict.hallRemovePhoto");
    expect(src).toContain("e.currentTarget.value = \"\"");
  });
  it("busy vision/save cannot race a redraw or photo swap", () => {
    expect(src).toContain("disabled={busy || !description.trim()}");
    expect(src).toContain("disabled={busy}");
  });
  it("preview keeps honest aspect and fields are 16px (no iOS zoom)", () => {
    expect(src).toContain("object-contain");
    expect(src).not.toContain("object-cover");
    expect(src).toContain("text-base");
  });
});

describe("door exceptions keep their own next step", () => {
  it("notice carries a next-step kind; only unknown-code searches", () => {
    const types = read("src/lib/shared/door-types.ts");
    expect(types).toContain('next?: "search" | "scan"');
    const submit = read("src/components/door/use-door-submit.ts");
    expect(submit).toContain('next: "search"');
    const sections = read("src/components/door/door-scan-sections.tsx");
    expect(sections).toContain("notice.next === \"search\"");
    expect(sections).toContain("dict.doorNextGuest");
  });
  it("offline refusals name their reason and dismiss one by one", () => {
    const shell = read("src/components/door/door-shell.tsx");
    expect(shell).toContain("rejectedReason(entry.lastError, dict)");
    expect(shell).toContain("dismissRejected(entry.operationId)");
    expect(shell).not.toContain("entry.lastError}");
  });
});

describe("3D seat sheet cannot hold a seat that just went", () => {
  const src = read("src/components/hall3d/Hall3DView.tsx");
  it("pending seat is re-derived from current tables", () => {
    expect(src).toContain("pendingSeatNow");
    expect(src).toContain("dict.seatTakenTitle");
  });
  it("Escape closes and focus returns instead of dropping to body", () => {
    expect(src).toContain('"Escape"');
    expect(src).toContain("closePendingSeat");
  });
  it("hint describes 3D, not the 2D zoom-then-tap journey", () => {
    expect(src).toContain("dict.hall3dHint");
    expect(src).not.toContain("dict.mapHint");
  });
});

describe("editor panels survive dark mode", () => {
  it("no plain-white panel; theme surface/ink pair instead", () => {
    const src = read("src/components/CustomVenueEditor.tsx");
    expect(src).not.toContain("bg-white");
    expect(src).not.toMatch(/background:\s*#fff/i); // Product41 transparent on themed ground
    expect(src).toContain("color: theme.ink");
  });
});

describe("guest/organizer hall photo is not a cropped slice", () => {
  it("HallStep keepsake keeps the whole photo", () => {
    const src = read("src/components/invite/HallStep.tsx");
    expect(src).toContain("object-contain");
    expect(src).not.toContain("aspect-[21/9]");
  });
  it("venue photo section: 44px actions, re-pick same file, honest preview", () => {
    const src = read("src/components/new-event/VenuePhotoSection.tsx");
    expect(src).toContain("object-contain");
    expect(src).toContain('e.currentTarget.value = ""');
    expect(src).not.toContain("py-1.5 text-xs");
  });
});

describe("new copy exists in both languages, pure", () => {
  const keys = [
    "hallNameFirst", "hallDescribeFirst", "hallChangePhoto",
    "hallRemovePhoto", "doorNextGuest", "hall3dHint", "hall3dLookHint",
  ] as const;
  it("EN and AR both carry every key", () => {
    for (const k of keys) {
      expect(en[k], `en.${k}`).toBeTruthy();
      expect(ar[k], `ar.${k}`).toBeTruthy();
      expect(/[؀-ۿ]/.test(en[k]), `en.${k} Arabic leak`).toBe(false);
      expect(/[A-Za-z]/.test(ar[k]), `ar.${k} Latin leak`).toBe(false);
    }
  });
});
