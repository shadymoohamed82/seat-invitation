import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseWeddingDesignParam } from "@/lib/shared/wedding-design";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

// CI244: the Christmas Edition CTA opened the wedding sample with
// Arch Ivory selected — the link carried no design and the sample
// page read no param. The CTA now links ?design=winter-arch, the
// page validates it, and the preview preselects it.
describe("christmas CTA preselects Winter Arch", () => {
  it("CTA href carries design=winter-arch to the wedding sample", () => {
    const band = read("src/components/design/ChristmasEdition.tsx");
    expect(band).toContain('localizedHref("/templates/sample/wedding?design=winter-arch", lang)'); // Coherence36 root 4
  });

  it("sample page validates the param and passes it to the preview", () => {
    const page = read("src/app/templates/sample/[key]/page.tsx");
    expect(page).toContain("parseWeddingDesignParam((await searchParams).design)");
    expect(page).toContain("initialDesignId={initialDesignId}");
    // Only the wedding sample takes a design; others ignore it.
    expect(page).toContain('key === "wedding"');
  });

  it("preview initial design prefers the link over the suggestion", () => {
    const preview = read("src/components/templates/SamplePreview.tsx");
    expect(preview).toContain(
      'initialDesignId ?? occasion?.designId ?? "arch-ivory"',
    );
  });
});

describe("parseWeddingDesignParam", () => {
  it("accepts catalogue ids, winter-arch included", () => {
    expect(parseWeddingDesignParam("winter-arch")).toBe("winter-arch");
    expect(parseWeddingDesignParam("arch-ivory")).toBe("arch-ivory");
    expect(parseWeddingDesignParam("garden-dusk")).toBe("garden-dusk");
    expect(parseWeddingDesignParam("quiet-line")).toBe("quiet-line");
  });

  it("invalid / absent / repeated params fall back safely to null", () => {
    expect(parseWeddingDesignParam(undefined)).toBeNull();
    expect(parseWeddingDesignParam("")).toBeNull();
    expect(parseWeddingDesignParam("castle")).toBeNull();
    expect(parseWeddingDesignParam("WINTER-ARCH")).toBeNull();
    expect(parseWeddingDesignParam(["winter-arch", "arch-ivory"])).toBeNull();
  });
});
