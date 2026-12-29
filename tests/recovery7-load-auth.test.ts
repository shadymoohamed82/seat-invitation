import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// REC-7: load scenarios must run under account authority (default-on).
// Anonymous event creation is refused 403 ACCOUNT_REQUIRED and
// account-created events issue no host secret, so a load script that
// creates anonymously or rides ?host= fails at setup as documented —
// there is no runnable 300-guest proof path until it registers a
// scratch organizer and carries the session + CSRF pair.
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("load scripts use account authority, never the retired host secret", () => {
  it("k6 night-300 registers a scratch organizer and sends session+CSRF", () => {
    const src = read("scripts/k6/night-300.js");
    expect(src).toContain("/api/auth/register");
    expect(src).toContain("si_session");
    expect(src).toContain("x-csrf-token");
    expect(src).not.toContain("hostSecret");
    expect(src).not.toContain("?host=");
  });

  it("TS load scripts share the organizer helper, no host secret", () => {
    for (const p of ["scripts/load-test.ts", "scripts/load-poll-night.ts"]) {
      const src = read(p);
      expect(src, p).toContain("registerScratchOrganizer");
      expect(src, p).not.toContain("hostSecret");
      expect(src, p).not.toContain("?host=");
    }
    const helper = read("scripts/load-organizer.ts");
    expect(helper).toContain("/api/auth/register");
    expect(helper).toContain("si_csrf");
    expect(helper).toContain("x-csrf-token");
  });
});
