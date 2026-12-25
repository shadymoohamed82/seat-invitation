/**
 * Wave 6, Worker K2 — guest-side decline / rejoin UI error behaviour.
 *
 * The guest-side `decline()` and `rejoin()` in
 * src/components/invite/useInviteFlow.ts used to fire their POST and
 * ignore the response: a failed decline still moved the UI to the
 * "declined" step (the guest believed they had declined while the
 * host still counted them as coming), and a failed rejoin still moved
 * back to the "invite" step (the guest believed they were coming back
 * while the host still counted them as declined). An offline tap
 * crashed with an unhandled rejection. The same bug class Worker K
 * fixed on the host side (guestAction / applySuggestion).
 *
 * The API half is already proven honest in
 * tests/ui-error-behavior.test.ts (decline: bad token 400
 * INVALID_TOKEN, unknown token 404, real decline 200 + idempotent
 * repeat; rejoin: no-op 200 vs declined → back to INVITED), so this
 * file pins the UI half only:
 *
 * 1. Structural regression — FAILS on the old code, PASSES after the
 *    fix: `decline()` and `rejoin()` check `res.ok`, surface the
 *    failure through the shared `noticeForCode` notice, return before
 *    any step change, and catch an offline throw instead of crashing
 *    the tap. (The repo has no DOM test setup — no jsdom, no
 *    testing-library — so the rendered result is the coordinator's
 *    verify:screens pass, as for every other UI test.)
 * 2. Verification, not a redo: `submitChange` (change seat/meal)
 *    already checks `res.ok` correctly — Worker K reported it, and
 *    this file pins that it still does, so a later edit cannot
 *    silently reintroduce the same bug class there.
 *
 * KNOWN GAP — CLOSED by Worker K3 (Wave 6): the hook set `notice`
 * on a decline/rejoin failure, but the composer only passed it to
 * HallStep / ConfirmStep / ChangeStep. InviteScreen and DeclinedScreen
 * now receive `notice` (+ `onDismissNotice`) from InviteFlow.tsx and
 * render the shared ErrorNotice, so the failure is visible where
 * decline/rejoin are tapped. The skipped test below is un-skipped
 * and pins the wiring.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("useInviteFlow — decline / rejoin check their response (regression)", () => {
  // Row 4C: decline/rejoin/submitChange moved verbatim to
  // invite-actions.ts; the hook keeps the state and the return. The
  // pin reads both as one source (hook first, for its return block),
  // assertions unchanged.
  const hook =
    fs.readFileSync(
      path.resolve("src/components/invite/useInviteFlow.ts"),
      "utf8",
    ) +
    fs.readFileSync(
      path.resolve("src/components/invite/invite-actions.ts"),
      "utf8",
    );

  /** The body of one hook function, from its declaration to the next. */
  function fnBody(startMarker: string, endMarker: string): string {
    const start = hook.indexOf(startMarker);
    expect(start, startMarker).toBeGreaterThanOrEqual(0);
    const end = hook.indexOf(endMarker, start);
    expect(end, endMarker).toBeGreaterThan(start);
    return hook.slice(start, end);
  }

  /** The step change must sit AFTER the ok-check, with a `return` between them. */
  function expectNoAdvanceOnFailure(body: string, stepCall: string) {
    const okCheck = body.search(/if \(!res\.ok[ )|]/);
    expect(okCheck, "the ok-check").toBeGreaterThanOrEqual(0);
    const advance = body.indexOf(stepCall);
    expect(advance, stepCall).toBeGreaterThan(okCheck);
    const between = body.slice(okCheck, advance);
    expect(between, "a return between the ok-check and the step change").toContain(
      "return;",
    );
    // The failure path shows the shared notice, not a silent stay.
    expect(between, "the shared notice on the failure path").toContain(
      "setNotice(noticeForCode(",
    );
  }

  it("decline checks the response and never advances to 'declined' on failure", () => {
    const body = fnBody("async function decline()", "async function rejoin()");
    expect(body).toContain("if (!res.ok || d.declined !== true)");
    expect(body).toContain("setNotice(");
    expect(body).toContain("noticeForCode(");
    // The arm-first tap is untouched: the first tap still only arms.
    expect(body.indexOf("if (!declineArmed)")).toBeLessThan(
      body.indexOf("setBusy(true)"),
    );
    expectNoAdvanceOnFailure(body, 'setStep("declined")');
  });

  it("decline never crashes the tap offline — a throw is the shared generic notice, not a rejection", () => {
    const body = fnBody("async function decline()", "async function rejoin()");
    expect(body).toContain("catch");
    // Offline means the request never reached the server: status 0,
    // the shared generic copy — and the guest is NOT declined.
    expect(body).toContain("noticeForCode(dict, undefined, 0)");
    // The catch block itself must not advance the step either — the
    // only setStep("declined") lives in the try, after the ok-check.
    // (Note: indexOf("catch") alone would hit `.catch(() => ({}))`
    // on the JSON parse, not the catch block.)
    const catchAt = body.indexOf("} catch {");
    expect(catchAt, "the catch block").toBeGreaterThanOrEqual(0);
    expect(body.slice(catchAt)).not.toContain('setStep("declined")');
  });

  it("rejoin checks the response and never advances to 'invite' on failure", () => {
    const body = fnBody("async function rejoin()", "function toggleChangeSeat");
    expect(body).toContain("if (!res.ok || !d.guest");
    expect(body).toContain("setNotice(");
    expect(body).toContain("noticeForCode(");
    expectNoAdvanceOnFailure(body, 'setStep("invite")');
  });

  it("rejoin never crashes the tap offline — a throw is the shared generic notice, not a rejection", () => {
    const body = fnBody("async function rejoin()", "function toggleChangeSeat");
    expect(body).toContain("catch");
    expect(body).toContain("noticeForCode(dict, undefined, 0)");
    const catchAt = body.indexOf("} catch {");
    expect(catchAt, "the catch block").toBeGreaterThanOrEqual(0);
    expect(body.slice(catchAt)).not.toContain('setStep("invite")');
  });

  it("the hook still returns the notice state, so a step can render the failure", () => {
    const returned = hook.slice(hook.indexOf("return {"));
    expect(returned).toContain("notice,");
    expect(returned).toContain("decline,");
    expect(returned).toContain("rejoin,");
  });
});

describe("useInviteFlow — submitChange already checks its response (verification, not a redo)", () => {
  // Row 4C: decline/rejoin/submitChange moved verbatim to
  // invite-actions.ts; the hook keeps the state and the return. The
  // pin reads both as one source (hook first, for its return block),
  // assertions unchanged.
  const hook =
    fs.readFileSync(
      path.resolve("src/components/invite/useInviteFlow.ts"),
      "utf8",
    ) +
    fs.readFileSync(
      path.resolve("src/components/invite/invite-actions.ts"),
      "utf8",
    );

  it("submitChange refuses on !res.ok with the shared notice and only reaches the card on success", () => {
    const start = hook.indexOf("async function submitChange()");
    expect(start).toBeGreaterThanOrEqual(0);
    const end = hook.indexOf("function startSeatChange", start);
    expect(end).toBeGreaterThan(start);
    const body = hook.slice(start, end);
    expect(body).toContain("if (!res.ok || !Array.isArray(d.seats))");
    expect(body).toContain("setNotice(noticeForCode(");
    const okCheck = body.search(/if \(!res\.ok[ )|]/);
    const advance = body.indexOf('setStep("card")');
    expect(advance).toBeGreaterThan(okCheck);
    expect(body.slice(okCheck, advance)).toContain("return;");
    // A non-JSON error body does not crash the tap either.
    expect(body).toContain(".catch(() => ({}))");
    // The failure path reloads, so a seat taken meanwhile shows as taken.
    expect(body.slice(okCheck, advance)).toContain("await load()");
  });
});

describe("composer wiring — the notice must reach the invite and declined steps", () => {
  // Wave 6, Worker K3 — the known gap is now wired: the composer
  // passes `notice` (+ `onDismissNotice`) to InviteScreen and
  // DeclinedScreen, and both step components render the shared
  // ErrorNotice, following the HallStep / ConfirmStep / ChangeStep
  // pattern. This test was skipped by Worker K2 until the wiring
  // landed; it now pins that it stays wired.
  it("InviteScreen and DeclinedScreen render the hook's notice", () => {
    const composer = fs.readFileSync(
      path.resolve("src/components/InviteFlow.tsx"),
      "utf8",
    );
    const inviteScreen = fs.readFileSync(
      path.resolve("src/components/invite/InviteScreen.tsx"),
      "utf8",
    );
    const statusScreens = fs.readFileSync(
      path.resolve("src/components/invite/StatusScreens.tsx"),
      "utf8",
    );
    // The invite step (where decline is tapped) and the declined step
    // (where rejoin is tapped) both receive the notice from the
    // composer — not just the map/confirm/change steps, which already
    // do — and both step components render it.
    const inviteJsx = composer.slice(
      composer.indexOf("<InviteScreen"),
      composer.indexOf("/>", composer.indexOf("<InviteScreen")),
    );
    expect(inviteJsx).toContain("notice={notice}");
    const declinedJsx = composer.slice(
      composer.indexOf("<DeclinedScreen"),
      composer.indexOf("/>", composer.indexOf("<DeclinedScreen")),
    );
    expect(declinedJsx).toContain("notice={notice}");
    expect(inviteScreen).toContain("notice");
    expect(statusScreens).toContain("notice");
  });
});
