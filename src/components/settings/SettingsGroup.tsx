"use client";
/** R2-3: one calm group card — chrome heading, sections inside.
 * Groups always open; no field hides behind a collapse. */
import type { ReactNode } from "react";
import { useLang } from "@/components/LanguageProvider";
import { SETTINGS_GROUPS, type SettingsGroupId } from "./settingsGroups";
export default function SettingsGroup({groupId,children}:{groupId:SettingsGroupId;children:ReactNode}) {
  const {dict}=useLang();
  const def=SETTINGS_GROUPS.find((g)=>g.id===groupId)!;
  const headingId=`${def.anchor}-heading`;
  return (
    <section id={def.anchor} aria-labelledby={headingId} className="mt-8 scroll-mt-24">
      <h2 id={headingId} className="chrome-title flex min-h-11 items-center gap-3 text-lg">
        <span>{dict[def.titleKey]}</span>
        <span aria-hidden className="chrome-border flex-1 border-t" />
      </h2>
      {children}
    </section>
  );
}
