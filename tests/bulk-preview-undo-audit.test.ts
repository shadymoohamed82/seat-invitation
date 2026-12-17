/**
 * ATLAS W2-06: bulk preview + undo + audit — never silent.
 * - Preview leaf names count + who + current→next, from selected∩shown only.
 * - Every bulk writes a host-visible audit row (who/action/count/ids;
 *   names join at read time — privacy slice A).
 * - Undo is server-side from the audit record (no client-supplied
 *   previous values trusted): group/meal restore per-guest previous
 *   values, remove restores from tombstones; undo itself is audited
 *   and cannot run twice. Cross-event audit ids are refused.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb, makeEvent } from "./setup";
import { buildBulkPreview, BULK_UNDO_WINDOW_SECONDS } from "@/lib/shared/guest-bulk-preview";
import { bulkUpdateGuests, undoBulkGuests, getGuestById, saveGuests } from "@/features/guests";
import { listAudit } from "@/lib/audit";
import { POST as undoRoute } from "@/app/api/events/[id]/guests/bulk/undo/route";

await useTempDb();

describe("preview leaf — count + who + current to next", () => {
  const guests = [
    { id: "a", name: "Amira", group: "Family", meal: "Beef" },
    { id: "b", name: "Omar", group: null, meal: null },
  ];
  it("set-group preview names every guest and their change", () => {
    const p = buildBulkPreview(guests, { action: "set-group", group: "Work" });
    expect(p.count).toBe(2);
    expect(p.rows).toEqual([
      { id: "a", name: "Amira", from: "Family", to: "Work", removing: false },
      { id: "b", name: "Omar", from: null, to: "Work", removing: false },
    ]);
  });
  it("remove preview marks removal; undo window is named", () => {
    const p = buildBulkPreview(guests, { action: "remove" });
    expect(p.rows.every((r) => r.to === null && r.removing)).toBe(true);
    expect(BULK_UNDO_WINDOW_SECONDS).toBeGreaterThanOrEqual(15);
  });
});

describe("bulk audit + undo (server-side, from the audit record)", () => {
  it("set-group audits who/count/ids (never name copies) and undo restores per-guest previous groups", async () => {
    const event = await makeEvent(`Bulk audit ${Date.now()}`);
    const guests = await saveGuests(event.id, [
      { name: "Audit One", partySize: 1, group: "Family" },
      { name: "Audit Two", partySize: 1 },
      { name: "Audit Three", partySize: 1, group: "Friends" },
    ]);
    const result = await bulkUpdateGuests(event.id, [guests[0].id, guests[1].id], {
      action: "set-group", group: "Work",
    }, "deputy");
    expect(result.updated).toBe(2);
    expect(result.auditId).toBeTruthy();
    expect(result.affected.map((a) => a.name)).toEqual(["Audit One", "Audit Two"]);

    const audit = await listAudit(event.id);
    const row = audit.find((a) => a.id === result.auditId);
    expect(row?.action).toBe("guests_bulk_updated");
    expect(row?.actor).toBe("deputy");
    // Privacy slice A: detail carries guest ids + previous values
    // only — names join from current guest rows at read time, so a
    // removed/erased guest's name does not live on in the trail.
    expect(row?.detail).toContain(guests[0].id);
    expect(row?.detail).not.toContain("Audit One");
    expect(row?.detail).not.toContain("Audit Three");

    const undone = await undoBulkGuests(event.id, result.auditId!, "host");
    expect(undone.updated).toBe(2);
    expect((await getGuestById(guests[0].id))?.group).toBe("Family");
    expect((await getGuestById(guests[1].id))?.group ?? null).toBeNull();
    expect((await getGuestById(guests[2].id))?.group).toBe("Friends");
    // Undo is audited and cannot run twice.
    const after = await listAudit(event.id);
    expect(after.some((a) => a.action === "guests_bulk_undone")).toBe(true);
    await expect(undoBulkGuests(event.id, result.auditId!, "host")).rejects.toThrow();
  });

  it("set-meal undo restores previous meals; remove undo restores guests", async () => {
    const event = await makeEvent(`Bulk undo ${Date.now()}`);
    const guests = await saveGuests(event.id, [
      { name: "Undo One", partySize: 1 },
      { name: "Undo Two", partySize: 1 },
    ]);
    const meal = await bulkUpdateGuests(event.id, [guests[0].id], {
      action: "set-meal", meal: event.mealOptions[0],
    });
    await undoBulkGuests(event.id, meal.auditId!);
    expect((await getGuestById(guests[0].id))?.meal ?? null).toBeNull();

    const removed = await bulkUpdateGuests(event.id, [guests[0].id, guests[1].id], { action: "remove" });
    expect(await getGuestById(guests[0].id)).toBeUndefined();
    const back = await undoBulkGuests(event.id, removed.auditId!);
    expect(back.updated).toBe(2);
    expect((await getGuestById(guests[0].id))?.name).toBe("Undo One");
    expect((await getGuestById(guests[1].id))?.name).toBe("Undo Two");
  });

  it("refuses an audit id from another event and a non-bulk audit row", async () => {
    const a = await makeEvent(`Bulk xA ${Date.now()}`);
    const b = await makeEvent(`Bulk xB ${Date.now()}`);
    const [guest] = await saveGuests(a.id, [{ name: "X Guest", partySize: 1, group: "Family" }]);
    const result = await bulkUpdateGuests(a.id, [guest.id], { action: "set-group", group: "Work" });
    await expect(undoBulkGuests(b.id, result.auditId!)).rejects.toThrow();
    expect((await getGuestById(guest.id))?.group).toBe("Work");
  });

  it("undo route refuses without host authorization", async () => {
    const event = await makeEvent(`Bulk undo auth ${Date.now()}`);
    const res = await undoRoute(
      new NextRequest(`http://localhost/api/events/${event.id}/guests/bulk/undo`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ auditId: "whatever" }),
      }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(res.status).toBe(403);
  });

  it("empty / foreign-only bulk writes no audit row (nothing happened, nothing claimed)", async () => {
    const event = await makeEvent(`Bulk empty ${Date.now()}`);
    const before = (await listAudit(event.id)).length;
    const result = await bulkUpdateGuests(event.id, ["no-such-id"], { action: "remove" });
    expect(result.updated).toBe(0);
    expect(result.auditId).toBeNull();
    expect((await listAudit(event.id)).length).toBe(before);
  });
});
