/**
 * SaaS engineering slice — scale/abuse/a11y pins (checks first).
 * Expensive reads must not ride the per-instance memory-first
 * `read` preset; public asset bytes must be bounded; list helpers
 * must cap; placeholder-only inputs need accessible names; RTL
 * surfaces use logical alignment.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LIMITS } from "@/lib/rate-limit";

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

describe("rate-limit presets for expensive / asset reads", () => {
  it("expensiveRead is shared-store, fail-closed, 30/min", () => {
    expect(LIMITS.expensiveRead).toEqual({ limit: 30, windowMs: 60_000, failClosed: true });
    // memory-first is only for read + asset in isRateLimited
    expect(read("src/lib/rate-limit.ts")).toContain('preset === "read" || preset === "asset"');
  });
  it("asset is generous memory-first bound for public bytes", () => {
    expect(LIMITS.asset.limit).toBe(600);
    expect(LIMITS.asset.windowMs).toBe(60_000);
  });
  it.each([
    "src/app/api/events/[id]/export/route.ts",
    "src/app/api/operator/overview/route.ts",
    "src/app/api/operator/ledger/route.ts",
    "src/app/api/operator/search/route.ts",
    "src/app/api/operator/erasure/route.ts",
    "src/app/api/operator/audit/route.ts",
    "src/app/api/halls/[id]/photo/route.ts",
  ])("%s uses expensiveRead, not read", (file) => {
    const src = read(file);
    expect(src).toContain('"expensiveRead"');
    expect(src).not.toContain('enforceRateLimit(req, "read"');
  });
  it.each([
    "src/app/api/venues/[id]/photo/route.ts",
    "src/app/api/openapi.json/route.ts",
    "src/app/api/auth/better/status/route.ts",
  ])("%s is asset-limited without a DB account lookup", (file) => {
    const src = read(file);
    expect(src).toContain('"asset"');
    expect(src).toContain("clientIdentity");
    // asset check is the direct memory-first limiter, never the
    // DB account-lookup path (venue-photo writes keep theirs)
    expect(src).toContain("isRateLimited");
  });
});

describe("bounded lists + query params", () => {
  it("event listing caps rows and orders deterministically", () => {
    const src = read("src/lib/shared/event-listing.ts");
    expect(src).toContain("EVENT_LIST_CAP = 1000");
    expect(src).toContain("ORDER BY created_at DESC, id DESC LIMIT ?");
  });
  it("audit + sessions + owned events clamp", () => {
    expect(read("src/lib/audit.ts")).toContain("Math.min(Math.max(Math.floor(limit) || 100, 1), 500)");
    const host = read("src/lib/host-accounts.ts");
    expect(host).toContain("ORDER BY created_at DESC LIMIT 100");
    expect(host).toContain("ORDER BY created_at DESC LIMIT 1000");
  });
  it("door guest search caps q before lookup/filter", () => {
    expect(read("src/app/api/checkin/guests/route.ts")).toContain('.slice(0, 200)');
  });
  it("migration 047 adds queue/ledger/workspace/session indexes idempotently", () => {
    const sql = read("migrations/047-scale-indexes.sql");
    for (const idx of [
      "idx_erasure_status_requested ON erasure_requests(status, requested_at)",
      "idx_event_passes_granted ON event_passes(granted_at)",
      "idx_events_workspace_date ON events(workspace_id, date)",
      "idx_host_sessions_account_expiry ON host_sessions(account_id, expires_at, created_at)",
      "idx_event_templates_owner_created ON event_templates(owner_account_id, created_at)",
    ]) expect(sql).toContain(`CREATE INDEX IF NOT EXISTS ${idx}`);
  });
});

describe("a11y / RTL", () => {
  it.each([
    "src/components/settings/InvitationEditor.tsx",
    "src/components/settings/HallChoicePicker.tsx",
    "src/components/settings/WeddingFilmSection.tsx",
  ])("%s: no placeholder-only input (aria-label beside placeholder)", (file) => {
    const src = read(file);
    const placeholders = src.match(/placeholder=\{dict\.\w+\}/g) ?? [];
    expect(placeholders.length).toBeGreaterThan(0);
    for (const ph of placeholders) {
      const key = ph.match(/dict\.(\w+)/)![1];
      expect(src, `${file} ${key}`).toContain(`aria-label={dict.${key}}`);
    }
  });
  it("logical alignment, not physical, on RTL surfaces", () => {
    expect(read("src/components/TemplatePickerRow.tsx")).toContain("text-start");
    expect(read("src/components/TemplatePickerRow.tsx")).not.toContain("text-left");
    expect(read("src/components/TemplatePreview.tsx")).toContain("text-end");
    expect(read("src/components/TemplatePreview.tsx")).not.toContain("text-right");
    expect(read("src/components/invite/ConfirmStep.tsx")).toContain("end-2");
  });
  it("account inputs keep the global focus-visible outline", () => {
    expect(read("src/app/home/profile/ProfileEditor.tsx")).not.toContain("outline-none");
  });
});

describe("behaviour", () => {
  it("expensiveRead trips at 30 on the shared store; asset at 600 in memory", async () => {
    const { isRateLimited } = await import("@/lib/rate-limit");
    const key = `expensiveRead:saas-eng-test:${Date.now()}`;
    for (let i = 0; i < 30; i++) expect((await isRateLimited(key, "expensiveRead")).limited).toBe(false);
    expect((await isRateLimited(key, "expensiveRead")).limited).toBe(true);
    const akey = `asset:saas-eng-test:${Date.now()}`;
    for (let i = 0; i < 600; i++) await isRateLimited(akey, "asset");
    expect((await isRateLimited(akey, "asset")).limited).toBe(true);
  });
  it("listAudit clamps a huge limit instead of dumping", async () => {
    const { getDb } = await import("@/lib/db");
    const { listAudit } = await import("@/lib/audit");
    const db = await getDb();
    for (let i = 0; i < 3; i++) {
      await db.prepare(
        `INSERT INTO audit_log (id, event_id, action, actor, detail, created_at) VALUES (?, 'saas-eng-ev', 'event_created', 'host', NULL, ?)`,
      ).run(`saas-eng-audit-${i}`, new Date().toISOString());
    }
    expect(await listAudit("saas-eng-ev", 100000)).toHaveLength(3);
    expect(await listAudit("saas-eng-ev", Number.NaN)).toHaveLength(3);
    expect(await listAudit("saas-eng-ev", 2)).toHaveLength(2);
  });
});
