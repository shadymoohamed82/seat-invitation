import fs from "node:fs"; import path from "node:path";
import { describe, expect, it } from "vitest";
import { getDict } from "@/lib/i18n";
import { SETTINGS_GROUPS } from "@/components/settings/settingsGroups";
const read=(p:string)=>fs.readFileSync(path.join(process.cwd(),p),"utf8");
const form=()=>read("src/components/SettingsForm.tsx");
const details=()=>read("src/components/settings/SettingsDetailsSection.tsx");
describe("R2-3 settings calm",()=>{
 it("chrome, no venue recolour, no venues[0]",()=>{
   const all=[form(),details(),read("src/components/settings/SettingsHeaderSection.tsx"),read("src/components/settings/SettingsGroup.tsx")].join("\n");
   expect(all).not.toContain("venues[0]"); expect(form()).toContain("chrome-bg"); expect(form()).toContain("DEFAULT_EVENT_THEME");
   expect(form()).not.toContain("background: theme.bg");
 });
 it("invitation look named looks, not hall names",()=>{
   expect(details()).toContain("INVITATION_LOOKS"); expect(details()).toContain("dict.invitationLook");
   expect(details()).toContain("dict.invitationLookHint"); expect(details()).not.toContain("venueName(v, lang)");
   const en=getDict("en"),ar=getDict("ar");
   expect(en.invitationLook).toBe("Invitation look"); expect(en.invitationLookHint).toContain("not the hall");
   expect(ar.invitationLook).toContain("الدعوة"); expect(ar.invitationLookHint).toContain("القاعة");
 });
 it("order operational first, design in editor last (S-B)",()=>{
   expect([...SETTINGS_GROUPS[0].fields]).toEqual(["settings-name","settings-date","settings-seating","settings-venue","settings-invite","settings-meals","settings-questions","settings-place","settings-map","settings-theme","settings-identity"]);
   const src=form(); const at=(n:string)=>src.indexOf(n);
   const order=[at("<SettingsNameDateSection"),at("<SettingsHallSection"),at("<SettingsMealsQuestionsSection"),at("designExtras={"),at("<SettingsInvitationLookSection"),at('id="settings-identity"')];
   expect(order.every(i=>i>-1)).toBe(true); expect(order).toEqual([...order].sort((a,b)=>a-b));
 });
 it("group nav four, sticky save dirty count, preview, danger last",()=>{
   const head=read("src/components/settings/SettingsHeaderSection.tsx");
   expect(head).toContain("SETTINGS_GROUPS"); expect(head).not.toContain('"settings-name"');
   expect(form()).toContain("SettingsSaveBar"); expect(form()).toContain("changedCount");
   expect(read("src/components/settings/SettingsSaveBar.tsx")).toContain("sticky bottom");
   expect(form()).not.toContain("SettingsGuestPreview"); // S-B: side mini-preview deleted, editor preview is the one preview
   const src=form(); expect(src.indexOf('id="settings-delete"')).toBeGreaterThan(src.indexOf('groupId="access"'));
   expect(src).toContain("dict.dangerZone");
 });
 it("accent visibility + save semantics look resolution",()=>{
   expect(read("src/components/settings/IdentityOverridesSection.tsx")).toContain("dict.accentAppliesNote");
   const act=read("src/components/settings/settings-actions.ts");
   expect(act).toContain("INVITATION_LOOKS"); expect(act).toContain('themeKey === "custom"');
   expect(form()).toContain("invitationLookForTheme");
 });
});
