/**
 * OpenAPI exclusion-reason truth (MCP Phase 0, 2026-12-18).
 *
 * The spec is the exposure allowlist's input (docs/mcp-server.md):
 * an exclusion reason that claims a default-on flag is off, or
 * promises documentation "at flip" for a flag that already flipped,
 * misleads the next engineer and any agent reading /docs. This pins
 * every exclusion reason that names a staged flag against the
 * canonical flag registry, so the stale-reason lie found in the MCP
 * readiness audit (team/agent routes) cannot recur silently.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import EXCLUDED_ROUTES from "../scripts/openapi/exclusions.json";
import { STAGED_FLAGS } from "@/lib/shared/flag-registry";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Phrases that describe a flag as not-yet-on. Truthful for a
// default-off staged flag (e.g. AUTH_BETTER_ENABLED); a lie for a
// default-on one, whose routes work today.
const NOT_YET_ON =
  /default OFF|default off|off by default|documented when the flag flips|documented at flip|documented with the MCP Phase 0/i;

describe("openapi exclusion reasons agree with flag defaults", () => {
  it("no default-on flag is described as off or documented-at-flip", () => {
    const defaultOn = STAGED_FLAGS.filter((f) => f.defaultOn).map((f) => f.env);
    expect(defaultOn.length).toBeGreaterThan(0);
    for (const entry of EXCLUDED_ROUTES) {
      for (const env of defaultOn) {
        if (!entry.reason.includes(env)) continue;
        expect(
          NOT_YET_ON.test(entry.reason),
          `${entry.path}: reason names default-on ${env} but reads as not-yet-on: ${entry.reason}`,
        ).toBe(false);
        // The standing reason must be named, not availability theatre:
        // these routes work today and stay out of the public contract
        // because they are account-internal.
        expect(
          entry.reason,
          `${entry.path}: default-on exclusion must state the standing reason`,
        ).toMatch(/not a public client contract/i);
      }
    }
  });

  it("team and agent exclusions state on-by-default explicitly", () => {
    const byPath = new Map(EXCLUDED_ROUTES.map((e) => [e.path, e.reason]));
    for (const [p, reason] of byPath) {
      if (p.startsWith("/api/team/"))
        expect(reason, p).toMatch(/TEAM_WORKSPACES \(on by default/);
      if (p.startsWith("/api/agent/"))
        expect(reason, p).toMatch(/AGENT_TOOLS \(deterministic core on by default/);
    }
  });

  it("docs/agentic-tools.md does not frame exclusion as while-off", () => {
    const doc = fs.readFileSync(path.join(ROOT, "docs/agentic-tools.md"), "utf8");
    expect(doc).not.toMatch(/excluded\s+from OpenAPI while\s+the flag is off/i);
    expect(doc).not.toMatch(/stay excluded from the spec while the flag\s+is off/i);
    expect(doc).not.toMatch(/excluded while off/i);
    expect(doc).not.toMatch(/documented at flip/i);
  });
});
