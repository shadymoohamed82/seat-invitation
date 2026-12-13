"use client";

/**
 * Settings "Door" group (Details Wave 2 slice 6): how guests get
 * in — the door rule (QR / name list). Split verbatim out of the
 * old combined door section when settings regrouped under
 * Event/Guests/Door/Access; the form owns all state and the save.
 */
import DoorModeSection from "@/components/settings/DoorModeSection";
import type { DoorMode, VenueTheme } from "@/lib/types";

export default function SettingsDoorSection({
  theme,
  doorMode,
  setDoorMode,
  originalDoorMode,
  doorStarted,
  doorModeChanged,
}: {
  theme: VenueTheme;
  doorMode: DoorMode;
  setDoorMode: (mode: DoorMode) => void;
  originalDoorMode: DoorMode;
  doorStarted: boolean;
  doorModeChanged: {
    from: DoorMode;
    to: DoorMode;
  } | null;
}) {
  return (
        <div className="mt-4 space-y-6 rounded-2xl border p-5" style={{ background: theme.surface, borderColor: `${theme.gold}44` }}>
          {/* Full-team round, Phase 2, door mode (design §1.2): the
              door rule lives in Settings, under the Door heading
              (the PIN moved to Access) — same two radio
              cards, same wording as the create-flow picker. It does
              NOT live on the dashboard or the door view: the door
              team does not choose the policy; the host does, before
              the night. The section shows the current mode, the
              mid-night lock once the door has started, and the
              re-open notice before (and after) a switch. */}
          <div id="settings-door">
          <DoorModeSection
            value={doorMode}
            savedValue={originalDoorMode}
            locked={doorStarted}
            justChanged={doorModeChanged}
            theme={theme}
            onChange={setDoorMode}
          />
          </div>
        </div>
  );
}
