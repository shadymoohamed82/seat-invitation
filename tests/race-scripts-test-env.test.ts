/**
 * CI #452 regression pin: the scratch race/concurrency scripts seed
 * guests (minting credentials) but run under tsx with NODE_ENV unset,
 * unlike vitest which sets NODE_ENV=test. Guest-credential derivation
 * deliberately gives NO dev pepper when NODE_ENV is unset (F2: an
 * operator shell must never silently hash under the public dev value),
 * so both CI jobs died at seed time with GuestCredentialPepperError
 * while the unit suite stayed green.
 *
 * The scripts are scratch-only by construction (concurrency refuses
 * DATABASE_URL; pg-race refuses non-localhost), so each one declares
 * itself a test process when NODE_ENV is unset. An explicit
 * NODE_ENV=production is respected — minting then still fails closed
 * without a real pepper.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SCRATCH_RACE_SCRIPTS = [
  "scripts/concurrency-test.ts",
  "scripts/pg-race-booking.ts",
  "scripts/pg-race-door.ts",
];

describe("scratch race scripts declare test env (CI #452)", () => {
  for (const rel of SCRATCH_RACE_SCRIPTS) {
    it(`${rel} defaults NODE_ENV to test when unset`, () => {
      const src = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(src).toContain(
        '(process.env as Record<string, string | undefined>)["NODE_ENV"] ??= "test"',
      );
    });
  }
});
