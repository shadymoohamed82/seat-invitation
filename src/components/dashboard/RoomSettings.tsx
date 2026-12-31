"use client";
/**
 * Transform4 — settings fields hosted by their room.
 * Mounted on first visit and kept (unsaved edits survive room
 * switches; a room never opened costs nothing). Confirmation-
 * only has no Night room: its hall/meals/door upgrade controls
 * sit behind the one quiet optional line in Home (spec §5a), and a
 * legacy night anchor opens that line instead of a ghost room.
 */
import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui";

// Lazy: the settings/editor chain loads on first room visit,
// never in the dashboard's first paint.
const SettingsForm = dynamic(() => import("@/components/SettingsForm"), {
  loading: () => <Skeleton className="mt-4 h-40 rounded-2xl" />,
});
import {
  resolveSettingsAnchor,
  roomForSettingsHash,
  type SettingsRoomId,
} from "@/components/settings/settingsGroups";
import { scrollToAnchorWhenReady } from "@/components/settings/anchorScroll";
import { nightVisible, type PlaceCaps } from "./dashboardPlaces";

interface HostProps {
  eventId: string;
  isDemo: boolean;
}

export function RoomSettings({
  room,
  active,
  ...host
}: HostProps & { room: SettingsRoomId; active: boolean }) {
  const [visited, setVisited] = useState(false);
  useEffect(() => {
    if (active) setVisited(true);
  }, [active]);
  if (!visited) return null;
  return <SettingsForm {...host} room={room} />;
}

export function OptionalNightSettings({
  caps,
  onOpenGuests,
  simpleConfirmation = true,
  ...host
}: HostProps & { caps: PlaceCaps; onOpenGuests: () => void; simpleConfirmation?: boolean }) {
  const { dict } = useLang();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const openForHash = () => {
      const hash = window.location.hash;
      const isNightHash =
        hash === "#night-pin" ||
        (hash.startsWith("#settings-") && roomForSettingsHash(hash) === "night");
      if (!isNightHash || nightVisible(caps)) return;
      setOpen(true);
      onOpenGuests();
      // No Night room here: pin/access land on the door field
      // inside the optional controls; scroll retries bounded
      // until the lazy form renders it.
      const target = resolveSettingsAnchor(hash);
      scrollToAnchorWhenReady(target === "night-pin" ? "settings-door" : target, {
        fallbacks: ["place-home"],
        expectedHash: hash,
      });
    };
    openForHash();
    window.addEventListener("hashchange", openForHash);
    return () => window.removeEventListener("hashchange", openForHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caps]);
  if (nightVisible(caps)) return null;
  return (
    <details data-optional-door data-optional-night open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="chrome-ink-2 mt-4 text-sm leading-relaxed">
      <summary className="flex min-h-11 cursor-pointer items-center">
        {simpleConfirmation ? dict.optionalDoorQuiet : dict.optionalNightLine}{" "}
        <span className="font-semibold underline">
          {simpleConfirmation ? dict.optionalDoorQuietGo : dict.optionalNightGo}
        </span>
      </summary>
      {open && <SettingsForm {...host} room="night" />}
    </details>
  );
}
