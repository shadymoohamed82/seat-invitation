/**
 * Studio publish idempotency (Finishing lane 1, Design47-B §1).
 *
 * Defect: the Studio draft was device-local with no identity and
 * POST /api/events had no replay guard. Partial film/design save,
 * a lost POST response, or a closed tab left a draft that read as
 * unpublished on return — Publish minted a SECOND occasion and
 * orphaned the first. An account switch on a shared device could
 * also republish another account's leftover draft.
 *
 * Pins: one draftId = one occasion. The create body carries
 * studioOperationId (= draftId); the server stores only
 * sha256("studio-create\0" + accountId + "\0" + operationId) on the
 * event (migration 054, unique index), replays the original event
 * with replayed:true and NO secrets re-issued, checks replay
 * BEFORE the draft-limit gate, and scopes the key to the account
 * so another account can never replay or claim it. The local
 * draft persists publish {eventId, filmSaved, designSaved} so
 * return resumes the share/retry screen, never a fresh Publish.
 * Legacy v1 drafts (no draftId) mint one on first restore; a
 * legacy draft whose occasion was already created pre-fix can
 * still duplicate exactly once, bounded by the 14-day draft
 * expiry — named, not hidden.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { getDict } from "@/lib/i18n";
import { POST as createRoute } from "@/app/api/events/route";
import { PUT as filmRoute } from "@/app/api/events/[id]/wedding-film/route";
import {
  defaultStudioDraft,
  parseStudioDraft,
  serializeStudioDraft,
  studioCreateBody,
  studioFilm,
  studioPublishMismatch,
  type StudioDraft,
} from "@/lib/shared/studio-draft";
import { saveStudioFilmAndDesign } from "@/components/studio/studio-publish-save";
import { useTempDb } from "./setup";

const FUTURE = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();
let ip = 1;
const nextIp = () => `198.51.102.${(ip++ % 250) + 1}`;

interface Host { accountId: string; cookie: string; csrf: string }
async function host(): Promise<Host> {
  const { account } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
  const { token, csrfToken } = await createSession(account.id, "test device");
  return {
    accountId: account.id,
    cookie: `si_session=${token}; si_csrf=${csrfToken}`,
    csrf: csrfToken,
  };
}

function req(body: unknown, h?: Host) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-vercel-forwarded-for": nextIp(),
    "x-forwarded-for": nextIp(),
  };
  if (h) { headers.Cookie = h.cookie; headers["x-csrf-token"] = h.csrf; }
  return new NextRequest("http://localhost/api/events", {
    method: "POST", headers, body: JSON.stringify(body),
  });
}

const studioBody = (op: string, patch: Record<string, unknown> = {}) => ({
  name: "Layla and Omar",
  date: FUTURE,
  linkMode: "general",
  pickMode: "instant",
  doorMode: "name-list",
  mealOptions: [],
  eventType: "wedding",
  designId: "arch-ivory",
  saveToAccount: true,
  studioOperationId: op,
  ...patch,
});

async function ownedCount(accountId: string): Promise<number> {
  const r = await (await getDb())
    .prepare(`SELECT COUNT(*) AS n FROM events WHERE owner_account_id = ?`)
    .get(accountId);
  return Number(r?.n ?? 0);
}

beforeEach(async () => {
  await useTempDb();
  delete process.env.ACCESS_LOCK_MODE;
});
afterEach(() => {
  delete process.env.ACCESS_LOCK_MODE;
  vi.unstubAllGlobals();
});

describe("studio create replay (server)", () => {
  it("lost POST response: same account + operation replays one occasion, no secrets re-issued", async () => {
    const h = await host();
    const op = randomUUID();
    const first = await createRoute(req(studioBody(op), h));
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    expect(firstBody.replayed).toBe(false);
    expect(firstBody.claimed).toBe(true);

    // Response never reached the tab; host returns and publishes again.
    const retry = await createRoute(req(studioBody(op), h));
    expect(retry.status).toBe(201);
    const retryBody = await retry.json();
    expect(retryBody.replayed).toBe(true);
    expect(retryBody.event.id).toBe(firstBody.event.id);
    expect(retryBody.hostSecret).toBeNull();
    expect(retryBody.recoveryCode).toBeNull();
    expect(retryBody.hostLink).toBeNull();
    expect(await ownedCount(h.accountId)).toBe(1);

    // Only the account-scoped hash is stored — never the raw id.
    const row = await (await getDb())
      .prepare(`SELECT studio_operation_key FROM events WHERE id = ?`)
      .get(firstBody.event.id);
    expect(row?.studio_operation_key).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.studio_operation_key).not.toBe(op);
  });

  it("concurrent double-POST with one operation creates exactly one occasion", async () => {
    const h = await host();
    const op = randomUUID();
    const [a, b] = await Promise.all([
      createRoute(req(studioBody(op), h)),
      createRoute(req(studioBody(op), h)),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    const [ab, bb] = [await a.json(), await b.json()];
    expect(bb.event.id).toBe(ab.event.id);
    expect([ab.replayed, bb.replayed].sort()).toEqual([false, true]);
    expect(await ownedCount(h.accountId)).toBe(1);
  });

  it("cross-account: same operation id is a separate occasion, never a replay or claim", async () => {
    const a = await host();
    const b = await host();
    const op = randomUUID();
    const first = await createRoute(req(studioBody(op), a));
    expect(first.status).toBe(201);
    const aEvent = (await first.json()).event.id;

    const other = await createRoute(req(studioBody(op), b));
    expect(other.status).toBe(201);
    const otherBody = await other.json();
    expect(otherBody.replayed).toBe(false);
    expect(otherBody.event.id).not.toBe(aEvent);
    expect(await ownedCount(a.accountId)).toBe(1);
    expect(await ownedCount(b.accountId)).toBe(1);

    // B aiming a film save at A's occasion is refused — resume
    // state on a shared device never becomes B's write access.
    const draft = { ...defaultStudioDraft("wedding", Date.now()), name: "Layla and Omar" };
    const refused = await filmRoute(
      new NextRequest(`http://localhost/api/events/${aEvent}/wedding-film`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Cookie: b.cookie,
          "x-csrf-token": b.csrf,
          "x-vercel-forwarded-for": nextIp(),
          "x-forwarded-for": nextIp(),
        },
        body: JSON.stringify(studioFilm(draft)),
      }),
      { params: Promise.resolve({ id: aEvent }) },
    );
    expect(refused.status).toBe(403);
  });

  it("no operation id keeps today's behaviour; anonymous + operation id is ACCOUNT_REQUIRED", async () => {
    const h = await host();
    const { studioOperationId: _op, ...plain } = studioBody(randomUUID());
    const one = await createRoute(req(plain, h));
    const two = await createRoute(req(plain, h));
    expect(one.status).toBe(201);
    expect(two.status).toBe(201);
    const [oneBody, twoBody] = [await one.json(), await two.json()];
    expect(twoBody.event.id).not.toBe(oneBody.event.id);
    expect(oneBody.replayed).toBeUndefined();

    const anon = await createRoute(req(studioBody(randomUUID())));
    expect(anon.status).toBe(403);
    expect((await anon.json()).code).toBe("ACCOUNT_REQUIRED");

    const malformed = await createRoute(req(studioBody("not-a-uuid"), h));
    expect(malformed.status).toBe(400);
    expect(await ownedCount(h.accountId)).toBe(2);
  });

  it("enforce mode: replay returns its own occasion, not DRAFT_LIMIT; a new operation still hits the gate", async () => {
    process.env.ACCESS_LOCK_MODE = "enforce";
    const h = await host();
    const op = randomUUID();
    const first = await createRoute(req(studioBody(op), h));
    expect(first.status).toBe(201);
    const firstId = (await first.json()).event.id;

    const replay = await createRoute(req(studioBody(op), h));
    expect(replay.status).toBe(201);
    const replayBody = await replay.json();
    expect(replayBody.replayed).toBe(true);
    expect(replayBody.event.id).toBe(firstId);

    const second = await createRoute(req(studioBody(randomUUID(), { name: "Another Night" }), h));
    expect(second.status).toBe(403);
    expect((await second.json()).code).toBe("DRAFT_LIMIT");
    expect(await ownedCount(h.accountId)).toBe(1);
  });

  it("edited after a lost-response create: replay returns the original, edits not pretended applied", async () => {
    const h = await host();
    const op = randomUUID();
    const first = await createRoute(req(studioBody(op), h));
    const firstBody = await first.json();

    const editedDate = new Date(Date.now() + 400 * 24 * 3600 * 1000).toISOString();
    const retry = await createRoute(req(
      studioBody(op, { name: "Edited Names", date: editedDate, linkMode: "private" }),
      h,
    ));
    expect(retry.status).toBe(201);
    const retryBody = await retry.json();
    expect(retryBody.replayed).toBe(true);
    expect(retryBody.event.id).toBe(firstBody.event.id);
    expect(retryBody.event.name).toBe("Layla and Omar");
    expect(retryBody.event.linkMode).toBe("general");
    expect(await ownedCount(h.accountId)).toBe(1);
  });

  it("replay re-attempts a failed first claim for the same account and reports truthfully", async () => {
    const h = await host();
    const op = randomUUID();
    const first = await createRoute(req(studioBody(op), h));
    const firstId = (await first.json()).event.id;
    // First create's post-commit claim failed: occasion unowned.
    await (await getDb())
      .prepare(`UPDATE events SET owner_account_id = NULL WHERE id = ?`)
      .run(firstId);

    const replay = await createRoute(req(studioBody(op), h));
    expect(replay.status).toBe(201);
    const body = await replay.json();
    expect(body.replayed).toBe(true);
    expect(body.claimed).toBe(true);
    expect(await ownedCount(h.accountId)).toBe(1);
  });

  it("migration 054: nullable column, unique index, NULL keys unrestricted", async () => {
    const db = await getDb();
    const cols = await db.prepare(`PRAGMA table_info(events)`).all() as { name: string; notnull: number }[];
    const col = cols.find((c) => c.name === "studio_operation_key");
    expect(col).toBeTruthy();
    expect(col?.notnull).toBe(0);
    const insert = (id: string, key: string | null) =>
      db.prepare(
        `INSERT INTO events (id, name, date, link_mode, general_open, meal_options, status, created_at, studio_operation_key)
         VALUES (?, 'N', ?, 'general', 1, '[]', 'active', ?, ?)`,
      ).run(id, FUTURE, new Date().toISOString(), key);
    await insert(randomUUID(), "a".repeat(64));
    await expect(insert(randomUUID(), "a".repeat(64))).rejects.toThrow(/UNIQUE/i);
    await insert(randomUUID(), null);
    await insert(randomUUID(), null);
  });
});

describe("studio draft identity + resume state (client core)", () => {
  const NOW = Date.now();
  const meaningful = (): StudioDraft => ({
    ...defaultStudioDraft("wedding", NOW),
    name: "Layla and Omar",
    date: "2027-05-01T19:00",
  });

  it("every fresh draft mints its own draftId; create body carries it as the operation id", () => {
    const a = meaningful();
    const b = meaningful();
    expect(a.draftId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(b.draftId).not.toBe(a.draftId);
    const body = studioCreateBody(a, getDict("en"), "en");
    expect(body.studioOperationId).toBe(a.draftId);
    expect(body.saveToAccount).toBe(true);
  });

  it("legacy v1 draft mints an id on first restore and keeps it across serialize/parse", () => {
    const { draftId: _d, publish: _p, publishAttempted: _a, ...legacy } = meaningful();
    const raw = JSON.stringify({ v: 1, ...legacy });
    const restored = parseStudioDraft(raw, NOW);
    expect(restored).not.toBeNull();
    expect(restored?.draftId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(restored?.publish ?? null).toBeNull();
    const again = parseStudioDraft(serializeStudioDraft(restored!), NOW);
    expect(again?.draftId).toBe(restored?.draftId);
  });

  it("partial-save / tab-close resume: publish state round-trips; malformed publish drops the record", () => {
    const draft: StudioDraft = {
      ...meaningful(),
      publishAttempted: true,
      publish: {
        eventId: "event-9", filmSaved: true, designSaved: false,
        createdName: "Layla and Omar", createdDate: "2027-05-01T19:00",
        createdLinkMode: "general",
      },
    };
    const restored = parseStudioDraft(serializeStudioDraft(draft), NOW);
    expect(restored?.draftId).toBe(draft.draftId);
    expect(restored?.publishAttempted).toBe(true);
    expect(restored?.publish).toEqual({
      eventId: "event-9", filmSaved: true, designSaved: false,
      createdName: "Layla and Omar", createdDate: "2027-05-01T19:00",
      createdLinkMode: "general",
    });
    // The snapshot is what lets a tab-close resume still name
    // edits made after the create instead of dropping them.
    expect(studioPublishMismatch(
      { ...restored!, name: "Edited Names" },
      {
        name: restored!.publish!.createdName!,
        date: restored!.publish!.createdDate!,
        linkMode: restored!.publish!.createdLinkMode!,
      },
    )).toEqual(["name"]);

    const tampered = JSON.stringify({
      v: 1, ...draft, publish: { eventId: 42, filmSaved: "yes" },
    });
    expect(parseStudioDraft(tampered, NOW)).toBeNull();
  });

  it("edited-after-create mismatch names exactly the fields that diverged", () => {
    const draft = meaningful();
    expect(studioPublishMismatch(draft, {
      name: "Layla and Omar", date: "2027-05-01T19:00", linkMode: "general",
    })).toEqual([]);
    expect(studioPublishMismatch(draft, {
      name: "Edited Names", date: "2027-06-01T19:00", linkMode: "private",
    })).toEqual(["name", "date", "linkMode"]);
    expect(studioPublishMismatch(draft, {
      name: "Layla and Omar", date: "2027-05-01T19:00", linkMode: "private",
    })).toEqual(["linkMode"]);
  });

  it("design-genesis 409 reads as already-saved from this draft, not a blocking failure", async () => {
    const draft = meaningful();
    vi.stubGlobal("fetch", vi.fn((url: string) =>
      Promise.resolve(url.includes("/design")
        ? { ok: false, status: 409 }
        : { ok: true, status: 200 }),
    ));
    const saved = await saveStudioFilmAndDesign("event-9", draft, {});
    expect(saved.filmSaved).toBe(true);
    expect(saved.designSaved).toBe(true);
    expect(saved.designAlreadySaved).toBe(true);
  });

  it("a refused half (other account's resume) is named, and progress persists each half", async () => {
    const draft = meaningful();
    vi.stubGlobal("fetch", vi.fn(() =>
      Promise.resolve({ ok: false, status: 403 }),
    ));
    const progress: { filmSaved: boolean; designSaved: boolean }[] = [];
    const saved = await saveStudioFilmAndDesign("event-9", draft, {}, undefined, (r) => {
      progress.push({ filmSaved: r.filmSaved, designSaved: r.designSaved });
    });
    expect(saved.filmSaved).toBe(false);
    expect(saved.designSaved).toBe(false);
    expect(saved.refused).toBe(true);
    expect(progress).toHaveLength(2);
  });

  it("Studio publish flow persists attempt + publish state and restores into resume, never a fresh Publish", () => {
    const client = readFileSync("src/components/studio/StudioClient.tsx", "utf8");
    const flow = readFileSync("src/components/studio/studio-publish-flow.tsx", "utf8");
    // Attempt is persisted BEFORE the POST, so a tab closed
    // mid-flight returns knowing this draft may already exist.
    expect(flow).toContain("publishAttempted: true");
    expect(flow.indexOf("persistStudioDraft(attempted)"))
      .toBeLessThan(flow.indexOf('fetch("/api/events"'));
    // Publish state is persisted the moment the POST returns and
    // after each half-save; restore feeds it to the share screen
    // instead of the editable publish form.
    expect(flow).toContain("saved.publish");
    expect(flow).toContain("(r) => trackPublish");
    expect(client).toContain("restoreCreated(saved)");
    // Mismatch + refused-resume honesty reaches the host, with a
    // discard path instead of a fresh Publish button.
    expect(flow).toContain("dict.studioResumeMismatch");
    expect(flow).toContain("dict.studioDiscardDraft");
    expect(client).toContain("<StudioResumeNotices");
  });
});
