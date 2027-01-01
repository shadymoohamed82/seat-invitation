"use client";
/** R2-3 sticky save bar: dirty state + changed count, always
 * reachable. Same save action/disabled rules as the old Access
 * save button (moved here, not duplicated). */
import { useLang } from "@/components/LanguageProvider";
import { PendingSpinner } from "@/components/ui";
export default function SettingsSaveBar({changedCount,saving,saved,save,canSave}:{changedCount:number;saving:boolean;saved:boolean;save:()=>void;canSave:boolean}) {
  const {dict}=useLang();
  return (
    <div className="chrome-raised sticky bottom-3 z-20 mt-8 me-[76px] lg:me-0 flex items-center gap-3 rounded-2xl border px-4 py-3" style={{borderColor:"var(--chrome-line)"}} role="region" aria-label={dict.saveSettings}>
      <p className="chrome-ink-2 min-w-0 flex-1 text-sm" role="status">
        {saving?dict.pendingSavingSettings:changedCount>0?dict.settingsUnsavedCount.replace("{count}",String(changedCount)):saved?`✓ ${dict.settingsSaved}`:dict.settingsNoChanges}
      </p>
      {!canSave && !saving && <span className="chrome-ink-3 hidden text-xs sm:block">{dict.createNeedsDetails}</span>}
      <button type="button" onClick={save} disabled={saving||!canSave} aria-busy={saving}
        className={`btn-primary shrink-0 rounded-full px-5 py-3 text-sm font-bold tracking-wide ${saving?"btn-shimmer":"disabled:opacity-50"}`}>
        {saving?<span className="inline-flex items-center gap-2"><PendingSpinner />{dict.pendingSavingSettings}</span>:dict.saveSettings}
      </button>
    </div>
  );
}
