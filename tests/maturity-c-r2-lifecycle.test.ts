/**
 * Maturity slice C — R2 prep completion (flag OFF, mock store):
 * quota sums r2: rows, backup manifest + restore note, orphan
 * sweep (grace + reference-checked + listing-failure abort),
 * erasure join (shared key kept, unreferenced deleted, flag-off
 * pending reported). No network: an in-memory S3-shaped fetch.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import {
  formatPhotoObjectRef, parsePhotoObjectRef, photoObjectKey,
  putPhotoObject, storedPhotoBytes,
} from "@/lib/object-storage";
import {
  cleanupErasedPhotoObjects, collectErasurePhotoObjectRefs,
  missingPhotoObjects, photoObjectManifest, planOrphanCleanup,
  sweepPhotoObjectOrphans,
} from "@/lib/photo-object-lifecycle";
import { accountPhotoBytes, eventPhotoBytes } from "@/lib/storage-quota";
import { dumpDatabase, readBackup, restoreDatabase } from "@/lib/backup";
import {
  executeErasureRequest, reviewErasureRequest,
} from "@/features/account-data/erasure-execution";
import { requestErasure } from "@/features/account-data";
import { makeEvent, useTempDb } from "./setup";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ENV = {
  PHOTO_OBJECT_STORAGE: "1",
  R2_ENDPOINT: "https://abc123.r2.cloudflarestorage.com",
  R2_BUCKET: "seat-photos",
  R2_ACCESS_KEY_ID: "test-access-key",
  R2_SECRET_ACCESS_KEY: "test-secret-key",
};
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 1, 2, 3]);

/** In-memory object store speaking just enough S3. */
function mockStore() {
  const objects = new Map<string, { bytes: Uint8Array; modified: string }>();
  const fetchFn = vi.fn(async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const key = decodeURIComponent(u.pathname.replace(/^\/seat-photos\/?/, ""));
    const method = init.method ?? "GET";
    if (method === "PUT") {
      objects.set(key, {
        bytes: new Uint8Array(init.body as Uint8Array),
        modified: "2026-12-01T00:00:00.000Z",
      });
      return new Response(null, { status: 200 });
    }
    if (method === "DELETE") {
      objects.delete(key);
      return new Response(null, { status: 204 });
    }
    if (u.searchParams.get("list-type") === "2") {
      const contents = [...objects.entries()]
        .map(([k, v]) =>
          `<Contents><Key>${k}</Key><LastModified>${v.modified}</LastModified></Contents>`)
        .join("");
      return new Response(
        `<ListBucketResult>${contents}<IsTruncated>false</IsTruncated></ListBucketResult>`,
        { status: 200 },
      );
    }
    const hit = objects.get(key);
    return hit
      ? new Response(hit.bytes as unknown as BodyInit, { status: 200 })
      : new Response("no", { status: 404 });
  });
  return { objects, fetchFn: fetchFn as unknown as typeof fetch };
}

async function venueWithPhoto(photo: string, custom = 1): Promise<string> {
  const id = `v-${randomUUID()}`;
  await (await getDb()).prepare(
    `INSERT INTO venues (id, name, city, capacity, photo, tagline, theme, layout, is_custom)
     VALUES (?, 'V', 'C', 10, ?, '', '{}', 'round', ?)`,
  ).run(id, photo, custom);
  return id;
}
async function ownedEventOn(ownerId: string, venueId: string) {
  const ev = await makeEvent();
  await (await getDb()).prepare(
    `UPDATE events SET owner_account_id = ?, venue_id = ?,
       date = '2020-01-01T19:00:00' WHERE id = ?`,
  ).run(ownerId, venueId, ev.id);
  return ev;
}

beforeEach(async () => { await useTempDb(); });

describe("ref format + quota", () => {
  it("put returns byte-suffixed ref; parse/storedPhotoBytes round-trip; bare legacy resolves", async () => {
    const store = mockStore();
    const ref = await putPhotoObject(JPEG, "image/jpeg", { env: ENV, fetchFn: store.fetchFn });
    expect(ref).toMatch(/^r2:photos\/[0-9a-f]{64}\.jpg#0000000007$/);
    expect(parsePhotoObjectRef(ref)).toEqual({
      key: photoObjectKey(JPEG, "image/jpeg"), bytes: 7,
    });
    expect(storedPhotoBytes(ref)).toBe(7);
    expect(storedPhotoBytes(`r2:${photoObjectKey(JPEG, "image/jpeg")}`))
      .toBe(2 * 1024 * 1024); // bare = conservative cap, never undercount
    expect(storedPhotoBytes("data:image/jpeg;base64,AAAA")).toBe(27);
    expect(parsePhotoObjectRef("r2:photos/../etc#0000000001")).toBeNull();
    expect(parsePhotoObjectRef(`${ref}9`)).toBeNull();
  });

  it("account + event quota sum r2: bytes beside data: bytes", async () => {
    const { account } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
    const key = photoObjectKey(JPEG, "image/jpeg")!;
    const v1 = await venueWithPhoto(formatPhotoObjectRef(key, 123_456));
    const ev = await ownedEventOn(account.id, v1);
    expect(await eventPhotoBytes(ev.id)).toBe(123_456);
    expect(await accountPhotoBytes(account.id)).toBe(123_456);
    // Bare legacy ref charges the cap in SQL too.
    await (await getDb()).prepare(`UPDATE venues SET photo = ? WHERE id = ?`)
      .run(`r2:${key}`, v1);
    expect(await accountPhotoBytes(account.id)).toBe(2 * 1024 * 1024);
  });
});

describe("backup manifest", () => {
  it("manifest is pure, deduped, honest about unknown bytes", () => {
    const k1 = photoObjectKey(JPEG, "image/jpeg")!;
    const k2 = photoObjectKey(new Uint8Array([1]), "image/png")!;
    const m = photoObjectManifest([
      formatPhotoObjectRef(k1, 100), `r2:${k1}`, `r2:${k2}`,
      "data:image/jpeg;base64,AAAA", null, "",
    ]);
    expect(m.keys).toEqual([k1, k2].sort());
    expect(m.knownBytes).toBe(100);
    expect(m.unknownByteRefs).toBe(1);
    expect(missingPhotoObjects(m, [{ key: k1, lastModified: null }])).toEqual([k2]);
  });

  it("dump carries manifest inside checksum; restore notes bucket dependency", async () => {
    const key = photoObjectKey(JPEG, "image/jpeg")!;
    await venueWithPhoto(formatPhotoObjectRef(key, 999));
    const dump = await dumpDatabase();
    expect(dump.photoObjects).toEqual({ keys: [key], knownBytes: 999, unknownByteRefs: 0 });
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "bk-")), "b.json");
    fs.writeFileSync(file, JSON.stringify(dump));
    expect(readBackup(file).photoObjects?.keys).toEqual([key]);
    // Tampering with the manifest breaks the checksum.
    const tampered = { ...dump, photoObjects: { keys: [], knownBytes: 0, unknownByteRefs: 0 } };
    fs.writeFileSync(file, JSON.stringify(tampered));
    expect(() => readBackup(file)).toThrow(/checksum/);
    const report = await restoreDatabase(dump, { force: true });
    expect(report.verified).toBe(true);
    expect(report.notes.join(" ")).toMatch(/object storage.*bucket must be alive/s);
  });
});

describe("orphan sweep", () => {
  it("plan: referenced kept, young/undated held, old orphan planned", () => {
    const now = new Date("2026-12-17T00:00:00Z");
    const plan = planOrphanCleanup({
      listed: [
        { key: "photos/a.jpg", lastModified: "2026-01-01T00:00:00Z" },
        { key: "photos/b.jpg", lastModified: "2026-01-01T00:00:00Z" },
        { key: "photos/c.jpg", lastModified: "2026-12-16T00:00:00Z" },
        { key: "photos/d.jpg", lastModified: null },
      ],
      referenced: new Set(["photos/a.jpg"]), now,
    });
    expect(plan.orphans).toEqual(["photos/b.jpg"]);
    expect(plan.heldYoung.sort()).toEqual(["photos/c.jpg", "photos/d.jpg"]);
    expect(plan.referenced).toBe(1);
  });

  it("sweep deletes only old unreferenced; disabled + listing-failure delete nothing", async () => {
    const store = mockStore();
    const ref = await putPhotoObject(JPEG, "image/jpeg", { env: ENV, fetchFn: store.fetchFn });
    const keptKey = parsePhotoObjectRef(ref)!.key;
    await venueWithPhoto(ref!);
    const orphanKey = photoObjectKey(new Uint8Array([9, 9]), "image/png")!;
    store.objects.set(orphanKey, { bytes: JPEG, modified: "2026-01-01T00:00:00.000Z" });
    const now = new Date("2026-12-17T00:00:00Z");

    expect(await sweepPhotoObjectOrphans({ env: {}, fetchFn: store.fetchFn, now }))
      .toEqual({ state: "disabled" });
    const dry = await sweepPhotoObjectOrphans({ env: ENV, fetchFn: store.fetchFn, now, dryRun: true });
    expect(dry.state).toBe("done");
    expect(store.objects.has(orphanKey)).toBe(true); // dry run deletes nothing
    const done = await sweepPhotoObjectOrphans({ env: ENV, fetchFn: store.fetchFn, now });
    expect(done).toMatchObject({ state: "done", deleted: [orphanKey], referenced: 1 });
    expect(store.objects.has(keptKey)).toBe(true);
    expect(store.objects.has(orphanKey)).toBe(false);

    const boom = vi.fn(async () => new Response("no", { status: 500 }));
    expect(await sweepPhotoObjectOrphans({
      env: ENV, fetchFn: boom as unknown as typeof fetch, now,
    })).toEqual({ state: "listing-failed" });
  });
});

describe("erasure join", () => {
  it("cleanup keeps still-referenced keys, deletes the rest, flag-off = pending", async () => {
    const store = mockStore();
    const ref = await putPhotoObject(JPEG, "image/jpeg", { env: ENV, fetchFn: store.fetchFn });
    const key = parsePhotoObjectRef(ref)!.key;
    await venueWithPhoto(ref!); // surviving venue still references it
    const kept = await cleanupErasedPhotoObjects([ref!], { env: ENV, fetchFn: store.fetchFn });
    expect(kept.keptReferenced).toEqual([key]);
    expect(store.objects.has(key)).toBe(true);

    await (await getDb()).prepare(`UPDATE venues SET photo = '' WHERE photo = ?`).run(ref);
    const pending = await cleanupErasedPhotoObjects([ref!], { env: {}, fetchFn: store.fetchFn });
    expect(pending.pending).toEqual([key]); // flag OFF: reported, not assumed
    const gone = await cleanupErasedPhotoObjects([ref!], { env: ENV, fetchFn: store.fetchFn });
    expect(gone.deleted).toEqual([key]);
    expect(store.objects.has(key)).toBe(false);
  });

  it("full erasure deletes the erased account's object, keeps a shared one", async () => {
    const store = mockStore();
    const { account: operator } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
    const { account: host } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
    const { account: other } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
    await (await getDb()).prepare(`UPDATE host_accounts SET is_operator = 1 WHERE id = ?`)
      .run(operator.id);

    const soloRef = await putPhotoObject(JPEG, "image/jpeg", { env: ENV, fetchFn: store.fetchFn });
    const sharedBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 8, 8]);
    const sharedRef = await putPhotoObject(sharedBytes, "image/jpeg", { env: ENV, fetchFn: store.fetchFn });
    const soloVenue = await venueWithPhoto(soloRef!);
    const sharedVenue = await venueWithPhoto(sharedRef!);
    await ownedEventOn(host.id, soloVenue);
    await ownedEventOn(host.id, sharedVenue);
    await ownedEventOn(other.id, sharedVenue); // other account keeps it alive

    expect((await collectErasurePhotoObjectRefs(host.id)).sort())
      .toEqual([sharedRef, soloRef].sort());
    const req = await requestErasure(host.id);
    expect(req.ok).toBe(true);
    if (!req.ok) return;
    const requestId = req.request.id;
    const reviewed = await reviewErasureRequest({
      operatorAccountId: operator.id, requestId, decision: "approve", reason: "verified request",
    });
    expect(reviewed.ok).toBe(true);
    const executed = await executeErasureRequest({
      operatorAccountId: operator.id, requestId, reason: "verified request",
      confirm: "ERASE", photoObjectDeps: { env: ENV, fetchFn: store.fetchFn },
    });
    expect(executed.ok).toBe(true);
    if (!executed.ok) return;
    expect(executed.photoObjectCleanup?.deleted)
      .toEqual([parsePhotoObjectRef(soloRef)!.key]);
    expect(executed.photoObjectCleanup?.keptReferenced)
      .toEqual([parsePhotoObjectRef(sharedRef)!.key]);
    expect(executed.counts.photoObjectsDeleted).toBe(1);
    expect(executed.counts.photoObjectsPending).toBe(0);
    expect(store.objects.has(parsePhotoObjectRef(soloRef)!.key)).toBe(false);
    expect(store.objects.has(parsePhotoObjectRef(sharedRef)!.key)).toBe(true);
  });
});
