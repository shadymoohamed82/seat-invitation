/**
 * Transform5 independent security review (non-author) — fail-first
 * pins for the small proven findings fixed in this slice:
 * 1. JSON-LD: every ld+json sink serialises through ONE escaping
 *    helper. The root layout was the odd one out (raw
 *    JSON.stringify, no `<` escape); solutions pages each hand-rolled
 *    `.replace(/</g, …)`. Host-typed copy does not reach JSON-LD
 *    today (dict/solutions copy only), but the sink must be safe by
 *    construction, not by today's data provenance.
 * 2. Door PIN in URL: Transform3 claimed "PIN in header, never a
 *    query string", yet four guest-lookup call sites still put
 *    `?pin=` in the fetch URL (server/proxy logs). All door fetches
 *    carry the PIN in `x-door-pin` only.
 * 3. CSP: production policy carries upgrade-insecure-requests
 *    (dev must not — plain-http localhost HMR).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy } from "@/lib/shared/csp";
import { serializeJsonLd } from "@/lib/shared/seo";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

function srcFiles(dir: string): string[] {
  return readdirSync(join(process.cwd(), dir)).flatMap((name) => {
    const rel = join(dir, name);
    return statSync(join(process.cwd(), rel)).isDirectory()
      ? srcFiles(rel)
      : /\.(ts|tsx)$/.test(name)
        ? [rel]
        : [];
  });
}

describe("Transform5 security review — JSON-LD escaping", () => {
  it("escapes script-breakout sequences and round-trips as JSON", () => {
    const hostile = {
      name: '</script><script>alert(1)</script><!-- & \u2028\u2029 "quoted"',
    };
    const out = serializeJsonLd(hostile);
    expect(out).not.toContain("</script");
    expect(out).not.toContain("<!--");
    expect(out).not.toContain("<");
    expect(out).not.toContain(">");
    expect(out).not.toContain("&");
    expect(out).not.toContain("\u2028");
    expect(out).not.toContain("\u2029");
    expect(JSON.parse(out)).toEqual(hostile);
  });

  it("every ld+json sink uses the one helper; no raw JSON.stringify sink", () => {
    const sinks = srcFiles("src").filter((f) =>
      read(f).includes("application/ld+json"),
    );
    expect(sinks.length).toBeGreaterThanOrEqual(5);
    for (const f of sinks) {
      const body = read(f);
      expect(body, f).toContain("serializeJsonLd(");
      expect(body, f).not.toMatch(/__html:\s*JSON\.stringify/);
    }
  });
});

describe("Transform5 security review — door PIN never in a URL", () => {
  it("no client code puts the PIN in a query string", () => {
    for (const f of srcFiles("src")) {
      expect(read(f), f).not.toContain('qs.set("pin"');
    }
  });

  it("the guest-lookup call sites send x-door-pin via doorPinHeaders", () => {
    for (const f of [
      "src/components/door/use-door-guest-actions.ts",
      "src/components/door/use-door-submit.ts",
      "src/features/door/door-view.tsx",
    ]) {
      expect(read(f), f).toContain("doorPinHeaders(pin)");
    }
  });
});

describe("Transform5 security review — CSP", () => {
  it("production upgrades insecure requests; dev does not", () => {
    const nonce = "dGVzdC1ub25jZS12YWx1ZS0xMjM0";
    expect(buildContentSecurityPolicy(nonce, { dev: false })).toContain(
      "upgrade-insecure-requests",
    );
    expect(buildContentSecurityPolicy(nonce, { dev: true })).not.toContain(
      "upgrade-insecure-requests",
    );
  });
});
