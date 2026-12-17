/**
 * Hardening slice C — object-storage adapter (complete config engages; explicit off holds),
 * Sentry quota guard. No network: fetch is injected everywhere.
 */
import { describe, expect, it, vi } from "vitest";
import {
  getPhotoObject,
  isObjectPhoto,
  objectStorageConfig,
  photoObjectKey,
  putPhotoObject,
  signS3Request,
} from "@/lib/object-storage";
import { __resetSentryQuotaGuard, reportToSentry } from "@/lib/sentry";

const ENV = {
  PHOTO_OBJECT_STORAGE: "1",
  R2_ENDPOINT: "https://abc123.r2.cloudflarestorage.com",
  R2_BUCKET: "seat-photos",
  R2_ACCESS_KEY_ID: "test-access-key",
  R2_SECRET_ACCESS_KEY: "test-secret-key",
};
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 1, 2, 3]);

describe("objectStorageConfig — OFF unless fully and validly configured", () => {
  it("is null with no env; complete config engages unset, explicit off/typo holds", () => {
    // Activation (2026-12-17): staging complete valid R2 config is
    // the operator decision — no separate flag flip. Explicit
    // off/0/false is the hold/rollback; a typo reads off.
    expect(objectStorageConfig({})).toBeNull();
    expect(objectStorageConfig({ ...ENV, PHOTO_OBJECT_STORAGE: undefined })?.bucket).toBe("seat-photos");
    expect(objectStorageConfig({ ...ENV, PHOTO_OBJECT_STORAGE: "off" })).toBeNull();
    expect(objectStorageConfig({ ...ENV, PHOTO_OBJECT_STORAGE: "0" })).toBeNull();
    expect(objectStorageConfig({ ...ENV, PHOTO_OBJECT_STORAGE: "true" })).toBeNull();
  });
  it("is null when any credential is missing", () => {
    for (const k of ["R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]) {
      expect(objectStorageConfig({ ...ENV, [k]: undefined })).toBeNull();
    }
  });
  it("refuses non-R2 / http / credentialed endpoints (SSRF guard)", () => {
    expect(objectStorageConfig({ ...ENV, R2_ENDPOINT: "https://evil.example.com" })).toBeNull();
    expect(objectStorageConfig({ ...ENV, R2_ENDPOINT: "http://abc.r2.cloudflarestorage.com" })).toBeNull();
    expect(objectStorageConfig({ ...ENV, R2_ENDPOINT: "https://x.r2.cloudflarestorage.com.evil.com" })).toBeNull();
    expect(objectStorageConfig({ ...ENV, R2_BUCKET: "Bad_Bucket!" })).toBeNull();
  });
  it("accepts a complete config, region auto", () => {
    const c = objectStorageConfig(ENV);
    expect(c?.bucket).toBe("seat-photos");
    expect(c?.region).toBe("auto");
  });
});

describe("keys", () => {
  it("are content-addressed and mime-gated", () => {
    const k = photoObjectKey(JPEG, "image/jpeg");
    expect(k).toMatch(/^photos\/[0-9a-f]{64}\.jpg$/);
    expect(photoObjectKey(JPEG, "image/jpeg")).toBe(k);
    expect(photoObjectKey(JPEG, "image/gif")).toBeNull();
    expect(isObjectPhoto(`r2:${k}`)).toBe(true);
    expect(isObjectPhoto("r2:../secret")).toBe(false);
    expect(isObjectPhoto("data:image/jpeg;base64,x")).toBe(false);
    expect(isObjectPhoto(null)).toBe(false);
  });
});

describe("put/get — fallback-safe, never throws", () => {
  it("put is a no-op (null) when disabled, fetch untouched", async () => {
    const fetchFn = vi.fn();
    expect(await putPhotoObject(JPEG, "image/jpeg", { env: {}, fetchFn })).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it("put signs and returns the r2: ref on success", async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 200 }));
    const ref = await putPhotoObject(JPEG, "image/jpeg", { env: ENV, fetchFn });
    expect(ref).toMatch(/^r2:photos\/[0-9a-f]{64}\.jpg#0000000007$/); // byte suffix (maturity C)
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/seat-photos/photos/");
    const auth = (init.headers as Record<string, string>).Authorization;
    expect(auth).toContain("AWS4-HMAC-SHA256 Credential=test-access-key/");
    expect(auth).not.toContain("test-secret-key");
  });
  it("put returns null on HTTP failure and on network throw (caller falls back)", async () => {
    const fail = vi.fn(async () => new Response("no", { status: 500 }));
    expect(await putPhotoObject(JPEG, "image/jpeg", { env: ENV, fetchFn: fail })).toBeNull();
    const boom = vi.fn(async () => { throw new Error("down"); });
    expect(await putPhotoObject(JPEG, "image/jpeg", { env: ENV, fetchFn: boom })).toBeNull();
  });
  it("get round-trips bytes+mime; refuses malformed refs and oversize", async () => {
    const ref = `r2:${photoObjectKey(JPEG, "image/jpeg")}`;
    const fetchFn = vi.fn(async () => new Response(JPEG as unknown as BodyInit, { status: 200 }));
    const got = await getPhotoObject(ref, { env: ENV, fetchFn });
    expect(got?.mime).toBe("image/jpeg");
    expect([...(got?.bytes ?? [])]).toEqual([...JPEG]);
    expect(await getPhotoObject("r2:photos/../../etc", { env: ENV, fetchFn })).toBeNull();
    const big = vi.fn(async () => new Response(new Uint8Array(3 * 1024 * 1024) as unknown as BodyInit));
    expect(await getPhotoObject(ref, { env: ENV, fetchFn: big })).toBeNull();
  });
  it("signing is deterministic for a fixed clock", () => {
    const config = objectStorageConfig(ENV)!;
    const a = signS3Request({ method: "PUT", config, key: "photos/x.jpg", payload: JPEG, contentType: "image/jpeg", now: new Date("2026-12-16T00:00:00Z") });
    const b = signS3Request({ method: "PUT", config, key: "photos/x.jpg", payload: JPEG, contentType: "image/jpeg", now: new Date("2026-12-16T00:00:00Z") });
    expect(a.headers.Authorization).toBe(b.headers.Authorization);
    expect(a.headers["x-amz-date"]).toBe("20261216T000000Z");
  });
});

describe("Sentry quota guard (free-tier protection)", () => {
  const DSN = "https://abc123@o42.ingest.de.sentry.io/4501";
  it("suppresses an identical signature inside the dedupe window", async () => {
    __resetSentryQuotaGuard();
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    const env = { SENTRY_DSN: DSN };
    expect(await reportToSentry({ event: "api.error", code: "X" }, { env, fetchFn, now: 1_000_000 })).toBe(true);
    expect(await reportToSentry({ event: "api.error", code: "X" }, { env, fetchFn, now: 1_060_000 })).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    // A different signature still sends; after the window, so does the first.
    expect(await reportToSentry({ event: "api.error", code: "Y" }, { env, fetchFn, now: 1_060_000 })).toBe(true);
    expect(await reportToSentry({ event: "api.error", code: "X" }, { env, fetchFn, now: 1_000_000 + 5 * 60_000 })).toBe(true);
    __resetSentryQuotaGuard();
  });
  it("caps sends per minute", async () => {
    __resetSentryQuotaGuard();
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    const env = { SENTRY_DSN: DSN };
    let sent = 0;
    for (let i = 0; i < 15; i++) {
      if (await reportToSentry({ event: `e${i}` }, { env, fetchFn, now: 2_000_000 })) sent++;
    }
    expect(sent).toBe(10);
    __resetSentryQuotaGuard();
  });
});
