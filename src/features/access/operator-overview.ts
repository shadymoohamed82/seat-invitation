/**
 * Access feature — platform-admin overview (market-readiness
 * slice A). One read-only, aggregate-only snapshot for the
 * operator: accounts, events, guests (counts), entitlements,
 * usage, storage and security posture.
 *
 * PRIVACY CONTRACT (structural, tested): every query is a
 * COUNT / SUM / GROUP BY over status-like columns. No name,
 * email, phone, token, entry code, note, photo content or any
 * other per-person / per-event value is ever selected, so the
 * result cannot leak client data even if a route bug exposes
 * it. Support access to a client's actual data stays D8's
 * separate break-glass decision — this module is not it.
 *
 * The demo event and its sample guests are excluded from every
 * "real" count (demoPresent says whether it exists); a platform
 * number that mixes the demo in would lie about the market.
 *
 * Read-only: this module writes nothing. The route audit-logs
 * the view itself, like the ledger route. No flag gates the
 * read: it changes no host/guest/door behaviour, and the
 * operator surface already exists behind is_operator. The
 * access lock, account-authority and team flags stay exactly
 * as they are — this slice flips nothing.
 */
import { getDb, nowIso, row, rows, type DbAdapter } from "@/lib/db";
import {
  evaluateStorageAlert, storageQuotaOverview,
  type StorageAlert, type StorageQuotaOverview,
} from "@/lib/storage-quota";

/** Must match DEMO_EVENT_ID in src/lib/host-auth.ts (kept as a
 *  literal so this feature imports shared/lib leaves only in
 *  the same way operator.ts does; the test pins the value). */
export const OVERVIEW_DEMO_EVENT_ID = "demo-meridian-labs-annual-dinner";

export interface OperatorOverview {
  generatedAt: string;
  accounts: {
    total: number; emailVerified: number; operators: number;
    new7d: number; new30d: number;
    withEvents: number; withOrganizerProfile: number;
  };
  events: {
    total: number; demoPresent: boolean;
    owned: number; unownedLegacy: number;
    published: number; drafts: number; cancelled: number;
    upcoming: number; past: number;
    inWorkspace: number; new30d: number;
    byType: Record<string, number>;
  };
  guests: {
    total: number; invited: number; confirmed: number;
    declined: number; checkedIn: number; awaitingApproval: number;
  };
  entitlements: {
    passesTotal: number;
    passesByStatus: Record<string, number>;
    passesBySource: Record<string, number>;
    /** Sum of price_minor per currency over non-refunded,
     *  non-revoked passes that carry a price. Money trail only;
     *  a subscription producer would add its own line here. */
    recordedRevenueMinorByCurrency: Record<string, number>;
    activationAwaiting: number;
  };
  usage: {
    aiRequests7d: number; aiRequests30d: number;
    aiByStage30d: Record<string, number>;
    checkins30d: number;
  };
  storage: {
    /** Stored-text bytes (data URLs / JSON in the database).
     *  LENGTH() counts characters on both stores; data URLs
     *  are ASCII, so characters == bytes for the photo rows. */
    hallPhotos: { count: number; bytes: number };
    venuePhotos: { count: number; bytes: number };
    organizerLogos: { count: number; bytes: number };
    weddingFilms: { count: number; bytes: number };
    totalBytes: number;
    halls: number; templates: number;
    /** L5 quota posture: caps, alert thresholds, aggregate
     *  over-cap count — numbers only, never an account id. */
    quota: StorageQuotaOverview;
    /** Platform-total alert vs the free-tier database size. */
    alert: StorageAlert;
  };
  /** One calm "needs the operator" queue, counts only. Every
   *  item already has its own surface below; this exists so a
   *  stuck erasure, dead-lettered automation/webhook, live
   *  break-glass grant, waiting activation or over-cap account
   *  is never buried inside aggregate statistics. */
  attention: {
    erasurePending: number;
    automationDeadLetters: number;
    webhookDeadLetters: number;
    supportGrantsActive: number;
    activationAwaiting: number;
    storageOverCap: number;
    total: number;
  };
  /** Window-aligned conversion actuals (last 30 days), counts
   *  only: the signup -> create -> publish -> pay funnel as it
   *  happened in one period. Window counts, not a cohort — a
   *  creator may have signed up earlier — so ratios between
   *  stages are directional. Demo excluded; a paid pass is a
   *  granted pass carrying a price, not refunded/revoked. */
  funnel30d: {
    signups: number;
    creators: number;
    occasionsCreated: number;
    published: number;
    paidPasses: number;
    revenueMinorByCurrency: Record<string, number>;
  };
  team: { workspaces: number; members: number; invitesPending: number };
  security: {
    activeSessions: number; passkeys: number;
    auditRows7d: number; operatorViews7d: number;
  };
}

/** One needs-you queue row: a count with its unit in the label,
 *  and exactly one next action (href to the section that acts on
 *  it) where such a surface exists. No href = no fake action:
 *  dead-lettered automation/webhooks have no operator retry
 *  surface today, and the activation queue does not render while
 *  the funnel is off — the count stays visible, honestly
 *  unlinked, instead of a dead link or a hidden payer. */
export interface AttentionItem {
  key: string; label: string;
  count?: number; detail?: string; href?: string;
}
export interface AttentionLabels {
  activation: string; erasure: string; automation: string;
  webhooks: string; support: string; storageOverCap: string;
  storageWarn: string; storageCritical: string;
}

/** Needs-you first, payments awaiting verification at the top.
 *  The storage alert belongs here, not buried under statistics:
 *  an empty queue must mean nothing needs the operator, so
 *  "nothing needs you" can never render beside a critical
 *  storage line. Pure: labels arrive from the caller's dict, so
 *  EN/AR purity stays with i18n. */
export function buildAttentionQueue(
  o: OperatorOverview, labels: AttentionLabels, funnelEnabled: boolean,
): AttentionItem[] {
  const a = o.attention;
  const items: AttentionItem[] = [];
  if (a.activationAwaiting > 0) items.push({
    key: "activation", label: labels.activation,
    count: a.activationAwaiting,
    ...(funnelEnabled ? { href: "#operator-activation" } : {}),
  });
  if (a.erasurePending > 0) items.push({
    key: "erasure", label: labels.erasure, count: a.erasurePending,
    href: "#operator-erasure",
  });
  if (a.automationDeadLetters > 0) items.push({
    key: "automation", label: labels.automation,
    count: a.automationDeadLetters,
  });
  if (a.webhookDeadLetters > 0) items.push({
    key: "webhooks", label: labels.webhooks, count: a.webhookDeadLetters,
  });
  if (a.supportGrantsActive > 0) items.push({
    key: "support", label: labels.support, count: a.supportGrantsActive,
    href: "#operator-support",
  });
  if (a.storageOverCap > 0) items.push({
    key: "storageOverCap", label: labels.storageOverCap,
    count: a.storageOverCap,
  });
  if (o.storage.alert !== "ok") items.push({
    key: "storageAlert",
    label: o.storage.alert === "critical"
      ? labels.storageCritical : labels.storageWarn,
    detail: `${(o.storage.totalBytes / (1024 * 1024)).toFixed(1)} MB`,
  });
  return items;
}

type NumRow = Record<string, number | string | null>;

async function one(db: DbAdapter, sql: string, ...args: unknown[]): Promise<NumRow> {
  return row<NumRow>(await db.prepare(sql).get(...args)) ?? {};
}
function n(r: NumRow, key: string): number {
  const v = r[key];
  return typeof v === "number" ? v : Number(v ?? 0) || 0;
}
async function grouped(
  db: DbAdapter, sql: string, ...args: unknown[]
): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const r of rows<NumRow>(await db.prepare(sql).all(...args))) {
    out[String(r.k ?? "unspecified")] = n(r, "v");
  }
  return out;
}
const DAY = 24 * 3600 * 1000;
function daysAgo(now: Date, days: number): string {
  return new Date(now.getTime() - days * DAY).toISOString();
}

export async function getOperatorOverview(
  now: Date = new Date(),
): Promise<OperatorOverview> {
  const db = await getDb();
  const demo = OVERVIEW_DEMO_EVENT_ID;
  const d7 = daysAgo(now, 7), d30 = daysAgo(now, 30);
  const today = now.toISOString().slice(0, 10);

  const accounts = await one(db, `
    SELECT COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN email_verified THEN 1 ELSE 0 END),0) AS verified,
      COALESCE(SUM(CASE WHEN is_operator = 1 THEN 1 ELSE 0 END),0) AS operators,
      COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END),0) AS new7,
      COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END),0) AS new30,
      (SELECT COUNT(DISTINCT owner_account_id) FROM events
        WHERE owner_account_id IS NOT NULL AND id <> ?) AS with_events,
      (SELECT COUNT(*) FROM organizer_profiles) AS with_profile
    FROM host_accounts`, d7, d30, demo);

  const events = await one(db, `
    SELECT COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN owner_account_id IS NOT NULL THEN 1 ELSE 0 END),0) AS owned,
      COALESCE(SUM(CASE WHEN published_at IS NOT NULL AND cancelled_at IS NULL THEN 1 ELSE 0 END),0) AS published,
      COALESCE(SUM(CASE WHEN published_at IS NULL AND cancelled_at IS NULL THEN 1 ELSE 0 END),0) AS drafts,
      COALESCE(SUM(CASE WHEN cancelled_at IS NOT NULL THEN 1 ELSE 0 END),0) AS cancelled,
      COALESCE(SUM(CASE WHEN date >= ? AND cancelled_at IS NULL THEN 1 ELSE 0 END),0) AS upcoming,
      COALESCE(SUM(CASE WHEN date < ? THEN 1 ELSE 0 END),0) AS past,
      COALESCE(SUM(CASE WHEN workspace_id IS NOT NULL THEN 1 ELSE 0 END),0) AS in_workspace,
      COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END),0) AS new30
    FROM events WHERE id <> ?`, today, today, d30, demo);
  const demoRow = await one(db,
    `SELECT COUNT(*) AS c FROM events WHERE id = ?`, demo);
  const byType = await grouped(db, `
    SELECT COALESCE(event_type,'unspecified') AS k, COUNT(*) AS v
    FROM events WHERE id <> ? GROUP BY event_type`, demo);

  const guests = await one(db, `
    SELECT COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN status='INVITED' THEN 1 ELSE 0 END),0) AS invited,
      COALESCE(SUM(CASE WHEN status='CONFIRMED' THEN 1 ELSE 0 END),0) AS confirmed,
      COALESCE(SUM(CASE WHEN status='DECLINED' THEN 1 ELSE 0 END),0) AS declined,
      COALESCE(SUM(CASE WHEN checked_in_at IS NOT NULL THEN 1 ELSE 0 END),0) AS checked_in,
      -- Same filter as events/stats pending-approval: a guest who
      -- DECLINED before approval (approved = 0) waits for nobody.
      COALESCE(SUM(CASE WHEN approved = 0
        AND status IN ('INVITED','CONFIRMED') THEN 1 ELSE 0 END),0) AS awaiting
    FROM guests WHERE event_id <> ? AND COALESCE(is_sample,0) = 0`, demo);

  const passesTotal = await one(db, `SELECT COUNT(*) AS c FROM event_passes`);
  const passesByStatus = await grouped(db,
    `SELECT status AS k, COUNT(*) AS v FROM event_passes GROUP BY status`);
  const passesBySource = await grouped(db,
    `SELECT source AS k, COUNT(*) AS v FROM event_passes GROUP BY source`);
  const revenue = await grouped(db, `
    SELECT currency AS k, COALESCE(SUM(price_minor),0) AS v FROM event_passes
    WHERE price_minor IS NOT NULL AND currency IS NOT NULL
      AND status NOT IN ('refunded','revoked') GROUP BY currency`);
  const activation = await one(db, `
    SELECT COUNT(*) AS c FROM activation_requests WHERE status = 'awaiting'`);

  const usage = await one(db, `
    SELECT
      (SELECT COUNT(*) FROM ai_requests WHERE created_at >= ?) AS ai7,
      (SELECT COUNT(*) FROM ai_requests WHERE created_at >= ?) AS ai30,
      (SELECT COUNT(*) FROM checkin_events WHERE scanned_at >= ?) AS checkins30`,
    d7, d30, d30);
  const aiByStage = await grouped(db, `
    SELECT stage AS k, COUNT(*) AS v FROM ai_requests
    WHERE created_at >= ? GROUP BY stage`, d30);

  const storage = await one(db, `
    SELECT
      (SELECT COUNT(*) FROM hall_photos) AS hp_c,
      (SELECT COALESCE(SUM(LENGTH(data_url)),0) FROM hall_photos) AS hp_b,
      (SELECT COUNT(*) FROM venues WHERE photo LIKE 'data:%') AS vp_c,
      (SELECT COALESCE(SUM(LENGTH(photo)),0) FROM venues WHERE photo LIKE 'data:%') AS vp_b,
      (SELECT COUNT(*) FROM organizer_profiles WHERE logo IS NOT NULL) AS lg_c,
      (SELECT COALESCE(SUM(LENGTH(logo)),0) FROM organizer_profiles WHERE logo IS NOT NULL) AS lg_b,
      (SELECT COUNT(*) FROM event_wedding_film) AS wf_c,
      (SELECT COALESCE(SUM(LENGTH(film_json)),0) FROM event_wedding_film) AS wf_b,
      (SELECT COUNT(*) FROM halls) AS halls,
      (SELECT COUNT(*) FROM event_templates) AS templates`);

  const attention = await one(db, `
    SELECT
      (SELECT COUNT(*) FROM erasure_requests WHERE status = 'pending') AS erasure,
      (SELECT COUNT(*) FROM automation_outbox WHERE status = 'dead_letter')
        + (SELECT COUNT(*) FROM automation_runs WHERE status = 'dead_letter') AS automation,
      (SELECT COUNT(*) FROM webhook_deliveries WHERE status = 'dead_letter') AS webhooks,
      (SELECT COUNT(*) FROM support_access_grants
        WHERE revoked_at IS NULL AND expires_at > ?) AS support`,
    nowIso());

  const funnel = await one(db, `
    SELECT
      (SELECT COUNT(*) FROM host_accounts WHERE created_at >= ?) AS signups,
      (SELECT COUNT(DISTINCT owner_account_id) FROM events
        WHERE owner_account_id IS NOT NULL AND id <> ?
          AND created_at >= ?) AS creators,
      (SELECT COUNT(*) FROM events
        WHERE id <> ? AND created_at >= ?) AS created,
      (SELECT COUNT(*) FROM events
        WHERE id <> ? AND published_at IS NOT NULL
          AND published_at >= ? AND cancelled_at IS NULL) AS published,
      (SELECT COUNT(*) FROM event_passes
        WHERE granted_at >= ? AND price_minor IS NOT NULL
          AND price_minor > 0
          AND status NOT IN ('refunded','revoked')) AS paid`,
    d30, demo, d30, demo, d30, demo, d30, d30);
  const funnelRevenue = await grouped(db, `
    SELECT currency AS k, COALESCE(SUM(price_minor),0) AS v
    FROM event_passes
    WHERE granted_at >= ? AND price_minor IS NOT NULL
      AND price_minor > 0 AND currency IS NOT NULL
      AND status NOT IN ('refunded','revoked')
    GROUP BY currency`, d30);

  const team = await one(db, `
    SELECT (SELECT COUNT(*) FROM workspaces) AS ws,
      (SELECT COUNT(*) FROM workspace_members) AS members,
      (SELECT COUNT(*) FROM workspace_invites
        WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?) AS pending`,
    nowIso());
  const security = await one(db, `
    SELECT
      (SELECT COUNT(*) FROM host_sessions WHERE expires_at > ?) AS sessions,
      (SELECT COUNT(*) FROM auth_passkeys) AS passkeys,
      (SELECT COUNT(*) FROM access_audit_log WHERE created_at >= ?) AS audit7,
      (SELECT COUNT(*) FROM access_audit_log
        WHERE created_at >= ? AND action LIKE '%_viewed') AS views7`,
    nowIso(), d7, d7);

  const hp = { count: n(storage, "hp_c"), bytes: n(storage, "hp_b") };
  const vp = { count: n(storage, "vp_c"), bytes: n(storage, "vp_b") };
  const lg = { count: n(storage, "lg_c"), bytes: n(storage, "lg_b") };
  const wf = { count: n(storage, "wf_c"), bytes: n(storage, "wf_b") };
  const quota = await storageQuotaOverview();
  const attentionCounts = {
    erasurePending: n(attention, "erasure"),
    automationDeadLetters: n(attention, "automation"),
    webhookDeadLetters: n(attention, "webhooks"),
    supportGrantsActive: n(attention, "support"),
    activationAwaiting: n(activation, "c"),
    storageOverCap: quota.accountsOverCap,
  };

  return {
    generatedAt: now.toISOString(),
    accounts: {
      total: n(accounts, "total"), emailVerified: n(accounts, "verified"),
      operators: n(accounts, "operators"), new7d: n(accounts, "new7"),
      new30d: n(accounts, "new30"), withEvents: n(accounts, "with_events"),
      withOrganizerProfile: n(accounts, "with_profile"),
    },
    events: {
      total: n(events, "total"), demoPresent: n(demoRow, "c") > 0,
      owned: n(events, "owned"),
      unownedLegacy: n(events, "total") - n(events, "owned"),
      published: n(events, "published"), drafts: n(events, "drafts"),
      cancelled: n(events, "cancelled"), upcoming: n(events, "upcoming"),
      past: n(events, "past"), inWorkspace: n(events, "in_workspace"),
      new30d: n(events, "new30"), byType,
    },
    guests: {
      total: n(guests, "total"), invited: n(guests, "invited"),
      confirmed: n(guests, "confirmed"), declined: n(guests, "declined"),
      checkedIn: n(guests, "checked_in"),
      awaitingApproval: n(guests, "awaiting"),
    },
    entitlements: {
      passesTotal: n(passesTotal, "c"), passesByStatus, passesBySource,
      recordedRevenueMinorByCurrency: revenue,
      activationAwaiting: n(activation, "c"),
    },
    usage: {
      aiRequests7d: n(usage, "ai7"), aiRequests30d: n(usage, "ai30"),
      aiByStage30d: aiByStage, checkins30d: n(usage, "checkins30"),
    },
    storage: {
      hallPhotos: hp, venuePhotos: vp, organizerLogos: lg, weddingFilms: wf,
      totalBytes: hp.bytes + vp.bytes + lg.bytes + wf.bytes,
      halls: n(storage, "halls"), templates: n(storage, "templates"),
      quota,
      alert: evaluateStorageAlert(hp.bytes + vp.bytes + lg.bytes + wf.bytes),
    },
    attention: {
      ...attentionCounts,
      total: Object.values(attentionCounts).reduce((sum, v) => sum + v, 0),
    },
    funnel30d: {
      signups: n(funnel, "signups"),
      creators: n(funnel, "creators"),
      occasionsCreated: n(funnel, "created"),
      published: n(funnel, "published"),
      paidPasses: n(funnel, "paid"),
      revenueMinorByCurrency: funnelRevenue,
    },
    team: {
      workspaces: n(team, "ws"), members: n(team, "members"),
      invitesPending: n(team, "pending"),
    },
    security: {
      activeSessions: n(security, "sessions"),
      passkeys: n(security, "passkeys"),
      auditRows7d: n(security, "audit7"),
      operatorViews7d: n(security, "views7"),
    },
  };
}
