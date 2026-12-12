/**
 * S-22 — client wiring pin (useInviteFlow).
 *
 * The route tests in hold-confirm-short-path-s22.test.ts prove the
 * server attaches `invite` to the hold/confirm responses. This file
 * pins the client half in source (same style as the S-17 structural
 * pins — the hook is React state + fetch, not unit-renderable here):
 * the hold and confirm handlers must prefer the payload riding the
 * action response and only fall back to the GET when it is absent,
 * and a thrown fetch (the S-21 keep-alive loss mode: cold start /
 * dropped connection, response lost) must reconcile with ONE
 * idempotent GET instead of re-posting the action.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
// Row 4C split useInviteFlow by concern (invite-load / invite-hold-queue /
// invite-actions); the pin reads the hook and its extracted modules as one
// source, assertions unchanged.
const src = [
  "src/components/invite/useInviteFlow.ts",
  "src/components/invite/invite-load.ts",
  "src/components/invite/invite-hold-queue.ts",
  "src/components/invite/invite-actions.ts",
]
  .map((f) => fs.readFileSync(path.join(root, f), "utf8"))
  .join("\n");

describe("S-22 client wiring (useInviteFlow)", () => {
  it("hold and confirm apply the response payload instead of re-fetching", () => {
    // One shared helper: response payload when present, GET fallback.
    expect(src).toContain("applyActionPayload(d.invite)");
    // Both actions use it (hold success + 202 + confirm).
    expect(src.match(/applyActionPayload\(d\.invite\)/g)?.length).toBeGreaterThanOrEqual(3);
    // The fallback is the GET, not a second POST.
    expect(src).toContain("return loadData();");
  });

  it("a thrown hold/confirm fetch reconciles with one GET, never a re-POST", () => {
    // pumpHold's catch and confirm's catch both reconcile via loadData.
    const catches = src.match(/catch \{\s*\/\/ S-22 \(keep-alive loss mode/g);
    expect(catches?.length).toBe(2);
    expect(src).toContain("NEVER re-POST blindly");
    expect(src).toContain("NEVER re-POST a confirm blindly");
  });

  it("applying a payload syncs the poller refs from its fingerprint", () => {
    expect(src).toContain("if (next.fingerprint) {");
    expect(src).toContain("versionRef.current = next.fingerprint.version;");
    expect(src).toContain("statusRef.current = next.fingerprint.guestStatus;");
    expect(src).toContain("requestsVersionRef.current = next.fingerprint.requestsVersion;");
  });

  it("the old follow-up GETs are gone from the hold/confirm success paths", () => {
    // After a successful hold the client used to do
    // `const next = await loadData()` and after a successful confirm
    // `await load()` + card. Now the success paths apply the response
    // payload; the only loadData()/load() calls left in those flows
    // are the error branch and the catch recovery.
    const holdBlock = src.slice(src.indexOf("async function pumpHold()"), src.indexOf("function holdSeat"));
    expect(holdBlock).toContain("const next = await applyActionPayload(d.invite);");
    expect(holdBlock.match(/await loadData\(\)/g)?.length).toBe(2); // error branch + catch
    const confirmBlock = src.slice(src.indexOf("async function confirm()"), src.indexOf("async function decline()"));
    expect(confirmBlock).toContain("await applyActionPayload(d.invite);");
    expect(confirmBlock.match(/await load\(\)/g)?.length).toBe(1); // error branch only
    expect(confirmBlock.match(/await loadData\(\)/g)?.length).toBe(1); // catch recovery only
  });
});
