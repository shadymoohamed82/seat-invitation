/**
 * Shared error UI (v2.8 Wave 2) — noticeForCode.
 *
 * Every code in the registry maps to WHAT / WHY / WHAT NEXT in the
 * current language; guest-facing refusals name a next step and never
 * name another guest; HTTP statuses map correctly when the body
 * carries no code; an unknown code falls back to the generic reason —
 * never empty, never a stack trace.
 */
import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "@/lib/error-codes";
import { noticeForCode } from "@/lib/error-ui";
import { dicts } from "@/lib/i18n";

describe("noticeForCode — every registry code", () => {
  it("maps every code in error-codes.ts to a non-empty title + a next step, EN + AR", async () => {
    for (const [code, def] of Object.entries(ERROR_CODES)) {
      for (const lang of ["en", "ar"] as const) {
        const notice = noticeForCode(dicts[lang], code, def.status);
        expect(notice.title, `${lang}[${code}].title`).toBeTruthy();
        expect(notice.title.trim().length, `${lang}[${code}].title`).toBeGreaterThan(0);
        expect(notice.action, `${lang}[${code}].action`).toBeTruthy();
        expect(notice.action!.trim().length, `${lang}[${code}].action`).toBeGreaterThan(0);
        expect(notice.reason, `${lang}[${code}].reason`).toBeTruthy();
      }
    }
  });

  it("KEEP_APART names no other guest and never says 'rule'", async () => {
    for (const lang of ["en", "ar"] as const) {
      const notice = noticeForCode(dicts[lang], "KEEP_APART", 409);
      const all = `${notice.title} ${notice.reason ?? ""} ${notice.action ?? ""}`;
      // A made-up other-guest name must not appear anywhere.
      expect(all).not.toContain("Omar");
      expect(all).not.toContain("Sara");
      // The guest is never told about a rule (§b.4).
      expect(all.toLowerCase()).not.toContain("rule");
    }
    // The next step is a real one: pick another seat, or ask the host.
    expect(noticeForCode(dicts.en, "KEEP_APART", 409).action).toMatch(
      /ask the host/i,
    );
  });

  it("guest-facing refusals name a next step the person can take", async () => {
    const cases: Array<[string, number, RegExp]> = [
      ["FROZEN", 409, /host/i],
      ["GUEST_DECLINED", 409, /change your mind|link/i],
      ["WRONG_PIN", 403, /host/i],
      ["UNKNOWN_ENTRY_CODE", 404, /try again/i],
      ["NOT_CONFIRMED", 409, /confirm/i],
    ];
    for (const [code, status, next] of cases) {
      const notice = noticeForCode(dicts.en, code, status);
      expect(notice.action, `${code}.action`).toMatch(next);
    }
  });

  it("HTTP statuses map correctly with no code", async () => {
    expect(noticeForCode(dicts.en, undefined, 429).title).toBe(
      dicts.en.rateLimitedTitle,
    );
    expect(noticeForCode(dicts.en, undefined, 403).title).toBe(
      dicts.en.errForbiddenTitle,
    );
    expect(noticeForCode(dicts.en, undefined, 404).title).toBe(
      dicts.en.notFoundTitle,
    );
    expect(noticeForCode(dicts.en, undefined, 410).title).toBe(
      dicts.en.eventDeletedTitle,
    );
    // A 429 wins over a stale code, too.
    expect(noticeForCode(dicts.en, "SEAT_UNAVAILABLE", 429).title).toBe(
      dicts.en.rateLimitedTitle,
    );
  });

  it("unknown code falls back to the generic reason — never empty, never a stack trace", async () => {
    for (const lang of ["en", "ar"] as const) {
      const notice = noticeForCode(dicts[lang], "NO_SUCH_CODE", 500);
      expect(notice.title).toBe(dicts[lang].errorTitle);
      expect(notice.reason).toBeTruthy();
      expect(notice.action).toBeTruthy();
      const all = `${notice.title} ${notice.reason} ${notice.action}`;
      expect(all).not.toMatch(/at\s+\w+\s*\(/); // no stack frame
      expect(all).not.toContain("Error:");
      expect(all).not.toContain("undefined");
    }
    expect(noticeForCode(dicts.en, undefined, 500).title).toBe(
      dicts.en.errorTitle,
    );
  });

  it("HOLD_PENDING (202) is a wait, not an error", async () => {
    const notice = noticeForCode(dicts.en, "HOLD_PENDING", 202);
    expect(notice.title).toMatch(/waiting/i);
    expect(notice.action).toMatch(/entry card/i);
  });
});
