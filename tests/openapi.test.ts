/**
 * OpenAPI contract gate — tests/openapi.test.ts
 *
 * The committed docs/openapi.json is generated from the Zod schemas
 * (scripts/openapi/*, npm run openapi:generate). This suite is the
 * gate's teeth inside the normal test run (the CI `openapi` job adds
 * regenerate+diff, Redocly lint/bundle and the breaking-change check):
 *
 * - coverage: every src/app/api route file is either documented or in
 *   EXCLUDED_ROUTES with a reason; every real handler is an operation;
 *   every S-25 wrong-method stub is documented as a 405 response;
 * - shape: OpenAPI 3.1.x, unique operationIds, explicit security on
 *   every operation (including [] on public ones), summary+description;
 * - the ErrorResponse code enum + x-extensible-enum equal the
 *   error-codes registry plus the named AI-local codes (generated,
 *   never hand-copied; growth declared — CI369);
 * - no secret-looking values in the public spec (placeholder scan);
 * - the committed file equals a fresh generation (stale spec fails).
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import EXCLUDED_ROUTES from "../scripts/openapi/exclusions.json";
import { ERROR_CODES } from "@/lib/error-codes";

// AI-local codes documented as operation-local (design §11).
const AI_LOCAL_CODES = ["R-QUOTA", "R-INJ", "R-MODEL", "TIMEOUT"];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const spec = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/openapi.json"), "utf8"));

type Operation = {
  operationId?: string;
  summary?: string;
  description?: string;
  security?: unknown[];
  responses?: Record<string, unknown>;
};
const operations: { path: string; method: string; op: Operation }[] = [];
for (const [p, item] of Object.entries(spec.paths as Record<string, Record<string, Operation>>)) {
  for (const [method, op] of Object.entries(item)) operations.push({ path: p, method, op });
}

function routeFiles(): { apiPath: string; file: string }[] {
  const out: { apiPath: string; file: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "route.ts") {
        const rel = path.relative(path.join(ROOT, "src/app"), path.dirname(full));
        out.push({
          apiPath: "/" + rel.split(path.sep).join("/").replace(/\[\.{0,3}(\w+)\]/g, "{$1}"),
          file: full,
        });
      }
    }
  };
  walk(path.join(ROOT, "src/app/api"));
  return out;
}

describe("OpenAPI contract", () => {
  it("is OpenAPI 3.1.x with complete info and no invented contact", () => {
    expect(spec.openapi).toMatch(/^3\.1\./);
    expect(spec.info.title).toBe("Seat Invitation API");
    expect(spec.info.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(spec.info.license.name).toContain("Proprietary");
    expect(spec.info.contact).toBeUndefined();
    expect(spec.servers.map((s: { url: string }) => s.url)).toEqual([
      "https://seat-invitation.vercel.app",
      "http://localhost:3000",
    ]);
  });

  it("covers every route file: documented or excluded with a reason", () => {
    const excluded = new Map(EXCLUDED_ROUTES.map((e) => [e.path, e.reason]));
    for (const { apiPath } of routeFiles()) {
      const documented = apiPath in spec.paths;
      const isExcluded = excluded.has(apiPath);
      expect(documented !== isExcluded, `${apiPath}: documented=${documented} excluded=${isExcluded}`).toBe(true);
      if (isExcluded) expect(excluded.get(apiPath)!.length).toBeGreaterThan(20);
    }
    for (const p of Object.keys(spec.paths)) {
      expect(routeFiles().some((r) => r.apiPath === p), `${p} has no route file`).toBe(true);
    }
  });

  it("documents every real handler; 405 stubs are 405 responses", () => {
    const excluded = new Set(EXCLUDED_ROUTES.map((e) => e.path));
    for (const { apiPath, file } of routeFiles()) {
      if (excluded.has(apiPath)) continue;
      const source = fs.readFileSync(file, "utf8");
      const handlers = [...source.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)/g)].map(
        (m) => m[1].toLowerCase(),
      );
      const item = spec.paths[apiPath] as Record<string, Operation>;
      for (const method of handlers) {
        if (item[method]) continue;
        // A handler absent from the spec must be an S-25 wrong-method
        // stub, and the path must document the 405 answer.
        expect(source, `${apiPath} ${method} undocumented and not a stub`).toContain("METHOD_NOT_ALLOWED");
        const has405 = Object.values(item).some((op) => op.responses && "405" in op.responses);
        expect(has405, `${apiPath} stub without documented 405`).toBe(true);
      }
      for (const method of Object.keys(item)) {
        expect(handlers, `${apiPath} ${method} in spec but no handler`).toContain(method);
      }
    }
  });

  it("every operation has a unique operationId, summary, description and explicit security", () => {
    const ids = operations.map(({ op }) => op.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { path: p, method, op } of operations) {
      expect(op.operationId, `${method} ${p}`).toMatch(/^[a-z][A-Za-z0-9]+$/);
      expect(op.summary?.length, `${method} ${p} summary`).toBeGreaterThan(5);
      expect(op.description?.length, `${method} ${p} description`).toBeGreaterThan(20);
      expect(Array.isArray(op.security), `${method} ${p} security`).toBe(true);
      const responseCount = Object.keys(op.responses ?? {}).length;
      // Exactly two operations answer 200 by design with no 4XX:
      // ai/panel-context (always-200, leaks nothing) and this document.
      if (p === "/api/ai/panel-context" || p === "/api/openapi.json") {
        expect(responseCount, `${method} ${p} responses`).toBe(1);
      } else {
        expect(responseCount, `${method} ${p} responses`).toBeGreaterThan(1);
      }
    }
  });

  it("guest token is a path parameter, never an apiKey-in-path scheme", () => {
    const schemes = spec.components.securitySchemes as Record<string, { in?: string }>;
    for (const [name, scheme] of Object.entries(schemes)) {
      expect(["query", "header", "cookie"], `${name} location`).toContain(scheme.in);
    }
    expect(schemes.GuestToken).toBeUndefined();
  });

  it("ErrorResponse code is extensible: x-extensible-enum equals the registry plus AI-local codes", () => {
    const code = spec.components.schemas.ErrorResponse.properties.code;
    const registry = new Set([...Object.keys(ERROR_CODES), ...AI_LOCAL_CODES]);
    // Intentional widening 2026-12-18 (CI375): no closed enum, so a
    // new error code never reads as breaking; clients tolerate
    // unknown codes and switch on the known set below.
    expect(code.type).toBe("string");
    expect(code.enum).toBeUndefined();
    expect(new Set(code["x-extensible-enum"])).toEqual(registry);
  });

  it("contains no secret-looking values (placeholders only)", () => {
    const text = fs.readFileSync(path.join(ROOT, "docs/openapi.json"), "utf8");
    // ?host= with a non-placeholder value, long hex/base64 secrets.
    expect(text).not.toMatch(/[?&]host=(?!HOST_SECRET)[A-Za-z0-9_-]{8,}/);
    expect(text).not.toMatch(/\b[0-9a-f]{40,}\b/);
    expect(text).not.toMatch(/Bearer\s+[A-Za-z0-9._-]{12,}/);
    expect(text).not.toContain("CRON_SECRET=");
  });

  it("committed spec equals a fresh generation (stale spec fails)", () => {
    const specPath = path.join(ROOT, "docs/openapi.json");
    const committed = fs.readFileSync(specPath, "utf8");
    // Shell out to the generator instead of importing it: importing
    // scripts/openapi into the main tsc program OOMs the typechecker
    // (see scripts/openapi/document.ts header).
    execFileSync("npx", ["tsx", "scripts/generate-openapi.ts"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    const regenerated = fs.readFileSync(specPath, "utf8");
    if (regenerated !== committed) {
      fs.writeFileSync(specPath, committed);
    }
    expect(regenerated).toBe(committed);
  });
});
