/**
 * Bounded request-body reading for uploads.
 *
 * `req.formData()` buffers the WHOLE body before any size check can
 * run, so an oversized (or endless chunked) upload is fully read
 * into memory first and refused afterwards. This reader refuses
 * early instead:
 * - a declared Content-Length over the cap is rejected WITHOUT
 *   reading a single byte of the body;
 * - otherwise the body is streamed chunk by chunk and cancelled
 *   the moment the running total passes the cap (a lying or absent
 *   Content-Length — chunked encoding — cannot bypass it).
 * The caller then parses multipart from the bounded bytes.
 */
export type LimitedBody =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: "too-large" };

export async function readLimitedBody(
  req: { headers: Headers; body: ReadableStream<Uint8Array> | null },
  maxBytes: number,
): Promise<LimitedBody> {
  const declared = req.headers.get("content-length");
  if (declared !== null) {
    const n = Number(declared);
    if (Number.isFinite(n) && n > maxBytes) return { ok: false, reason: "too-large" };
  }
  if (!req.body) return { ok: true, bytes: new Uint8Array(0) };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "too-large" };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes };
}
