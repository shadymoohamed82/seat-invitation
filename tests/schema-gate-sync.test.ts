/**
 * S-26 (X11): pin the table-shape kinds the create + venue-layout
 * API schemas accept to the kinds the layout gate
 * (validateCustomLayout) accepts — the exact drift that shipped in
 * v2.28, when the editor/generator produced square/oval tables the
 * server refused with 400.
 *
 * UNSKIPPED with the §2 schema widening (full-team round, Phase 2):
 * the widening landed, so this test must go green now, and fail
 * again if either side ever drifts alone. (It was skipped before
 * the widening because the drift was real on that head: the schemas
 * said round|long while the gate accepted
 * round|long|row|square|oval.)
 *
 * COORDINATOR RULING (2026-12-05): the approved widening
 * deliberately keeps retired "row" OUT of both tableSpecSchema
 * copies, so the pinned expectation is schema kinds = gate kinds
 * MINUS "row" — not exact equality. Do not change the widening
 * to match this test; the test matches the widening.
 *
 * The venue-layout schema lives in the shared api-schemas leaf
 * (extracted verbatim from its route file for the OpenAPI contract,
 * 2026-12-13) and — since the AI event-creation build round (2026-12-11)
 * — in the shared schema leaf `src/lib/shared/event-create-schema.ts`
 * (the create schema moved out of `src/app/api/events/route.ts` so
 * the form route and the confirm route share one schema), so the test
 * reads the kinds out of their source (the `kind: z.enum([...])`
 * in each tableSpecSchema) instead of importing them; the gate
 * kinds are probed by calling validateCustomLayout with one table
 * of each candidate kind and watching for the "unknown shape"
 * problem.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { validateCustomLayout } from "@/features/seating";
import type { TableSpec } from "@/lib/types";

const CANDIDATE_KINDS = ["round", "long", "row", "square", "oval", "triangle"] as const;

function gateKinds(): string[] {
  return CANDIDATE_KINDS.filter((kind) => {
    const table = {
      label: "T1",
      kind,
      x: 50,
      y: 50,
      vip: false,
      seats: 8,
    } as TableSpec;
    const problems = validateCustomLayout([table]);
    return !problems.some((p) => p.includes("unknown shape"));
  });
}

function schemaKinds(relativePath: string, anchor?: string): string[] {
  const whole = fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");
  const src = anchor ? whole.slice(whole.indexOf(anchor)) : whole;
  expect(src.length, `${relativePath} must contain ${anchor}`).toBeGreaterThan(0);
  const match = src.match(/kind:\s*z\.enum\(\[([^\]]+)\]\)/);
  expect(match, `${relativePath} must declare kind as z.enum([...])`).not.toBeNull();
  return match![1]
    .split(",")
    .map((s) => s.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean)
    .sort();
}

describe("S-26: tableSpecSchema kinds stay in sync with the layout gate", () => {
  it("create + venue-layout schemas accept exactly the kinds validateCustomLayout accepts, minus retired row", () => {
    const gate = gateKinds().sort();
    expect(gate).toEqual(["long", "oval", "round", "row", "square"]);
    // Retired "row" stays out of the schemas by design (coordinator
    // ruling): the gate still accepts it for old halls, new events
    // must not be created with it.
    const expected = gate.filter((k) => k !== "row");
    const create = schemaKinds("src/lib/shared/event-create-schema.ts");
    const layout = schemaKinds("src/lib/shared/api-schemas/events.ts", "venueTableSpecSchema");
    expect(create).toEqual(expected);
    expect(layout).toEqual(expected);
    expect(create).toEqual(layout);
  });
});
