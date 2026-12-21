import fs from "node:fs"; import path from "node:path";
import { describe, expect, it } from "vitest";
import { getDict } from "@/lib/i18n";
import { SETTINGS_ROOMS } from "@/components/settings/settingsGroups";
const read=(p:string)=>fs.readFileSync(path.join(process.cwd(),p),"utf8");
const form=()=>read("src/components/SettingsForm.tsx");
const details=()=>read("src/components/settings/SettingsDetailsSection.tsx");
describe("R2-3 settings calm",()=>{
 it("chrome, no venue recolour, no venues[0]",()=>{
   const all=[form(),details(),read("src/components/settings/SettingsHeaderSection.tsx")].join("\n");
   expect(all).not.toContain("venues[0]"); expect(read("src/components/Dashboard.tsx")).toContain("chrome-bg"); // Transform4: room chrome is the dashboard's expect(form()).toContain("DEFAULT_EVENT_THEME");
   expect(form()).not.toContain("background: theme.bg");
 });
 it("invitation look named looks, not hall names",()=>{
   expect(details()).toContain("INVITATION_LOOKS"); expect(details()).toContain("dict.invitationLook");
   expect(details()).toContain("dict.invitationLookHint"); expect(details()).not.toContain("venueName(v, lang)");
   const en=getDict("en"),ar=getDict("ar");
   expect(en.invitationLook).toBe("Invitation look"); expect(en.invitationLookHint).toContain("not the hall");
   expect(ar.invitationLook).toContain("الدعوة"); expect(ar.invitationLookHint).toContain("القاعة");
 });
 it("each field one room home, design in editor (Transform4)",()=>{
   expect([...SETTINGS_ROOMS.invitation]).toEqual(["settings-invite","settings-wedding-film","settings-theme","settings-identity"]);
   const src=form(); const at=(n:string)=>src.indexOf(n);
   const order=[at("<SettingsInviteTextSection"),at("designExtras={"),at("<SettingsInvitationLookSection"),at('id="settings-identity"')];
   expect(order.every(i=>i>-1)).toBe(true); expect(order).toEqual([...order].sort((a,b)=>a-b));
 });
 it("no group nav (rooms are wayfinding), sticky save dirty count, preview, danger last",()=>{
   const head=read("src/components/settings/SettingsHeaderSection.tsx");
   expect(head).not.toContain("SETTINGS_GROUPS"); expect(head).not.toContain('"settings-name"');
   expect(form()).toContain("SettingsSaveBar"); expect(form()).toContain("changedCount");
   expect(read("src/components/settings/SettingsSaveBar.tsx")).toContain("sticky bottom");
   expect(form()).not.toContain("SettingsGuestPreview"); // S-B: side mini-preview deleted, editor preview is the one preview
   const src=form(); expect(src.indexOf('id="settings-delete"')).toBeGreaterThan(src.indexOf('<SettingsNameDateSection'));
   expect(src).toContain("dict.dangerZone");
 });
 it("accent visibility + save semantics look resolution",()=>{
   expect(read("src/components/settings/IdentityOverridesSection.tsx")).toContain("dict.accentAppliesNote");
   const act=read("src/components/settings/settings-actions.ts");
   expect(act).toContain("INVITATION_LOOKS"); expect(act).toContain('themeKey === "custom"');
   expect(form()).toContain("invitationLookForTheme");
 });
});
