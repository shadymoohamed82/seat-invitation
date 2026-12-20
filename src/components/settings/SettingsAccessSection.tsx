"use client";
/**
 * Settings "Access" group (P3): door credential + PIN moved to
 * the Night room — their one home. This section is now a plain
 * pointer there; no second copy of the controls. Props stay so
 * the settings save flow is untouched (empty pin = no change).
 */
import type { Dispatch, SetStateAction } from "react";
import Link from "next/link";
import { useLang } from "@/components/LanguageProvider";

export default function SettingsAccessSection({
  eventId,
}: {
  eventId: string;
  pinInput: string;
  setPinInput: Dispatch<SetStateAction<string>>;
  pinSet: boolean;
  clearPin: boolean;
  setClearPin: Dispatch<SetStateAction<boolean>>;
}) {
  const { dict, lang } = useLang();
  return (
    <div id="settings-pin" className="chrome-card mt-4 space-y-3 p-5">
      <span className="eyebrow chrome-ink-2">{dict.doorPinLabel}</span>
      <p className="chrome-ink-2 text-sm leading-relaxed">
        {lang === "ar"
          ? "رابط فريق الباب والرقم السري يعيشان الآن في غرفة الليلة."
          : "The door team link and PIN now live in the Night room."}
      </p>
      <Link href={`/events/${eventId}#place-night`}
        className="btn-gold inline-flex min-h-11 items-center rounded-full px-5 py-2.5 text-sm font-bold">
        {dict.menuNight}
      </Link>
    </div>
  );
}
