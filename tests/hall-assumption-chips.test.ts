/** ATLAS W2-09 — describe-hall assumption chips + stepper/section agreement. */
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
import { renderToString } from "react-dom/server";
import React from "react";
Object.assign(globalThis, { React });
import { parseVenueDescription } from "@/lib/shared/venue-parsing";
import {
  hallAssumptionChips,
  assumptionEditPatch,
  assumptionRemovePatch,
} from "@/lib/shared/hall-assumptions";
import {
  creationStepsFor,
  creationSegmentsFor,
  stepEyebrowFor,
  stepTitleFor,
} from "@/lib/shared/new-event-presets";
import CreationStepper from "@/components/new-event/CreationStepper";
import { getDict } from "@/lib/i18n";

describe("assumption chips — no silent assumptions", () => {
  it("a sparse description chips every drawn default, incl. stage + entrance", () => {
    const p = parseVenueDescription("10 round tables");
    const chips = hallAssumptionChips(p, p.spec);
    const fields = chips.map((c) => c.field);
    for (const f of ["roundTables","seatsPerRound","longTables","vipTables","danceFloor","stagePosition","entrancePosition"])
      expect(fields).toContain(f);
    const by = Object.fromEntries(chips.map((c) => [c.field, c]));
    expect(by.roundTables.kind).toBe("understood");
    expect(by.seatsPerRound.kind).toBe("assumed");
    expect(by.stagePosition.kind).toBe("assumed");
    expect(by.entrancePosition.kind).toBe("assumed");
    // seats for a kind with zero tables draws nothing — no chip
    expect(fields).not.toContain("seatsPerLong");
    // absent features draw nothing and were not asked for — no chip
    expect(fields).not.toContain("screen");
    expect(fields).not.toContain("auctionArea");
    expect(fields).not.toContain("headTable");
  });

  it("features the host named get chips; Arabic description parses the same", () => {
    const p = parseVenueDescription("8 round tables, stage on the left, a screen and an auction area, entrance on the right, head table");
    const fields = hallAssumptionChips(p, p.spec).map((c) => c.field);
    for (const f of ["stagePosition","screen","auctionArea","entrancePosition","headTable"])
      expect(fields).toContain(f);
    const ar = parseVenueDescription("١٠ طاولات دائرية");
    const arChips = hallAssumptionChips(ar, ar.spec);
    expect(arChips.find((c) => c.field === "roundTables")?.kind).toBe("understood");
    expect(arChips.find((c) => c.field === "stagePosition")?.kind).toBe("assumed");
  });

  it("mixed table groups are one chip, not silent scalars", () => {
    const p = parseVenueDescription("six tables of 8 and four tables of 10");
    const chips = hallAssumptionChips(p, p.spec);
    if (p.spec.tableGroups) {
      expect(chips.map((c) => c.field)).toContain("tableGroups");
      expect(chips.map((c) => c.field)).not.toContain("seatsPerRound");
    }
  });

  it("edit patches clamp to the structured-form ranges and redraw inputs", () => {
    const p = parseVenueDescription("10 round tables");
    expect(assumptionEditPatch(p.spec, "roundTables", 999)).toEqual({ roundTables: 30 });
    expect(assumptionEditPatch(p.spec, "roundTables", -3)).toEqual({ roundTables: 0 });
    expect(assumptionEditPatch(p.spec, "vipTables", 99)).toEqual({ vipTables: 4 });
    expect(assumptionEditPatch(p.spec, "danceFloor", false)).toEqual({ danceFloor: false });
    expect(assumptionEditPatch(p.spec, "stagePosition", "left")).toEqual({ stagePosition: "left" });
    expect(assumptionEditPatch(p.spec, "stagePosition", "nonsense")).toBeNull();
    expect(assumptionEditPatch(p.spec, "seatsPerRound", 7)).toEqual({ seatsPerRound: 8 });
  });

  it("remove patches zero/false the feature; non-removable returns null", () => {
    const p = parseVenueDescription("8 round tables and 2 long tables with a dance floor");
    expect(assumptionRemovePatch(p.spec, "longTables")).toEqual({ longTables: 0 });
    expect(assumptionRemovePatch(p.spec, "danceFloor")).toEqual({ danceFloor: false });
    expect(assumptionRemovePatch(p.spec, "vipTables")).toEqual({ vipTables: 0 });
    expect(assumptionRemovePatch(p.spec, "seatsPerRound")).toBeNull();
    expect(assumptionRemovePatch(p.spec, "stagePosition")).toBeNull();
    const chips = hallAssumptionChips(p, p.spec);
    expect(chips.find((c) => c.field === "longTables")?.removable).toBe(true);
    expect(chips.find((c) => c.field === "stagePosition")?.removable).toBe(false);
  });
});

describe("stepper / section agreement", () => {
  const en = getDict("en"), ar = getDict("ar");
  it("ready-hall path has only the steps it visits; custom has four", () => {
    expect(creationStepsFor(false)).toEqual([1, 2]);
    expect(creationStepsFor(true)).toEqual([1, "describe", "review", 2]);
    expect(creationSegmentsFor(2, false)).toEqual(["filled", "filled"]);
    expect(creationSegmentsFor(1, false)).toEqual(["half", "empty"]);
    expect(creationSegmentsFor("review", true)).toEqual(["filled","filled","half","empty"]);
  });
  it("eyebrow numbering agrees with stepper position on both paths", () => {
    expect(stepEyebrowFor(2, en, false)).toBe(en.pickerStepTheme); // Step 2 of 2
    expect(stepEyebrowFor(2, en, true)).toContain("4"); // Step 4 of 4, never back to 2
    expect(stepEyebrowFor(2, ar, true)).toContain("٤");
    for (const dict of [en, ar])
      for (const s of creationStepsFor(true))
        expect(stepTitleFor(s, dict).length).toBeGreaterThan(0);
  });
  it("stepper renders only current-path labels, aria max = path length", () => {
    const ready = renderToString(React.createElement(CreationStepper, {
      step: 2, stepTitle: en.chooseTheme, dict: en, customActive: false,
    }));
    expect(ready).toContain(en.pickYourHall);
    expect(ready).toContain(en.chooseTheme);
    expect(ready).not.toContain(en.customVenueTitle);
    expect(ready).not.toContain(en.checkMapTitle);
    expect(ready).toContain('aria-valuemax="2"');
    const custom = renderToString(React.createElement(CreationStepper, {
      step: "review", stepTitle: en.checkMapTitle, dict: en, customActive: true,
    }));
    expect(custom).toContain(en.customVenueTitle);
    expect(custom).toContain('aria-valuemax="4"');
  });
  it("new copy exists in both languages, pure", () => {
    for (const dict of [en, ar]) {
      expect(dict.assumptionChipsTitle.length).toBeGreaterThan(0);
      expect(dict.assumptionChipsHint.length).toBeGreaterThan(0);
      expect(dict.eventDetailsTitle.length).toBeGreaterThan(0);
      expect(dict.chipRemove.length).toBeGreaterThan(0);
    }
    expect(/[A-Za-z]/.test(ar.assumptionChipsTitle)).toBe(false);
    expect(/[؀-ۿ]/.test(en.assumptionChipsTitle)).toBe(false);
  });
});
