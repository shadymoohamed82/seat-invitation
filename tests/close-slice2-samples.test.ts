/**
 * Close slice 2 — live sample per template/persona + named couple link.
 * Slug is decoration only: the unguessable event id stays the locator,
 * a slug alone resolves nothing, collisions cannot merge two events,
 * old bare-id links keep working, private tokens are untouched.
 * Samples are pure in-memory previews: no event id, no fetch, no writes,
 * so they can never leak into real events or counts.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { slugifyEventName, namedGeneralSegment, parseGeneralSegment } from "@/lib/shared/named-link";
import { buildShareLink } from "@/lib/shared/share-link";
import { redactAnalyticsUrl } from "@/lib/shared/analytics-url";
import { SAMPLE_KEYS, sampleForKey, sampleForPersona, sampleSteps } from "@/lib/shared/template-sample";
import { BUILTIN_TEMPLATE_KEYS, listBuiltinTemplates } from "@/features/templates";
import { PERSONAS } from "@/lib/shared/persona-front-door";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const UUID = "83581d90-a4b0-488c-aacb-6af1fe345454";
const UUID2 = "12ee962d-95fb-4043-9aa6-8048ec13b441";

describe("named couple link slug", () => {
  it("slugifies couple names (latin, accents, arabic, symbols)", () => {
    expect(slugifyEventName("Layla & Omar")).toBe("layla-omar");
    expect(slugifyEventName("Léa — José!")).toBe("lea-jose");
    expect(slugifyEventName("ليلى وعمر")).toBe("ليلى-وعمر");
    expect(slugifyEventName("!!!")).toBe("");
    expect(slugifyEventName("a".repeat(200)).length).toBeLessThanOrEqual(48);
  });
  it("named segment round-trips to the event id; old bare links still parse", () => {
    expect(parseGeneralSegment(namedGeneralSegment("Layla & Omar", UUID))).toBe(UUID);
    expect(parseGeneralSegment(UUID)).toBe(UUID);
    expect(parseGeneralSegment("demo-meridian-labs-annual-dinner")).toBe("demo-meridian-labs-annual-dinner");
  });
  it("slug alone / enumeration guesses resolve nothing", () => {
    expect(parseGeneralSegment("layla-omar")).toBeNull();
    expect(parseGeneralSegment("layla-omar--")).toBeNull();
    expect(parseGeneralSegment("layla-omar--layla-omar")).toBeNull();
    expect(parseGeneralSegment("")).toBeNull();
    expect(parseGeneralSegment("../" + UUID)).toBeNull();
  });
  it("collisions: same couple names, different events, different links", () => {
    const a = namedGeneralSegment("Layla & Omar", UUID);
    const b = namedGeneralSegment("Layla & Omar", UUID2);
    expect(a).not.toBe(b);
    expect(parseGeneralSegment(a)).toBe(UUID);
    expect(parseGeneralSegment(b)).toBe(UUID2);
  });
  it("share link: named when a name is given, byte-identical old shape without", () => {
    expect(buildShareLink("general", "https://x.test", { eventId: UUID, eventName: "Layla & Omar" }))
      .toBe(`https://x.test/invite/general/layla-omar--${UUID}`);
    expect(buildShareLink("general", "https://x.test", { eventId: UUID }))
      .toBe(`https://x.test/invite/general/${UUID}`);
    // Private guest link still requires its unguessable token, no slug path.
    expect(buildShareLink("guest-private", "https://x.test", { token: "tok123" }))
      .toBe("https://x.test/invite/tok123");
  });
  it("analytics redaction strips the whole named segment (id never recorded)", () => {
    const redacted = redactAnalyticsUrl(`https://x.test/invite/general/layla-omar--${UUID}`);
    expect(redacted).not.toContain(UUID);
    expect(redacted).not.toContain("layla");
  });
});

describe("live sample per template/persona", () => {
  it("every starter template and every persona has a sample", () => {
    for (const key of BUILTIN_TEMPLATE_KEYS) expect(sampleForKey(key), key).not.toBeNull();
    for (const p of PERSONAS) expect(sampleForPersona(p.id), p.id).not.toBeNull();
    expect(SAMPLE_KEYS).toContain("halls");
    expect(sampleForKey("nope")).toBeNull();
  });
  it("steps are derived from the starter snapshot (wedding: RSVP, no seat/meal)", () => {
    const byKey = new Map(listBuiltinTemplates().map((t) => [t.id.replace("builtin-", ""), t.snapshot]));
    const wedding = sampleSteps(byKey.get("wedding")!);
    expect(wedding).toContain("rsvp");
    expect(wedding).not.toContain("seat");
    expect(wedding).not.toContain("meal");
    const dinner = sampleSteps(byKey.get("annual-dinner")!);
    expect(dinner).toContain("seat");
    expect(dinner).toContain("meal");
    for (const key of BUILTIN_TEMPLATE_KEYS) {
      const snap = byKey.get(key)!;
      const steps = sampleSteps(snap);
      expect(steps[0]).toBe("invitation");
      // QR door ends on entry card; confirmation-only ends simple.
      expect(steps[steps.length - 1]).toBe(snap.doorMode === "qr" ? "entry-card" : "confirmation");
    }
    expect(wedding[wedding.length - 1]).toBe("confirmation");
  });
  it("sample definitions carry no event id / demo id (isolation by construction)", () => {
    for (const key of SAMPLE_KEYS) {
      const def = sampleForKey(key)!;
      expect(JSON.stringify(def)).not.toContain("demo-meridian");
      expect(def).not.toHaveProperty("eventId");
    }
  });
  it("sample preview component never fetches or writes (no fake data, no counts)", () => {
    const src = readFileSync(join(process.cwd(), "src/components/templates/SamplePreview.tsx"), "utf8");
    expect(src).not.toMatch(/fetch\(|\/api\/|POST/);
    const gallery = readFileSync(join(process.cwd(), "src/app/templates/page.tsx"), "utf8");
    expect(gallery).toContain("sampleHref");
  });
  it("sample copy exists EN+AR and stays language-pure (no latin words in AR sample strings)", () => {
    const keys = Object.keys(en).filter((k) => k.startsWith("samplePreview") || k.startsWith("sampleName")) as (keyof typeof en)[];
    expect(keys.length).toBeGreaterThanOrEqual(10);
    for (const k of keys) {
      expect(en[k].length, k).toBeGreaterThan(0);
      expect(ar[k].length, k).toBeGreaterThan(0);
      expect(ar[k], k).not.toMatch(/[A-Za-z]{3,}/);
    }
  });
});
