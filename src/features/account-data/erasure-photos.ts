/**
 * Account-data feature — object-storage photo deletion at
 * erasure (privacy slice B).
 *
 * Venue photos may live as `r2:photos/<sha256>.<ext>` refs
 * (src/lib/object-storage.ts, flag OFF today). Deleting the DB
 * row alone would retain the client's photo bytes in the
 * bucket — exactly what erasure must not do. The storage
 * adapter exposes PUT/GET only, so the DELETE signer lives
 * here, in the erasure feature, until the storage slice grows
 * a delete verb of its own.
 *
 * Contract: called AFTER the erasure transaction commits, with
 * keys already proven unreferenced by any surviving venue row
 * (content-addressed keys are shared by identical photos — a
 * surviving reference means another night still shows it).
 * Best-effort and honest: every key is reported deleted or
 * failed, nothing throws, and a failure never un-erases the
 * account — it surfaces in the execution counts for the
 * operator to retry by hand. Disabled storage config with
 * live refs counts as failed, never as deleted.
 */
import crypto from "node:crypto";
import {
  isObjectPhoto, objectStorageConfig, type ObjectStorageConfig,
} from "@/lib/object-storage";

export interface PhotoObjectDeletion {
  deleted: number;
  failed: number;
}

interface Deps {
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
  now?: Date;
}

function sha256Hex(data: string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}
function hmac(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

/** SigV4 headers for one DELETE (same shape as the adapter's
 *  PUT/GET signer; payload is empty). */
function signDelete(config: ObjectStorageConfig, key: string, now: Date) {
  const host = new URL(config.endpoint).hostname;
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex("");
  const canonicalUri = `/${config.bucket}/${key}`;
  const headers: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers)
    .sort()
    .map((k) => `${k}:${headers[k].trim()}\n`)
    .join("");
  const canonicalRequest = [
    "DELETE", canonicalUri, "", canonicalHeaders, signedHeaders, payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest),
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

/** Delete orphaned `r2:` photo objects. Malformed refs are
 *  ignored (never signed, never fetched); duplicates collapse. */
export async function deleteOrphanPhotoObjects(
  refs: string[], deps: Deps = {},
): Promise<PhotoObjectDeletion> {
  const keys = [...new Set(refs.filter(isObjectPhoto).map((r) => r.slice(3)))];
  if (keys.length === 0) return { deleted: 0, failed: 0 };
  const config = objectStorageConfig(deps.env);
  if (!config) return { deleted: 0, failed: keys.length };
  let deleted = 0;
  for (const key of keys) {
    try {
      const { url, headers } = signDelete(config, key, deps.now ?? new Date());
      const res = await (deps.fetchFn ?? fetch)(url, {
        method: "DELETE",
        headers,
        signal: AbortSignal.timeout(5_000),
      });
      // S3/R2 DELETE is idempotent: 200/204 both mean gone.
      if (res.ok) deleted += 1;
    } catch {
      // Counted as failed below; erasure already committed.
    }
  }
  return { deleted, failed: keys.length - deleted };
}
