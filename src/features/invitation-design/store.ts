/**
 * InvitationDesign store (S3 persistence, docs/invitation-design.md
 * steps 1-2) — server-only.
 *
 * The pure core (src/lib/invitation-design.ts) decides; this store
 * persists exactly its shapes in event_design_revisions
 * (migration 048). Every write:
 * - resolves the event inside the caller's tenant and re-checks
 *   authorizeDesignWrite here (owning account, or a team role that
 *   may manage) — the route's manage gate is not the only wall,
 *   and a secret/deputy/demo caller has no account to author a
 *   revision with, so it is refused by construction;
 * - passes the FULL stored history to appendDesignRevision, so
 *   idempotency replay/conflict and the hash chain are judged
 *   against everything ever written, never just the head;
 * - sanitises film photos through the wedding-film gate (EXIF
 *   stripped) before hashing, so a design document is never a
 *   bypass around saveWeddingFilm;
 * - charges the document against the storage quota cumulatively
 *   (history keeps every version's photos, so each append pays
 *   for its own bytes — low-cost guard, named refusal);
 * - writes the revision and its audit row (hashes/ids only) in
 *   ONE transaction.
 *
 * Concurrency: two appends racing one head both compute revision
 * N+1; the (event_id, revision) primary key lets one win and the
 * loser retries against the new head (bounded), so history never
 * forks and neither writer is silently dropped. A replayed
 * idempotency key returns the stored revision; the same key with
 * different content is a conflict, never a second write.
 *
 * Deterministic-first: no model anywhere in this path. A design
 * direction is rebuilt server-side from its pattern id
 * (proposalForPattern) and applied only behind the hash-bound
 * confirm the host saw.
 */
import { proposalForPattern } from "@/lib/agent-design";
import { recordAudit } from "@/lib/audit";
import { getDb, nowIso, rows, withTransaction, type DbAdapter } from "@/lib/db";
import {
  appendDesignRevision,
  applyDesignDirection,
  authorizeDesignWrite,
  designAuditEvent,
  designDirectionConfirmHash,
  genesisDesignRevision,
  validateInvitationDesignDoc,
  type DesignRevision,
  type DesignRevisionSource,
  type InvitationDesignDoc,
} from "@/lib/invitation-design";
import {
  accountPhotoBytes,
  accountPhotoCapBytes,
  evaluateQuota,
  eventPhotoBytes,
  eventPhotoCapBytes,
} from "@/lib/storage-quota";
import { sanitizeFilmPhotos } from "@/lib/film-photos";

export type DesignWrite =
  | { kind: "human"; doc: unknown }
  | { kind: "direction"; patternId: string; confirmHash: string };

export type AppendDesignResult =
  | { ok: true; revision: DesignRevision; replayed: boolean }
  | { ok: false; reason: string };

interface RevisionRow {
  revision: number;
  parent_hash: string | null;
  hash: string;
  source: string;
  actor_account_id: string;
  idempotency_key: string;
  doc_json: string;
  created_at: string;
}

const SOURCES: readonly string[] = [
  "human", "agent-direction", "example", "restore",
];

/**
 * A stored row back into a revision. Fail closed: a document that
 * no longer validates (corruption, hand-edited row) stops the
 * history read instead of chaining new revisions over it.
 */
function rowToRevision(r: RevisionRow): DesignRevision {
  if (!SOURCES.includes(r.source)) {
    throw new Error(`event_design_revisions: unknown source '${r.source}'`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(r.doc_json);
  } catch {
    throw new Error("event_design_revisions: doc_json is not JSON");
  }
  const valid = validateInvitationDesignDoc(parsed);
  if (!valid.ok) {
    throw new Error(`event_design_revisions: stored doc invalid (${valid.reason})`);
  }
  return {
    revision: Number(r.revision),
    parentHash: r.parent_hash,
    hash: r.hash,
    source: r.source as DesignRevisionSource,
    actorAccountId: r.actor_account_id,
    idempotencyKey: r.idempotency_key,
    createdAt: r.created_at,
    doc: valid.doc,
  };
}

async function readHistory(
  db: DbAdapter, eventId: string,
): Promise<DesignRevision[]> {
  const found = rows<RevisionRow>(
    await db.prepare(
      `SELECT revision, parent_hash, hash, source, actor_account_id,
              idempotency_key, doc_json, created_at
         FROM event_design_revisions
        WHERE event_id = ?
        ORDER BY revision ASC`,
    ).all(eventId),
  );
  return found.map(rowToRevision);
}

/** Full history, oldest first. Empty = no design revision yet;
 *  the event keeps reading its film exactly as today. */
export async function listDesignRevisions(
  eventId: string,
): Promise<DesignRevision[]> {
  return readHistory(await getDb(), eventId);
}

/**
 * The head revision only (S3 step 4 guest read): one row, never
 * the full history with its photos per guest opening. Null = no
 * revision yet. Throws when the table is absent (migration 048
 * not run) or the stored head no longer validates — the guest
 * resolver catches and falls back to the film.
 */
export async function getHeadDesignRevision(
  eventId: string,
): Promise<DesignRevision | null> {
  const db = await getDb();
  const found = rows<RevisionRow>(
    await db.prepare(
      `SELECT revision, parent_hash, hash, source, actor_account_id,
              idempotency_key, doc_json, created_at
         FROM event_design_revisions
        WHERE event_id = ?
        ORDER BY revision DESC
        LIMIT 1`,
    ).all(eventId),
  );
  return found.length ? rowToRevision(found[0]) : null;
}

/** True when the failure is the design table not existing yet
 *  (code deployed before db:migrate ran 048). Only this new
 *  surface degrades; nothing existing reads the table. */
export function isDesignStoreUnavailable(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /event_design_revisions/.test(message)
    && /(no such table|does not exist|relation .* does not exist)/i.test(message);
}

function isUniqueViolation(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /unique|duplicate key|primary key/i.test(message);
}

/** Cumulative quota: every stored revision's bytes plus the
 *  incoming document, against the same event/account caps the
 *  film write obeys. Replays never reach here. */
async function quotaRefusal(
  db: DbAdapter,
  eventId: string,
  ownerAccountId: string | null,
  incomingBytes: number,
): Promise<string | null> {
  const stored = rows<{ total: number | string | null }>(
    await db.prepare(
      `SELECT COALESCE(SUM(LENGTH(doc_json)), 0) AS total
         FROM event_design_revisions WHERE event_id = ?`,
    ).all(eventId),
  );
  const storedBytes = Number(stored[0]?.total ?? 0) || 0;
  const eventVerdict = evaluateQuota({
    usedBytes: (await eventPhotoBytes(eventId)) + storedBytes,
    incomingBytes,
    replacingBytes: 0,
    capBytes: eventPhotoCapBytes(),
  });
  if (!eventVerdict.ok) return "storage-quota";
  if (ownerAccountId) {
    const accountVerdict = evaluateQuota({
      usedBytes: (await accountPhotoBytes(ownerAccountId)) + storedBytes,
      incomingBytes,
      replacingBytes: 0,
      capBytes: accountPhotoCapBytes(),
    });
    if (!accountVerdict.ok) return "storage-quota";
  }
  return null;
}

async function appendOnce(input: {
  eventId: string;
  actorAccountId: string;
  ownerAccountId: string | null;
  role: unknown;
  idempotencyKey: string;
  write: DesignWrite;
}): Promise<AppendDesignResult> {
  if (!authorizeDesignWrite({
    actorAccountId: input.actorAccountId,
    ownerAccountId: input.ownerAccountId,
    role: input.role,
  })) {
    return { ok: false, reason: "forbidden" };
  }
  const meta = {
    actorAccountId: input.actorAccountId,
    idempotencyKey: input.idempotencyKey,
    createdAt: nowIso(),
  };
  return withTransaction(async (tx) => {
    const history = await readHistory(tx, input.eventId);
    let result: AppendDesignResult;
    if (input.write.kind === "direction") {
      const head = history[history.length - 1];
      if (!head) return { ok: false, reason: "no-genesis" } as const;
      const proposal = proposalForPattern(
        input.write.patternId, head.doc.film.designId,
      );
      if (!proposal) return { ok: false, reason: "pattern-unknown" } as const;
      // Idempotency against the FULL history, before the confirm
      // check: a retry after a successful apply presents a confirm
      // hash bound to the OLD head (the head has moved because the
      // apply landed) and must replay the stored revision, not
      // fail as a mismatch. The key replays only when it was spent
      // on this exact direction from this exact parent; any other
      // reuse of the key is a conflict, never a second write.
      const prior = history.find(
        (r) => r.idempotencyKey === input.idempotencyKey,
      );
      if (prior) {
        const parent = history[prior.revision - 2];
        const sameDirection = prior.source === "agent-direction"
          && prior.doc.patternId === input.write.patternId
          && parent !== undefined
          && parent.hash === prior.parentHash
          && input.write.confirmHash
            === designDirectionConfirmHash(parent, proposal);
        return sameDirection
          ? { ok: true, revision: prior, replayed: true } as const
          : { ok: false, reason: "idempotency-conflict" } as const;
      }
      result = applyDesignDirection(head, proposal, {
        ...meta, confirmHash: input.write.confirmHash,
      });
    } else {
      const valid = validateInvitationDesignDoc(input.write.doc);
      if (!valid.ok) return valid;
      const doc: InvitationDesignDoc = valid.doc;
      const sanitized = sanitizeFilmPhotos(doc.film);
      if (!sanitized.ok) return sanitized;
      result = history.length === 0
        ? genesisDesignRevision(doc, meta)
        : appendDesignRevision(history, doc, { ...meta, source: "human" });
    }
    if (!result.ok) return result;
    if (result.replayed) return result;
    const docJson = JSON.stringify(result.revision.doc);
    const quota = await quotaRefusal(
      tx, input.eventId, input.ownerAccountId, docJson.length,
    );
    if (quota) return { ok: false, reason: quota } as const;
    const r = result.revision;
    await tx.prepare(
      `INSERT INTO event_design_revisions
         (event_id, revision, parent_hash, hash, source,
          actor_account_id, idempotency_key, doc_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      input.eventId, r.revision, r.parentHash, r.hash, r.source,
      r.actorAccountId, r.idempotencyKey, docJson, r.createdAt,
    );
    // Audit in the same transaction: hashes and ids only, never
    // names, invitation text or photos (designAuditEvent).
    await recordAudit(
      input.eventId,
      "invitation_design_revision",
      input.actorAccountId === input.ownerAccountId ? "host" : "team",
      JSON.stringify(designAuditEvent(r)),
      input.actorAccountId,
    );
    return result;
  });
}

/**
 * Append one revision (human edit, or a hash-confirmed design
 * direction). Bounded retry on the concurrent-head race: the
 * loser re-reads history and appends after the winner. A replay
 * or conflict verdict from the core is final, never retried.
 */
export async function appendEventDesignRevision(input: {
  eventId: string;
  actorAccountId: string;
  ownerAccountId: string | null;
  role: unknown;
  idempotencyKey: string;
  write: DesignWrite;
}): Promise<AppendDesignResult> {
  let lastError: unknown = null;
  // Bound sized from the real-Postgres race proof: 8 simultaneous
  // appends on one head can each lose several rounds before the
  // chain settles, so 3 attempts was too few. Jittered backoff
  // keeps the losers from re-colliding in lockstep.
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      return await appendOnce(input);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      lastError = err;
      await new Promise((resolve) =>
        setTimeout(resolve, 5 + Math.random() * 25 * (attempt + 1)),
      );
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("event_design_revisions: append kept losing the head race");
}

/**
 * Copy the whole design history onto a duplicated event (S3
 * step 3). Revisions carry verbatim — same chain, hashes and
 * idempotency keys, which are per-event unique — so the copy's
 * design story continues where the source left off and neither
 * history can fork the other. Charged against the copy's quota
 * like any append; the caller (duplicate composition) deletes
 * the half-made copy on refusal, all-or-nothing with the film.
 * Returns the number of revisions copied (0 = source had none).
 */
export async function copyDesignHistory(
  sourceEventId: string,
  targetEventId: string,
  ownerAccountId: string | null,
): Promise<number> {
  return withTransaction(async (tx) => {
    const history = await readHistory(tx, sourceEventId);
    if (history.length === 0) return 0;
    const totalBytes = history.reduce(
      (sum, r) => sum + JSON.stringify(r.doc).length, 0,
    );
    const quota = await quotaRefusal(
      tx, targetEventId, ownerAccountId, totalBytes,
    );
    if (quota) throw new Error(`Design history copy refused: ${quota}`);
    for (const r of history) {
      await tx.prepare(
        `INSERT INTO event_design_revisions
           (event_id, revision, parent_hash, hash, source,
            actor_account_id, idempotency_key, doc_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        targetEventId, r.revision, r.parentHash, r.hash, r.source,
        r.actorAccountId, r.idempotencyKey,
        JSON.stringify(r.doc), r.createdAt,
      );
    }
    return history.length;
  });
}
