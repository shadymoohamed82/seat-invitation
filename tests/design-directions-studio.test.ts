/**
 * S3 step 3 — Studio wiring + three directions (checks first):
 * - Natural-language taste parses deterministically (EN + AR),
 *   no model, unknown words fall back to occasion-only ranking.
 * - Directions route: manage-gated, needs a head revision (409
 *   plain code before genesis), returns exactly 3 distinct
 *   directions each with a confirm hash bound to that head, and
 *   writes nothing (history unchanged, taste text not stored).
 * - Applying via the existing design POST with that hash appends
 *   an agent-direction revision; couple content survives.
 * - Human save doc: pattern identity kept only while the film
 *   design is unchanged; a manual catalogue change drops it.
 * - Duplicate copies the design history onto the copy (same
 *   hashes/chain), source untouched.
 * Guest renderer switch (step 4) is NOT in this slice: guests
 * keep reading the film; catalogue directions sync through the
 * film designId, agent-pattern identity waits for step 4.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { createAccount, createSession } from "@/lib/host-accounts";
import { createEvent } from "@/features/events";
import {
  appendEventDesignRevision,
  listDesignRevisions,
} from "@/features/invitation-design";
import { docFromStudioDraft } from "@/lib/invitation-design";
import { defaultStudioDraft } from "@/lib/shared/studio-draft";
import { parseDesignTaste } from "@/lib/shared/design-taste";
import { humanDesignDoc } from "@/lib/shared/design-studio";
import { POST as directionsPost } from "@/app/api/events/[id]/design/directions/route";
import { POST as designPost } from "@/app/api/events/[id]/design/route";
import { duplicateEventWithFilm } from "@/app/api/events/[id]/duplicate/duplicate-composition";
import { useTempDb } from "./setup";

beforeEach(async () => { await useTempDb(); });

const NOW = Date.parse("2026-12-17T20:00:00.000Z");

function weddingDoc() {
  return docFromStudioDraft({
    ...defaultStudioDraft("wedding", NOW),
    name: "Layla & Omar",
    date: "2027-06-12T19:00",
    place: "The Palm Court, Cairo",
    inviteText: "We cannot wait to celebrate with you.",
    program: [{ time: "19:00", label: "Welcome" }],
  });
}

async function ownedEvent() {
  const { account } = await createAccount(
    `${randomUUID()}@example.com`, "correct-horse-battery",
  );
  const event = await createEvent({
    name: "Layla & Omar", date: "2027-06-12T19:00:00.000Z",
    venueId: null, linkMode: "general", generalOpen: true,
    eventType: "wedding",
  } as never);
  const db = await getDb();
  await db.prepare(`UPDATE events SET owner_account_id = ? WHERE id = ?`)
    .run(account.id, event.id);
  const { token, csrfToken } = await createSession(account.id, "test");
  return {
    account, event,
    auth: { cookie: `si_session=${token}; si_csrf=${csrfToken}`, csrf: csrfToken },
  };
}

function req(
  url: string, body: unknown,
  auth?: { cookie: string; csrf: string },
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (auth) {
    headers.Cookie = auth.cookie;
    headers["x-csrf-token"] = auth.csrf;
  }
  return new NextRequest(url, {
    method: "POST", headers, body: JSON.stringify(body),
  });
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe("deterministic taste parser", () => {
  it("reads EN taste into mood/formality/motif, no model", () => {
    expect(parseDesignTaste("luxury white and gold, very formal", "wedding"))
      .toMatchObject({ occasion: "wedding", mood: "warm", formality: "formal" });
    expect(parseDesignTaste("a calm garden with flowers", "wedding"))
      .toMatchObject({ mood: "garden", motif: "botanical" });
    expect(parseDesignTaste("dark night, minimal", "wedding"))
      .toMatchObject({ mood: "night" });
    expect(parseDesignTaste("simple and quiet", "birthday"))
      .toMatchObject({ occasion: "birthday", mood: "minimal" });
  });

  it("reads AR taste and falls back honestly on unknown words", () => {
    expect(parseDesignTaste("فخم أبيض وذهبي ورسمي", "wedding"))
      .toMatchObject({ mood: "warm", formality: "formal" });
    expect(parseDesignTaste("حديقة هادية وورد", "engagement"))
      .toMatchObject({ mood: "garden" });
    const fallback = parseDesignTaste("something nice please", "wedding");
    expect(fallback.occasion).toBe("wedding");
    expect(fallback.mood).toBeUndefined();
    expect(parseDesignTaste("", "graduation").occasion).toBe("graduation");
  });
});

describe("human save doc", () => {
  it("keeps pattern identity only while the design is unchanged", () => {
    const doc = weddingDoc();
    const head = {
      ...doc,
      patternId: "midnight-foil",
      shape: {
        ritual: "names-full-bleed", layout: "full-bleed-names",
        motif: "foil-frame", nameStyle: "modern", seal: "square",
        groundTone: "dark",
      } as const,
      theme: {
        bg: "#171310", surface: "#211B16", ink: "#F3EAD9",
        muted: "#D8C9AE", gold: "#D9B84A", goldDeep: "#E7C873",
        burgundy: "#A63A50",
      },
    };
    const same = humanDesignDoc(doc.film, head, "wedding");
    expect(same.patternId).toBe("midnight-foil");
    const changed = humanDesignDoc(
      { ...doc.film, designId: "garden-dusk" }, head, "wedding",
    );
    expect(changed.patternId).toBeNull();
    expect(changed.shape).toBeNull();
    expect(changed.theme).toBeNull();
    expect(humanDesignDoc(doc.film, null, "wedding").patternId).toBeNull();
  });
});

describe("directions route + apply", () => {
  it("409 before genesis, then 3 hash-bound directions, no write", async () => {
    const { account, event, auth } = await ownedEvent();
    const early = await directionsPost(
      req(`http://x/api/events/${event.id}/design/directions`,
        { taste: "luxury gold formal" }, auth),
      ctx(event.id),
    );
    expect(early.status).toBe(409);

    const genesis = await appendEventDesignRevision({
      eventId: event.id, actorAccountId: account.id,
      ownerAccountId: account.id, role: null,
      idempotencyKey: "genesis", write: { kind: "human", doc: weddingDoc() },
    });
    if (!genesis.ok) throw new Error(genesis.reason);

    const res = await directionsPost(
      req(`http://x/api/events/${event.id}/design/directions`,
        { taste: "luxury white and gold, formal" }, auth),
      ctx(event.id),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.headRevision).toBe(1);
    expect(data.directions).toHaveLength(3);
    const signatures = new Set(
      data.directions.map((d: { proposal: { shapeSignature: string } }) =>
        d.proposal.shapeSignature),
    );
    expect(signatures.size).toBe(3);
    for (const d of data.directions) {
      expect(d.confirmHash).toMatch(/^[0-9a-f]{64}$/);
      expect(d.proposal.autoApply).toBe(false);
      expect(d.proposal.requiresHumanAction).toBe(true);
    }
    // Proposing writes nothing and stores no taste text.
    expect(await listDesignRevisions(event.id)).toHaveLength(1);

    // Apply the first behind its exact confirm hash.
    const pick = data.directions[0];
    const applied = await designPost(
      req(`http://x/api/events/${event.id}/design`, {
        kind: "direction",
        idempotencyKey: "apply-1",
        patternId: pick.proposal.patternId,
        confirmHash: pick.confirmHash,
      }, auth),
      ctx(event.id),
    );
    expect(applied.status).toBe(201);
    const history = await listDesignRevisions(event.id);
    expect(history).toHaveLength(2);
    expect(history[1].source).toBe("agent-direction");
    expect(history[1].doc.patternId).toBe(pick.proposal.patternId);
    // Couple content survives untouched.
    expect(history[1].doc.film.mapQuery).toBe("The Palm Court, Cairo");
    expect(history[1].doc.film.program).toEqual(
      history[0].doc.film.program,
    );

    // A stale confirm (bound to the old head) no longer applies.
    const stale = await designPost(
      req(`http://x/api/events/${event.id}/design`, {
        kind: "direction",
        idempotencyKey: "apply-2",
        patternId: data.directions[1].proposal.patternId,
        confirmHash: data.directions[1].confirmHash,
      }, auth),
      ctx(event.id),
    );
    expect(stale.status).toBe(400);
    expect(await listDesignRevisions(event.id)).toHaveLength(2);
  });

  it("refuses an unauthenticated caller", async () => {
    const { event } = await ownedEvent();
    const res = await directionsPost(
      req(`http://x/api/events/${event.id}/design/directions`,
        { taste: "gold" }),
      ctx(event.id),
    );
    expect([401, 403]).toContain(res.status);
  });
});

describe("duplicate copies design history", () => {
  it("same chain on the copy, source untouched", async () => {
    const { account, event } = await ownedEvent();
    await appendEventDesignRevision({
      eventId: event.id, actorAccountId: account.id,
      ownerAccountId: account.id, role: null,
      idempotencyKey: "genesis", write: { kind: "human", doc: weddingDoc() },
    });
    const copy = await duplicateEventWithFilm(event.id, {
      name: "Layla & Omar (copy)", date: "2027-06-12T19:00:00.000Z",
    } as never);
    const sourceHistory = await listDesignRevisions(event.id);
    const copyHistory = await listDesignRevisions(copy.event.id);
    expect(copyHistory).toHaveLength(1);
    expect(copyHistory[0].hash).toBe(sourceHistory[0].hash);
    expect(copyHistory[0].doc).toEqual(sourceHistory[0].doc);
    expect(sourceHistory).toHaveLength(1);
  });
});
