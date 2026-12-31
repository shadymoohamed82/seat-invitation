import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  mergeExamplePreserving,
  radioKeyTarget,
  studioFieldForPreviewPart,
  studioMissing,
  studioNextStep,
} from "@/components/studio/studio-flow";
import { defaultStudioDraft } from "@/lib/shared/studio-draft";

const read = (p: string) =>
  readFileSync(path.join(process.cwd(), p), "utf8");
const client = read("src/components/studio/StudioClient.tsx");

describe("Rebuild38 studio mastery — fastest honest creation", () => {
  it("readiness names exactly the two required things, in order", () => {
    const base = defaultStudioDraft("wedding", 0);
    expect(studioMissing(base, 0)).toEqual(["names", "date"]);
    expect(studioMissing({ ...base, name: "A & B" }, 0)).toEqual(["date"]);
    const future = new Date(Date.now() + 86_400_000).toISOString().slice(0, 16);
    expect(studioMissing({ ...base, name: "A", date: future }, Date.now()))
      .toEqual([]);
    // A past date is not ready, however complete it looks.
    expect(studioMissing({ ...base, name: "A", date: "2020-01-01T19:00" }, Date.now()))
      .toEqual(["date"]);
  });

  it("one next step per step, share is the end", () => {
    expect(studioNextStep("occasion")).toBe("names");
    expect(studioNextStep("names")).toBe("look");
    expect(studioNextStep("look")).toBe("details");
    expect(studioNextStep("details")).toBe("share");
    expect(studioNextStep("share")).toBeNull();
  });

  it("preview tap lands on the exact field, not the step top", () => {
    expect(studioFieldForPreviewPart("names")).toBe("studio-field-names");
    expect(studioFieldForPreviewPart("countdown")).toBe("studio-field-date");
    expect(studioFieldForPreviewPart("location")).toBe("studio-field-place");
    expect(studioFieldForPreviewPart("photo")).toBe("studio-field-photo");
    expect(studioFieldForPreviewPart("programme")).toBe("studio-field-programme");
    expect(studioFieldForPreviewPart("inviteText")).toBe("studio-field-invite-text");
  });

  it("example fills gaps only — typed date/place/photo survive", () => {
    const draft = {
      ...defaultStudioDraft("birthday", 0),
      date: "2027-05-01T20:00",
      place: "My roof",
      coverPhoto: "data:image/jpeg;base64,x",
    };
    const example = {
      ...defaultStudioDraft("birthday", 0),
      name: "Sample",
      date: "2027-09-09T19:00",
      place: "Example place",
      inviteText: "Come!",
    };
    const merged = mergeExamplePreserving(draft, example);
    expect(merged.name).toBe("Sample");
    expect(merged.date).toBe("2027-05-01T20:00");
    expect(merged.place).toBe("My roof");
    expect(merged.coverPhoto).toBe(draft.coverPhoto);
    expect(merged.inviteText).toBe("Come!");
  });

  it("radio groups answer arrow keys, RTL-aware, wrapping", () => {
    expect(radioKeyTarget("ArrowRight", 0, 4, false)).toBe(1);
    expect(radioKeyTarget("ArrowRight", 0, 4, true)).toBe(3);
    expect(radioKeyTarget("ArrowDown", 3, 4, false)).toBe(0);
    expect(radioKeyTarget("ArrowUp", 0, 4, false)).toBe(3);
    expect(radioKeyTarget("Home", 2, 4, false)).toBe(0);
    expect(radioKeyTarget("End", 0, 4, false)).toBe(3);
    expect(radioKeyTarget("Tab", 0, 4, false)).toBeNull();
  });

  it("publish is a sticky bar that names what is missing", () => {
    expect(read("src/components/studio/StudioConfirm.tsx"))
      .toContain("data-studio-publish-bar");
    expect(client).toContain("studioMissing");
    // The professional curtain no longer sits between the
    // steps and the publish action.
    expect(client.indexOf("<StudioPublishAction"))
      .toBeLessThan(client.indexOf("<CreateProfessional"));
  });

  it("every step carries its one next action", () => {
    expect(client).toContain("StudioNextButton");
    expect(read("src/components/studio/StudioStep.tsx"))
      .toContain("data-studio-next");
  });

  it("saved state is not a live region announcing every keystroke", () => {
    const line = client.split("\n").find((l) =>
      l.includes("data-studio-saved-state")) ?? "";
    expect(line).not.toContain('role="status"');
  });

  it("photo re-pick works after remove (input value reset)", () => {
    expect(read("src/components/studio/StudioDetails.tsx"))
      .toContain("e.target.value = \"\"");
  });

  it("truth chips do not dress as buttons", () => {
    const chips = read("src/components/studio/StudioChips.tsx");
    expect(chips).toContain("data-studio-truth");
    expect(chips).toContain("aria-pressed");
  });
});
