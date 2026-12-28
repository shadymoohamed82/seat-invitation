/**
 * REC-6 union cross-lane silent failures (Lane D findings, fixed in
 * the union): three places where a failure read as success/empty,
 * plus the ci.yml/axe doc claims that disagreed with
 * docs/ci-workflow-pending.md.
 *
 * 1. invite-actions submitChange had try/finally with no catch — an
 *    offline change-seat/meal tap threw unhandled and showed the
 *    guest nothing (decline/rejoin already catch + notice).
 * 2. door-view finished-event history fetch swallowed !ok /
 *    malformed / offline and left an empty list that reads as
 *    "nobody arrived", with no error state and no retry.
 * 3. stats countSampleGuests caught EVERY error as 0 — a real DB
 *    failure masked as "no sample guests". Only the pre-020
 *    missing-column case may read 0; anything else must throw.
 * 4. README/ARCHITECTURE/DEPLOYMENT claimed a local unpushed ci.yml
 *    axe step exists in the working tree; Lane D proved none is in
 *    the tree — the exact pending diff is docs/ci-workflow-pending.md.
 *    Webhook blank-key truth (Lane D) likewise reaches those docs.
 *
 * No DOM test setup in this repo (see invite-decline-rejoin-ui):
 * UI halves are structural pins + real i18n/notice behaviour.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import { noticeForCode } from "@/lib/error-ui";

const read = (p: string) => fs.readFileSync(path.resolve(p), "utf8");

describe("REC-6 union — submitChange offline catch + notice", () => {
  const src = read("src/components/invite/invite-actions.ts");
  const body = src.slice(
    src.indexOf("async function submitChange()"),
    src.indexOf("function startSeatChange()"),
  );

  it("catches the offline throw and surfaces the shared notice", () => {
    expect(body).toContain("} catch {");
    expect(body).toContain("setNotice(noticeForCode(dict, undefined, 0))");
    // Selection/meal stay for the retry: no clearing in the catch.
    const catchBody = body.slice(body.indexOf("} catch {"));
    expect(catchBody).not.toContain("setChangeSeats([])");
    expect(catchBody).not.toContain('setStep("card")');
  });

  it("the offline notice is real copy in EN and AR", () => {
    const enNotice = noticeForCode(en as never, undefined, 0);
    const arNotice = noticeForCode(ar as never, undefined, 0);
    expect(enNotice.title.length).toBeGreaterThan(0);
    expect(arNotice.title.length).toBeGreaterThan(0);
    expect(arNotice.title).toMatch(/[؀-ۿ]/);
    expect(enNotice.title).not.toMatch(/[؀-ۿ]/);
  });
});

describe("REC-6 union — door finished history error state + retry", () => {
  const view = read("src/features/door/door-view.tsx");
  const shell = read("src/components/door/door-shell.tsx");
  const ctx = read("src/components/door/door-ctx.ts");

  it("fetch failure (!ok, malformed, offline) sets historyError", () => {
    expect(view).toContain("historyError");
    expect(view).toContain("setHistoryError(true)");
    expect(view).toContain("setHistoryError(false)");
    expect(view).not.toContain("history stays empty");
  });

  it("shell renders an alert + retry wired through ctx", () => {
    expect(ctx).toContain("historyError: boolean");
    expect(ctx).toContain("retryHistory: () => void");
    expect(shell).toContain("historyError");
    expect(shell).toContain('role="alert"');
    expect(shell).toContain("dict.doorHistoryFailed");
    expect(shell).toContain("retryHistory");
    expect(shell).toContain("dict.tryAgain");
  });

  it("doorHistoryFailed exists in EN and AR, language-pure", () => {
    expect(en.doorHistoryFailed.length).toBeGreaterThan(0);
    expect(ar.doorHistoryFailed).toMatch(/[؀-ۿ]/);
    expect(en.doorHistoryFailed).not.toMatch(/[؀-ۿ]/);
  });
});

describe("REC-6 union — countSampleGuests does not mask DB errors", () => {
  const stats = read("src/features/events/stats.ts");

  it("only the missing-column case reads 0; the rest rethrows", () => {
    const body = stats.slice(stats.indexOf("async function countSampleGuests"));
    expect(body).toContain("isMissingSampleColumnError");
    expect(body).toContain("throw err");
    expect(body).not.toMatch(/catch \{\s*return 0;/);
  });

  it("predicate: sqlite + pg missing column true, real errors false", async () => {
    const mod = await import("@/features/events");
    const pred = (mod as Record<string, unknown>)
      .isMissingSampleColumnError as (e: unknown) => boolean;
    expect(typeof pred).toBe("function");
    expect(pred(new Error("no such column: is_sample"))).toBe(true);
    expect(
      pred(new Error('column "is_sample" does not exist')),
    ).toBe(true);
    expect(pred(Object.assign(new Error("x"), { code: "42703" }))).toBe(true);
    expect(pred(new Error("database is locked"))).toBe(false);
    expect(pred(new Error("connection terminated"))).toBe(false);
    expect(pred(null)).toBe(false);
  });
});

describe("REC-6 union — ci.yml/axe + webhook doc truth", () => {
  for (const doc of ["README.md", "ARCHITECTURE.md", "DEPLOYMENT.md"]) {
    it(`${doc} aligns with docs/ci-workflow-pending.md`, () => {
      const s = read(doc);
      expect(s).not.toContain("local `ci.yml` axe step exists");
      expect(s).not.toContain("a local `ci.yml` axe step is unpushed");
      expect(s).toContain("docs/ci-workflow-pending.md");
      expect(s).toContain("manual-local");
      expect(s).toContain("17/17");
    });
  }

  it("webhook whitespace-only key named where fail-closed is claimed", () => {
    for (const doc of ["README.md", "ARCHITECTURE.md", "SECURITY.md"]) {
      expect(read(doc)).toContain("whitespace-only");
    }
  });
});
