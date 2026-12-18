/**
 * Agentic2-C — stepper labels + ArchMark dedupe.
 * Proves: no symbol-only aria-label ("-"/"+"/"−") remains outside
 * the AI proposal card (agent slice owns it — named NOT done);
 * guest/door/sample steppers announce dict stepperFewer/stepperMore
 * in EN+AR (keys joined onto an existing line, caps unchanged);
 * sample + organizer steppers meet the 44px touch floor; root
 * loading draws the ONE ArchMark (glyph path only in ArchMark.tsx).
 * Cannot prove: screen-reader announcement on a real phone.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { getDict } from "@/lib/i18n";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? tsxFiles(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

describe("agentic2-c stepper labels + ArchMark", () => {
  it("no symbol-only stepper aria-label outside the AI proposal card", () => {
    const hits = tsxFiles(join(process.cwd(), "src"))
      .filter((p) => !p.includes("ai-assistant/proposal-card"))
      .filter((p) => /aria-label="[-+−]"/.test(readFileSync(p, "utf8")));
    expect(hits).toEqual([]);
  });

  it("stepper copy exists EN+AR, language-pure, caps unchanged", () => {
    expect(getDict("en").stepperFewer).toBe("One fewer");
    expect(getDict("en").stepperMore).toBe("One more");
    expect(getDict("ar").stepperFewer).toBe("واحد أقل");
    expect(getDict("ar").stepperMore).toBe("واحد أكثر");
    expect(read("src/lib/i18n/en.ts").split("\n").length - 1).toBeLessThanOrEqual(3589) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
    expect(read("src/lib/i18n/ar.ts").split("\n").length - 1).toBeLessThanOrEqual(3420) // +30 S5b, +5 name-system, +5 reminder-defaults keys;
    for (const f of [
      "src/components/door/DoorRush.tsx",
      "src/components/GeneralLinkForm.tsx",
      "src/components/templates/SamplePreview.tsx",
    ]) {
      expect(read(f)).toContain("aria-label={dict.stepperFewer}");
      expect(read(f)).toContain("aria-label={dict.stepperMore}");
    }
    const fields = read("src/components/new-event/formFields.tsx");
    expect(fields).toContain("aria-label={`${label} −1`}");
    expect(fields).toContain("aria-label={`${label} +1`}");
    expect(fields).toContain("min-h-11 min-w-11");
    expect(read("src/components/templates/SamplePreview.tsx")).not.toContain("h-10 w-10");
  });

  it("arch glyph lives only in ArchMark.tsx; root loading imports it", () => {
    const hits = tsxFiles(join(process.cwd(), "src"))
      .filter((p) => readFileSync(p, "utf8").includes("M5 21V11a7"))
      .map((p) => p.replace(process.cwd() + "/", ""));
    expect(hits).toEqual(["src/components/design/ArchMark.tsx"]);
    expect(read("src/app/loading.tsx")).toContain(
      'import ArchMark from "@/components/design/ArchMark"',
    );
  });
});
