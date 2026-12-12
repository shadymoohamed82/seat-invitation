/**
 * v2.7 — audit trail: sensitive operations write a row the host can
 * read; rows are never deleted; no secrets are ever recorded.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { auditCount, listAudit, recordAudit } from "@/lib/audit";
import { updateEventSettings, deleteEvent } from "@/features/events";
import { regenerateHostSecret, provisionHostSecret } from "@/lib/host-auth";
import { recoverHostSecret, provisionDeputy, revokeDeputy } from "@/lib/host-recovery";
import { createEventWithHostSecret } from "@/features/events";

await useTempDb();

describe("audit trail", () => {
  it("records and lists entries newest-first, and never records a secret", async () => {
    const event = await makeEvent(`Audit ${Date.now()}`);
    await recordAudit(event.id, "settings_changed", "host", "Changed: name");
    await recordAudit(event.id, "deputy_created", "host", "Deputy named: Dana");
    expect(await auditCount(event.id)).toBe(2);
    const entries = await listAudit(event.id);
    expect(entries).toHaveLength(2);
    expect(entries[0].action).toBe("deputy_created");
    expect(entries[1].action).toBe("settings_changed");
    for (const e of entries) {
      expect(e.eventId).toBe(event.id);
      expect(JSON.stringify(e)).not.toMatch(/hostSecret|recoveryCode|secret/i);
    }
  });

  it("settings changes are audited by updateEventSettings", async () => {
    const event = await makeEvent(`Audit Settings ${Date.now()}`);
    await updateEventSettings(event.id, { name: "Renamed Dinner" }, "deputy");
    const entries = await listAudit(event.id);
    expect(entries.some((e) => e.action === "settings_changed" && e.actor === "deputy")).toBe(true);
    expect(entries[0].detail).toContain("name");
  });

  it("settings audit rows name the fields, never a secret value (row 5, E6)", async () => {
    const event = await makeEvent(`Audit PIN ${Date.now()}`);
    await updateEventSettings(event.id, { doorPin: "97531" });
    const entries = await listAudit(event.id);
    const changed = entries.find((e) => e.action === "settings_changed");
    expect(changed?.detail).toBe("Changed: doorPin");
    const pin = entries.find((e) => e.action === "door_pin_changed");
    expect(pin?.detail).toBe("PIN set");
    for (const e of entries) {
      expect(JSON.stringify(e)).not.toContain("97531");
    }
  });

  it("host-secret regeneration, recovery use and deputy create/revoke are audited", async () => {
    const { event, hostSecret, recoveryCode } = await createEventWithHostSecret({
      name: `Audit Auth ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect(await provisionHostSecret(event.id)).toBe(null); // already has one
    const fresh = await regenerateHostSecret(event.id, hostSecret);
    expect(fresh).not.toBe(null);
    const recovered = await recoverHostSecret(event.id, recoveryCode);
    expect(recovered).not.toBe(null);
    const deputy = await provisionDeputy(event.id, "Dana Deputy");
    expect(deputy.deputyName).toBe("Dana Deputy");
    await revokeDeputy(event.id);
    const actions = (await listAudit(event.id)).map((e) => e.action);
    expect(actions).toContain("host_secret_regenerated");
    expect(actions).toContain("host_recovered");
    expect(actions).toContain("deputy_created");
    expect(actions).toContain("deputy_revoked");
  });

  it("event delete is audited", async () => {
    const event = await makeEvent(`Audit Delete ${Date.now()}`);
    expect(await deleteEvent(event.id)).toBe(true);
    expect((await listAudit(event.id)).some((e) => e.action === "event_deleted")).toBe(true);
  });
});
