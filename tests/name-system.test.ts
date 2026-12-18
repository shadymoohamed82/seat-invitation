/**
 * Name-system correctness (2026-12-18): a misspelled name must be
 * fixable, findable at the door however it is spelled, and never
 * silently duplicated or sent to the wrong person.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import {
  saveGuests, getGuestById, registerGeneralGuest, renameGuest,
} from "@/features/guests";
import { updateEventSettings } from "@/features/events";
import { guestActionBodySchema } from "@/lib/shared/api-schemas/guests";
import { searchNamesFolded } from "@/lib/shared/guest-filter";
import { organizePaste } from "@/lib/shared/paste-organize";
import { listAudit } from "@/lib/audit";

await useTempDb();

describe("guest rename (slice 1)", () => {
  it("schema accepts rename with a name and refuses a blank name", () => {
    expect(guestActionBodySchema.parse({ action: "rename", name: "فاطمة" }).name).toBe("فاطمة");
    expect(guestActionBodySchema.safeParse({ action: "rename", name: "  " }).success).toBe(false);
    expect(guestActionBodySchema.safeParse({ action: "rename" }).success).toBe(false);
  });

  it("renames only the name: token, code, status, party, phone untouched; audited by id", async () => {
    const event = await makeEvent(`Rename ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [
      { name: "Fatma Ahmed", partySize: 2, phone: "01012345678" },
    ]);
    const renamed = await renameGuest(guest.id, "  Fatima Ahmed  ", "host");
    expect(renamed.name).toBe("Fatima Ahmed");
    expect(renamed.token).toBe(guest.token);
    expect(renamed.entryCode).toBe(guest.entryCode);
    expect(renamed.status).toBe(guest.status);
    expect(renamed.partySize).toBe(2);
    expect(renamed.phone).toBe(guest.phone);
    expect((await getGuestById(guest.id))?.name).toBe("Fatima Ahmed");
    const audit = await listAudit(event.id);
    const row = audit.find((a) => a.action === "guest_renamed");
    expect(row).toBeTruthy();
    // Privacy: the trail carries the id, never either spelling —
    // an erased guest's name must not live on in the audit log.
    expect(row?.detail).toContain(guest.id);
    expect(row?.detail).not.toContain("Fatma");
    expect(row?.detail).not.toContain("Fatima");
  });

  it("refuses a blank rename and an unknown guest, changing nothing", async () => {
    const event = await makeEvent(`Rename blank ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Mona", partySize: 1 }]);
    await expect(renameGuest(guest.id, "   ", "host")).rejects.toThrow();
    await expect(renameGuest("no-such-guest", "Mona", "host")).rejects.toThrow();
    expect((await getGuestById(guest.id))?.name).toBe("Mona");
  });
});

describe("folded name search (slice 2: door + seating picker)", () => {
  const rows = [
    { id: "1", name: "فاطمة الزهراء" },
    { id: "2", name: "ليلى حسن" },
    { id: "3", name: "José Martín" },
    { id: "4", name: "Ahmed Samy" },
  ];
  const find = (q: string, oneEdit = true) =>
    searchNamesFolded(rows, q, (r) => r.name, { oneEdit }).map((r) => r.id);

  it("ة/ه and ي/ى spellings find the guest", () => {
    expect(find("فاطمه")).toEqual(["1"]);
    expect(find("ليلي")).toEqual(["2"]);
    expect(find("jose")).toEqual(["3"]);
  });

  it("one-edit fallback only when nothing matches literally", () => {
    expect(find("Ahmd")).toEqual(["4"]); // missing e
    expect(find("Ahmed")).toEqual(["4"]); // literal, no fallback widening
    expect(find("Zzzqq")).toEqual([]);
    expect(find("Ahmd", false)).toEqual([]); // seating picker: literal only
  });

  it("empty query matches nothing (door never lists everyone by accident)", () => {
    expect(find("")).toEqual([]);
    expect(find("   ")).toEqual([]);
  });
});

describe("import duplicate warnings (slice 3)", () => {
  it("warns already-on-list across ة/ه spelling and phone dress, keeps the row", () => {
    const rows = organizePaste("فاطمه علي\nMona Ali 01012345678\nNew Person", {
      mealOptions: [], mealOptionsAr: [],
      existing: [
        { name: "فاطمة علي", phone: null },
        { name: "Someone Else", phone: "+201012345678" },
      ],
    });
    expect(rows).toHaveLength(3); // warn, never merge/drop
    expect(rows[0].flags).toContain("duplicate-existing");
    expect(rows[1].flags).toContain("duplicate-existing");
    expect(rows[2].flags).not.toContain("duplicate-existing");
  });

  it("flags in-list duplicates across spelling variants", () => {
    const rows = organizePaste("ليلى حسن\nليلي حسن", {
      mealOptions: [], mealOptionsAr: [], existing: [],
    });
    expect(rows[1].flags).toContain("duplicate-in-list");
  });
});

describe("general-link RSVP duplicate guard (slice 4)", () => {
  it("second reply under the same folded name is calmly refused; distinct same-name confirms", async () => {
    const event = await makeEvent(`General dup ${Date.now()}`);
    await updateEventSettings(event.id, { linkMode: "general", generalOpen: true });
    const first = await registerGeneralGuest(event.id, "فاطمة علي");
    await expect(registerGeneralGuest(event.id, "فاطمه علي")).rejects.toThrow(
      expect.objectContaining({ code: "ALREADY_REPLIED" }),
    );
    // A genuinely different person with the same name is never blocked:
    const cousin = await registerGeneralGuest(event.id, "فاطمة علي", {
      confirmDistinct: true,
    });
    expect(cousin.id).not.toBe(first.id);
    const other = await registerGeneralGuest(event.id, "Mona Ali");
    expect(other.id).toBeTruthy();
  });
});
