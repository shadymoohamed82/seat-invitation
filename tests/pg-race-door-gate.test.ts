/**
 * Market gaps 5.8/6.5 — the real-Postgres door race proof's gate.
 *
 * The races themselves (scripts/pg-race-door.ts: concurrent check-in
 * of one guest, walk-in capacity, admit/decline first decision,
 * general-link seat cap) can only run on real Postgres — SQLite
 * serialises writers and pg-mem does not enforce FOR UPDATE — so
 * they run in CI's pg-race job against its Postgres service, never
 * here. What this file proves is the honesty contract around them:
 * no DATABASE_URL means a loud SKIP (never a fake pass on the SQLite
 * fallback), a required proof with no DATABASE_URL refuses, and a
 * remote or non-Postgres DATABASE_URL always refuses, so race
 * fixtures can never write to a real database.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pgRaceGate } from "../scripts/pg-race-gate";

describe("pg-race gate (door + booking proofs)", () => {
  it("unset DATABASE_URL skips cleanly when the proof is not required", () => {
    const gate = pgRaceGate(undefined, false);
    expect(gate.action).toBe("skip");
    if (gate.action === "skip") expect(gate.reason).toMatch(/NOT a pass/);
    expect(pgRaceGate("", false).action).toBe("skip");
  });

  it("unset DATABASE_URL refuses when required (CI can never skip green)", () => {
    expect(pgRaceGate(undefined, true).action).toBe("refuse");
    expect(pgRaceGate("", true).action).toBe("refuse");
  });

  it("localhost Postgres runs, in both URL spellings", () => {
    expect(
      pgRaceGate("postgres://postgres:postgres@localhost:5432/pgrace", true).action,
    ).toBe("run");
    expect(
      pgRaceGate("postgresql://postgres:postgres@127.0.0.1:5432/pgrace", false).action,
    ).toBe("run");
  });

  it("a remote host always refuses, required or not", () => {
    const remote = "postgres://user:pass@db.example.com:5432/prod";
    expect(pgRaceGate(remote, false).action).toBe("refuse");
    expect(pgRaceGate(remote, true).action).toBe("refuse");
  });

  it("a query string cannot redirect the race past the localhost check", () => {
    // pg-connection-string lets ?host= override the URL hostname, so
    // a loopback-looking DATABASE_URL could run race fixtures on a
    // remote database. Any query string refuses.
    for (const bad of [
      "postgres://postgres:postgres@localhost:5432/pgrace?host=db.example.com",
      "postgres://postgres:postgres@localhost:5432/pgrace?hostaddr=203.0.113.9",
      "postgres://postgres:postgres@localhost:5432/pgrace?sslmode=require",
    ]) {
      expect(pgRaceGate(bad, false).action).toBe("refuse");
      expect(pgRaceGate(bad, true).action).toBe("refuse");
    }
  });

  it("a set-but-wrong DATABASE_URL refuses instead of skipping", () => {
    expect(pgRaceGate("file:./dev.db", false).action).toBe("refuse");
    expect(pgRaceGate("not a url", false).action).toBe("refuse");
    expect(pgRaceGate("mysql://root@localhost:3306/app", false).action).toBe("refuse");
  });

  it("the door script carries all four scenarios and the required flag", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "scripts/pg-race-door.ts"),
      "utf8",
    );
    for (const name of ["checkin", "walkin-capacity", "admit-decline", "general-cap"]) {
      expect(src).toContain(name);
    }
    expect(src).toContain("PG_RACE_REQUIRED");
    expect(src).toContain("enforcePgRaceGate");
  });

  it("CI runs the proof against a Postgres service with the required flag", () => {
    const ci = fs.readFileSync(
      path.join(process.cwd(), ".github/workflows/ci.yml"),
      "utf8",
    );
    expect(ci).toContain("pg-race:");
    expect(ci).toContain("postgres:16");
    expect(ci).toContain("ssl=on");
    expect(ci).toContain("NODE_EXTRA_CA_CERTS");
    expect(ci).toContain('PG_RACE_REQUIRED: "1"');
    expect(ci).toContain("npm run test:pg-race");
  });
});
