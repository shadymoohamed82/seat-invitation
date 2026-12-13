/**
 * S-20 — lazy-load the venue editor out of the settings + new-event
 * first loads.
 *
 * Chunk attribution (production build at db53bcb4, before this change
 * — see MANIFEST.md for the full numbers): the editor itself lives in
 * chunk 4050 (9,043 B raw / 2,874 B gzip), which was in the
 * first-load lists of /events/[id]/settings and /events/new ONLY —
 * never the dashboard (Dashboard.tsx imports neither the editor nor
 * SettingsForm), so the dashboard-first-load question was moot. The
 * shared hall code (chunk 4390, 51,886 B raw / 16,577 B gzip:
 * SeatMap + custom-venue lib) is shared across dashboard/new/invite/
 * settings and is genuinely needed on all of them — it is NOT the
 * editor and this change does not touch it.
 *
 * This test pins the lazy boundary in source (same style as the S-17
 * structural pins): neither importer may statically import the editor
 * again, and both must load it through next/dynamic with a loading
 * fallback. The build-manifest numbers live in MANIFEST.md (verified
 * from the real before/after production builds, not from this test).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

// Both static importers of CustomVenueEditor at db53bcb4. Row 5
// slice 5G: the settings importer is now the hall section the
// editor renders from (SettingsForm split by section).
const IMPORTERS = [
  "src/components/settings/SettingsHallSection.tsx",
  "src/components/new-event/StepReview.tsx",
];

describe("S-20 lazy venue editor", () => {
  it.each(IMPORTERS)("%s loads the editor lazily, never statically", (file) => {
    const src = read(file);
    expect(src).not.toContain('import CustomVenueEditor from "@/components/CustomVenueEditor"');
    expect(src).toContain('import dynamic from "next/dynamic"');
    expect(src).toContain("dynamic(");
    expect(src).toContain('() => import("@/components/CustomVenueEditor")');
    // A visible loading state must exist for a cold tap (the editor
    // only renders after the host taps "adjust map"). R2-5: the
    // fallback may be a named skeleton component, not only inline.
    expect(src).toMatch(/loading: (\(\) =>|VenueEditorLoading)/);
    expect(src).toContain("Skeleton");
  });

  it("both importers warm the editor chunk before the tap", () => {
    for (const file of IMPORTERS) {
      const src = read(file);
      expect(src).toContain("preloadVenueEditor");
      expect(src).toContain('void import("@/components/CustomVenueEditor")');
    }
  });

  it("the editor itself is untouched (still a default export, same props)", () => {
    const src = read("src/components/CustomVenueEditor.tsx");
    expect(src).toContain("export default function CustomVenueEditor({");
    expect(src).toContain("initialTables");
    expect(src).toContain("onDone");
    expect(src).toContain("onCancel");
  });

  it("the dashboard still imports neither the editor nor SettingsForm", () => {
    const src = read("src/components/Dashboard.tsx");
    expect(src).not.toContain("CustomVenueEditor");
    expect(src).not.toContain("SettingsForm");
  });
});
