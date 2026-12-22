/**
 * SaaS research + business-model doc truthfulness pins
 * (saas-research slice, 2026-12-17).
 *
 * The research doc judges twelve named products; the business-model
 * doc designs flexible shapes over the existing entitlement concept.
 * These pins keep both honest as they age: every product stays named
 * with a verdict, every repo path they reference still exists, the
 * business model never grows an invented price, and the constants
 * (hybrid founding amounts approved 2026-12-22, lock not flipped, no automatic sending, guest/door
 * never see price) stay stated where a future editor will meet them.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.join(__dirname, "..");
const research = fs.readFileSync(
  path.join(root, "docs/saas-research.md"),
  "utf8",
);
const model = fs.readFileSync(
  path.join(root, "docs/business-model.md"),
  "utf8",
);

const PRODUCTS = [
  "Paperless Post",
  "Partiful",
  "Luma",
  "Cvent",
  "Planning Pod",
  "Eventyay",
  "Indico",
  "openPlan3D",
  "Triclinium",
  "React Email",
  "shadcn/ui",
  "Radix UI",
];

describe("saas research doc", () => {
  it("opens with the Arabic summary before the English body", () => {
    const arabicAt = research.search(/[\u0600-\u06FF]/);
    const englishBodyAt = research.indexOf("# SaaS research");
    expect(arabicAt).toBeGreaterThanOrEqual(0);
    expect(englishBodyAt).toBeGreaterThan(arabicAt);
  });

  it("names all twelve studied products, each with a verdict", () => {
    for (const product of PRODUCTS) {
      expect(research, product).toContain(product);
    }
    const verdicts = research.match(/\*\*Verdict:/g) ?? [];
    expect(verdicts.length).toBeGreaterThanOrEqual(PRODUCTS.length);
  });

  it("keeps honest rejects, including the unverifiable Triclinium", () => {
    expect(research).toContain("honest reject");
    expect(research).toContain("unverifiable");
    expect(research).toContain("Study, never copy");
  });

  it("states the constants the research was judged against", () => {
    expect(research).toContain("no automatic sending");
    expect(research).toContain("guest and door never see price");
    expect(research).toContain("founding\namounts 2026-12-22");
  });
});

describe("business model doc", () => {
  it("covers the four flexible shapes over one entitlement concept", () => {
    for (const shape of [
      "One-off occasion",
      "Per-event",
      "Subscription",
      "Venue / concurrent-events",
      "entitlement",
    ]) {
      expect(model, shape).toContain(shape);
    }
  });

  it("states only the approved founding amounts, never a final-forever price", () => {
    expect(model).not.toMatch(/\$\s?\d/);
    for (const amount of ["699", "1,999", "4,999", "2,999", "2,499"]) expect(model).toContain(amount);
    expect(model).not.toContain("599–799");
    expect(model).toContain("not final-forever prices");
    expect(model).toContain("not a customer promise");
  });

  it("claims no clients, testimonials or counts", () => {
    expect(model).not.toMatch(/\b\d[\d,]*\+?\s+(clients|customers|users|venues)\b/i);
    expect(research).not.toMatch(/our (clients|customers) (say|love|trust)/i);
  });

  it("keeps the hard gates stated: flags, sending, guest/door", () => {
    const flat = model.replace(/\s+/g, " ");
    expect(flat).toContain("flags OFF");
    expect(flat).toContain("no automatic sending ever");
    expect(flat).toContain("guest and door never see price");
  });
});

describe("referenced repo paths exist", () => {
  it("every backticked docs/src/migrations path in both docs resolves", () => {
    const referenced = new Set<string>();
    for (const doc of [research, model]) {
      for (const match of doc.matchAll(/`((?:docs|src|migrations|tests)\/[^`\s]+)`/g)) {
        referenced.add(match[1]);
      }
    }
    expect(referenced.size).toBeGreaterThan(5);
    for (const rel of referenced) {
      expect(fs.existsSync(path.join(root, rel)), rel).toBe(true);
    }
  });
});
