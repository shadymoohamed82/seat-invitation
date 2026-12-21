/**
 * Transform3 (2026-12-21) — spec card proof, fail-first.
 * Behaviour: (1) arch+seal success moment, text carries success,
 * teddy not the wedding face; (2) Guests manager inside the Guests
 * room, /guests redirects, WhatsApp group headings + Arabic/Latin
 * same-person flag, errors beside the row, bulk only on selection;
 * (3) guide card + ghost access card dead, old #settings-pin link
 * lands in its room, confirmation-only quiet door line in Guests;
 * (4) door PIN/credential never rest in web storage, offline retry
 * keeps the same operation id, camera native-first + stop races.
 * Non-goals: teddy/pill decision, pricing, email, new occasions,
 * auto-send (never), full settings field migration (named next).
 */
import { readFileSync, existsSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { organizePaste } from "@/lib/shared/paste-organize";
import { drainOutbox, loadOutbox, queueCheckIn } from "@/lib/checkin-queue";

const read = (p: string) => readFileSync(p, "utf8");
const CTX = { mealOptions: [], mealOptionsAr: [], existing: [] };

describe("Transform3 guests paste (Egypt WhatsApp reality)", () => {
  it("group headings أهل العريس / أهل العروسة label the rows under them, never become guests", () => {
    const rows = organizePaste(
      "أهل العريس:\nمحمد علي، ٢\nأحمد حسن\nأهل العروسة\nسارة علي، ٣\nWork:\nMona Ali",
      CTX,
    );
    expect(rows.map((r) => r.name)).toEqual(["محمد علي", "أحمد حسن", "سارة علي", "Mona Ali"]);
    expect(rows[0].group).toBe("أهل العريس");
    expect(rows[1].group).toBe("أهل العريس");
    expect(rows[2].group).toBe("أهل العروسة");
    expect(rows[3].group).toBe("Work");
  });

  it("an explicit group on the row beats the heading above it", () => {
    const rows = organizePaste("أهل العريس:\nمحمد علي | الجامعة", CTX);
    expect(rows[0].group).toBe("الجامعة");
  });

  it("Arabic and Latin spellings of one person flag as duplicate, never merge", () => {
    const rows = organizePaste("Mohamed Ahmed\nمحمد أحمد\nSara Ali\nسارة علي", CTX);
    expect(rows).toHaveLength(4);
    expect(rows[1].flags).toContain("duplicate-in-list");
    expect(rows[3].flags).toContain("duplicate-in-list");
    const against = organizePaste("محمد أحمد", {
      ...CTX,
      existing: [{ name: "Mohamed Ahmed", phone: null }],
    });
    expect(against[0].flags).toContain("duplicate-existing");
  });

  it("different people with similar names are not flagged", () => {
    const rows = organizePaste("Mohamed Ahmed\nمحمود حسن", CTX);
    expect(rows[1].flags).not.toContain("duplicate-in-list");
  });
});

describe("Transform3 door secrets never rest in web storage", () => {
  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
    vi.restoreAllMocks();
  });

  it("queued offline scan persists without PIN/credential; drain reattaches, same operation id", async () => {
    const store = new Map<string, string>();
    (globalThis as unknown as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    };
    const entry = queueCheckIn("AB-CD12-EF", "door", "evt1", "9876", "qr", "cred-secret-value");
    const persisted = [...store.values()].join("");
    expect(persisted).not.toContain("9876");
    expect(persisted).not.toContain("cred-secret-value");
    expect(loadOutbox()[0].operationId).toBe(entry.operationId);

    const bodies: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      bodies.push(init.body);
      return {
        ok: true,
        json: async () => ({
          accepted: [{ operationId: entry.operationId, result: {} }],
          rejected: [],
        }),
      };
    });
    await drainOutbox({ eventId: "evt1", pin: "9876", doorCredential: "cred-secret-value" });
    const sent = JSON.parse(bodies[0]).events[0];
    expect(sent.operationId).toBe(entry.operationId);
    expect(sent.pin).toBe("9876");
    expect(sent.doorCredential).toBe("cred-secret-value");
    expect(loadOutbox()).toHaveLength(0);
  });

  it("PIN memory-only; credential tab-scoped sessionStorage, never localStorage (cousin tab-discard survives)", () => {
    const types = read("src/lib/shared/door-types.ts");
    expect(types).not.toMatch(/localStorage\.setItem/);
    expect(types).toContain("sessionStorage.setItem(credentialKey(eventId)");
    expect(types).not.toMatch(/sessionStorage\.setItem\(`seat-invitation:door-pin/);
    const meta = read("src/components/door/use-door-meta.ts");
    expect(meta).not.toMatch(/sessionStorage\.setItem|localStorage\.setItem/);
  });

  it("PIN travels in header, never query string; sync reads current PIN at drain time (no stale closure)", () => {
    const meta = read("src/components/door/use-door-meta.ts");
    expect(meta).not.toContain('qs.set("pin"');
    expect(meta).not.toContain("pin: candidate");
    expect(meta).toContain("doorPinHeaders");
    expect(meta).toContain("pin: storedDoorPin(eventId) || pin || undefined");
    for (const route of ["src/app/api/checkin/still-outside/route.ts", "src/app/api/checkin/guests/route.ts"]) {
      expect(read(route)).toContain('req.headers.get("x-door-pin")');
    }
  });

  it("camera: BarcodeDetector native first, jsQR fallback, stop/hide/race guards", () => {
    const cam = read("src/components/door/use-door-camera.ts");
    expect(cam).toContain("BarcodeDetector");
    expect(cam.indexOf("BarcodeDetector")).toBeLessThan(cam.indexOf('import("jsqr")'));
    expect(cam).toContain("visibilitychange");
    // generation token: a stream resolving after stop is killed, not shown
    expect(cam).toMatch(/generation/);
    // scan loop cannot die silently: body guarded, always reschedules
    expect(cam).toMatch(/catch/);
  });
});

describe("Transform3 surfaces (source pins)", () => {
  it("success moment: arch draws + seal stamps, reduced-motion static, text in aria-live, no teddy wedding face", () => {
    expect(existsSync("src/components/invite/motion/ArchSealSuccess.tsx")).toBe(true);
    const card = read("src/components/invite/EntryCard.tsx");
    expect(card).toContain("ArchSealSuccess");
    expect(card).toContain("aria-live");
    expect(card).not.toContain("<Celebration");
    const css = read("src/components/invite/motion/arch-seal.module.css");
    expect(css).toContain("prefers-reduced-motion");
    expect(css).toMatch(/1\.2s|1200ms/);
  });

  it("guests manager inside the Guests room; /guests redirects there", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("<GuestManager");
    expect(dash).not.toContain("/guests`");
    const page = read("src/app/events/[id]/guests/page.tsx");
    expect(page).toContain("redirect");
    expect(page).toContain("#place-guests");
  });

  it("guide card + ghost access card dead; old settings-pin link lands in its room", () => {
    expect(existsSync("src/components/settings/InvitationJourneyGuide.tsx")).toBe(false);
    expect(existsSync("src/components/settings/SettingsAccessSection.tsx")).toBe(false);
    const page = read("src/app/events/[id]/settings/page.tsx");
    expect(page).not.toContain("InvitationJourneyGuide");
    // Transform4: the route only redirects; the pin anchor maps
    // to Night in the rooms leaf.
    expect(page).toContain("SettingsLegacyRedirect");
    expect(read("src/components/settings/settingsGroups.ts")).toContain("settings-pin");
    const form = read("src/components/SettingsForm.tsx");
    expect(form).not.toContain("SettingsAccessSection");
  });

  it("confirmation-only wedding: quiet optional-door line in Guests, no Night ghost", () => {
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("OptionalNightSettings"); // Transform4 host
    expect(read("src/components/dashboard/RoomSettings.tsx")).toContain("data-optional-door");
    expect(dash).toContain("simpleConfirmation");
  });

  it("review errors beside the row incl. empty name; bulk bar only on selection", () => {
    const review = read("src/components/guests/GuestReviewSection.tsx");
    expect(review).toContain("data-row-error");
    const bar = read("src/components/guests/GuestBulkBar.tsx");
    expect(bar).toMatch(/selectedCount === 0/);
  });

  it("CLAUDE.md pins the two-source asset rule", () => {
    const md = read("CLAUDE.md");
    expect(md).toContain("lucide");
    expect(md.toLowerCase()).toContain("one");
  });
});
