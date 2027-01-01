/**
 * Product41 Lane C — delete-first studio (research: canvas +
 * side panel, no horizontal/nested scroll, instant edits,
 * preview tap-to-edit, one publish bar). Deleted, not layered:
 * StudioCurtain, studio-editor.css overlay, Next-button third
 * navigation, confirm block duplicating the publish bar,
 * share-step missing jumps, repeated sample notes.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { studioSampleStandIns } from "@/components/studio/studio-flow";
import { defaultStudioDraft } from "@/lib/shared/studio-draft";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
const client = read("src/components/studio/StudioClient.tsx");
const chips = read("src/components/studio/StudioChips.tsx");
const preview = read("src/components/studio/StudioPreview.tsx");
const confirm = read("src/components/studio/StudioConfirm.tsx");
const details = read("src/components/studio/StudioDetails.tsx");

describe("product41 lane-c delete-first studio", () => {
  it("old surfaces/files are gone, zero orphan consumers", () => {
    for (const f of ["StudioCurtain.tsx", "studio-editor.css"]) {
      expect(existsSync(path.join(process.cwd(), "src/components/studio", f))).toBe(false);
    }
    for (const src of [client, chips, preview, confirm]) {
      expect(src).not.toMatch(/StudioCurtain|studio-editor|StudioNextButton|StudioConfirmBlock/);
    }
  });

  it("tools visible: one-row rail, dials + truths + professional link (Defects42 fold)", () => {
    expect(client).toContain("data-studio-rail");
    expect(client).toContain("flex flex-nowrap gap-0.5 overflow-x-auto");
    expect(chips).toContain("data-studio-chip");
    expect(chips).toContain("data-studio-truth");
    expect(chips).toContain("data-create-professional");
    expect(chips).not.toContain("tapToChange");
  });

  it("preview = published model, no nested scroll, sample labelled once", () => {
    expect(preview).toContain("studioFilm(draft)");
    expect(preview).toContain("WeddingCeremony");
    expect(preview).toContain("OccasionCeremony");
    expect(preview).not.toMatch(/overflow-y-auto|max-h-\[54dvh\]/);
    expect(client.match(/data-studio-sample-note/g)).toBeNull();
    const draft = defaultStudioDraft("wedding", 0);
    expect(studioSampleStandIns(draft)).toEqual(["names", "date"]);
    expect(studioSampleStandIns({ ...draft, name: "A", date: "2027-01-01T19:00" })).toEqual([]);
  });

  it("one publish bar owns readiness; share step is the card only", () => {
    expect(confirm).toContain("data-studio-publish-bar");
    expect(confirm).toContain("data-studio-missing");
    expect(client).toContain("<StudioShareCard");
    expect(client).not.toContain("data-studio-confirm");
  });

  it("dnd programme is a visible tool with undo", () => {
    expect(details).toContain("data-studio-programme");
    expect(details).toContain("<ProgrammeOrder");
    expect(details).not.toContain("<details");
    expect(read("src/components/studio/ProgrammeOrder.tsx")).toContain("data-studio-programme-undo");
  });
});
