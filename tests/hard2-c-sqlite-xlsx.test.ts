/**
 * Hardening slice C — SQLite/Postgres adapter parity + xlsx risk.
 * Fail-before evidence (base 5ffa17e): missing params silently bind
 * NULL on SQLite but error on Postgres; Date/object params silently
 * bind NULL on SQLite; SQLite-only SQL reaches Postgres to fail
 * obscurely (or diverge: LIKE case, GLOB); production without
 * DATABASE_URL silently opens an ephemeral SQLite file; the guest
 * Excel parser has no size/row/zip bounds of its own and xlsx
 * 0.18.5 carries CVE-2023-30533 + CVE-2024-22363.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { useTempDb } from "./setup";
import {
  assertStoreSelection,
  createPgAdapter,
  getDb,
  translateSqliteToPg,
  type PgPoolLike,
} from "@/lib/db";
import {
  MAX_GUEST_FILE_BYTES,
  parseGuestListExcel,
} from "@/lib/shared/parse-guest-list";
import { searchOperatorAccounts } from "@/features/access";

await useTempDb();

function fakePgPool() {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const pool: PgPoolLike = {
    query: async (sql, params) => {
      calls.push({ sql, params });
      return { rows: [], rowCount: 0 };
    },
    connect: async () => {
      throw new Error("no tx in this test");
    },
    end: async () => {},
  };
  return { pool, calls };
}

describe("adapter param parity (slice C)", () => {
  it("missing/extra params are refused identically on both stores", async () => {
    const db = await getDb();
    await expect(db.prepare("SELECT ? AS a, ? AS b").get(1)).rejects.toThrow(
      /placeholder/i,
    );
    await expect(db.prepare("SELECT ? AS a").get(1, 2)).rejects.toThrow(
      /placeholder/i,
    );
    const { pool, calls } = fakePgPool();
    const pg = createPgAdapter(pool);
    await expect(pg.prepare("SELECT ? AS a, ? AS b").get(1)).rejects.toThrow(
      /placeholder/i,
    );
    expect(calls).toHaveLength(0);
  });

  it("non-portable param types are refused, never silently NULL", async () => {
    const db = await getDb();
    for (const bad of [undefined, Number.NaN, Infinity, new Date(), {}, [1], 10n]) {
      await expect(
        db.prepare("SELECT ? AS a").get(bad),
        String(typeof bad),
      ).rejects.toThrow(/parameter/i);
    }
    const { pool, calls } = fakePgPool();
    const pg = createPgAdapter(pool);
    await expect(pg.prepare("SELECT ? AS a").get(undefined)).rejects.toThrow(
      /parameter/i,
    );
    expect(calls).toHaveLength(0);
    // Portable types still pass on SQLite.
    await expect(db.prepare("SELECT ? AS a").get("x")).resolves.toMatchObject({ a: "x" });
    await expect(db.prepare("SELECT ? AS a").get(null)).resolves.toMatchObject({ a: null });
    await expect(db.prepare("SELECT ? AS a").get(3)).resolves.toMatchObject({ a: 3 });
  });

  it("? inside literals/comments does not count as a placeholder", async () => {
    const db = await getDb();
    await expect(
      db.prepare("SELECT 'what?' AS a, ? AS b -- why ?\n").get(7),
    ).resolves.toMatchObject({ a: "what?", b: 7 });
  });
});

describe("dialect guard (slice C)", () => {
  it("SQLite-only constructs are refused before Postgres, by name", () => {
    for (const sql of [
      "PRAGMA table_info(events)",
      "SELECT * FROM guests WHERE name GLOB 'A*'",
      "SELECT strftime('%Y', created_at) FROM events",
      "INSERT OR REPLACE INTO t (a) VALUES (?)",
      "SELECT * FROM t ORDER BY name COLLATE NOCASE",
      "SELECT last_insert_rowid()",
      "SELECT name FROM sqlite_master",
    ]) {
      expect(() => translateSqliteToPg(sql), sql).toThrow(/not portable|SQLite-only/i);
    }
    // Translated / portable constructs still pass.
    expect(translateSqliteToPg("INSERT OR IGNORE INTO t (a) VALUES (?)")).toContain(
      "ON CONFLICT DO NOTHING",
    );
    expect(translateSqliteToPg("SELECT 'PRAGMA ?' AS a WHERE b = ?")).toBe(
      "SELECT 'PRAGMA ?' AS a WHERE b = $1",
    );
  });

  it("Postgres-only constructs are refused on SQLite, by name", async () => {
    const db = await getDb();
    expect(() => db.prepare("SELECT $1 AS a")).toThrow(
      /not portable|Postgres-only/i,
    );
    expect(() =>
      db.prepare("SELECT * FROM events WHERE name ILIKE ?"),
    ).toThrow(/not portable|Postgres-only/i);
    expect(() =>
      db.prepare("SELECT id FROM events WHERE id = ? FOR UPDATE"),
    ).toThrow(/not portable|Postgres-only/i);
  });
});

describe("store selection containment (slice C)", () => {
  it("production without DATABASE_URL never silently opens SQLite", () => {
    expect(() =>
      assertStoreSelection({ NODE_ENV: "production" } as NodeJS.ProcessEnv),
    ).toThrow(/DATABASE_URL/);
    expect(() =>
      assertStoreSelection({
        NODE_ENV: "production",
        VERCEL: "1",
        DATABASE_PATH: "/tmp/x.db",
      } as NodeJS.ProcessEnv),
    ).toThrow(/DATABASE_URL/);
  });

  it("deliberate local/scratch SQLite and production Postgres still work", () => {
    expect(
      assertStoreSelection({
        NODE_ENV: "production",
        DATABASE_PATH: "/tmp/scratch.db",
      } as NodeJS.ProcessEnv),
    ).toBe("sqlite");
    expect(assertStoreSelection({} as NodeJS.ProcessEnv)).toBe("sqlite");
    expect(
      assertStoreSelection({
        NODE_ENV: "production",
        DATABASE_URL: "postgres://example.invalid/db",
      } as NodeJS.ProcessEnv),
    ).toBe("pg");
  });
});

describe("LIKE parity (slice C)", () => {
  it("operator search is case-insensitive on the SQLite store too", async () => {
    const db = await getDb();
    await db
      .prepare(
        "INSERT INTO host_accounts (id, email, password_hash, created_at) VALUES (?, ?, 'h', '2026-01-01')",
      )
      .run("hard2c-op", "MixedCase@Example.com");
    const found = await searchOperatorAccounts("mixedcase@example");
    expect(found.accounts.map((a) => a.id)).toContain("hard2c-op");
    const foundUpper = await searchOperatorAccounts("MIXEDCASE@EXAMPLE");
    expect(foundUpper.accounts.map((a) => a.id)).toContain("hard2c-op");
  });
});

describe("xlsx containment (slice C)", () => {
  it("the installed xlsx is past both CVE fixes and not the npm 0.18.5", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "node_modules/xlsx/package.json"), "utf8"),
    ) as { version: string; license: string };
    expect(pkg.license).toBe("Apache-2.0");
    const [major, minor, patch] = pkg.version.split(".").map(Number);
    // CVE-2024-22363 fixed in 0.20.2; CVE-2023-30533 in 0.19.3.
    expect(major > 0 || minor > 20 || (minor === 20 && patch >= 2)).toBe(true);
    const root = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"),
    ) as { dependencies: Record<string, string> };
    expect(root.dependencies.xlsx).not.toMatch(/^\^?0\.18\.5$/);
  });

  it("oversize, empty and HTML-disguised files are refused by the parser itself", async () => {
    await expect(
      parseGuestListExcel(new ArrayBuffer(MAX_GUEST_FILE_BYTES + 1)),
    ).rejects.toThrow(/too large|size/i);
    await expect(parseGuestListExcel(new ArrayBuffer(0))).rejects.toThrow(
      /empty|too large|size|unsupported/i,
    );
    const html = new TextEncoder().encode(
      "<html><table><tr><td>Mona</td></tr></table></html>",
    );
    await expect(
      parseGuestListExcel(html.buffer as ArrayBuffer),
    ).rejects.toThrow(/unsupported|format/i);
  });

  it("a zip-bomb-shaped xlsx (huge declared expansion) is refused pre-parse", async () => {
    // Minimal zip: one stored entry whose central directory declares
    // a 500 MB uncompressed size. The guard reads the directory, so
    // no real 500 MB payload is needed to prove the refusal.
    const name = new TextEncoder().encode("xl/worksheets/sheet1.xml");
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(26, name.length, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint32(20, 10, true); // compressed
    central.setUint32(24, 500 * 1024 * 1024, true); // uncompressed
    central.setUint16(28, name.length, true);
    const cdOffset = 30 + name.length;
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, 1, true);
    end.setUint16(10, 1, true);
    end.setUint32(12, 46 + name.length, true);
    end.setUint32(16, cdOffset, true);
    const bytes = new Uint8Array(cdOffset + 46 + name.length + 22);
    bytes.set(new Uint8Array(local.buffer), 0);
    bytes.set(name, 30);
    bytes.set(new Uint8Array(central.buffer), cdOffset);
    bytes.set(name, cdOffset + 46);
    bytes.set(new Uint8Array(end.buffer), cdOffset + 46 + name.length);
    await expect(parseGuestListExcel(bytes.buffer as ArrayBuffer)).rejects.toThrow(
      /expand|too large|size/i,
    );
  });

  it("CSV guest lists still parse (format preserved)", async () => {
    const csv = new TextEncoder().encode("Name,Seats\nMona Ali,3\nSara,2\n");
    const rows = await parseGuestListExcel(csv.buffer as ArrayBuffer);
    expect(rows.map((r) => [r.name, r.partySize])).toEqual([
      ["Mona Ali", 3],
      ["Sara", 2],
    ]);
  });
});
