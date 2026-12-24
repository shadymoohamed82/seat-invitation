/**
 * Shape S4 — Studio as Create heart (plan §4.5/§5/§6 S4).
 * Checks before code: 5-step rhythm occasion→names→look→details→
 * share, preview one tap, chips = defaults truth, three-question
 * newcomer entry landing in the real draft, three named design
 * directions, draft claim on signup, hand-touched settings survive
 * re-pick, combination row 1 guest truth, no canvas/generated imagery.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { STUDIO_GUIDE_STEPS, studioGuideState } from "@/lib/shared/studio-guide";
import {
  claimPlan,
  defaultStudioDraft,
  repickStudioOccasion,
  studioCreateBody,
  studioDefaultChips,
  studioDirectionIds,
  studioPreviewEvent,
} from "@/lib/shared/studio-draft";
import { WEDDING_DESIGNS } from "@/lib/shared/wedding-design";
import { getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const NOW = Date.parse("2026-12-19T12:00:00Z");
const client = read("src/components/studio/StudioClient.tsx");

describe("step rhythm occasion→names→look→details→share", () => {
  it("is exactly the five steps, anchored in order in the client", () => {
    expect(STUDIO_GUIDE_STEPS.map((s) => s.id)).toEqual([
      "occasion", "names", "look", "details", "share",
    ]);
    const at = STUDIO_GUIDE_STEPS.map((s) => client.indexOf(`anchor="${s.anchor}"`));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("guide points names→look→details→share as the draft fills", () => {
    const base = defaultStudioDraft("wedding", NOW);
    expect(studioGuideState(base).next).toBe("names");
    const named = { ...base, name: "Layla & Omar" };
    expect(studioGuideState(named).next).toBe("look");
    const looked = { ...named, designId: "quiet-line" as const };
    expect(studioGuideState(looked).next).toBe("details");
    const detailed = { ...looked, date: "2027-06-12T19:00" };
    expect(studioGuideState(detailed).next).toBe("share");
  });

  it("preview is one tap away on a phone and sticky on desktop", () => {
    expect(client).toContain("data-studio-preview-tap");
    // Design42: the column lives in StudioPreviewColumn, which
    // the client renders in the same grid cell.
    expect(client).toContain("<StudioPreviewColumn");
    const column = read("src/components/studio/StudioPreviewColumn.tsx");
    expect(column).toContain('id="studio-preview"');
    expect(column).toContain("lg:sticky");
    expect(column).toContain("order-first");
  });
});

describe("three design directions with their names", () => {
  it("exactly three, suggested first, winter edition behind more", () => {
    for (const occasion of ["wedding", "engagement", "birthday", "graduation"] as const) {
      const ids = studioDirectionIds(occasion);
      expect(ids).toHaveLength(3);
      expect(new Set(ids).size).toBe(3);
      expect(ids).not.toContain("winter-arch");
      for (const id of ids) {
        const design = WEDDING_DESIGNS.find((d) => d.id === id)!;
        expect(getDict("en")[design.nameKey].trim()).not.toBe("");
        expect(getDict("ar")[design.nameKey].trim()).not.toBe("");
      }
    }
    expect(studioDirectionIds("wedding")[0]).toBe("arch-ivory");
    expect(client).toContain("studioMoreLooks");
  });
});

describe("hand-touched settings survive re-pick", () => {
  it("a hand-chosen look, names, date, link and reply all stand", () => {
    const draft = {
      ...defaultStudioDraft("wedding", NOW),
      designId: "quiet-line" as const, name: "Layla & Omar",
      date: "2027-06-12T19:00", place: "Palm Court",
      linkMode: "private" as const, pickMode: "approval" as const,
    };
    const moved = repickStudioOccasion(draft, "birthday");
    expect(moved.occasion).toBe("birthday");
    expect(moved.designId).toBe("quiet-line");
    expect(moved.name).toBe("Layla & Omar");
    expect(moved.date).toBe(draft.date);
    expect(moved.linkMode).toBe("private");
    expect(moved.pickMode).toBe("approval");
  });

  it("an untouched suggestion follows the new occasion world", () => {
    const moved = repickStudioOccasion(defaultStudioDraft("wedding", NOW), "graduation");
    expect(moved.designId).toBe("quiet-line");
    expect(moved.patternId).toBeNull();
  });
});

describe("chips = defaults truth", () => {
  it("chips match the creation body exactly (row 1: confirmation only)", () => {
    const draft = { ...defaultStudioDraft("wedding", NOW), name: "Layla & Omar", date: "2027-06-12T19:00" };
    const chips = studioDefaultChips(draft);
    expect(chips.map((c) => c.id)).toEqual(["hall", "meals", "door", "link", "reply"]);
    const body = studioCreateBody(draft, getDict("en"), "en") as Record<string, unknown>;
    expect(JSON.stringify(body)).toContain("name-list");
    expect(chips.find((c) => c.id === "door")!.labelKey).toBe("chipConfirmationOnly");
    expect(chips.find((c) => c.id === "hall")!.labelKey).toBe("chipHallNone");
    expect(chips.find((c) => c.id === "link")!.flips).toBe("linkMode");
    expect(chips.find((c) => c.id === "reply")!.flips).toBe("pickMode");
    // Flipping a chip dial is reflected in the next chip truth.
    const flipped = studioDefaultChips({ ...draft, linkMode: "private", pickMode: "approval" });
    expect(flipped.find((c) => c.id === "link")!.labelKey).not.toBe(
      chips.find((c) => c.id === "link")!.labelKey);
    expect(flipped.find((c) => c.id === "reply")!.labelKey).not.toBe(
      chips.find((c) => c.id === "reply")!.labelKey);
    expect(read("src/components/studio/StudioChips.tsx")).toContain("studioDefaultChips");
    expect(client).toContain("StudioChips");
  });

  it("guest preview carries no ghost hall/QR/internal copy (row 1)", () => {
    // S-B: preview event feeds the real guest renderer.
    const model = studioPreviewEvent(
      { ...defaultStudioDraft("wedding", NOW), name: "Layla & Omar" }, "Sample");
    expect(model.name).toBe("Layla & Omar");
    const preview = read("src/components/studio/StudioPreview.tsx")
      .replace(/\/\*[\s\S]*?\*\//g, "");
    expect(preview).not.toMatch(/qr|price|lock|register/i);
  });
});

describe("three-question newcomer entry + claim", () => {
  const welcome = read("src/components/studio/StudioWelcome.tsx");

  it("one question per screen, skippable, answers land in real draft", () => {
    expect(welcome).toContain("data-studio-welcome");
    expect(welcome).toContain("studioWelcomeOccasion");
    expect(welcome).toContain("studioWelcomeNames");
    expect(welcome).toContain("studioWelcomeWhen");
    expect(welcome).toContain("studioWelcomeSkip");
    // Answers write the same draft setters the Studio edits.
    expect(client).toContain("StudioWelcome");
    expect(welcome).not.toMatch(/fetch\(|api\//);
  });

  it("welcome copy is plain and language-pure, teddy nameless", () => {
    for (const lang of ["en", "ar"] as const) {
      const d = getDict(lang);
      const copy = [d.studioWelcomeOccasion, d.studioWelcomeNames,
        d.studioWelcomeWhen, d.studioWelcomeSkip, d.studioWelcomeDone].join(" ");
      expect(copy).not.toMatch(/qr|price|lock|register|سعر|قفل/i);
      if (lang === "en") expect(copy).not.toMatch(/[؀-ۿ]/);
      else expect(copy).not.toMatch(/[A-Za-z]/);
    }
  });

  it("draft claim: signed out signs in and returns, signed in creates", () => {
    expect(claimPlan(true)).toEqual({ action: "create" });
    const out = claimPlan(false);
    expect(out.action).toBe("signin");
    if (out.action === "signin") expect(out.href).toContain("studio");
  });

  it("no canvas, no generated imagery anywhere in the Studio", () => {
    const studio = [client, welcome,
      read("src/components/studio/StudioPreview.tsx")].join("\n");
    expect(studio).not.toMatch(/<canvas|generateImage|image generation/i);
  });
});
