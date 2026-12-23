/**
 * Client-ready gate honesty pin for the stranger-alone protocol.
 *
 * The board gate requires a stranger to create AND publish an
 * occasion unaided. The protocol must therefore make the human
 * attempt the publish/open-to-guests step explicitly, before
 * sharing, and record its real outcome: with the access lock
 * OFF and no payment taken, a hidden funnel or an entitlement
 * refusal is NOT a publish pass, and sharing the guest link
 * alone never evidences the publish line (F2/F5 guard).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const protocol = readFileSync(
  join(process.cwd(), "docs/stranger-alone-protocol.md"),
  "utf8",
);

describe("stranger-alone protocol: publish step is explicit", () => {
  it("attempts publish/open-to-guests before sharing the link", () => {
    const publishAt = protocol.search(/publish|open(s|ing)? (it )?to guests/i);
    const shareAt = protocol.search(/shares the one link/i);
    // The automated-rehearsal preamble mentions a publish entry;
    // the human checklist itself must contain the step, in order.
    const checklist = protocol.slice(protocol.indexOf("Checklist (pass"));
    const stepPublishAt = checklist.search(/publish|open(s|ing)? (it )?to guests/i);
    const stepShareAt = checklist.search(/shares the one link/i);
    expect(publishAt).toBeGreaterThan(-1);
    expect(shareAt).toBeGreaterThan(-1);
    expect(stepPublishAt, "checklist has a publish step").toBeGreaterThan(-1);
    expect(stepShareAt, "checklist has a share step").toBeGreaterThan(-1);
    expect(stepPublishAt).toBeLessThan(stepShareAt);
  });

  it("records lock-OFF outcome honestly, never as a publish pass", () => {
    const checklist = protocol.slice(protocol.indexOf("Checklist (pass"));
    expect(checklist).toMatch(/lock (is )?OFF/i);
    expect(checklist).toMatch(/not a publish pass|never .*publish pass/i);
    expect(checklist).toMatch(/entitlement|no payment/i);
  });

  it("keeps the NOT DONE with humans honesty line", () => {
    expect(protocol).toContain("NOT DONE with humans");
    expect(protocol).toMatch(/not\*\* a stranger-alone/i);
  });
});

/**
 * Door-entry honesty pin (gate lane, 2026-12-23).
 *
 * There is no "sign in with the door credential" field: the
 * credential only arrives inside the full door link's fragment
 * (`/door?event=<id>#door=<credential>`, captured + stripped by
 * captureDoorCredential in src/lib/shared/door-types.ts), and the
 * bare event link alone is locked by design. A protocol that
 * tells the human to open the bare link and sign in manufactures
 * a false FAIL (or an observer hint that contaminates the run),
 * so the protocol must instruct the full link, name the bare
 * link as the locked negative check, and keep the credential
 * out of screenshots/records.
 */
describe("stranger-alone protocol: door entry matches the shipped credential flow", () => {
  const doorTypes = readFileSync(
    join(process.cwd(), "src/lib/shared/door-types.ts"),
    "utf8",
  );
  const doorSection = protocol.slice(
    protocol.indexOf("## B. Real-phone door camera"),
  );

  it("implementation truth: credential rides the #door= fragment", () => {
    expect(doorTypes).toContain("#door=");
    expect(doorTypes).toMatch(/captureDoorCredential/);
  });

  it("instructs opening the full door link, never a credential sign-in", () => {
    expect(doorSection).toContain("/door?event=<id>#door=<credential>");
    expect(doorSection).not.toMatch(/signed in with the\s+door credential/i);
  });

  it("names the bare event link as locked, a negative check not the pass path", () => {
    expect(doorSection).toMatch(/bare[^.]*locked|locked[^.]*bare/i);
  });

  it("keeps the credential out of screenshots and the run record", () => {
    expect(doorSection).toMatch(/never[^.]*screenshot|no screenshot[^.]*credential/i);
    expect(doorSection).toMatch(/PIN never in the URL/i);
  });
});

/**
 * Settled-decision honesty pin (gate lane, F13 guard).
 *
 * RSVP confirmation is SETTLED case-based (2026-12-22): instant
 * by default, approval queue an organizer opt-in, named guests
 * always instant. It must never reappear as an open Shady
 * decision in a launch/gate doc — that exact stale-list defect
 * re-asked him on 2026-12-22.
 */
describe("gate docs: RSVP settled case-based, never an open Shady decision", () => {
  const market = readFileSync(
    join(process.cwd(), "docs/market-readiness.md"),
    "utf8",
  );

  it("market-readiness does not list RSVP approval as Shady's choice", () => {
    expect(market).not.toMatch(/RSVP approval choice/i);
    expect(market).not.toMatch(/approval queue\s+or instant confirmation as the default/i);
  });

  it("market-readiness records RSVP as settled case-based instead", () => {
    expect(market).toMatch(/RSVP[^.]*SETTLED case-based/i);
  });
});
