/**
 * Account-data feature — the owner's data export (market gap 9.10).
 *
 * One JSON file with everything the signed-in account owns:
 * account + organizer profile, owned events with their guests /
 * tables / seats / bookings / check-ins / rules, owned halls and
 * templates, entitlement history, sign-in identities (names and
 * dates only), sessions (device + dates only), workspace
 * memberships, and the audit rows for their events.
 *
 * ISOLATION BY CONSTRUCTION: every query is scoped by the session
 * account id (owner_account_id / account_id / event ids derived
 * from those). There is no parameter that names another account,
 * so there is no IDOR to check — the route cannot be talked into
 * exporting someone else. Events the account does not own (legacy
 * secret-link nights, demo, other hosts) are absent, and the file
 * says so in `excluded`.
 *
 * NO CREDENTIALS, TWO WALLS: (1) columns are allowlisted per table
 * — password/reset/session/CSRF hashes, host/deputy/door secrets,
 * guest tokens and entry codes, provider tokens and passkey
 * material are never selected; (2) JSON columns pass the recursive
 * scrub below. The test plants recognisable secret values
 * and asserts none of them appear in the file.
 *
 * Entitlement rows follow the pass-history precedent: the owner
 * sees their passes and activation requests; operator identity,
 * internal notes and reasons never export.
 */
import { getDb, nowIso, row, rows, type DbAdapter } from "@/lib/db";

type Row = Record<string, unknown>;

/* Credential scrub for JSON blobs — the second wall behind the
 * column allowlist. JSON columns are free-form, so any key naming
 * credential material is dropped at any depth, and a stored
 * password-hash value is dropped wherever it sits. Dropping a
 * host answer field literally named "token" is the accepted cost. */
/** Key names (lower-cased, separators stripped) that never export. */
const SECRET_KEYS = new Set([
  "password", "passwordhash", "resetcode", "resetcodehash",
  "token", "tokenhash", "accesstoken", "refreshtoken", "idtoken",
  "secret", "hostsecret", "hostsecrethash", "deputysecret",
  "deputysecrethash", "recovery", "recoverycode", "recoveryhash",
  "doorpin", "doorcredential", "doorcredentialhash", "pin",
  "entrycode", "csrf", "csrfhash", "codehash", "activationcode",
  "publickey", "credentialid", "providersubject", "operationid",
  // Lane D (REC-7): hash/compound shapes the exact-name set missed.
  "entrycodehash", "doorpinhash", "webhooksecret", "signingsecret",
  "hostaccesstoken", "pepperid", "doorcredentialhash", "tokenversion",
  "codeversion", "entrycodeprefix",
  "walkinoperationid", "sessiontoken", "apikey",
]);

function normaliseKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** A stored scrypt hash, wherever a blob happened to carry one. */
const SCRYPT_VALUE = /^scrypt\$v1\$/;

export function scrubJson(value: unknown): unknown {
  if (typeof value === "string") {
    return SCRYPT_VALUE.test(value) ? null : value;
  }
  if (Array.isArray(value)) return value.map(scrubJson);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) {
      if (SECRET_KEYS.has(normaliseKey(key))) continue;
      out[key] = scrubJson(inner);
    }
    return out;
  }
  return value;
}

/**
 * Parse a stored JSON column for export: parsed + scrubbed when it
 * is JSON, the raw string when it is not (host-typed text), null
 * when absent. A blob that fails to parse is never passed through
 * unscrubbed if it smells like a hash.
 */
export function exportJsonColumn(raw: unknown): unknown {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") return scrubJson(raw);
  try {
    return scrubJson(JSON.parse(raw));
  } catch {
    return SCRYPT_VALUE.test(raw) ? null : raw;
  }
}


/** Allowlisted columns, camelCased on the way out. */
function pick(source: Row, columns: string[]): Row {
  const out: Row = {};
  for (const col of columns) {
    const key = col.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
    out[key] = source[col] ?? null;
  }
  return out;
}

async function all(db: DbAdapter, sql: string, ...params: unknown[]): Promise<Row[]> {
  return rows<Row>(await db.prepare(sql).all(...params));
}

const EVENT_COLUMNS = [
  "id", "name", "date", "venue_id", "hall_id", "hall_setup_version_id",
  "event_type", "link_mode", "general_open", "seat_cap", "pick_mode",
  "approval_expectation", "auto_approve_clean", "door_mode",
  "walkin_policy", "deadline_disposition", "numbers_deadline",
  "deputy_name", "status", "published_at", "cancelled_at", "created_at",
];
const GUEST_COLUMNS = [
  "id", "name", "party_size", "status", "meal", "note", "mode", "source",
  "approved", "phone", "group_name", "is_vip", "is_sample", "is_walkin",
  "checked_in_at", "invite_sent_at", "link_opened_at", "link_last_opened_at",
  "link_open_count", "reminder_sent_at", "reminder_count", "waitlist_at",
  "access_request", "created_at",
];

/** Group rows by their event_id (batched child fetch, lane C). */
function byEventId(list: Row[]): Map<string, Row[]> {
  const map = new Map<string, Row[]>();
  for (const r of list) {
    const key = r.event_id as string;
    const rowsFor = map.get(key) ?? [];
    rowsFor.push(r);
    map.set(key, rowsFor);
  }
  return map;
}

/**
 * One statement per child table for ALL owned events (chunked IN),
 * grouped in code — the old shape issued ~15 queries per event
 * plus per-venue / per-hall loops against a pool of 2, so export
 * cost grew linearly with the organizer's history in round-trips.
 * Output shape and ordering are unchanged (pinned by
 * tests/account-data-export-erasure.test.ts + recovery6-c budget).
 */
async function childrenByEvent(
  db: DbAdapter, eventIds: string[],
): Promise<Map<string, Map<string, Row[]>>> {
  const tables: Array<[string, string]> = [
    ["guests", `SELECT * FROM guests WHERE event_id IN (%s) ORDER BY event_id, created_at`],
    ["tables", `SELECT * FROM tables WHERE event_id IN (%s)`],
    ["seats", `SELECT * FROM seats WHERE event_id IN (%s)`],
    ["bookings", `SELECT event_id, id, guest_id, seat_id, meal, created_at
                    FROM bookings WHERE event_id IN (%s)`],
    ["checkins", `SELECT g.event_id AS event_id, c.guest_id, c.scanned_at,
                         c.received_at, c.device_label, c.method
                    FROM checkin_events c JOIN guests g ON g.id = c.guest_id
                   WHERE g.event_id IN (%s)`],
    ["rules", `SELECT event_id, id, kind, guest_a_id, guest_b_id, note, created_at
                 FROM seating_rules WHERE event_id IN (%s)`],
    ["keepApart", `SELECT event_id, id, guest_a_id, guest_b_id
                     FROM keep_apart WHERE event_id IN (%s)`],
    ["holdRequests", `SELECT event_id, id, guest_id, seat_id, status, created_at,
                             decided_at, decision_reason
                        FROM seat_hold_requests WHERE event_id IN (%s)`],
    ["identity", `SELECT event_id, show_on_invitations, display_name,
                         display_name_ar, mark_mode, created_at, updated_at
                    FROM event_identity_overrides WHERE event_id IN (%s)`],
    ["clientLabel", `SELECT event_id, label, updated_at
                       FROM event_client_labels WHERE event_id IN (%s)`],
    ["film", `SELECT event_id, film_json, updated_at
                FROM event_wedding_film WHERE event_id IN (%s)`],
    ["designRevisions", `SELECT event_id, revision, parent_hash, hash, source,
                                actor_account_id, idempotency_key, doc_json, created_at
                           FROM event_design_revisions WHERE event_id IN (%s)
                          ORDER BY event_id, revision`],
    ["catering", `SELECT event_id, frozen_at, snapshot_json
                    FROM event_catering_freeze WHERE event_id IN (%s)`],
    ["printRuns", `SELECT event_id, version, created_at
                     FROM event_print_runs WHERE event_id IN (%s)
                    ORDER BY event_id, version`],
    ["audit", `SELECT event_id, action, actor, detail, created_at
                 FROM audit_log WHERE event_id IN (%s)
                ORDER BY event_id, created_at`],
  ];
  const out = new Map<string, Map<string, Row[]>>();
  for (const [name] of tables) out.set(name, new Map());
  for (let i = 0; i < eventIds.length; i += 400) {
    const chunk = eventIds.slice(i, i + 400);
    const marks = chunk.map(() => "?").join(", ");
    for (const [name, sql] of tables) {
      const grouped = byEventId(await all(db, sql.replace("%s", marks), ...chunk));
      const target = out.get(name)!;
      for (const [key, list] of grouped) target.set(key, list);
    }
  }
  return out;
}

function exportEvent(
  event: Row, children: Map<string, Map<string, Row[]>>,
): Row {
  const id = event.id as string;
  const get = (name: string) => children.get(name)?.get(id) ?? [];
  const guests = get("guests");
  const tables = get("tables");
  const seats = get("seats");
  const bookings = get("bookings");
  const checkins = get("checkins");
  const rules = get("rules");
  const keepApart = get("keepApart");
  const holdRequests = get("holdRequests");
  const identity = get("identity")[0];
  const clientLabel = get("clientLabel")[0];
  const film = get("film")[0];
  const designRevisions = get("designRevisions");
  const catering = get("catering")[0];
  const printRuns = get("printRuns");
  const audit = get("audit");
  const strip = (list: Row[], columns: string[]) =>
    list.map((r) => pick(r, columns));
  return {
    ...pick(event, EVENT_COLUMNS),
    mealOptions: exportJsonColumn(event.meal_options),
    mealOptionsAr: exportJsonColumn(event.meal_options_ar),
    inviteText: event.invite_text ?? null,
    themeOverride: exportJsonColumn(event.theme_override),
    customQuestions: exportJsonColumn(event.custom_questions),
    identityOverrides: identity ? pick(identity, [
      "show_on_invitations", "display_name", "display_name_ar",
      "mark_mode", "created_at", "updated_at",
    ]) : null,
    clientLabel: clientLabel ? pick(clientLabel, ["label", "updated_at"]) : null,
    weddingFilm: film
      ? { film: exportJsonColumn(film.film_json), updatedAt: film.updated_at }
      : null,
    designRevisions: designRevisions.map((r) => ({
      ...pick(r, [
        "revision", "parent_hash", "hash", "source",
        "actor_account_id", "idempotency_key", "created_at",
      ]),
      doc: exportJsonColumn(r.doc_json),
    })),
    cateringFreeze: catering
      ? { frozenAt: catering.frozen_at, snapshot: exportJsonColumn(catering.snapshot_json) }
      : null,
    printRuns: strip(printRuns, ["version", "created_at"]),
    guests: guests.map((g) => ({
      ...pick(g, GUEST_COLUMNS),
      answers: exportJsonColumn(g.answers),
    })),
    tables: tables.map((t) => pick(t, [
      "id", "label", "kind", "x", "y", "vip", "scale", "h_pct", "orient",
      "accessible", "display_name",
    ])),
    seats: seats.map((s) => pick(s, [
      "id", "table_id", "label", "status", "held_by_guest_id",
      "hold_expires_at", "booked_by_guest_id",
    ])),
    bookings: strip(bookings, ["id", "guest_id", "seat_id", "meal", "created_at"]),
    checkins: strip(checkins, ["guest_id", "scanned_at", "received_at", "device_label", "method"]),
    seatingRules: strip(rules, ["id", "kind", "guest_a_id", "guest_b_id", "note", "created_at"]),
    keepApart: strip(keepApart, ["id", "guest_a_id", "guest_b_id"]),
    seatHoldRequests: strip(holdRequests, [
      "id", "guest_id", "seat_id", "status", "created_at", "decided_at", "decision_reason",
    ]),
    audit: strip(audit, ["action", "actor", "detail", "created_at"]),
  };
}

export interface AccountExport {
  exportVersion: 1;
  generatedAt: string;
  account: Row;
  organizerProfile: Row | null;
  events: Row[];
  venuesUsed: Row[];
  halls: Row[];
  templates: Row[];
  passes: Row[];
  activationRequests: Row[];
  activationCodes: Row[];
  signInIdentities: Row[];
  passkeys: Row[];
  sessions: Row[];
  workspaces: Row[];
  workspaceInvitesSent: Row[];
  accessHistory: Row[];
  aiUsage: Row[];
  erasureRequests: Row[];
  counts: Record<string, number>;
  excluded: string[];
}

const EXCLUDED = [
  "Password, reset-code, session and CSRF hashes — credentials are never exported.",
  "Host secret, deputy secret, recovery code, door PIN and door credential (hashes included).",
  "Guest invitation tokens and entry codes — live credentials for your guests.",
  "Sign-in provider tokens, provider subject ids and passkey credential material.",
  "Operator identity, internal notes and reasons on entitlement records.",
  "Print-run snapshots (they carry printed entry codes); version and date only.",
  "Hall/venue photo image data; the photo reference (hash) is listed instead.",
  "Events this account does not own (legacy secret-link nights, the demo, other hosts).",
  "Other workspace members' identities; only your own memberships and invites you sent.",
  "AI request telemetry rows; per-event usage counts only.",
  "Automation rules/runs, webhook endpoints/deliveries, agent tasks/approvals and support-access records — operational records, not exported in this file (named here so the gap is explicit, never silent).",
];

export async function buildAccountExport(accountId: string): Promise<AccountExport> {
  const db = await getDb();
  const account = row<Row>(await db.prepare(
    `SELECT id, email, display_name, image_url, email_verified,
            email_verified_at, email_verified_via, created_at, updated_at
     FROM host_accounts WHERE id = ?`,
  ).get(accountId));
  if (!account) throw new Error("Account not found");

  const profile = row<Row>(await db.prepare(
    `SELECT * FROM organizer_profiles WHERE account_id = ?`,
  ).get(accountId));

  const eventRows = await all(
    db,
    `SELECT * FROM events WHERE owner_account_id = ? ORDER BY created_at`,
    accountId,
  );
  const children = await childrenByEvent(
    db, eventRows.map((e) => e.id as string),
  );
  const events: Row[] = [];
  let guestTotal = 0;
  for (const eventRow of eventRows) {
    const exported = exportEvent(eventRow, children);
    guestTotal += (exported.guests as Row[]).length;
    events.push(exported);
  }

  const venueIds = [...new Set(
    eventRows.map((e) => e.venue_id as string | null).filter(Boolean),
  )] as string[];
  const venueRows = venueIds.length ? await all(
    db,
    `SELECT id, name, city, capacity, tagline, is_custom, hall_type
       FROM venues WHERE id IN (${venueIds.map(() => "?").join(", ")})`,
    ...venueIds,
  ) : [];
  const venueById = new Map(venueRows.map((v) => [v.id as string, v]));
  const venuesUsed: Row[] = venueIds
    .map((venueId) => venueById.get(venueId))
    .filter((v): v is Row => Boolean(v))
    .map((venue) => pick(venue, Object.keys(venue)));

  const hallRows = await all(
    db, `SELECT * FROM halls WHERE owner_account_id = ? ORDER BY created_at`, accountId,
  );
  // Batched (lane C): one setups statement + one versions
  // statement for all halls, grouped in code.
  const hallIds = hallRows.map((h) => h.id as string);
  const setupRows = hallIds.length ? await all(
    db,
    `SELECT id, hall_id, name, is_default, created_at FROM hall_setups
      WHERE hall_id IN (${hallIds.map(() => "?").join(", ")})`,
    ...hallIds,
  ) : [];
  const setupIds = setupRows.map((x) => x.id as string);
  const versionRows = setupIds.length ? await all(
    db,
    `SELECT setup_id, version_no, layout_json, features_json, theme_json,
            capacity, created_at
       FROM hall_setup_versions
      WHERE setup_id IN (${setupIds.map(() => "?").join(", ")})
      ORDER BY setup_id, version_no`,
    ...setupIds,
  ) : [];
  const versionsBySetup = new Map<string, Row[]>();
  for (const v of versionRows) {
    const list = versionsBySetup.get(v.setup_id as string) ?? [];
    list.push(v);
    versionsBySetup.set(v.setup_id as string, list);
  }
  const setupsByHall = new Map<string, Row[]>();
  for (const setup of setupRows) {
    const list = setupsByHall.get(setup.hall_id as string) ?? [];
    list.push(setup);
    setupsByHall.set(setup.hall_id as string, list);
  }
  const halls: Row[] = hallRows.map((hall) => ({
    ...pick(hall, [
      "id", "name", "name_ar", "city", "photo_hash", "group_label",
      "archived", "created_at", "updated_at",
    ]),
    defaults: exportJsonColumn(hall.defaults_json),
    setups: (setupsByHall.get(hall.id as string) ?? []).map((setup) => ({
      ...pick(setup, ["id", "name", "is_default", "created_at"]),
      versions: (versionsBySetup.get(setup.id as string) ?? []).map((v) => ({
        versionNo: v.version_no,
        layout: exportJsonColumn(v.layout_json),
        features: exportJsonColumn(v.features_json),
        theme: exportJsonColumn(v.theme_json),
        capacity: v.capacity,
        createdAt: v.created_at,
      })),
    })),
  }));

  const templateRows = await all(
    db,
    `SELECT id, name, source_event_id, snapshot_json, rules_json, created_at, updated_at
     FROM event_templates WHERE owner_account_id = ? ORDER BY created_at`,
    accountId,
  );
  const passes = await all(
    db,
    `SELECT id, attached_event_id, kind, status, guest_cap, source,
            price_minor, currency, granted_at, expires_at, activated_at, consumed_at
     FROM event_passes WHERE account_id = ? ORDER BY granted_at`,
    accountId,
  );
  const activationRequests = await all(
    db,
    `SELECT id, event_id, channel, note, status, created_at, updated_at
     FROM activation_requests WHERE account_id = ? ORDER BY created_at`,
    accountId,
  );
  const activationCodes = await all(
    db,
    `SELECT id, event_id, guest_cap, channel, price_minor, currency, status,
            issued_at, expires_at, redeemed_at
     FROM activation_codes WHERE account_id = ? ORDER BY issued_at`,
    accountId,
  );
  const signInIdentities = await all(
    db,
    `SELECT provider, email_at_link, email_verified_at_link, created_at,
            updated_at, last_used_at
     FROM account_identities WHERE account_id = ? ORDER BY created_at`,
    accountId,
  );
  const passkeys = await all(
    db,
    `SELECT device_label, transports, created_at, last_used_at
     FROM auth_passkeys WHERE account_id = ? ORDER BY created_at`,
    accountId,
  );
  const sessions = await all(
    db,
    `SELECT device_label, created_at, last_seen_at, expires_at
     FROM host_sessions WHERE account_id = ? ORDER BY created_at`,
    accountId,
  );
  const workspaces = await all(
    db,
    `SELECT w.id, w.name, w.created_at, m.role, m.joined_at,
            CASE WHEN w.created_by_account_id = ? THEN 1 ELSE 0 END AS created_by_you
     FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id
     WHERE m.account_id = ? ORDER BY w.created_at`,
    accountId, accountId,
  );
  const workspaceInvitesSent = await all(
    db,
    `SELECT workspace_id, role, bound_email, created_at, expires_at,
            accepted_at, revoked_at
     FROM workspace_invites WHERE invited_by_account_id = ? ORDER BY created_at`,
    accountId,
  );
  const accessHistory = await all(
    db,
    `SELECT action, pass_id, event_id, created_at FROM access_audit_log
     WHERE target_account_id = ? ORDER BY created_at`,
    accountId,
  );
  const aiUsage = eventRows.length
    ? await all(
        db,
        `SELECT event_id, stage, action, COUNT(*) AS requests
         FROM ai_requests
         WHERE event_id IN (${eventRows.map(() => "?").join(", ")})
         GROUP BY event_id, stage, action`,
        ...eventRows.map((e) => e.id),
      )
    : [];
  const erasureRequests = await all(
    db,
    `SELECT id, status, requested_at, cancelled_at, resolved_at
     FROM erasure_requests WHERE account_id = ? ORDER BY requested_at`,
    accountId,
  );

  const mapAll = (list: Row[]) => list.map((r) => pick(r, Object.keys(r)));
  return {
    exportVersion: 1,
    generatedAt: nowIso(),
    account: pick(account, Object.keys(account)),
    organizerProfile: profile
      ? {
          ...pick(profile, [
            "display_name", "display_name_ar", "organization_name",
            "organization_name_ar", "logo", "contact", "contact_whatsapp",
            "contact_email", "show_on_invitations", "default_venue_id",
            "default_door_mode", "default_language", "created_at", "updated_at",
          ]),
          colours: exportJsonColumn(profile.colours_json),
          defaultMealOptions: exportJsonColumn(profile.default_meal_options_json),
          defaultMealOptionsAr: exportJsonColumn(profile.default_meal_options_ar_json),
        }
      : null,
    events,
    venuesUsed,
    halls,
    templates: templateRows.map((t) => ({
      ...pick(t, ["id", "name", "source_event_id", "created_at", "updated_at"]),
      snapshot: exportJsonColumn(t.snapshot_json),
      rules: exportJsonColumn(t.rules_json),
    })),
    passes: mapAll(passes),
    activationRequests: mapAll(activationRequests),
    activationCodes: mapAll(activationCodes),
    signInIdentities: mapAll(signInIdentities),
    passkeys: mapAll(passkeys),
    sessions: mapAll(sessions),
    workspaces: mapAll(workspaces),
    workspaceInvitesSent: mapAll(workspaceInvitesSent),
    accessHistory: mapAll(accessHistory),
    aiUsage: mapAll(aiUsage),
    erasureRequests: mapAll(erasureRequests),
    counts: {
      events: events.length,
      guests: guestTotal,
      halls: halls.length,
      templates: templateRows.length,
      passes: passes.length,
      sessions: sessions.length,
    },
    excluded: EXCLUDED,
  };
}
