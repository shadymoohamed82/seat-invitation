"use client";
/**
 * Night readiness (Design41 S4, Design40 §3.4) — the room's one
 * verdict line + one fact line, replacing the purpose line, the
 * explainer paragraph and the repeated arrived/expected count.
 * Built only from facts the dashboard payload can prove (phase,
 * arrived, confirmed-expected): it carries no door-credential-
 * exists flag, so the verdict never claims the door link was
 * shared — creating/sharing it stays the credential panel's job,
 * in reach directly under the gold Open-the-door primary.
 * Copy is local EN/AR parity (DoorCredentialPanel precedent);
 * shared strings (Open the door, final count, Guests) stay dict.
 */
import { useLang } from "@/components/LanguageProvider";
import type { EventPhase } from "@/lib/shared/host-calm";
import { VerdictLine } from "@/components/shared/room-state";

export type NightState = "ready" | "not-ready" | "during";

export interface NightReadiness {
  state: NightState;
  /** Named blockers, actionable in another room; PIN is optional
   * (checklist row), never a blocker. */
  blockers: ("empty-door-list")[];
  arrived: number;
  expected: number;
  stillExpected: number;
}

export function nightReadiness(input: {
  phase: EventPhase;
  arrived: number;
  expected: number;
}): NightReadiness {
  const arrived = Math.max(0, input.arrived);
  const expected = Math.max(0, input.expected);
  const stillExpected = Math.max(0, expected - arrived);
  const base = { arrived, expected, stillExpected };
  // After: final counts. A finished night is never nagged as
  // "not ready" for a list nobody can act on any more.
  if (input.phase === "after") return { ...base, state: "during", blockers: [] };
  if (input.phase === "during" || arrived > 0) {
    // Walk-ins inside with nobody confirmed is still a live door;
    // doors open on an empty list is the one true blocker.
    return arrived === 0 && expected === 0
      ? { ...base, state: "not-ready", blockers: ["empty-door-list"] }
      : { ...base, state: "during", blockers: [] };
  }
  return expected > 0
    ? { ...base, state: "ready", blockers: [] }
    : { ...base, state: "not-ready", blockers: ["empty-door-list"] };
}

/** PIN set or not — a boolean only, never the value. Dashboard
 * events arrive as a full Event (doorPin) or public shape
 * (doorPinSet); accept either, in this one place. */
export function doorPinSetOf(event: {
  doorPin?: string | null;
  doorPinSet?: boolean;
}): boolean {
  return event.doorPinSet ?? event.doorPin != null;
}

const COPY = {
  ready: { en: "Ready for doors.", ar: "جاهزين لفتح الباب." },
  notReady: { en: "Not ready yet.", ar: "لسه مش جاهزين." },
  emptyList: {
    en: "No confirmed guests yet, so the door list is empty.",
    ar: "لسه مفيش ضيوف أكّدوا، فقائمة الباب فاضية.",
  },
  expected: {
    en: "{expected} people expected",
    ar: "متوقع حضور {expected} من الضيوف",
  },
  inside: {
    en: "{arrived} of {expected} people are inside.",
    ar: "دخل {arrived} من {expected} من الضيوف.",
  },
  stillExpected: {
    en: "{still} people still expected",
    ar: "لسه متوقع {still} من الضيوف",
  },
  everyoneInside: { en: "Everyone expected is inside.", ar: "كل المتوقعين دخلوا." },
  didntCome: { en: "{still} people didn't come", ar: "{still} من الضيوف ما جوش" },
  everyoneCame: { en: "Everyone expected came.", ar: "كل المتوقعين حضروا." },
} as const;

export default function NightVerdict({
  phase,
  arrived,
  expected,
}: {
  phase: EventPhase;
  arrived: number;
  expected: number;
}) {
  const { dict, lang } = useLang();
  const r = nightReadiness({ phase, arrived, expected });
  const t = (k: keyof typeof COPY) =>
    COPY[k][lang]
      .replace("{arrived}", String(r.arrived))
      .replace("{expected}", String(r.expected))
      .replace("{still}", String(r.stillExpected));
  const verdict =
    r.state === "ready" ? t("ready")
    : r.state === "not-ready" ? t("notReady")
    : phase === "after"
      ? dict.doorProgressCount
          .replace("{arrived}", String(r.arrived))
          .replace("{expected}", String(r.expected))
      : t("inside");
  const fact =
    r.state === "ready" ? t("expected")
    : r.state === "not-ready" ? t("emptyList")
    : r.stillExpected > 0
      ? t(phase === "after" ? "didntCome" : "stillExpected")
      : t(phase === "after" ? "everyoneCame" : "everyoneInside");
  return (
    <>
      <VerdictLine dataAttrs={{ "data-night-verdict": true, "data-night-state": r.state }}>
        {verdict}
      </VerdictLine>
      <p data-night-fact className="chrome-ink-2 mt-1 text-sm leading-relaxed">
        {fact}
        {r.blockers.includes("empty-door-list") && (
          <>
            {" "}
            <a href="#place-guests"
              className="quiet-link inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
              {dict.menuGuests}
            </a>
          </>
        )}
      </p>
    </>
  );
}
