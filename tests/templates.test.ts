/**
 * Template library (Variant 2, full-team round Phase 2).
 *
 * The proof tests for the never-carry rule: a template is built from
 * an event that HAS guests (booked, checked in, declined), a host
 * secret, a recovery code, a door PIN, a numbers deadline, seating
 * rules and a keep-apart pair — and the applied event must have NONE
 * of those, while the hall, meals and settings carry over exactly.
 * Plus the edge cases: apply twice, delete-after-apply, source edited
 * after save, source deleted, demo refused, corrupt snapshot refused.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { getDb, row } from "@/lib/db";
import {
  createEvent,
  getEvent,
  listTablesWithSeats,
  updateEventSettings,
} from "@/lib/events";
import { createCustomVenue, getVenue } from "@/lib/venues";
import { listGuests, saveGuests } from "@/lib/guests";
import { assignSeatToGuest, declineInvitation } from "@/lib/booking";
import { checkIn } from "@/lib/checkin";
import { addSeatingRule, listSeatingRules } from "@/lib/seating-rules";
import { addKeepApart, listKeepApart } from "@/lib/keep-apart";
import { getHostSecretHash, provisionHostSecret } from "@/lib/host-auth";
import { provisionRecoveryCode } from "@/lib/host-recovery";
import { ensureDemoSeeded, DEMO_EVENT_ID } from "@/lib/demo";
import { newOperationId } from "@/lib/tokens";
import {
  applyTemplate,
  createTemplateFromEvent,
  deleteTemplate,
  getTemplate,
  listTemplates,
  renameTemplate,
  templateSummary,
} from "@/lib/templates";
import { GET as listGet, POST as createPost } from "@/app/api/templates/route";
import {
  DELETE as oneDelete,
  GET as oneGet,
  PATCH as onePatch,
} from "@/app/api/templates/[id]/route";
import { GET as applyGet, POST as applyPost } from "@/app/api/templates/[id]/apply/route";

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

  it("refuses the demo event", async () => {
    await ensureDemoSeeded();
    await expect(
      createTemplateFromEvent(DEMO_EVENT_ID, "Demo copy", null),
    ).rejects.toThrow("Templates cannot be saved from the demo event.");
  });

  it("refuses an empty name", async () => {
    const source = await makeRichEvent(`Empty ${Date.now()}`);
    await expect(createTemplateFromEvent(source.id, "   ", null)).rejects.toThrow(
      "Name is required",
    );
  });
});

describe("applyTemplate — the never-carry proof", () => {
  it("carries the hall exactly, and NOTHING else: no guests, secrets, PIN, deadline, date or rules", async () => {
    const { source, secret, recovery } = await makeLivedInEvent(`Never ${Date.now()}`);
    const oldHash = await getHostSecretHash(source.id);
    const t = await createTemplateFromEvent(source.id, "Never-carry", null);
    const { event, hostSecret, recoveryCode } = await applyTemplate(t.id, {
      name: "Annual Dinner 2028",
      date: FUTURE,
    });
    expect(event.id).not.toBe(source.id);
    expect(event.name).toBe("Annual Dinner 2028");
    expect(event.date).toBe(FUTURE);
    // The hall is the twin, table for table.
    expect(await tableShape(event.id)).toEqual(await tableShape(source.id));
    // Settings carried.
    expect(event.linkMode).toBe("general");
    expect(event.generalOpen).toBe(false);
    expect(event.seatCap).toBe(150);
    expect(event.pickMode).toBe("approval");
    expect(event.autoApproveClean).toBe(true);
    expect(event.doorMode).toBe("name-list");
    expect(event.mealOptions).toEqual(["Meat dish", "Vegetarian dish", "Fish"]);
    expect(event.mealOptionsAr).toEqual(["طبق لحم", "طبق نباتي", "سمك"]);
    // NEVER carried.
    expect(await listGuests(event.id)).toEqual([]);
    expect(hostSecret).toBeTruthy();
    expect(hostSecret).not.toBe(secret);
    expect(await getHostSecretHash(event.id)).not.toBe(oldHash);
    expect(recoveryCode).toBeTruthy();
    expect(recoveryCode).not.toBe(recovery);
    expect(event.doorPin).toBeNull();
    expect(event.numbersDeadline).toBeNull();
    expect(await listSeatingRules(event.id)).toEqual([]);
    expect(await listKeepApart(event.id)).toEqual([]);
    // No bookings, holds or check-ins can exist with zero guests.
    const db = await getDb();
    expect(
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM seats WHERE event_id = ? AND status != 'FREE'`).get(event.id),
      )?.n,
    ).toBe(0);
  });

  it("applying the same template twice makes two independent events", async () => {
    const source = await makeRichEvent(`Twice ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Twice", null);
    const first = await applyTemplate(t.id, { name: "Copy one", date: FUTURE });
    const second = await applyTemplate(t.id, { name: "Copy two", date: FUTURE });
    expect(first.event.id).not.toBe(second.event.id);
    expect(first.hostSecret).not.toBe(second.hostSecret);
    expect(first.recoveryCode).not.toBe(second.recoveryCode);
    expect(await tableShape(first.event.id)).toEqual(await tableShape(second.event.id));
    // A built-in hall is re-used, not re-filed: both events share it.
    expect(first.event.venueId).toBe(source.venueId);
    expect(second.event.venueId).toBe(source.venueId);
  });

  it("a custom hall is filed once and re-used on the second apply", async () => {
    const theme = (await getVenue("grand-hall"))!.theme;
    const custom = await createCustomVenue({
      name: "Custom Test Hall",
      layout: [
        { label: "T-01", kind: "round", x: 30, y: 30, vip: true, seats: 10 },
        { label: "T-02", kind: "round", x: 70, y: 30, vip: false, seats: 10 },
        { label: "L-01", kind: "long", x: 50, y: 70, vip: false, seats: 8 },
      ],
      theme,
      features: null,
    });
    const source = await createEvent({
      name: `Custom source ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: custom.id,
    });
    const t = await createTemplateFromEvent(source.id, "Custom hall", null);
    const db = await getDb();
    const countCustom = async () =>
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM venues WHERE is_custom = 1`).get(),
      )!.n;
    const before = await countCustom();
    const first = await applyTemplate(t.id, { name: "Custom copy one", date: FUTURE });
    // The identical hall is already on file as the SOURCE venue row —
    // find-or-create re-uses it instead of filing a twin row.
    expect(await countCustom()).toBe(before);
    expect(first.event.venueId).toBe(custom.id);
    const second = await applyTemplate(t.id, { name: "Custom copy two", date: FUTURE });
    expect(await countCustom()).toBe(before);
    expect(second.event.venueId).toBe(first.event.venueId);
    expect(await tableShape(second.event.id)).toEqual(await tableShape(source.id));
  });

  it("editing the source hall after save does not change the template", async () => {
    const source = await makeRichEvent(`Drift ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Drift", null);
    await updateEventSettings(source.id, {
      mealOptions: ["Meat dish", "Fish", "Pasta"],
      mealOptionsAr: ["طبق لحم", "سمك", "باستا"],
    });
    const reloaded = (await getTemplate(t.id))!;
    expect(reloaded.snapshot.mealOptions).toEqual([
      "Meat dish",
      "Vegetarian dish",
      "Fish",
    ]);
    const applied = await applyTemplate(t.id, { name: "Drift copy", date: FUTURE });
    expect(applied.event.mealOptions).toEqual(["Meat dish", "Vegetarian dish", "Fish"]);
  });

  it("deleting the source event does not delete the template — and it still applies", async () => {
    const source = await makeRichEvent(`Gone ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Orphan", null);
    const { deleteEvent } = await import("@/lib/events");
    expect(await deleteEvent(source.id)).toBe(true);
    expect(await getTemplate(t.id)).toBeTruthy();
    const applied = await applyTemplate(t.id, { name: "Orphan copy", date: FUTURE });
    expect(applied.event.name).toBe("Orphan copy");
  });

  it("refuses a past date and an unreadable date — nothing is created", async () => {
    const source = await makeRichEvent(`Past ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Past", null);
    const db = await getDb();
    const countEvents = async () =>
      row<{ n: number }>(await db.prepare(`SELECT COUNT(*) AS n FROM events`).get())!.n;
    const before = await countEvents();
    await expect(applyTemplate(t.id, { name: "Too late", date: "2020-01-01T19:00:00" })).rejects.toThrow(
      "That date is in the past.",
    );
    await expect(applyTemplate(t.id, { name: "No date", date: "not-a-date" })).rejects.toThrow(
      "That date could not be read",
    );
    expect(await countEvents()).toBe(before);
  });

  it("a corrupt snapshot is refused — no event is created", async () => {
    const source = await makeRichEvent(`Corrupt ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Corrupt", null);
    const db = await getDb();
    // Tamper: a hall with zero tables (fails the snapshot schema).
    await db
      .prepare(`UPDATE event_templates SET snapshot_json = ? WHERE id = ?`)
      .run(JSON.stringify({ ...t.snapshot, hall: { ...t.snapshot.hall, layout: [] } }), t.id);
    const countEvents = async () =>
      row<{ n: number }>(await db.prepare(`SELECT COUNT(*) AS n FROM events`).get())!.n;
    const before = await countEvents();
    await expect(applyTemplate(t.id, { name: "Corrupt copy", date: FUTURE })).rejects.toThrow(
      "damaged",
    );
    expect(await countEvents()).toBe(before);
    // Tamper 2: a hall the current layout rules refuse (a 4-seat long table).
    await db
      .prepare(`UPDATE event_templates SET snapshot_json = ? WHERE id = ?`)
      .run(
        JSON.stringify({
          ...t.snapshot,
          hall: {
            ...t.snapshot.hall,
            layout: [{ label: "L-01", kind: "long", x: 50, y: 50, vip: false, seats: 4 }],
          },
        }),
        t.id,
      );
    await expect(applyTemplate(t.id, { name: "Bad hall", date: FUTURE })).rejects.toThrow(
      "can no longer be drawn",
    );
    expect(await countEvents()).toBe(before);
  });

  it("a seat cap larger than the hall is kept as-is (a cap is a limit, not a fit)", async () => {
    const source = await makeRichEvent(`Cap ${Date.now()}`);
    const t = await createTemplateFromEvent(source.id, "Cap", null);
    const applied = await applyTemplate(t.id, { name: "Cap copy", date: FUTURE });
    // 150 cap on a 120-seat hall: the cap simply never binds.
    expect(applied.event.seatCap).toBe(150);
    expect((await listTablesWithSeats(applied.event.id)).reduce((n, tb) => n + tb.seats.length, 0)).toBe(120);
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
    const applied = await applyTemplate(t.id, { name: "Made from it", date: FUTURE });
    expect(await deleteTemplate(t.id)).toBe(true);
    expect(await getTemplate(t.id)).toBeUndefined();
    // Deleting twice: the row is gone, not an error to recover from.
    expect(await deleteTemplate(t.id)).toBe(false);
    const kept = await getEvent(applied.event.id);
    expect(kept).toBeTruthy();
    expect(await tableShape(applied.event.id)).toEqual(await tableShape(source.id));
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

  it("one template: stranger 404, host 200 with the snapshot; apply 201 with a fresh secret", async () => {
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
    const past = await applyPost(
      req("POST", `/api/templates/${t.id}/apply`, secret, {
        name: "Too late",
        date: "2020-01-01T19:00:00",
        eventId: source.id,
      }),
      { params: Promise.resolve({ id: t.id }) },
    );
    expect(past.status).toBe(400);
    const applied = await applyPost(
      req("POST", `/api/templates/${t.id}/apply`, secret, {
        name: "Applied via API",
        date: FUTURE,
        eventId: source.id,
      }),
      { params: Promise.resolve({ id: t.id }) },
    );
    expect(applied.status).toBe(201);
    const appliedData = (await applied.json()) as {
      event: { id: string; name: string };
      hostSecret: string;
      hostLink: string;
    };
    expect(appliedData.event.name).toBe("Applied via API");
    expect(appliedData.hostSecret).toBeTruthy();
    expect(appliedData.hostSecret).not.toBe(secret);
    expect(appliedData.hostLink).toContain(appliedData.event.id);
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

  it("GET on the apply route answers 405 with the JSON shape", async () => {
    const res = await applyGet();
    expect(res.status).toBe(405);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data.code).toBe("METHOD_NOT_ALLOWED");
  });

  it("applying an unknown template id answers 404, not 500", async () => {
    const source = await makeRichEvent(`Unknown ${Date.now()}`);
    const secret = await provisionHostSecret(source.id);
    const res = await applyPost(
      req("POST", "/api/templates/nope/apply", secret, {
        name: "Ghost",
        date: FUTURE,
        eventId: source.id,
      }),
      { params: Promise.resolve({ id: "nope" }) },
    );
    expect(res.status).toBe(404);
  });
});
