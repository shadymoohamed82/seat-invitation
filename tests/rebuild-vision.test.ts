/**
 * Rebuild vision coherence — docs wording cannot drift from the
 * platform Shady described: electronic invitations in one system,
 * QR as the organizer's usher-verification service, the nameless
 * mascot always present and draggable, Christmas for every winter
 * occasion, account authority (never a secret link), our working
 * tools outside the product, and no version bump for an
 * intermediate round.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_VERSION } from "@/lib/version";

const ROOT = path.join(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const vision = read("docs/platform-vision.md");
const readme = read("README.md");

describe("platform vision doc", () => {
  it("leads with the plain Arabic summary, English mirror after", () => {
    expect(vision.indexOf("## الخلاصة الأول")).toBeGreaterThan(-1);
    expect(vision.indexOf("## الخلاصة الأول")).toBeLessThan(
      vision.indexOf("## In English"),
    );
    expect(vision).toContain("دعوات إلكترونية");
    expect(vision).toContain("electronic invitations");
  });

  it("names each part's function in one system", () => {
    for (const ar of ["الدعوات الإلكترونية", "القوالب", "القاعات",
      "ثنائي وثلاثي الأبعاد", "رمز QR والمنظّمين عند الباب",
      "المساعد الدبدوب"]) {
      expect(vision, ar).toContain(ar);
    }
    for (const en of ["Electronic invitations", "Templates", "Halls",
      "2D and 3D", "ushers at the door", "mascot assistant"]) {
      expect(vision, en).toContain(en);
    }
    // QR is the organizer's verification service, never forced.
    expect(vision).toContain("خدمة للمنظّم، مش عبء");
    expect(vision).toContain("not\n  a burden on the guest");
  });

  it("serves every persona and states adaptivity principles", () => {
    for (const who of ["أفراد", "شركات", "منظّمون محترفون",
      "أصحاب قاعات", "الضيف وفريق الباب"]) {
      expect(vision, who).toContain(who);
    }
    expect(vision).toContain("كل حاجة متاحة، ومفيش حاجة مفروضة");
    expect(vision).toContain("Everything available, nothing forced");
    expect(vision).toContain("اللي مطفي ما بيظهرش");
  });

  it("mascot: always present, draggable, bounded, nameless", () => {
    expect(vision).toContain("موجود دايماً");
    expect(vision).toContain("تسحبه وتحركه");
    expect(vision).toContain("always\n  present and draggable");
    expect(vision).toContain("عمره ما يعمل");
    expect(vision).toContain("never sends a message by");
    expect(vision).toContain("ملوش اسم");
    expect(vision).toContain("He has no name");
    // No invented mascot name anywhere in the vision/README.
    for (const doc of [vision, readme]) {
      expect(doc).not.toMatch(/mascot (?:named|called)|اسمه الدبدوب/);
    }
  });

  it("Christmas is a seasonal template, never wedding-only", () => {
    expect(vision).toContain("مش للفرح بس");
    expect(vision).toContain("never wedding-only");
    expect(readme).toContain("never wedding-only");
  });

  it("tools help us work; they are not part of the product", () => {
    expect(vision).toContain("أدوات الشغل مش جزء من المنتج");
    expect(vision).toContain("not part of the product");
  });

  it("expansion steps named honestly, no invented numbers", () => {
    for (const step of ["السعر", "اسم الموقع", "طرق الدخول الإضافية",
      "تخزين الصور الخارجي", "التشغيل المدفوع"]) {
      expect(vision, step).toContain(step);
    }
    expect(vision).toContain("من غير أرقام\nمخترعة");
    expect(vision).not.toMatch(/\$\s?\d|EGP\s?\d|\d+\s?(?:جنيه|دولار)/);
  });

  it("privacy promise stays", () => {
    expect(vision).toContain("ضيوفك بتوعك");
    expect(vision).toContain("your guests are yours");
  });
});

describe("wording coherence across docs", () => {
  it("no secret link as a permission mechanism, anywhere current", () => {
    expect(vision).toContain("مفيش رابط\nسري بيدّي صلاحيات");
    expect(vision).toContain("no secret link grants anyone authority");
    expect(readme).toContain("no host secret is\n  issued");
    // The old authority claim must not return as present tense.
    expect(readme).not.toContain("secret links + recovery codes keep working");
    expect(readme).not.toContain("management link is the real access");
  });

  it("README guest journey is conditional, mascot always present", () => {
    expect(readme).toContain("Only what the organizer turned on appears");
    expect(readme).toContain("always present\n  and draggable");
    expect(readme).not.toContain("floating assistant on host pages");
    expect(readme).not.toContain("appears only on welcome/empty/success");
    expect(read("docs/platform-map.md")).toContain(
      "mascot assistant is always present and draggable",
    );
  });

  it("version unchanged; Unreleased entry does not fake a release", () => {
    expect(APP_VERSION).toBe("3.0.0-beta.1");
    const changelog = read("CHANGELOG.md");
    expect(changelog).toContain("## Unreleased — rebuild round");
    expect(changelog).toContain("product version is\nunchanged");
    // First bracketed release entry is still the current version,
    // so tests/versioning.test.ts keeps its meaning.
    expect(changelog.match(/^## \[([^\]]+)\]/m)?.[1]).toBe(APP_VERSION);
    expect(read("docs/versioning.md")).toContain(`\`${APP_VERSION}\``);
  });
});
