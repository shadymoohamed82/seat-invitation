import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dicts } from "@/lib/i18n";

const read = (p: string) => readFileSync(p, "utf8");

describe("demo guided try-it path", () => {
  it("banner walks guest -> door -> own event, labelled EN/AR", () => {
    const banner = read("src/components/DemoBanner.tsx");
    expect(banner).toContain("data-demo-try-steps");
    expect(banner).toContain("/invite/general/${eventId}");
    expect(banner).toContain("/door?event=${eventId}");
    // Simplify2: own event starts in the one Create.
    expect(banner).toContain('"/studio"');
    expect(dicts.en.demoTryGuest).toContain("guest");
    expect(dicts.ar.demoTryGuest).toContain("الضيف");
    expect(dicts.ar.demoTryOwn).toContain("فعاليتك");
  });
  it("every demo host surface passes its eventId", () => {
    // Transform4: settings inside dashboard — banner once there.
    for (const f of ["src/components/Dashboard.tsx", "src/components/GuestManager.tsx"]) {
      expect(read(f)).toContain("<DemoBanner eventId={eventId} />");
    }
  });
});
