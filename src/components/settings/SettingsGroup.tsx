"use client";

/**
 * One settings group heading + its sections (Details Wave 2
 * slice 6). The division facts live in settingsGroups.ts; this
 * renders the gold eyebrow heading with its hairline — the same
 * treatment as the dashboard's group headings — and nothing else.
 * Groups are always open: settings is a form the host came to
 * change, so no field ever hides behind a collapse.
 */
import type { ReactNode } from "react";
import { useLang } from "@/components/LanguageProvider";
import { eyebrowGold, type VenueTheme } from "@/lib/types";
import { SETTINGS_GROUPS, type SettingsGroupId } from "./settingsGroups";

export default function SettingsGroup({
  groupId,
  theme,
  children,
}: {
  groupId: SettingsGroupId;
  theme: VenueTheme;
  children: ReactNode;
}) {
  const { dict } = useLang();
  const def = SETTINGS_GROUPS.find((g) => g.id === groupId)!;
  const headingId = `${def.anchor}-heading`;
  const gold = eyebrowGold(theme);
  return (
    <section id={def.anchor} aria-labelledby={headingId} className="mt-10 scroll-mt-20">
      <h2 id={headingId} className="flex min-h-11 items-center gap-3">
        <span className="eyebrow text-base" style={{ color: gold }}>
          {dict[def.titleKey]}
        </span>
        <span aria-hidden className="flex-1 border-t opacity-50" style={{ borderColor: gold }} />
      </h2>
      {children}
    </section>
  );
}
