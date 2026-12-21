/**
 * Transform6 CSP spike instrument — build-time inline-script
 * hash extraction for a future static public group.
 *
 * This does NOT change the live policy: every document still
 * carries the per-request nonce. The spike question is whether
 * prerendered HTML's inline scripts are fixed per deploy, so a
 * generated `script-src 'self' 'sha256-…'` manifest could replace
 * the nonce on static routes without 'unsafe-inline'. External
 * scripts are covered by 'self'; JSON-LD data blocks are hashed
 * too (harmless, and keeps the manifest a pure function of HTML).
 * Limits (named, fail-closed): a script body containing the
 * literal closing tag inside a string would be truncated, and an
 * inline script carrying data-src= is skipped. Both under-report
 * hashes, so a manifest from this instrument can never silently
 * authorise a script it did not see — but its verdict must be
 * read with these limits before any hash policy is adopted.
 */
import { createHash } from "node:crypto";

export function extractInlineScriptHashes(html: string): string[] {
  const hashes = new Set<string>();
  const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(scriptPattern)) {
    const attrs = match[1] ?? "";
    if (/\bsrc\s*=/.test(attrs)) continue;
    const body = match[2] ?? "";
    if (!body) continue;
    const digest = createHash("sha256").update(body, "utf8").digest("base64");
    hashes.add(`sha256-${digest}`);
  }
  return [...hashes].sort();
}

export function hashManifestForHtml(
  pages: Record<string, string>,
): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(pages)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([route, html]) => [route, extractInlineScriptHashes(html)]),
  );
}
