/**
 * Print or check the MCP tool manifest derived from docs/openapi.json.
 *
 *   npx tsx scripts/mcp-manifest.ts            # manifest JSON to stdout
 *   npx tsx scripts/mcp-manifest.ts --check    # validate only, summary line
 *   npx tsx scripts/mcp-manifest.ts --out f    # write manifest JSON to f
 *   npx tsx scripts/mcp-manifest.ts --spec f   # read a different spec
 *
 * Build-time only: this never starts a server and never calls the API.
 * It fails (exit 1) when a registry entry has drifted unsafe — a
 * mutation, a credential scheme, or a credential parameter — so CI
 * can gate on --check exactly like the OpenAPI generation diff.
 */
import fs from "node:fs";
import path from "node:path";
import { buildMcpManifest } from "../src/lib/mcp/index";
import type { JsonObject } from "../src/lib/mcp/index";

function argValue(argv: string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  return index >= 0 ? argv[index + 1] : undefined;
}

function main(argv: string[]): number {
  const known = new Set(["--check", "--out", "--spec"]);
  for (const arg of argv) {
    if (arg.startsWith("--") && !known.has(arg)) {
      console.error(`mcp-manifest: unknown flag ${arg}`);
      return 2;
    }
  }
  const specPath = path.resolve(
    argValue(argv, "--spec") ?? path.join(process.cwd(), "docs", "openapi.json"),
  );
  let spec: JsonObject;
  try {
    spec = JSON.parse(fs.readFileSync(specPath, "utf8")) as JsonObject;
  } catch (cause) {
    console.error(`mcp-manifest: cannot read spec ${specPath}: ${String(cause)}`);
    return 1;
  }

  let manifest;
  try {
    manifest = buildMcpManifest(spec);
  } catch (cause) {
    console.error(`mcp-manifest: ${cause instanceof Error ? cause.message : String(cause)}`);
    return 1;
  }

  const accountTools = manifest.tools.filter(
    (t) => t._meta["seat-invitation/auth"] === "account",
  ).length;
  if (argv.includes("--check")) {
    console.log(
      `mcp-manifest: ok — ${manifest.tools.length} read-only tools ` +
        `(${accountTools} account, ${manifest.tools.length - accountTools} public) ` +
        `from OpenAPI ${manifest.generatedFrom.version}`,
    );
    return 0;
  }
  const json = JSON.stringify(manifest, null, 2) + "\n";
  const out = argValue(argv, "--out");
  if (out) {
    fs.writeFileSync(path.resolve(out), json);
    console.log(`mcp-manifest: wrote ${out} (${manifest.tools.length} tools)`);
  } else {
    process.stdout.write(json);
  }
  return 0;
}

process.exit(main(process.argv.slice(2)));
