/**
 * Real-Postgres proof for migration 001 (host accounts) — v2.11.1, Phase 3.
 * Runs against ISOLATED local Postgres 16 databases — never production,
 * never Neon. Two databases:
 *   seat_invitation_pg001      — fresh install: full migration, then the
 *                                account flow + per-account rate limiting.
 *   seat_invitation_pg001_upg  — upgrade: 000-only first, an event with a
 *                                secret + recovery code, then full migrate
 *                                (001 lands after 000), then claim.
 * v2.11.1 note: migration 005 (one-time orphan delete, zero rows on a
 * fresh DB) is now part of the full migration — the fresh check expects
 * 000+001+002+003+004+005; the upgrade check still asserts 001 lands.
 * Usage:
 *   DATABASE_URL=postgres://postgres:<password>@localhost:5432/seat_invitation_pg001 \
 *     npx tsx scripts/pg-proof-001.ts
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { getDb, closeDb, openDb, row } from "../src/lib/db";
import { migrateDatabase, applyMigrations } from "../src/lib/migrations";
import { ensureVenues } from "@/features/seating";
import { createEvent } from "../src/features/events";
import { createEventWithHostSecret } from "../src/features/events";
import { verifyHostSecret } from "../src/lib/host-auth";
import { verifyRecoveryCode } from "../src/lib/host-recovery";
import {
  createAccount,
  authenticateAccount,
  createSession,
  verifySessionToken,
  claimEvent,
  getEventOwnerAccountId,
} from "../src/lib/host-accounts";
import { enforceRateLimit } from "../src/lib/api";

let pass = 0;
function ok(name: string, cond: boolean, extra = ""): void {
  if (!cond) throw new Error(`FAIL: ${name} ${extra}`);
  pass++;
  console.log(`ok ${pass} - ${name}${extra ? ` (${extra})` : ""}`);
}

async function columns(db: Awaited<ReturnType<typeof getDb>>, table: string): Promise<string[]> {
  return (
    await db
      .prepare(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ? ORDER BY ordinal_position`,
      )
      .all(table)
  ).map((r) => r.column_name as string);
}

async function main(): Promise<void> {
  const dbName = new URL(process.env.DATABASE_URL ?? "").pathname.slice(1);
  const fresh = dbName === "seat_invitation_pg001";

  if (fresh) {
    // ---- Fresh install: full migration on real Postgres ----
    const report = await migrateDatabase();
    ok(
      "migrations apply 000+001+002+003+004+005 on real pg",
      ["000", "001", "002", "003", "004", "005"].every(
        (v) => report.applied.includes(v) || report.alreadyApplied.includes(v),
      ),
      `applied=${report.applied.join(",")}`,
    );
    const db = await getDb();
    ok(
      "host_accounts columns exact on real pg",
      JSON.stringify(await columns(db, "host_accounts")) ===
        JSON.stringify(["id", "email", "password_hash", "reset_code_hash", "created_at"]),
    );
    ok(
      "host_sessions columns exact on real pg",
      JSON.stringify(await columns(db, "host_sessions")) ===
        JSON.stringify([
          "id",
          "account_id",
          "token_hash",
          "csrf_hash",
          "expires_at",
          "created_at",
          "last_seen_at",
          "device_label",
        ]),
    );
    const ownerCol = row<{ data_type: string }>(
      await db
        .prepare(
          `SELECT data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'events' AND column_name = 'owner_account_id'`,
        )
        .get(),
    );
    ok("events.owner_account_id exists on real pg", ownerCol?.data_type === "text", `got ${ownerCol?.data_type}`);
    const fk = row<{ n: number }>(
      await db
        .prepare(
          `SELECT COUNT(*) AS n FROM information_schema.table_constraints WHERE constraint_type = 'FOREIGN KEY' AND table_name = 'events' AND constraint_name LIKE '%owner%'`,
        )
        .get(),
    );
    // The ALTER … REFERENCES form creates a real FK constraint on pg
    // (pg-mem would not prove this — it does not enforce FKs).
    ok("events.owner_account_id has a real FK constraint on real pg", (fk?.n ?? 0) >= 1, `n=${fk?.n}`);

    // ---- Account flow on real pg ----
    await ensureVenues();
    const { account, resetCode } = await createAccount("pg-proof@example.com", "correct-horse-battery");
    ok("account created on real pg", !!account.id && resetCode.length === 14);
    let dup = false;
    try {
      await createAccount("PG-PROOF@example.com", "correct-horse-battery");
    } catch {
      dup = true;
    }
    ok("duplicate email (case-insensitive) refused on real pg", dup);
    ok("login works on real pg", (await authenticateAccount("pg-proof@example.com", "correct-horse-battery"))?.id === account.id);
    ok("wrong password refused on real pg", (await authenticateAccount("pg-proof@example.com", "wrong")) === null);
    const { token } = await createSession(account.id, "pg-proof device");
    const verified = await verifySessionToken(token);
    ok("session verifies on real pg", verified?.account.id === account.id);
    const event = await createEvent({ name: "PG 001 Dinner", date: "2027-03-12T19:00:00", venueId: "grand-hall" });
    ok("fresh event is unowned on real pg", (await getEventOwnerAccountId(event.id)) === null);
    ok("claim works on real pg", (await claimEvent(event.id, account.id)).outcome === "claimed");
    ok("owner recorded on real pg", (await getEventOwnerAccountId(event.id)) === account.id);

    // ---- Per-account rate-limit keying on real pg ----
    // Two accounts, ONE shared IP: the bucket key must be the account,
    // not the IP — A fills 10, 11th is 429, B's first call still 200.
    const b = await createAccount("pg-proof-b@example.com", "correct-horse-battery");
    const bSession = await createSession(b.account.id, "pg-proof device B");
    const sharedIp = "198.51.100.99";
    const reqFor = (t: string) =>
      new NextRequest(new URL("http://localhost/api/auth/reset-code"), {
        method: "POST",
        headers: {
          "x-forwarded-for": sharedIp,
          Cookie: `si_session=${t}; si_csrf=x`,
          "Content-Type": "application/json",
        },
        body: "{}",
      });
    let allowed = 0;
    for (let i = 0; i < 10; i++) {
      if ((await enforceRateLimit(reqFor(token), "auth", "proof-reset-code")) === null) allowed++;
    }
    ok("A fills the auth bucket 10x on real pg", allowed === 10, `allowed=${allowed}`);
    ok(
      "A's 11th call is rate-limited on real pg",
      (await enforceRateLimit(reqFor(token), "auth", "proof-reset-code")) !== null,
    );
    ok(
      "B's first call from the same IP is allowed on real pg",
      (await enforceRateLimit(reqFor(bSession.token), "auth", "proof-reset-code")) === null,
    );
  } else {
    // ---- Upgrade: 000-only first, event + secret + recovery, then 001 ----
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-pg001-upg-"));
    fs.copyFileSync(
      path.join(process.cwd(), "migrations", "000-baseline.sql"),
      path.join(dir, "000-baseline.sql"),
    );
    await applyMigrations(await openDb(), { migrationsDir: dir });
    await ensureVenues();
    const { event, hostSecret, recoveryCode } = await createEventWithHostSecret({
      name: "PG 001 Legacy Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    ok("legacy event created on 000-only real pg", !!event.id);
    const report = await migrateDatabase();
    ok(
      "upgrade applies 001+002+003+004+005 on real pg",
      ["001", "002", "003", "004", "005"].every((v) => report.applied.includes(v)),
      `applied=${report.applied.join(",")}`,
    );
    ok("legacy event owner is NULL after upgrade", (await getEventOwnerAccountId(event.id)) === null);
    ok("legacy secret still verifies after upgrade", await verifyHostSecret(event.id, hostSecret));
    ok("legacy recovery code still verifies after upgrade", await verifyRecoveryCode(event.id, recoveryCode));
    const { account } = await createAccount("pg-upgrade@example.com", "correct-horse-battery");
    ok("legacy event claims after upgrade", (await claimEvent(event.id, account.id)).outcome === "claimed");
    ok("secret still verifies after claim", await verifyHostSecret(event.id, hostSecret));
    ok("recovery code still verifies after claim", await verifyRecoveryCode(event.id, recoveryCode));
  }

  await closeDb();
  console.log(`\nPASS — ${pass}/${pass} checks on ${dbName}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
