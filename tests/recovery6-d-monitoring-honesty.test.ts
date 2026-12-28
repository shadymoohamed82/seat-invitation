/**
 * REC-6 Lane D — monitoring/health/audit honesty + CI-gate truth.
 *
 * Fail-first pins for the defects this lane fixed:
 * 1. A whitespace-only WEBHOOK_MASTER_KEY (32+ spaces) counted as
 *    "configured" — webhookOverview().configured lied and delivery
 *    would sign with a blank key instead of failing closed (R16).
 * 2. Walk-in audit detail persisted the guest's NAME, contradicting
 *    audit.ts's own privacy contract (ids/counts only, so an erased
 *    guest's name does not live on in the trail). guest_renamed
 *    already uses the guest:<id> shape; walk-ins now match.
 * 3. docs/STATUS.md claimed the screens-seed fix + axe step were
 *    "staged in the working tree's ci.yml" — they are NOT in this
 *    tree's ci.yml (no GUEST_TOKEN_PEPPER, no test:a11y step, and
 *    the lighthouse seed failure is still masked by `|| true`).
 *    The status page must name the pending workflow changes as
 *    pending, blocked on workflow-push permission (R15), never as
 *    staged/done. This test reads ci.yml and STATUS.md together so
 *    the claim cannot drift from the tree again: whichever way the
 *    workflow lands, the docs must match it.
 * 4. playwright.config.ts claimed @playwright/test is NOT in
 *    package.json and told engineers to --no-save install it; it
 *    is a pinned devDependency now.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { webhookMasterKey } from "@/lib/webhooks/webhook-secret";

const read = (path: string) => readFileSync(path, "utf8");

describe("webhook master key fail-closed (R16)", () => {
  it("whitespace-only key is not configured", () => {
    expect(webhookMasterKey({ WEBHOOK_MASTER_KEY: " ".repeat(40) })).toBeNull();
    expect(webhookMasterKey({ WEBHOOK_MASTER_KEY: "\t\n ".repeat(15) })).toBeNull();
  });

  it("a real key still passes verbatim (derived secrets unchanged)", () => {
    const key = "k".repeat(32);
    expect(webhookMasterKey({ WEBHOOK_MASTER_KEY: key })).toBe(key);
    // Surrounding whitespace on a real key is NOT trimmed: trimming
    // would silently change every derived endpoint secret.
    expect(webhookMasterKey({ WEBHOOK_MASTER_KEY: ` ${key} ` })).toBe(` ${key} `);
  });
});

describe("walk-in audit detail carries no guest name", () => {
  it("door-rush store audits guest id + party size only", () => {
    const store = read("src/features/door-rush/store.ts");
    expect(store).not.toMatch(/Walk-in (admitted|declined): \$\{result\.g\.name\}/);
    expect(store).toContain("walkin_admitted");
    expect(store).toContain("walkin_declined");
  });
});

describe("CI-gate truth: STATUS.md matches ci.yml (R15)", () => {
  const ci = read(".github/workflows/ci.yml");
  const status = read("docs/STATUS.md");

  it("STATUS never claims a workflow fix that ci.yml does not contain", () => {
    const ciHasPepper = ci.includes("GUEST_TOKEN_PEPPER");
    const ciHasAxe = ci.includes("test:a11y");
    if (!ciHasPepper || !ciHasAxe) {
      // Pending, blocked, named — not "staged in the working tree".
      expect(status).not.toMatch(/staged in the working tree/);
      expect(status).toMatch(/workflow-push permission|workflow permission/);
      expect(status).toContain("GUEST_TOKEN_PEPPER");
      expect(status).toContain("test:a11y");
    }
  });

  it("axe is never claimed as a CI gate while ci.yml has no axe step", () => {
    if (!ci.includes("test:a11y")) {
      expect(status).toMatch(/not a CI gate/);
    }
  });
});

describe("playwright config dependency truth", () => {
  it("does not claim @playwright/test is absent from package.json", () => {
    const pkg = JSON.parse(read("package.json")) as {
      devDependencies?: Record<string, string>;
    };
    expect(pkg.devDependencies?.["@playwright/test"]).toBeTruthy();
    const config = read("playwright.config.ts");
    expect(config).not.toMatch(/@playwright\/test is NOT in package\.json/);
    expect(config).not.toContain("--no-save");
  });
});
