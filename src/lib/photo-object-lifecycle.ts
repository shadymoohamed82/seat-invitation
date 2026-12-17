/**
 * Photo-object lifecycle (maturity slice C) — the three joins that
 * gated flipping PHOTO_OBJECT_STORAGE on (docs/object-storage-r2.md):
 *
 * 1. BACKUP: a DB dump holds `r2:` refs, not bytes. The backup file
 *    now carries a photo-object MANIFEST (keys + known bytes) inside
 *    its checksum, and restore names the bucket dependency instead
 *    of silently producing photo-less venues. Bytes themselves stay
 *    in R2 (that is the point); the manifest is what a drill checks
 *    the bucket against (`missingPhotoObjects`).
 * 2. ORPHANS: photo DELETE / replace / quota-refusal can leave an
 *    unreferenced content-addressed object. The sweep deletes only
 *    objects no venue row references AND older than a grace window
 *    (an upload PUTs before its row commits — grace covers that
 *    race and a restore-in-progress). Operator-run only: nothing
 *    here is scheduled, no cron, no automatic sending/deleting
 *    beyond an explicit sweep call.
 * 3. ERASURE: candidates are collected before the erasure
 *    transaction, deleted AFTER it only if still unreferenced
 *    globally (a shared/duplicated venue keeps its photo). Flag
 *    off or a failed DELETE = pending, reported — never assumed.
 *
 * Flag OFF (today): every function is inert or read-only over refs
 * that do not exist yet; data-URL behaviour is byte-identical.
 */
import { getDb, rows, type DbAdapter } from "./db";
import {
  deletePhotoObject, listPhotoObjects, objectStorageConfig,
  parsePhotoObjectRef, UNKNOWN_OBJECT_PHOTO_BYTES,
  type ListedPhotoObject,
} from "./object-storage";

type Deps = {
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
  now?: Date;
};

/* ---------------- backup manifest ---------------- */

export interface PhotoObjectManifest {
  /** Sorted unique object keys referenced by venue rows. */
  keys: string[];
  /** Sum of byte suffixes; bare refs contribute 0 here and are
   *  counted in unknownByteRefs (never silently under-reported). */
  knownBytes: number;
  unknownByteRefs: number;
}

/** Pure: manifest from stored venue-photo values (any shape). */
export function photoObjectManifest(
  photos: Iterable<string | null | undefined>,
): PhotoObjectManifest {
  const byKey = new Map<string, number | null>();
  for (const photo of photos) {
    const ref = parsePhotoObjectRef(photo);
    if (!ref) continue;
    const prev = byKey.get(ref.key);
    if (prev === undefined || (prev === null && ref.bytes !== null)) {
      byKey.set(ref.key, ref.bytes);
    }
  }
  const keys = [...byKey.keys()].sort();
  let knownBytes = 0, unknownByteRefs = 0;
  for (const key of keys) {
    const bytes = byKey.get(key);
    if (bytes == null) unknownByteRefs++;
    else knownBytes += bytes;
  }
  return { keys, knownBytes, unknownByteRefs };
}

/** Pure drill check: manifest keys absent from a bucket listing. */
export function missingPhotoObjects(
  manifest: PhotoObjectManifest,
  listed: Iterable<ListedPhotoObject | string>,
): string[] {
  const present = new Set(
    [...listed].map((l) => (typeof l === "string" ? l : l.key)),
  );
  return manifest.keys.filter((k) => !present.has(k));
}

/* ---------------- references ---------------- */

/** Every object key any venue row currently references. */
export async function referencedPhotoObjectKeys(
  db?: DbAdapter,
): Promise<Set<string>> {
  const conn = db ?? (await getDb());
  const found = rows<{ photo: string }>(
    await conn.prepare(
      `SELECT DISTINCT photo FROM venues WHERE photo LIKE 'r2:%'`,
    ).all(),
  );
  const keys = new Set<string>();
  for (const r of found) {
    const ref = parsePhotoObjectRef(r.photo);
    if (ref) keys.add(ref.key);
  }
  return keys;
}

/* ---------------- orphan sweep ---------------- */

export const DEFAULT_ORPHAN_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

export interface OrphanPlan {
  /** Unreferenced and past grace — safe to delete. */
  orphans: string[];
  /** Unreferenced but inside grace (or undated) — kept. */
  heldYoung: string[];
  referenced: number;
}

/** Pure sweep decision. Undated objects are held, never deleted:
 *  without LastModified we cannot prove the grace window passed. */
export function planOrphanCleanup(input: {
  listed: ListedPhotoObject[];
  referenced: ReadonlySet<string>;
  now: Date;
  graceMs?: number;
}): OrphanPlan {
  const graceMs = input.graceMs ?? DEFAULT_ORPHAN_GRACE_MS;
  const orphans: string[] = [], heldYoung: string[] = [];
  let referenced = 0;
  for (const obj of input.listed) {
    if (input.referenced.has(obj.key)) { referenced++; continue; }
    const modified = obj.lastModified ? Date.parse(obj.lastModified) : NaN;
    if (Number.isFinite(modified) && input.now.getTime() - modified >= graceMs) {
      orphans.push(obj.key);
    } else {
      heldYoung.push(obj.key);
    }
  }
  return { orphans: orphans.sort(), heldYoung: heldYoung.sort(), referenced };
}

export type OrphanSweepResult =
  | { state: "disabled" }
  | { state: "listing-failed" }
  | {
      state: "done"; dryRun: boolean; listed: number;
      referenced: number; heldYoung: number;
      deleted: string[]; failed: string[];
    };

/**
 * Operator-run sweep. Aborts (deletes nothing) when disabled or
 * when the listing fails — a partial bucket view must never turn
 * referenced photos into "orphans". dryRun reports the plan only.
 */
export async function sweepPhotoObjectOrphans(
  deps: Deps & { dryRun?: boolean; graceMs?: number } = {},
): Promise<OrphanSweepResult> {
  if (!objectStorageConfig(deps.env)) return { state: "disabled" };
  const listed = await listPhotoObjects(deps);
  if (listed === null) return { state: "listing-failed" };
  const referenced = await referencedPhotoObjectKeys();
  const plan = planOrphanCleanup({
    listed, referenced, now: deps.now ?? new Date(), graceMs: deps.graceMs,
  });
  const deleted: string[] = [], failed: string[] = [];
  if (!deps.dryRun) {
    for (const key of plan.orphans) {
      (await deletePhotoObject(key, deps) ? deleted : failed).push(key);
    }
  }
  return {
    state: "done", dryRun: !!deps.dryRun, listed: listed.length,
    referenced: plan.referenced, heldYoung: plan.heldYoung.length,
    deleted: deps.dryRun ? plan.orphans : deleted, failed,
  };
}

/* ---------------- erasure join ---------------- */

/**
 * Candidate refs for an account erasure: object photos on venues
 * its events use. Collect BEFORE the erasure transaction deletes
 * the events/venues; delete after, reference-checked.
 */
export async function collectErasurePhotoObjectRefs(
  accountId: string,
): Promise<string[]> {
  const db = await getDb();
  const found = rows<{ photo: string }>(
    await db.prepare(
      `SELECT DISTINCT v.photo FROM venues v
        WHERE v.photo LIKE 'r2:%' AND v.id IN
          (SELECT DISTINCT venue_id FROM events
            WHERE owner_account_id = ? AND venue_id IS NOT NULL)`,
    ).all(accountId),
  );
  return found.map((r) => r.photo).filter((p) => parsePhotoObjectRef(p));
}

export interface ErasurePhotoCleanup {
  deleted: string[];
  /** Still referenced by a surviving venue — correctly kept. */
  keptReferenced: string[];
  /** Unreferenced but not deleted (flag off / DELETE failed).
   *  The operator owns these keys until a sweep or manual delete;
   *  they are reported, never silently dropped. */
  pending: string[];
}

/** Post-erasure: delete candidates nobody references anymore. */
export async function cleanupErasedPhotoObjects(
  candidates: string[],
  deps: Deps = {},
): Promise<ErasurePhotoCleanup> {
  const result: ErasurePhotoCleanup = { deleted: [], keptReferenced: [], pending: [] };
  if (candidates.length === 0) return result;
  const referenced = await referencedPhotoObjectKeys();
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const ref = parsePhotoObjectRef(candidate);
    if (!ref || seen.has(ref.key)) continue;
    seen.add(ref.key);
    if (referenced.has(ref.key)) { result.keptReferenced.push(ref.key); continue; }
    if (await deletePhotoObject(ref.key, deps)) result.deleted.push(ref.key);
    else result.pending.push(ref.key);
  }
  return result;
}

/** Quota charge for a manifest-style unknown ref (re-exported so
 *  quota/docs name one constant). */
export { UNKNOWN_OBJECT_PHOTO_BYTES };
