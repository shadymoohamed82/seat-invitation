"use client";
/** R2-3 guest-preview panel: sticky on desktop, collapsible on
 * phone. Shows the invitation as the guest will see it with the
 * host's unsaved name/date/text/look — the only event-coloured
 * surface beside the look miniatures. */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import type { VenueTheme } from "@/lib/types";
export default function SettingsGuestPreview({name,date,inviteText,hallName,theme}:{name:string;date:string;inviteText:string;hallName:string;theme:VenueTheme}) {
  const {dict,lang}=useLang();
  const [open,setOpen]=useState(true);
  const when=date?new Date(date):null;
  const dateLine=when&&!Number.isNaN(when.getTime())?when.toLocaleDateString(lang==="ar"?"ar-EG":"en-GB",{day:"numeric",month:"long",year:"numeric"}):"";
  return (
    <aside className="chrome-card host-keep-card order-first p-5 lg:order-last lg:sticky lg:top-24" aria-label={dict.profilePreviewTitle}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="chrome-title text-base">{dict.profilePreviewTitle}</h2>
        <button type="button" aria-expanded={open} onClick={()=>setOpen((v)=>!v)} className="chrome-btn-secondary rounded-full px-3 py-1.5 text-xs font-semibold lg:hidden">
          {open?dict.templatesPreviewClose:dict.profilePreviewTitle}
        </button>
      </div>
      <div className={open?"mt-3":"mt-3 hidden lg:block"}>
        <div className="invitation-paper border px-5 py-8 text-center" style={{background:theme.bg,borderColor:`${theme.gold}44`,color:theme.ink}}>
          <span aria-hidden className="mx-auto block h-px w-12" style={{background:theme.gold}} />
          <p className="font-script mt-3 break-words text-4xl leading-tight">{name||dict.profilePreviewEvent}</p>
          {dateLine&&<p className="mt-2 text-sm" style={{color:theme.muted}}>{dateLine}</p>}
          {inviteText.trim()&&<p className="mt-2 text-sm">{inviteText.trim()}</p>}
          {hallName&&<p className="mt-3 text-xs font-semibold tracking-wide" style={{color:theme.goldDeep}}>{hallName}</p>}
        </div>
      </div>
    </aside>
  );
}
