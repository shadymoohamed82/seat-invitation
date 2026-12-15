/**
 * Slice D — tap-to-type inline editing. Pure validation mirrors
 * the server schemas; source guards prove the guest invitation
 * can never become editable and saves ride the existing
 * settings-gated PATCH (host/deputy/team), never a new route.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { undoPatch, validateInlineField } from "@/lib/shared/inline-edit-validation";

const now = new Date("2026-12-15T00:00:00Z");
const read = (p: string) => readFileSync(p, "utf8");

describe("inline-edit validation", () => {
  it("trims and accepts a name, rejects empty and >120", () => {
    expect(validateInlineField("name", "  Layla & Omar  ", now))
      .toEqual({ ok: true, localValue: "Layla & Omar", patch: { name: "Layla & Omar" } });
    expect(validateInlineField("name", "   ", now))
      .toEqual({ ok: false, error: "name-required" });
    expect(validateInlineField("name", "x".repeat(121), now))
      .toEqual({ ok: false, error: "name-too-long" });
  });

  it("invite text: empty clears to null, >200 refused", () => {
    expect(validateInlineField("inviteText", "  ", now))
      .toEqual({ ok: true, localValue: "", patch: { inviteText: null } });
    expect(validateInlineField("inviteText", "x".repeat(201), now))
      .toEqual({ ok: false, error: "text-too-long" });
  });

  it("date: invalid and past refused, future becomes ISO patch", () => {
    expect(validateInlineField("date", "", now))
      .toEqual({ ok: false, error: "date-invalid" });
    expect(validateInlineField("date", "2026-12-14T10:00", now))
      .toEqual({ ok: false, error: "date-past" });
    const ok = validateInlineField("date", "2027-03-12T19:00", now);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.patch.date).toMatch(/^2027-03-12T/);
  });

  it("undo patch restores the previous value per field", () => {
    expect(undoPatch("name", "Old")).toEqual({ name: "Old" });
    expect(undoPatch("inviteText", "")).toEqual({ inviteText: null });
    expect(undoPatch("date", "2027-03-12T19:00").date).toMatch(/^2027-03-12T/);
  });
});

describe("inline-edit boundaries", () => {
  it("guest invitation screens never import inline editing", () => {
    for (const f of [
      "src/components/invite/InviteScreen.tsx",
      "src/components/invite/InvitationMasthead.tsx",
    ]) {
      expect(read(f)).not.toContain("inline-edit");
      expect(read(f)).not.toContain("data-inline-edit");
    }
  });

  it("saves use the existing settings PATCH via hostFetch, no sending", () => {
    const src = read("src/components/settings/SettingsGuestPreview.tsx");
    expect(src).toContain("hostFetch(`/api/events/${props.eventId}`");
    expect(src).toContain('method: "PATCH"');
    expect(src.toLowerCase()).not.toContain("whatsapp");
    expect(src).not.toContain("sendMessage");
  });

  it("venue tap goes to the hall picker, never renames a venue", () => {
    const src = read("src/components/settings/SettingsGuestPreview.tsx");
    expect(src).toContain("#settings-venue");
    expect(src).not.toContain("/api/halls");
  });
});
