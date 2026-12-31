"use client";

/**
 * Phase verdict: where the occasion stands, in one human line.
 * Today's verdict when the counts earn no headline — persona-
 * neutral (a conference and a wedding both "come together").
 * Copy lives in the dictionary (Rebuild38: no bilingual literals).
 */
import { useLang } from "@/components/LanguageProvider";
import { VerdictLine } from "@/components/shared/room-state";

export default function PhaseLine({ phase }: { phase: "before" | "during" | "after" }) {
  const { dict } = useLang();
  const label = phase === "before" ? dict.phaseBefore
    : phase === "during" ? dict.phaseDuring
    : dict.phaseAfter;
  return <VerdictLine dataAttrs={{ "data-phase-line": phase }}>{label}</VerdictLine>;
}
