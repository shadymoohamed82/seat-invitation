import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BACKUP_TABLES as fromBackup } from "../src/lib/backup";
import { BACKUP_TABLES as fromTables } from "../src/lib/backup-tables";

describe("backup god-file extraction", () => {
  it("re-export is the identical list (public surface unchanged)", () => {
    expect(fromBackup).toBe(fromTables);
    expect(fromTables).toHaveLength(58); // +050 webhook tables (S5b)
    expect(fromTables[0]).toBe("venues");
    expect(fromTables.at(-1)).toBe("webhook_audit_log"); // 050 appended last (S5b)
    expect(new Set(fromTables).size).toBe(fromTables.length);
  });
  it("backup.ts is under the 600-line ratchet with no cap entry", () => {
    const src = readFileSync(join(process.cwd(), "src/lib/backup.ts"), "utf8");
    expect(src.split("\n").length - 1).toBeLessThanOrEqual(600);
    const ratchet = readFileSync(
      join(process.cwd(), "tests/eng-file-size-ratchet.test.ts"),
      "utf8",
    );
    expect(ratchet).not.toContain('"src/lib/backup.ts"');
  });
});
