/**
 * S3 persistence (docs/invitation-design.md steps 1-2) — checks
 * defined before code:
 * - Migration 048 is additive/reversible; genesis + append persist
 *   hash-chained, full history read back.
 * - Idempotency: same key + same content replays (human and
 *   direction, even after the head moved); same key + different
 *   content conflicts; concurrent appends never fork history.
 * - Tenant isolation + permissions: another account, a viewer
 *   role, and a management-link caller (no account) cannot write;
 *   the owning account and a manage team role can.
 * - A direction applies only behind its hash-bound confirm, built
 *   server-side from the pattern id; couple content survives.
 * - Audit rows carry hashes/ids only — no names/text/photos.
 * - Erasure/export/backup/retention lists cover the new table.
 * Studio wiring (3) and the guest renderer switch (4) are the
 * named next slice; nothing here changes a live invitation.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { getDb, row, rows } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { createEvent } from "@/features/events";
import {
  appendEventDesignRevision,
  listDesignRevisions,
} from "@/features/invitation-design";
import {
  designDirectionConfirmHash,
  docFromStudioDraft,
} from "@/lib/invitation-design";
import { proposeDesigns, proposalForPattern } from "@/lib/agent-design";
import { defaultStudioDraft } from "@/lib/shared/studio-draft";
import { BACKUP_TABLES } from "@/lib/backup-tables";
import { buildAccountExport, ERASURE_COVERAGE } from "@/features/account-data";
import { GET as designGet, POST as designPost } from "@/app/api/events/[id]/design/route";
import { useTempDb } from "./setup";

beforeEach(async () => { await useTempDb(); });

const NOW = Date.parse("2026-12-17T20:00:00.000Z");

function weddingDoc(place = "The Palm Court, Cairo") {
  const draft = {
    ...defaultStudioDraft("wedding", NOW),
    name: "Layla & Omar",
    date: "2027-06-12T19:00",
    place,
    inviteText: "We cannot wait to celebrate with you.",
    program: [{ time: "19:00", label: "Welcome" }],
  };
  return docFromStudioDraft(draft);
}

async function ownedEvent() {
  const { account } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
  const event = await createEvent({
    name: "Layla & Omar", date: "2027-06-12T19:00:00.000Z", venueId: null,
    linkMode: "general", generalOpen: true, eventType: "wedding",
  } as never);
  const db = await getDb();
  await db.prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
    .run(account.id, event.id);
  return { account, event };
}

const append = (
  eventId: string, actor: string, owner: string | null,
  key: string, doc: unknown, role: unknown = null,
) => appendEventDesignRevision({
  eventId, actorAccountId: actor, ownerAccountId: owner, role,
  idempotencyKey: key, write: { kind: "human", doc },
});

describe("migration 048 + store", () => {
  it("is additive with the contract's keys, and genesis/append chain", async () => {
    const sql = readFileSync("migrations/048-event-design-revisions.sql", "utf8");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS event_design_revisions");
    expect(sql).toContain("PRIMARY KEY (event_id, revision)");
    expect(sql).toContain("UNIQUE (event_id, idempotency_key)");
    expect(sql).toContain("ON DELETE CASCADE");
    expect(sql).not.toMatch(/ALTER TABLE|DROP TABLE(?! event_design_revisions)/);

    const { account, event } = await ownedEvent();
    expect(await listDesignRevisions(event.id)).toEqual([]);
    const first = await append(event.id, account.id, account.id, "k1", weddingDoc());
    if (!first.ok) throw new Error(first.reason);
    expect(first.revision.revision).toBe(1);
    expect(first.revision.parentHash).toBeNull();
    const second = await append(
      event.id, account.id, account.id, "k2", weddingDoc("The Nile Terrace"),
    );
    if (!second.ok) throw new Error(second.reason);
    expect(second.revision.revision).toBe(2);
    expect(second.revision.parentHash).toBe(first.revision.hash);
    const history = await listDesignRevisions(event.id);
    expect(history.map((r) => r.revision)).toEqual([1, 2]);
    expect(history[1].doc.film.mapQuery).toBe("The Nile Terrace");
  });

  it("replays the same key+content and conflicts on key reuse", async () => {
    const { account, event } = await ownedEvent();
    const doc = weddingDoc();
    const first = await append(event.id, account.id, account.id, "same", doc);
    if (!first.ok) throw new Error(first.reason);
    const replay = await append(event.id, account.id, account.id, "same", doc);
    expect(replay).toMatchObject({ ok: true, replayed: true });
    if (replay.ok) expect(replay.revision.hash).toBe(first.revision.hash);
    const conflict = await append(
      event.id, account.id, account.id, "same", weddingDoc("Elsewhere"),
    );
    expect(conflict).toEqual({ ok: false, reason: "idempotency-conflict" });
    expect(await listDesignRevisions(event.id)).toHaveLength(1);
  });

  it("concurrent appends serialise into one chain, never a fork", async () => {
    const { account, event } = await ownedEvent();
    await append(event.id, account.id, account.id, "genesis", weddingDoc());
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        append(event.id, account.id, account.id, `race-${i}`,
          weddingDoc(`Place ${i}`))),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const history = await listDesignRevisions(event.id);
    expect(history.map((r) => r.revision)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (let i = 1; i < history.length; i++) {
      expect(history[i].parentHash).toBe(history[i - 1].hash);
    }
    expect(new Set(history.map((r) => r.hash)).size).toBe(7);
  });

  it("refuses other tenants, viewer roles and account-less callers", async () => {
    const { account, event } = await ownedEvent();
    const { account: stranger } = await createAccount(
      `${randomUUID()}@example.com`, "correct-horse-battery",
    );
    expect(await append(event.id, stranger.id, account.id, "x1", weddingDoc()))
      .toEqual({ ok: false, reason: "forbidden" });
    expect(await append(event.id, stranger.id, account.id, "x2", weddingDoc(), "viewer"))
      .toEqual({ ok: false, reason: "forbidden" });
    expect(await append(event.id, "", account.id, "x3", weddingDoc()))
      .toEqual({ ok: false, reason: "forbidden" });
    // A team role that may manage writes as itself, audited as team.
    const teamWrite = await append(
      event.id, stranger.id, account.id, "x4", weddingDoc(), "admin",
    );
    expect(teamWrite.ok).toBe(true);
    expect(await listDesignRevisions(event.id)).toHaveLength(1);
  });

  it("rejects a free-form document before anything is stored", async () => {
    const { account, event } = await ownedEvent();
    const bad = { ...weddingDoc(), patternId: "invented", shape: {}, theme: {} };
    const refused = await append(event.id, account.id, account.id, "bad", bad);
    expect(refused.ok).toBe(false);
    expect(await listDesignRevisions(event.id)).toEqual([]);
  });
});

describe("design direction apply", () => {
  it("needs the exact confirm hash; retry replays, content survives", async () => {
    const { account, event } = await ownedEvent();
    const genesis = await append(event.id, account.id, account.id, "g", weddingDoc());
    if (!genesis.ok) throw new Error(genesis.reason);
    const [proposal] = proposeDesigns({
      occasion: "wedding", currentDesignId: genesis.revision.doc.film.designId,
    } as never);
    expect(proposal).toBeTruthy();
    const rebuilt = proposalForPattern(
      proposal.patternId, genesis.revision.doc.film.designId,
    );
    expect(rebuilt?.patternId).toBe(proposal.patternId);
    const confirmHash = designDirectionConfirmHash(genesis.revision, proposal);

    const wrong = await appendEventDesignRevision({
      eventId: event.id, actorAccountId: account.id, ownerAccountId: account.id,
      role: null, idempotencyKey: "dir-wrong",
      write: { kind: "direction", patternId: proposal.patternId, confirmHash: "nope" },
    });
    expect(wrong).toEqual({ ok: false, reason: "confirm-hash-mismatch" });

    const applied = await appendEventDesignRevision({
      eventId: event.id, actorAccountId: account.id, ownerAccountId: account.id,
      role: null, idempotencyKey: "dir-1",
      write: { kind: "direction", patternId: proposal.patternId, confirmHash },
    });
    if (!applied.ok) throw new Error(applied.reason);
    expect(applied.revision.source).toBe("agent-direction");
    expect(applied.revision.doc.patternId).toBe(proposal.patternId);
    // The couple's place/programme survive the direction untouched.
    expect(applied.revision.doc.film.mapQuery).toBe("The Palm Court, Cairo");
    expect(applied.revision.doc.film.program).toEqual(
      genesis.revision.doc.film.program,
    );

    // Retry after success: confirm binds the old head, must replay.
    const retry = await appendEventDesignRevision({
      eventId: event.id, actorAccountId: account.id, ownerAccountId: account.id,
      role: null, idempotencyKey: "dir-1",
      write: { kind: "direction", patternId: proposal.patternId, confirmHash },
    });
    expect(retry).toMatchObject({ ok: true, replayed: true });
    // Same key, different direction: conflict.
    const other = proposeDesigns({
      occasion: "wedding", currentDesignId: genesis.revision.doc.film.designId,
    } as never)[1];
    if (other) {
      const conflict = await appendEventDesignRevision({
        eventId: event.id, actorAccountId: account.id, ownerAccountId: account.id,
        role: null, idempotencyKey: "dir-1",
        write: { kind: "direction", patternId: other.patternId, confirmHash },
      });
      expect(conflict).toEqual({ ok: false, reason: "idempotency-conflict" });
    }
    expect(await listDesignRevisions(event.id)).toHaveLength(2);
  });
});

describe("audit + data-rights coverage", () => {
  it("audit detail is hashes/ids only; lists cover the table", async () => {
    const { account, event } = await ownedEvent();
    await append(event.id, account.id, account.id, "a1", weddingDoc());
    const db = await getDb();
    const audit = rows<{ action: string; detail: string }>(
      await db.prepare(
        `SELECT action, detail FROM audit_log WHERE event_id = ?`,
      ).all(event.id),
    );
    const designAudit = audit.filter(
      (a) => a.action === "invitation_design_revision",
    );
    expect(designAudit).toHaveLength(1);
    expect(designAudit[0].detail).not.toContain("Layla");
    expect(designAudit[0].detail).not.toContain("Palm Court");
    expect(JSON.parse(designAudit[0].detail)).toMatchObject({
      type: "invitation-design.revision", revision: 1, source: "human",
    });
    expect(BACKUP_TABLES).toContain("event_design_revisions");
    expect(ERASURE_COVERAGE.event_design_revisions).toContain("deleted");
    const exported = await buildAccountExport(account.id);
    const exportedEvent = exported.events.find((e) => e.id === event.id);
    expect(exportedEvent?.designRevisions).toHaveLength(1);
  });

  it("deleting the event cascades its design history", async () => {
    const { account, event } = await ownedEvent();
    await append(event.id, account.id, account.id, "c1", weddingDoc());
    const db = await getDb();
    await db.prepare(`DELETE FROM events WHERE id = ?`).run(event.id);
    const left = row<{ n: number }>(
      await db.prepare(
        `SELECT COUNT(*) AS n FROM event_design_revisions WHERE event_id = ?`,
      ).get(event.id),
    );
    expect(left?.n).toBe(0);
  });
});

describe("API route", () => {
  async function session(accountId: string) {
    const { token, csrfToken } = await createSession(accountId, "test device");
    return { cookie: `si_session=${token}; si_csrf=${csrfToken}`, csrf: csrfToken };
  }
  function req(url: string, method: string, body?: unknown, auth?: { cookie: string; csrf: string }) {
    const headers: Record<string, string> = {
      "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 200) + 1}`,
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (auth) { headers.Cookie = auth.cookie; headers["x-csrf-token"] = auth.csrf; }
    return new NextRequest(url, {
      method, headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  it("owner appends + reads head; stranger and anonymous are refused", async () => {
    const { account, event } = await ownedEvent();
    const owner = await session(account.id);
    const { account: stranger } = await createAccount(
      `${randomUUID()}@example.com`, "correct-horse-battery",
    );
    const strangerAuth = await session(stranger.id);
    const url = `http://localhost/api/events/${event.id}/design`;
    const params = { params: Promise.resolve({ id: event.id }) };

    const anon = await designPost(req(url, "POST", {
      kind: "human", idempotencyKey: "r1", doc: weddingDoc(),
    }), params);
    expect(anon.status).toBe(403);

    const foreign = await designPost(req(url, "POST", {
      kind: "human", idempotencyKey: "r1", doc: weddingDoc(),
    }, strangerAuth), params);
    expect(foreign.status).toBe(403);

    const created = await designPost(req(url, "POST", {
      kind: "human", idempotencyKey: "r1", doc: weddingDoc(),
    }, owner), params);
    expect(created.status).toBe(201);
    const replay = await designPost(req(url, "POST", {
      kind: "human", idempotencyKey: "r1", doc: weddingDoc(),
    }, owner), params);
    expect(replay.status).toBe(200);
    expect((await replay.json()).replayed).toBe(true);

    const read = await designGet(req(url, "GET", undefined, owner), params);
    expect(read.status).toBe(200);
    const payload = await read.json();
    expect(payload.revisions).toHaveLength(1);
    expect(payload.head.doc.occasion).toBe("wedding");
    const foreignRead = await designGet(req(url, "GET", undefined, strangerAuth), params);
    expect(foreignRead.status).toBe(403);
  });
});
