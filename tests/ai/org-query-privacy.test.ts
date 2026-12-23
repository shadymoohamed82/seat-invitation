/**
 * Privacy card (2026-12-23, Inventory27 residual): the organizer
 * query phrasing prompt carried the deterministic body verbatim,
 * and name-list / shortfall bodies embed guest names — so guest
 * names reached the phrasing model, against the constant "no
 * guest data in AI prompts, ever". Root fix: every protected
 * term (guest / event / meal name) is replaced by a letter-only
 * placeholder before the prompt is built, validated in that
 * redacted form, and restored deterministically after — the
 * model rewords counts and template words only. Fail-first:
 * seeded fixture names / phone / email must be absent from the
 * captured prompt, present again in the organizer-facing answer.
 */
import { describe, expect, it } from "vitest";
import { phraseOrganizerAnswer } from "@/features/ai";
import type { TextProvider } from "@/lib/ai-types";

/** Provider that echoes the summary it was given (a faithful
 * rewrite) and records every prompt for inspection. */
function echoProvider(seen: string[]): TextProvider {
  return {
    name: "fake",
    model: "fake",
    async generateText(prompt: string) {
      seen.push(prompt);
      const body = prompt.split("<<<SUMMARY\n")[1]?.split("\nSUMMARY>>>")[0] ?? "";
      return { text: body, latencyMs: 1 };
    },
  };
}

describe("organizer-query phrasing privacy (no guest data in prompt)", () => {
  it("name-list body: guest/event names never reach the prompt, restored in answer", async () => {
    const seen: string[] = [];
    const body =
      "Still to reply for Zaynab Secretname Gala: Omar Hiddenname, Layla Privname.";
    const out = await phraseOrganizerAnswer(
      {
        text: `${body}\nSource: guest list · Zaynab Secretname Gala · 2027-03-12`,
        body,
        sources: ["Source: guest list · Zaynab Secretname Gala · 2027-03-12"],
        protectedTerms: ["Zaynab Secretname Gala", "Omar Hiddenname", "Layla Privname"],
      },
      "en",
      echoProvider(seen),
    );
    expect(seen).toHaveLength(1);
    for (const pii of ["Zaynab", "Secretname", "Omar", "Hiddenname", "Layla", "Privname"]) {
      expect(seen[0]).not.toContain(pii);
    }
    expect(out.phrased).toBe(true);
    expect(out.text).toContain("Omar Hiddenname");
    expect(out.text).toContain("Layla Privname");
    expect(out.text).not.toContain("⟦");
  });

  it("shortfall body (AR): guest names never reach the prompt", async () => {
    const seen: string[] = [];
    const body = "الناقصهم كراسي في «حفل سري»: سارة المخفية ناقصه 2، عمر المستور ناقصه 3.";
    const out = await phraseOrganizerAnswer(
      {
        text: body,
        body,
        sources: [],
        protectedTerms: ["حفل سري", "سارة المخفية", "عمر المستور"],
      },
      "ar",
      echoProvider(seen),
    );
    expect(seen).toHaveLength(1);
    for (const pii of ["سارة", "المخفية", "عمر", "المستور", "حفل سري"]) {
      expect(seen[0]).not.toContain(pii);
    }
    expect(out.phrased).toBe(true);
    expect(out.text).toContain("سارة المخفية");
    expect(out.text).toContain("عمر المستور");
    expect(out.text).not.toContain("⟦");
  });

  it("a body carrying a phone/email shape is never sent at all", async () => {
    const seen: string[] = [];
    const body = "Still to reply for Gala: Omar Hiddenname +201001234567 omar@example.com.";
    const out = await phraseOrganizerAnswer(
      { text: body, body, sources: [], protectedTerms: ["Gala", "Omar Hiddenname"] },
      "en",
      echoProvider(seen),
    );
    expect(seen).toHaveLength(0);
    expect(out.phrased).toBe(false);
    expect(out.text).toBe(body);
  });

  it("a rewrite that drops a placeholder falls back to the deterministic answer", async () => {
    const body = "Confirmed for Gala: Omar Hiddenname, Layla Privname.";
    const provider: TextProvider = {
      name: "fake",
      model: "fake",
      async generateText() {
        return { text: "Confirmed for Gala: two people.", latencyMs: 1 };
      },
    };
    const out = await phraseOrganizerAnswer(
      { text: body, body, sources: [], protectedTerms: ["Gala", "Omar Hiddenname", "Layla Privname"] },
      "en",
      provider,
    );
    expect(out.phrased).toBe(false);
    expect(out.text).toBe(body);
  });
});
