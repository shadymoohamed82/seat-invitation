/**
 * GET /api/openapi.json — the committed OpenAPI 3.1 contract
 * (docs/openapi.json, generated from the Zod schemas by
 * scripts/generate-openapi.ts; CI fails when it is stale).
 * Public: the contract is not secret. Read once at module load;
 * next.config outputFileTracingIncludes ships the file in this
 * route's serverless bundle. (Importing the JSON instead made tsc
 * infer a 456 KB literal type and OOM — measured, not guessed.)
 * The human-readable reference is /docs (read-only, Try-it off).
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const body = fs.readFileSync(
  path.join(process.cwd(), "docs", "openapi.json"),
  "utf8",
);
const etag = `"${createHash("sha256").update(body).digest("hex").slice(0, 32)}"`;

export async function GET(req: Request) {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "public, max-age=300",
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
  };
  if (req.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(body, { headers });
}
