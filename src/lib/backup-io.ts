import fs from "node:fs";

import type { BackupFile } from "./backup";

export function writeBackup(file: BackupFile, path: string): void {
  // Atomic + owner-only: the dump holds credential hashes, so it
  // must never sit world-readable, and a crash mid-write must not
  // leave a truncated file that looks like a backup. Write a temp
  // file in the same directory, fsync, then rename over the target.
  const tmp = `${path}.tmp-${process.pid}`;
  const fd = fs.openSync(tmp, "w", 0o600);
  try {
    fs.writeSync(fd, JSON.stringify(file, null, 2), null, "utf8");
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, path);
  try {
    fs.chmodSync(path, 0o600);
  } catch {
    /* rename already landed; mode is best-effort on odd filesystems */
  }
}

export interface BackupFreshness {
  code: "FRESH" | "STALE" | "CREATED_AT_INVALID" | "CREATED_AT_IN_FUTURE";
  stale: boolean;
  /** Age of the backup in hours — this IS the RPO if it is the
   *  newest copy: everything written after createdAt is lost. */
  ageHours: number | null;
  maxAgeHours: number;
}

/** Pure RPO verdict over a backup's createdAt. A future timestamp
 *  (beyond 5 min clock skew) is refused by code, never read as
 *  "extra fresh" — it means a wrong clock or an edited file. */
export function assessBackupFreshness(
  createdAt: string,
  nowMs: number = Date.now(),
  maxAgeHours: number = 168,
): BackupFreshness {
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) {
    return { code: "CREATED_AT_INVALID", stale: true, ageHours: null, maxAgeHours };
  }
  const ageMs = nowMs - created;
  if (ageMs < -5 * 60_000) {
    return { code: "CREATED_AT_IN_FUTURE", stale: true, ageHours: ageMs / 3_600_000, maxAgeHours };
  }
  const ageHours = Math.max(0, ageMs / 3_600_000);
  const stale = ageHours > maxAgeHours;
  return { code: stale ? "STALE" : "FRESH", stale, ageHours, maxAgeHours };
}
