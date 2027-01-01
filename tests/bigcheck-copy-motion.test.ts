/**
 * Big-check copy/motion slice: sealed envelope addresses the guest
 * by name (private link only), WhatsApp invite/reminder words never
 * promise a seat on seatless shapes, occasion worlds share the
 * wedding motion system (reveal once, pressable, instant return).
 * Constants: no auto-send (wa.me host tap only), EN/AR purity,
 * guest copy carries no price/lock/internal jargon, bear nameless.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf-8");

describe("sealed addressee", () => {
  it("wedding + occasion sealed covers name the guest, only when known", () => {
    for (const f of [
      "src/components/invite/WeddingSealedEnvelope.tsx", // extracted 2026-12-20
      "src/components/invite/OccasionCeremony.tsx",
    ]) {
      const src = read(f);
      expect(src).toContain("data-sealed-addressee");
      expect(src).toContain("guestName && (");
      expect(src).toContain("dict.ceremonyForGuest");
    }
    expect(en.ceremonyForGuest).toBe("For {name}");
    expect(ar.ceremonyForGuest).toBe("إلى {name}");
  });
});

describe("seatless WhatsApp copy", () => {
  it("seatless variants promise an invitation, never a seat", () => {
    for (const s of [en.inviteMessageSeatless, en.reminderMessageSeatless]) {
      expect(s.toLowerCase()).not.toContain("seat");
      expect(s).toContain("{link}");
    }
    for (const s of [ar.inviteMessageSeatless, ar.reminderMessageSeatless]) {
      expect(s).not.toContain("مقعد");
      expect(s).toContain("{link}");
    }
    // Seated shapes keep their seat words.
    expect(en.inviteMessage).toContain("seat");
    expect(ar.inviteMessage).toContain("مقعدك");
  });

  it("both send surfaces branch on the event shape, host-tap only", () => {
    const links = read("src/components/dashboard/LinksPanel.tsx");
    expect(links).toContain("hasSeating ? dict.inviteMessage : dict.inviteMessageSeatless");
    const queue = read("src/components/guests/guest-send.ts");
    expect(queue).toContain("labels.inviteMessageSeatless");
    expect(queue).toContain("labels.reminderMessageSeatless");
    expect(queue).toContain("hasSeating: boolean");
    const dash = read("src/components/Dashboard.tsx");
    expect(dash).toContain("hasSeating={d.seating} reminded={d.reminded}");
    // No auto-send introduced: still wa.me links the host taps.
    expect(links).toContain("wa.me");
    expect(queue).toContain("wa.me");
  });
});

describe("occasion motion parity with wedding", () => {
  it("occasion ceremony reveals once, instant on return, pressable actions", () => {
    const occ = read("src/components/invite/OccasionCeremony.tsx");
    expect(occ).toContain('useReveal(rootRef, { instant, deps: [state] })');
    expect(occ).toContain("setInstant(true)");
    expect(occ).toContain("motion.pressable");
    const sections = read("src/components/invite/OccasionCeremonySections.tsx");
    // Invite35 restored chapters reveal too: 6 reveal blocks.
    expect(sections.match(/data-reveal/g)?.length).toBe(6);
    expect(sections).toContain("motion.pressable");
    expect(sections).toContain("motion.lift");
    // Reduced-motion still is the shared motion module's contract.
    const css = read("src/components/invite/motion/motion.module.css");
    expect(css).toContain("prefers-reduced-motion: reduce");
  });

  it("calendar links are real tap targets with press feedback", () => {
    // Calendar is a quiet 44px text link in every world (reply
    // is the one primary verb; Design40 one-next-step).
    expect(read("src/components/invite/WeddingCeremony.tsx")).toContain(
      "motion.pressable} inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4");
    expect(read("src/components/invite/OccasionCeremony.tsx")).toContain(
      "motion.pressable} inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4");
  });
});

describe("constants held", () => {
  it("new guest copy has no price, lock or internal jargon; bear stays nameless", () => {
    const guestCopy = [
      en.ceremonyForGuest, en.inviteMessageSeatless, en.reminderMessageSeatless,
    ].join(" ").toLowerCase();
    for (const banned of ["price", "lock", "qr", "token", "dashboard", "check-in"]) {
      expect(guestCopy).not.toContain(banned);
    }
    expect(en.mascotLabel).toBe("The little teddy");
    expect(ar.mascotLabel).toBe("الدبدوب الصغير");
  });
});
