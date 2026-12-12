/**
 * Template library (Variant 2, full-team round Phase 2).
 *
 * The proof tests for the never-carry rule live in
 * tests/template-experience-step6.test.ts now, through the KEPT
 * apply path (client fill + POST /api/events): a template is built
 * from an event that HAS guests (booked, checked in, declined), a
 * host secret, a recovery code, a door PIN, a numbers deadline,
 * seating rules and a keep-apart pair — and the applied event must
 * have NONE of those, while the hall, meals and settings carry over
 * exactly. The server apply path (POST /api/templates/[id]/apply +
 * lib applyTemplate) was deleted in Step 6 (E P8) — no UI or server
 * caller used it — so its tests went with it.
 * This file keeps: save (snapshot + rules-as-counts), rename / delete /
 * list scoping, and the template API routes (including the demo refusal
 * at POST, step 2 2e — the route refuses the demo, the snapshot builder
 * no longer knows about it).
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { getDb, row } from "@/lib/db";
import {
  createEvent,
  getEvent,
  updateEventSettings,
} from "@/features/events";
import { listTablesWithSeats } from "@/features/seating";
import { createCustomVenue, getVenue } from "@/features/seating";
import { listGuests, saveGuests } from "@/features/guests";
import { assignSeatToGuest, declineInvitation } from "@/features/seating";
import { checkIn } from "@/lib/checkin";
import { addSeatingRule, listSeatingRules } from "@/features/seating";
import { addKeepApart, listKeepApart } from "@/features/seating";
import { getHostSecretHash, provisionHostSecret } from "@/lib/host-auth";
import { provisionRecoveryCode } from "@/lib/host-recovery";
import { ensureDemoSeeded, DEMO_EVENT_ID } from "@/features/events";
import { newOperationId } from "@/lib/tokens";
import {
  createTemplateFromEvent,
  deleteTemplate,
  getTemplate,
  listTemplates,
  renameTemplate,
  templateSummary,
} from "@/features/templates";
import { GET as listGet, POST as createPost } from "@/app/api/templates/route";
import {
  DELETE as oneDelete,
  GET as oneGet,
  PATCH as onePatch,
} from "@/app/api/templates/[id]/route";

await useTempDb();

const FUTURE = "2028-03-12T19:00:00";

async function makeRichEvent(name: string) {
  const event = await createEvent({
    name,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
    linkMode: "general",
    generalOpen: false,
    seatCap: 150,
    mealOptions: ["Meat dish", "Vegetarian dish", "Fish"],
    mealOptionsAr: ["طبق لحم", "طبق نباتي", "سمك"],
    inviteText: "Welcome to our dinner!",
    customQuestions: ["Any food allergies?"],
    pickMode: "approval",
    doorMode: "name-list",
    numbersDeadline: "2027-03-01T19:00:00",
  });
  await updateEventSettings(event.id, {
    themeOverride: (await getVenue("metropolitan-ballroom"))!.theme,
    approvalExpectation: "We approve invitations every evening.",
    autoApproveClean: true,
    doorPin: "1234",
  });
  return (await getEvent(event.id))!;
}

async function makeLivedInEvent(name: string) {
  const source = await makeRichEvent(name);
  const secret = await provisionHostSecret(source.id);
  const recovery = await provisionRecoveryCode(source.id);
  const [arrived, booked, declined] = await saveGuests(source.id, [
    { name: "Arrived Guest", partySize: 2 },
    { name: "Booked Guest", partySize: 1 },
    { name: "Declined Guest", partySize: 1 },
  ]);
  const seats = await listTablesWithSeats(source.id);
  const firstSeat = seats[0].seats[0];
  const secondSeat = seats[0].seats[1];
  await assignSeatToGuest(source.id, arrived.id, firstSeat.id);
  await assignSeatToGuest(source.id, booked.id, secondSeat.id);
  await checkIn({
    operationId: newOperationId(),
    code: arrived.entryCode!,
    scannedAt: "2027-03-12T19:30:00.000Z",
  });
  // A decline + rules + a keep-apart pair, all naming real guests.
  await declineInvitation(declined.id);
  await addSeatingRule(source.id, "must_together", arrived.id, booked.id);
  await addSeatingRule(source.id, "vip_near_stage", arrived.id, null);
  await addKeepApart(source.id, booked.id, declined.id);
  return { source: (await getEvent(source.id))!, secret: secret!, recovery };
}

function tableShape(eventId: string) {
  return listTablesWithSeats(eventId).then((tables) =>
    tables.map((t) => ({
      label: t.label,
      kind: t.kind,
      x: t.x,
      y: t.y,
      vip: t.vip,
      seats: t.seats.length,
      scale: t.scale,
      hPct: t.hPct,
      orient: t.orient,
      accessible: t.accessible,
      displayName: t.displayName,
    })),
  );
}

describe("createTemplateFromEvent", () => {
  it("snapshots the hall, meals and settings — exactly as the event stands", async () => {
    const source = await makeRichEvent(`Snap ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Annual dinner — standard", null);
    expect(t.snapshot.hall?.venueName).toBe("The Grand Hall");
    expect(t.snapshot.hall?.layout.length).toBe(10);
    expect(t.snapshot.hall?.layout.reduce((n, tb) => n + tb.seats, 0)).toBe(120);
    expect(t.snapshot.mealOptions).toEqual(["Meat dish", "Vegetarian dish", "Fish"]);
    expect(t.snapshot.mealOptionsAr).toEqual(["طبق لحم", "طبق نباتي", "سمك"]);
    expect(t.snapshot.linkMode).toBe("general");
    expect(t.snapshot.generalOpen).toBe(false);
    expect(t.snapshot.seatCap).toBe(150);
    expect(t.snapshot.pickMode).toBe("approval");
    expect(t.snapshot.autoApproveClean).toBe(true);
    expect(t.snapshot.inviteText).toBe("Welcome to our dinner!");
    expect(t.snapshot.customQuestions).toEqual(["Any food allergies?"]);
    expect(t.snapshot.themeOverride).toEqual((await getVenue("metropolitan-ballroom"))!.theme);
    expect(t.snapshot.approvalExpectation).toBe("We approve invitations every evening.");
    expect(t.snapshot.doorMode).toBe("name-list");
    // Dates and credentials are not in the snapshot at all.
    expect(JSON.stringify(t.snapshot)).not.toContain("2027-03-01");
    expect(JSON.stringify(t.snapshot)).not.toContain("1234");
  });

  it("counts seating rules, never their guest ids", async () => {
    const { source } = await makeLivedInEvent(`Rules ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Rules template", null);
    expect(t.rules).toEqual([
      { kind: "must_apart", count: 1 },
      { kind: "must_together", count: 1 },
      { kind: "vip_near_stage", count: 1 },
    ]);
    expect(templateSummary(t).rulesCarried).toBe(0);
    expect(templateSummary(t).rulesNotCarried).toBe(3);
    expect(JSON.stringify(t.rules)).not.toContain(source.id);
  });

  it("refuses an empty name", async () => {
    const source = await makeRichEvent(`Empty ${Date.now()}`);
    await expect(createTemplateFromEvent(source.id, "   ", null)).rejects.toThrow(
      "Name is required",
    );
  });
});

describe("rename / delete / list", () => {
  it("rename works, rename-to-empty refuses", async () => {
    const source = await makeRichEvent(`Rename ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Old name", null);
    const renamed = await renameTemplate(t.id, "New name");
    expect(renamed.name).toBe("New name");
    await expect(renameTemplate(t.id, "  ")).rejects.toThrow("Name is required");
  });

  it("deleting a template leaves an event already made from it untouched", async () => {
    const source = await makeRichEvent(`Del ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Delete me", null);
    // An event made from the template (here a second event on the
    // same hall — the kept apply path copies the hall into the new
    // event's own tables, so nothing points back at the template).
    const made = await createEvent({
      name: "Made from it",
      date: FUTURE,
      venueId: "grand-hall",
    });
    expect(await deleteTemplate(t.id)).toBe(true);
    expect(await getTemplate(t.id)).toBeUndefined();
    // Deleting twice: the row is gone, not an error to recover from.
    expect(await deleteTemplate(t.id)).toBe(false);
    const kept = await getEvent(made.id);
    expect(kept).toBeTruthy();
    expect(await tableShape(made.id)).toEqual(await tableShape(source.id));
  });

  it("list is scoped: an account sees its own, a source event sees its own, nobody sees both", async () => {
    const a = await makeRichEvent(`List A ${Date.now()}`);
    const b = await makeRichEvent(`List B ${Date.now()}`);
    const ta = await createTemplateFromEvent(a.id, "A template", "account-1");
    await createTemplateFromEvent(b.id, "B template", "account-2");
    expect((await listTemplates("account-1", null)).map((t) => t.id)).toEqual([ta.id]);
    expect((await listTemplates(null, b.id)).map((t) => t.id)).toHaveLength(1);
    expect(await listTemplates(null, null)).toEqual([]);
    expect(await listTemplates("account-9", null)).toEqual([]);
  });
});

describe("template API routes", () => {
  function req(method: string, path: string, secret: string | null, body?: unknown) {
    const url = `http://localhost${path}${secret ? `${path.includes("?") ? "&" : "?"}host=${secret}` : ""}`;
    return new NextRequest(
      new URL(url),
      body === undefined
        ? { method }
        : { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } },
    );
  }

  it("POST without a host secret is 403; with one it saves (201)", async () => {
    const source = await makeRichEvent(`Route ${Date.now()}`);
    const denied = await createPost(
      req("POST", "/api/templates", null, { eventId: source.id, name: "Route tpl" }),
    );
    expect(denied.status).toBe(403);
    const secret = await provisionHostSecret(source.id);
    const ok = await createPost(
      req("POST", "/api/templates", secret, { eventId: source.id, name: "Route tpl" }),
    );
    expect(ok.status).toBe(201);
    const data = (await ok.json()) as { template: { id: string; name: string } };
    expect(data.template.name).toBe("Route tpl");
  });

  it("POST for the demo event is refused at the route (step 2, 2e) — nothing saved", async () => {
    await ensureDemoSeeded();
    const db = await getDb();
    const before = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM event_templates`).get(),
    )!.n;
    // No host secret needed: demo callers short-circuit to the host
    // role, so the refusal itself — not auth — is what answers.
    const res = await createPost(
      req("POST", "/api/templates", null, { eventId: DEMO_EVENT_ID, name: "Demo copy" }),
    );
    // The refusal throws TEMPLATE_DEMO_MESSAGE inside the route's try,
    // and handleError maps that message to 500 INTERNAL_ERROR with the
    // generic text (it is not in KNOWN_PLAIN_ERRORS) — the same
    // response the route gave when the check lived in the snapshot
    // builder. A future fix could answer 400 with the message; this
    // migration only moves the gate, it does not change the answer.
    expect(res.status).toBe(500);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe("INTERNAL_ERROR");
    const after = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM event_templates`).get(),
    )!.n;
    expect(after).toBe(before);
  });

  it("list is anonymous-401, host-200, and never shows another event's templates", async () => {
    const a = await makeRichEvent(`ListRoute A ${Date.now()}`);
    const b = await makeRichEvent(`ListRoute B ${Date.now()}`);
    const secretA = await provisionHostSecret(a.id);
    await provisionHostSecret(b.id);
    await createTemplateFromEvent(a.id, "A only", null);
    await createTemplateFromEvent(b.id, "B only", null);
    const anon = await listGet(req("GET", "/api/templates", null));
    expect(anon.status).toBe(401);
    const mine = await listGet(req("GET", `/api/templates?eventId=${a.id}`, secretA));
    expect(mine.status).toBe(200);
    const data = (await mine.json()) as { templates: { name: string }[] };
    expect(data.templates.map((t) => t.name)).toEqual(["A only"]);
  });

  it("one template: stranger 404, host 200 with the snapshot", async () => {
    const source = await makeRichEvent(`One ${Date.now()}`);
    const secret = await provisionHostSecret(source.id);
    const t = await createTemplateFromEvent(source.id, "One tpl", null);
    const stranger = await oneGet(
      req("GET", `/api/templates/${t.id}`, null),
      { params: Promise.resolve({ id: t.id }) },
    );
    expect(stranger.status).toBe(404);
    const mine = await oneGet(
      req("GET", `/api/templates/${t.id}?eventId=${source.id}`, secret),
      { params: Promise.resolve({ id: t.id }) },
    );
    expect(mine.status).toBe(200);
    const got = (await mine.json()) as { template: { snapshot: { hall: { layout: unknown[] } } } };
    expect(got.template.snapshot.hall.layout.length).toBe(10);
  });

  it("rename + delete through the API, then the template is gone (404)", async () => {
    const source = await makeRichEvent(`RenameRoute ${Date.now()}`);
    const secret = await provisionHostSecret(source.id);
    const t = await createTemplateFromEvent(source.id, "Before", null);
    const renamed = await onePatch(
      req("PATCH", `/api/templates/${t.id}`, secret, { name: "After", eventId: source.id }),
      { params: Promise.resolve({ id: t.id }) },
    );
    expect(renamed.status).toBe(200);
    expect(((await renamed.json()) as { template: { name: string } }).template.name).toBe("After");
    const deleted = await oneDelete(
      req("DELETE", `/api/templates/${t.id}?eventId=${source.id}`, secret),
      { params: Promise.resolve({ id: t.id }) },
    );
    expect(deleted.status).toBe(200);
    const gone = await oneGet(
      req("GET", `/api/templates/${t.id}?eventId=${source.id}`, secret),
      { params: Promise.resolve({ id: t.id }) },
    );
    expect(gone.status).toBe(404);
  });

});
