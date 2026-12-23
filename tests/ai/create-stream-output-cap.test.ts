/**
 * Cost lane (2026-12-23, Inventory26): the create-proposal
 * streamObject call was the last AI call with no maxOutputTokens
 * bound — chat caps at 800, the text provider defaults/clamps,
 * vision caps — so one runaway/abused extraction could generate
 * (and bill, and burn free-tier quota) up to the model default.
 * The cap is sized from the extraction schema's own maxima
 * (string fields 120+120+60+120+8*60+120 = 1020 chars + JSON
 * keys/enums), never below a legitimate full extraction: 1024,
 * the same default the text provider sends.
 */
import { describe, expect, it } from "vitest";
import { runCreateProposalStream } from "@/features/ai";
import { mockChatModel } from "./chat-helpers";

const EXTRACTION = {
  name: "Meridian Labs Annual Dinner",
  dateText: "March 20, 2027",
  timeText: "7pm",
  venueName: null,
  guestCount: 150,
  countExact: false,
  meals: "two",
  mealNames: null,
  eventType: "annual-dinner",
  templateName: null,
  wantsProposal: false,
};

describe("create proposal stream output-token cap (cost bound)", () => {
  it("sends maxOutputTokens=1024 to the model and still completes", async () => {
    const mock = mockChatModel([JSON.stringify(EXTRACTION)]);
    const out = await runCreateProposalStream(
      {
        prompt: "extract",
        prior: {},
        venues: [],
        defaultVenueId: null,
        signal: new AbortController().signal,
      },
      mock.model as never,
    );
    expect(out.outcome).toBe("done");
    expect(mock.model.doStreamCalls).toHaveLength(1);
    const call = mock.model.doStreamCalls[0] as { maxOutputTokens?: number };
    expect(call.maxOutputTokens).toBe(1024);
  });
});
