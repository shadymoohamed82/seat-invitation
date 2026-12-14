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
    <section id={def.anchor} aria-labelledby={headingId} className="mt-14 scroll-mt-24">
      <h2 id={headingId} className="chrome-title flex min-h-11 items-center gap-4 text-xl sm:text-2xl">
        <span aria-hidden className="host-index">{String(SETTINGS_GROUPS.findIndex((g)=>g.id===groupId)+1).padStart(2,"0")}</span>
        <span>{dict[def.titleKey]}</span>
        <span aria-hidden className="chrome-border flex-1 border-t" />
      </h2>
      <div className="host-group-body">{children}</div>
    </section>
  );
}
