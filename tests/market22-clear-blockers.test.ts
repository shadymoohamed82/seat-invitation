import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { publicShareMetadata } from "@/lib/shared/seo";

const read = (p: string) => readFileSync(p, "utf8");

describe("market-prep clear blockers", () => {
  it("public share metadata carries title, description, seal image and locale", () => {
    const meta = publicShareMetadata("ar", "دعوة المقعد", "الأسعار — دعوة المقعد", "وصف");
    expect(meta.openGraph).toMatchObject({
      type: "website", siteName: "دعوة المقعد", title: "الأسعار — دعوة المقعد",
      description: "وصف", locale: "ar_EG",
      images: [{ url: "/og-seal.png", width: 1200, height: 630 }],
    });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", images: ["/og-seal.png"] });
  });

  it("pricing/help/privacy/docs use the one share helper, never bare OG", () => {
    for (const p of ["src/app/pricing/page.tsx", "src/app/help/page.tsx",
      "src/app/privacy/page.tsx", "src/app/docs/layout.tsx"]) {
      const src = read(p);
      expect(src, p).toContain("publicShareMetadata(");
      expect(src, p).not.toContain("openGraph: { type:");
    }
  });

  it("credential backfill only writes when plaintext is unchanged", () => {
    const src = read("src/lib/guest-credentials.ts");
    // Operator + lazy paths: each guarded clause exactly twice,
    // so deleting either guard alone fails.
    expect(src.split("WHERE id = ? AND token = ? AND token_hash IS NULL")).toHaveLength(3);
    expect(src.split("WHERE id = ? AND entry_code = ? AND entry_code_hash IS NULL")).toHaveLength(3);
  });
});
