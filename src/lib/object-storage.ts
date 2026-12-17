/**
 * Object-storage adapter for venue photos (hardening slice C,
 * 2026-12-16) — Cloudflare R2 via its S3-compatible API, ZERO new
 * dependencies (SigV4 signing is ~40 lines of node:crypto; the AWS
 * SDK would add megabytes to the server bundle for two calls).
 *
 * WHY (economics in docs/object-storage-r2.md): photos in the
 * database share Neon's 1 GB free project storage with all product
 * data, inflate every backup, and pay base64's +33%. R2's free tier
 * is 10 GB-month + 1M writes + 10M reads/month with free egress —
 * ~40x the photo headroom at $0. Vercel Blob (1 GB, 10 GB transfer,
 * hard-pauses on Hobby) and Supabase Storage (1 GB, 5+5 GB egress)
 * do not beat the status quo enough to justify a second vendor;
 * Backblaze B2 (10 GB free, egress free only to 3x stored) is the
 * runner-up and this same SigV4 code could target it later.
 *
 * SAFETY CONTRACT — flag OFF by default, current behaviour exact:
 * - Enabled ONLY when PHOTO_OBJECT_STORAGE=1 AND endpoint, bucket,
 *   access key and secret are all present and well-formed. Any
 *   missing/malformed value = disabled, never a half-wired branch.
 * - The endpoint host must be *.r2.cloudflarestorage.com over
 *   https, so a tampered env value cannot turn uploads into an
 *   SSRF/exfiltration channel (same rule as sentry.ts's DSN guard).
 * - put() NEVER throws and returns null on any failure; the caller
 *   falls back to today's data-URL storage, so an R2 outage can
 *   never lose an organizer's upload.
 * - Keys are content-addressed (`photos/<sha256>.<ext>`): identical
 *   photos dedupe, a key can never contain a path traversal, and
 *   the stored column value is `r2:<key>` (~76 bytes vs ~270 KB).
 * - Reads stay behind the existing photo route (GET proxies the
 *   bytes with the same immutable cache headers), so CSP img-src,
 *   next/image config and guest URLs do not change at all, and the
 *   bucket itself can stay private — no public r2.dev domain.
 *
 * PRE-FLIP BLOCKERS (documented, not hidden): flipping the flag in
 * production additionally needs (1) Shady to create the R2 bucket —
 * Cloudflare requires a payment method on file even for the free
 * tier, his decision; (2) quota accounting for r2: rows in
 * storage-quota.ts (today only data: rows are summed, so the gate
 * charges the real byte length at write time but later sums miss
 * it); (3) backup/restore + erasure + duplicate semantics for
 * objects (a DB backup then holds keys, not bytes; deleting a
 * venue photo deliberately does NOT delete the object because a
 * duplicated event may share the content-addressed key — orphan
 * cleanup is a later sweep); (4) hall photos / wedding film / logo
 * still store data URLs — venue photos are the pilot surface.
 */
import crypto from "node:crypto";

export interface ObjectStorageConfig {
  endpoint: string; // https://<account>.r2.cloudflarestorage.com
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string; // R2 uses "auto"
}

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};
/** The only key shape this adapter will ever read or write. */
export const PHOTO_OBJECT_KEY_RE = /^photos\/[0-9a-f]{64}\.(jpg|png|webp)$/;
const BUCKET_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 5_000;

const REGION_RE = /^[a-z][a-z0-9-]{1,15}$/;
const REQUIRED_VARS = [
  "R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY",
] as const;

/** Endpoint host when the value is exactly an R2 S3 endpoint, else
 *  null. Port/query/fragment are refused, never silently dropped:
 *  a rewritten endpoint is a different endpoint than the operator
 *  configured (Cloudflare decision slice, docs/cloudflare-decision.md). */
function endpointHost(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim().replace(/\/+$/, ""));
  } catch {
    return null;
  }
  if (
    url.protocol !== "https:" ||
    !url.hostname.endsWith(".r2.cloudflarestorage.com") ||
    url.pathname !== "/" ||
    url.username || url.password || url.port || url.search || url.hash
  ) {
    return null;
  }
  return url.hostname;
}

/** Config from env, or null when disabled/incomplete/malformed. */
export function objectStorageConfig(
  env: Record<string, string | undefined> = process.env,
): ObjectStorageConfig | null {
  if (env.PHOTO_OBJECT_STORAGE !== "1") return null;
  const endpoint = env.R2_ENDPOINT?.trim();
  const bucket = env.R2_BUCKET?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const region = env.R2_REGION?.trim() || "auto";
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  const host = endpointHost(endpoint);
  if (!host || !BUCKET_RE.test(bucket) || !REGION_RE.test(region)) return null;
  return { endpoint: `https://${host}`, bucket, accessKeyId, secretAccessKey, region };
}

export type ObjectStorageEnvState =
  /** Flag off, nothing staged — today's production shape. */
  | "off-clean"
  /** Flag off, complete valid config staged — ready to review, not live. */
  | "off-staged"
  /** Flag off, partial/malformed leftovers — harmless, named. */
  | "off-partial"
  /** Flag set to a value that engages nothing (typo, e.g. "on"). */
  | "flag-ignored"
  /** Flag ON but vars missing: uploads silently stay data URLs. */
  | "on-incomplete"
  /** Flag ON, vars present but malformed: same silent fallback. */
  | "on-malformed"
  /** Flag ON and config engages. NOT a flip verdict: the manual
   *  pre-flip blockers (quota/backup/erasure) still gate it. */
  | "on-configured";

/**
 * Per-variable env diagnosis for the operator readiness report.
 * Codes and state ONLY — a value (secret, endpoint, bucket) never
 * leaves through here, so the output is safe to paste in a report.
 * Shares its validators with objectStorageConfig, so the diagnosis
 * and the adapter can never disagree about what engages.
 */
export function diagnoseObjectStorageEnv(
  env: Record<string, string | undefined> = process.env,
): { state: ObjectStorageEnvState; issues: string[] } {
  const issues: string[] = [];
  const present = (name: string) => Boolean(env[name]?.trim());
  for (const name of REQUIRED_VARS) {
    if (!present(name)) issues.push(`MISSING_${name}`);
  }
  if (present("R2_ENDPOINT") && !endpointHost(env.R2_ENDPOINT!)) {
    issues.push("MALFORMED_R2_ENDPOINT");
  }
  if (present("R2_BUCKET") && !BUCKET_RE.test(env.R2_BUCKET!.trim())) {
    issues.push("MALFORMED_R2_BUCKET");
  }
  if (present("R2_REGION") && !REGION_RE.test(env.R2_REGION!.trim())) {
    issues.push("MALFORMED_R2_REGION");
  }
  const flag = env.PHOTO_OBJECT_STORAGE;
  const anyStaged = REQUIRED_VARS.some(present) || present("R2_REGION");
  if (flag === "1") {
    if (issues.some((i) => i.startsWith("MISSING_"))) {
      return { state: "on-incomplete", issues };
    }
    return issues.length
      ? { state: "on-malformed", issues }
      : { state: "on-configured", issues };
  }
  if (flag !== undefined && !["", "off", "0", "false"].includes(flag)) {
    return { state: "flag-ignored", issues: ["FLAG_VALUE_IGNORED", ...issues] };
  }
  if (!anyStaged) return { state: "off-clean", issues: [] };
  return issues.length
    ? { state: "off-partial", issues }
    : { state: "off-staged", issues };
}

/** True for a venue-photo column value stored in object storage. */
export function isObjectPhoto(photo: string | null | undefined): boolean {
  return !!photo && photo.startsWith("r2:") && PHOTO_OBJECT_KEY_RE.test(photo.slice(3));
}

/** Content-addressed key for already-sanitised photo bytes. */
export function photoObjectKey(bytes: Uint8Array, mime: string): string | null {
  const ext = MIME_TO_EXT[mime];
  if (!ext) return null;
  const hash = crypto.createHash("sha256").update(bytes).digest("hex");
  return `photos/${hash}.${ext}`;
}

function sha256Hex(data: Uint8Array | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}
function hmac(key: Uint8Array | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

/**
 * AWS Signature Version 4 headers for one S3 request (path-style,
 * which R2 supports). Exported for the known-answer test; the
 * secret itself never leaves this function.
 */
export function signS3Request(input: {
  method: "PUT" | "GET";
  config: ObjectStorageConfig;
  key: string;
  payload: Uint8Array;
  contentType?: string;
  now?: Date;
}): { url: string; headers: Record<string, string> } {
  const { config, key } = input;
  const host = new URL(config.endpoint).hostname;
  const amzDate = (input.now ?? new Date())
    .toISOString()
    .replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(input.payload);
  const canonicalUri = `/${config.bucket}/${key}`;
  const headers: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    ...(input.contentType ? { "content-type": input.contentType } : {}),
  };
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers)
    .sort()
    .map((k) => `${k}:${headers[k].trim()}\n`)
    .join("");
  const canonicalRequest = [
    input.method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const kSigning = hmac(
    hmac(hmac(hmac(`AWS4${config.secretAccessKey}`, dateStamp), config.region), "s3"),
    "aws4_request",
  );
  const signature = crypto
    .createHmac("sha256", kSigning)
    .update(stringToSign)
    .digest("hex");
  return {
    url: `${config.endpoint}${canonicalUri}`,
    headers: {
      ...headers,
      Authorization:
        `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, ` +
        `SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

type FetchFn = typeof fetch;
interface Deps {
  env?: Record<string, string | undefined>;
  fetchFn?: FetchFn;
  now?: Date;
}

/**
 * Store sanitised photo bytes; returns the `r2:<key>` column value,
 * or null when disabled or on ANY failure (caller falls back to a
 * data URL). Never throws.
 */
export async function putPhotoObject(
  bytes: Uint8Array,
  mime: string,
  deps: Deps = {},
): Promise<string | null> {
  const config = objectStorageConfig(deps.env);
  if (!config || bytes.length === 0 || bytes.length > MAX_PHOTO_BYTES) return null;
  const key = photoObjectKey(bytes, mime);
  if (!key) return null;
  try {
    const { url, headers } = signS3Request({
      method: "PUT", config, key, payload: bytes, contentType: mime, now: deps.now,
    });
    const res = await (deps.fetchFn ?? fetch)(url, {
      method: "PUT",
      headers,
      body: bytes as unknown as BodyInit,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok ? `r2:${key}` : null;
  } catch {
    return null;
  }
}

/**
 * Fetch a stored photo's bytes for the photo route. Null when
 * disabled, malformed, missing, oversized or on any failure.
 * Never throws; the MIME type comes from the validated key
 * extension, never from the remote response headers.
 */
export async function getPhotoObject(
  stored: string,
  deps: Deps = {},
): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const config = objectStorageConfig(deps.env);
  if (!config || !isObjectPhoto(stored)) return null;
  const key = stored.slice(3);
  const mime = EXT_TO_MIME[key.slice(-3) === "jpg" ? "jpg" : key.slice(-4)];
  if (!mime) return null;
  try {
    const { url, headers } = signS3Request({
      method: "GET", config, key, payload: new Uint8Array(0), now: deps.now,
    });
    const res = await (deps.fetchFn ?? fetch)(url, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_PHOTO_BYTES) return null;
    return { bytes, mime };
  } catch {
    return null;
  }
}
