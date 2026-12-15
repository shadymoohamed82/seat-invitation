/** R2-7 demo honesty + R2-8 wedding RSVP-only default (Shady 2026-12-13 19:24). */
import { describe, expect, it } from "vitest";
import fs from "node:fs"; import path from "node:path";
import { useTempDb } from "./setup";
import { getDb } from "@/lib/db";
import { dicts } from "@/lib/i18n";
import { EVENT_TYPE_PRESETS, applyEventTypePreset } from "@/lib/shared/new-event-presets";
import { getBuiltinTemplate } from "@/features/templates";
import { DEMO_EVENT_ID, ensureDemoSeeded, resetDemoEvent, getEvent } from "@/features/events";
await useTempDb();
const read=(p:string)=>fs.readFileSync(path.join(process.cwd(),p),"utf-8");

describe("R2-8 wedding default = invitation + RSVP only, one link",()=>{
  it("preset: no hall/seating, no meals, one general link, no QR",()=>{
    expect(EVENT_TYPE_PRESETS.wedding).toEqual({hall:false,meals:false,linkMode:"general",pickMode:"instant",doorMode:"name-list"}); // no QR (Shady 2026-12-14)
    // company/conference unchanged
    expect(EVENT_TYPE_PRESETS["annual-dinner"]).toEqual({hall:true,meals:true,linkMode:"private",pickMode:"instant",doorMode:"qr"});
    expect(EVENT_TYPE_PRESETS.conference.linkMode).toBe("private");
  });
  it("applying wedding to a seated form clears hall+meals; hand-touched hall (seating opt-in) is kept",()=>{
    const cur={noHall:false,meals:[{en:"Meat dish",ar:"x"}],linkMode:"private" as const,pickMode:"instant" as const,doorMode:"qr" as const};
    const filled=applyEventTypePreset("wedding",new Set(),cur);
    expect(filled.noHall).toBe(true); expect(filled.meals).toEqual([]); expect(filled.linkMode).toBe("general");
    const optIn=applyEventTypePreset("wedding",new Set(["hall","meals"]),cur);
    expect(optIn.noHall).toBe(false); expect(optIn.meals).toHaveLength(1); // seating opt-in still works
  });
  it("wedding starter snapshot is seatless RSVP-only one-link",()=>{
    const s=getBuiltinTemplate("builtin-wedding")!.snapshot;
    expect(s.hall).toBeNull(); expect(s.mealOptions).toEqual([]); expect(s.mealOptionsAr).toEqual([]);
     expect(s.linkMode).toBe("general"); expect(s.generalOpen).toBe(true); expect(s.doorMode).toBe("name-list"); // Shady 2026-12-14: no QR expect(s.eventType).toBe("wedding");
  });
  it("copy says one link + simple reply in human words, EN+AR (slice B)",()=>{
    expect(dicts.en.eventTypeWeddingDesc.toLowerCase()).toContain("confirmation");
    expect(dicts.en.starterWeddingDesc).toContain("one link"); expect(dicts.en.starterWeddingDesc).not.toContain("no QR");
    expect(dicts.ar.eventTypeWeddingDesc).toContain("تأكيد الحضور");
    expect(dicts.ar.starterWeddingDesc).toContain("رابط واحد"); expect(dicts.ar.starterWeddingDesc).not.toContain("من غير رمز دخول");
  });
});

describe("R2-7 demo honesty",()=>{
  it("banner copy exists EN+AR and mounts on dashboard/settings/guests",()=>{
    expect(dicts.en.demoBanner).toContain("Live demo");
    expect(dicts.en.demoBanner.toLowerCase()).toContain("resets daily");
    expect(dicts.ar.demoBanner).toContain("تجريبي");
    expect(read("src/components/DemoBanner.tsx")).toContain("demoBanner");
    expect(read("src/components/Dashboard.tsx")).toContain("DemoBanner");
    expect(read("src/components/SettingsForm.tsx")).toContain("DemoBanner");
    expect(read("src/components/GuestManager.tsx")).toContain("DemoBanner");
  });
  it("venue/layout change disabled in demo with reason (UI + server guard)",()=>{
    expect(dicts.en.demoVenueLocked.length).toBeGreaterThan(10);
    expect(dicts.ar.demoVenueLocked.length).toBeGreaterThan(10);
    expect(read("src/components/settings/SettingsHallSection.tsx")).toContain("demoVenueLocked");
    expect(read("src/app/api/events/[id]/venue-layout/route.ts")).toContain("DEMO_EVENT_ID");
    expect(read("src/app/api/events/[id]/seating-toggle/route.ts")).toContain("DEMO_EVENT_ID");
  });
  it("reset restores demo venue to grand-hall (closes D1 drift)",async()=>{
    await ensureDemoSeeded();
    await (await getDb()).prepare(`UPDATE events SET venue_id='garden-terrace' WHERE id=?`).run(DEMO_EVENT_ID);
    expect((await getEvent(DEMO_EVENT_ID))?.venueId).toBe("garden-terrace");
    expect(await resetDemoEvent()).toBe(true);
    expect((await getEvent(DEMO_EVENT_ID))?.venueId).toBe("grand-hall");
  });
});
