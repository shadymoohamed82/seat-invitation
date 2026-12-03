/**
 * v2.7 — audit trail: sensitive operations write a row the host can
 * read; rows are never deleted; no secrets are ever recorded.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { auditCount, listAudit, recordAudit } from "@/lib/audit";
import { updateEventSettings, deleteEvent } from "@/lib/events";
import { regenerateHostSecret, provisionHostSecret } from "@/lib/host-auth";
import { recoverHostSecret, provisionDeputy, revokeDeputy } from "@/lib/host-recovery";
import { createEventWithHostSecret } from "@/lib/events";

useTempDb();

describe("audit trail", () => {
  it("records and lists entries newest-first, and never records a secret", () => {
    const event = makeEvent(`Audit ${Date.now()}`);
    recordAudit(event.id, "settings_changed", "host", "Changed: name");
    recordAudit(event.id, "deputy_created", "host", "Deputy named: Dana");
    expect(auditCount(event.id)).toBe(2);
    const entries = listAudit(event.id);
    expect(entries).toHaveLength(2);
    expect(entries[0].action).toBe("deputy_created");
    expect(entries[1].action).toBe("settings_changed");
    for (const e of entries) {
      expect(e.eventId).toBe(event.id);
      expect(JSON.stringify(e)).not.toMatch(/hostSecret|recoveryCode|secret/i);
    }
  });

  it("settings changes are audited by updateEventSettings", () => {
    const event = makeEvent(`Audit Settings ${Date.now()}`);
    updateEventSettings(event.id, { name: "Renamed Dinner" }, "deputy");
    const entries = listAudit(event.id);
    expect(entries.some((e) => e.action === "settings_changed" && e.actor === "deputy")).toBe(true);
    expect(entries[0].detail).toContain("name");
  });

  it("host-secret regeneration, recovery use and deputy create/revoke are audited", () => {
    const { event, hostSecret, recoveryCode } = createEventWithHostSecret({
      name: `Audit Auth ${Date.now()}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    expect(provisionHostSecret(event.id)).toBe(null); // already has one
    const fresh = regenerateHostSecret(event.id, hostSecret);
    expect(fresh).not.toBe(null);
    const recovered = recoverHostSecret(event.id, recoveryCode);
    expect(recovered).not.toBe(null);
    const deputy = provisionDeputy(event.id, "Dana Deputy");
    expect(deputy.deputyName).toBe("Dana Deputy");
    revokeDeputy(event.id);
    const actions = listAudit(event.id).map((e) => e.action);
    expect(actions).toContain("host_secret_regenerated");
    expect(actions).toContain("host_recovered");
    expect(actions).toContain("deputy_created");
    expect(actions).toContain("deputy_revoked");
  });

  it("event delete is audited", () => {
    const event = makeEvent(`Audit Delete ${Date.now()}`);
    expect(deleteEvent(event.id)).toBe(true);
    expect(listAudit(event.id).some((e) => e.action === "event_deleted")).toBe(true);
  });
});
