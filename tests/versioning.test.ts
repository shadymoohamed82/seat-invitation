/**
 * Versioning gate — the product version cannot drift again.
 *
 * History being pinned shut: CHANGELOG rounds reached v2.28 while
 * package.json sat at 1.0.1, later rounds shipped unnamed, and the
 * repo had no tags/releases at all. From 3.0.0-beta.1 on, the
 * runtime constant, package files, changelog top entry, README and
 * docs/versioning.md must all carry the same product version, while
 * the OpenAPI contract version stays independent and labelled.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_RELEASE_CHANNEL, APP_VERSION } from "@/lib/version";
import { metricsSnapshot, resetMetricsForTests } from "@/lib/metrics";

const ROOT = path.join(__dirname, "..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/;

describe("product versioning", () => {
  it("APP_VERSION is valid SemVer and the channel matches it", () => {
    expect(APP_VERSION).toMatch(SEMVER);
    if (APP_VERSION.includes("-beta.")) {
      expect(APP_RELEASE_CHANNEL).toBe("beta");
    }
  });

  it("package.json and package-lock.json root entries agree", () => {
    const pkg = JSON.parse(read("package.json")) as {
      version: string;
      private: boolean;
    };
    const lock = JSON.parse(read("package-lock.json")) as {
      version: string;
      packages: Record<string, { version?: string }>;
    };
    expect(pkg.private).toBe(true);
    expect(pkg.version).toBe(APP_VERSION);
    expect(lock.version).toBe(APP_VERSION);
    expect(lock.packages[""].version).toBe(APP_VERSION);
  });

  it("the top changelog release entry is the current version", () => {
    const changelog = read("CHANGELOG.md");
    const firstRelease = changelog.match(/^## \[([^\]]+)\]/m);
    expect(firstRelease?.[1]).toBe(APP_VERSION);
    // Historical numbering is preserved, not rewritten.
    expect(changelog).toContain("## v2.28");
    expect(changelog).not.toContain("`REPORT.md`");
  });

  it("README and docs/versioning.md name the same current release", () => {
    expect(read("README.md")).toContain(`\`${APP_VERSION}\``);
    const doc = read("docs/versioning.md");
    expect(doc).toContain(`\`${APP_VERSION}\``);
    expect(doc).toContain("no git tags and no GitHub Releases");
    expect(doc).toContain("never");
  });

  it("operator metrics report the product version", () => {
    resetMetricsForTests(1_700_000_000_000);
    expect(metricsSnapshot(1_700_000_000_000).appVersion).toBe(APP_VERSION);
  });

  it("OpenAPI contract version is independent and in sync with its source", () => {
    const source = read("scripts/openapi/document.ts");
    const sourceVersion = source.match(/version: "([0-9]+\.[0-9]+\.[0-9]+)"/)?.[1];
    const generated = JSON.parse(read("docs/openapi.json")) as {
      info: { version: string };
    };
    expect(sourceVersion).toBeTruthy();
    expect(generated.info.version).toBe(sourceVersion);
    // Labelled as a separate number wherever versions are explained.
    expect(read("docs/versioning.md")).toContain(
      `OpenAPI contract | \`${sourceVersion}\``,
    );
  });
});
