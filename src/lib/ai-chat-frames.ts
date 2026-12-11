/**
 * Assistant panel — client SSE frames + reader (src/lib, not the
 * feature).
 *
 * The frame union is DUPLICATED from `src/features/ai/chat.ts`
 * (Stage 1 precedent: small unions are duplicated with a comment,
 * never imported across the feature boundary — the boundary script
 * forbids `src/features/ai-assistant/` importing `src/features/ai/`).
 * It lives in shared code, rather than as a feature leaf, because
 * the boundary checker (R2) forbids feature leaves importing each
 * other and the provider leaf is the one that reads the frames.
 * The server is the authority; if the two drift, the reader below
 * drops unknown frames rather than rendering them.
 */
import type {
  AiCreateChip,
  AiCreateProposal,
  AiCreateSlots,
  AiCreateSummary,
} from "./ai-panel-types";

export type AiPanelFrame =
  | { type: "progress"; stage: "writing" | "creating" }
  | { type: "text-delta"; text: string }
  | { type: "sources"; sources: string[] }
  | { type: "proposal-row"; proposal: Partial<AiCreateProposal> }
  | {
      type: "done";
      validated: boolean;
      kind?: "invitation" | "reminder" | "thank-you" | "note";
      answerKind: "draft" | "notYet" | "create-question" | "create-proposal" | "create-note";
      text?: string;
      degraded?: boolean;
      refusalCode?: "R-1G";
      refusalAnswer?: string;
      proposal?: AiCreateProposal;
      slots?: AiCreateSlots;
      chips?: AiCreateChip[];
      summary?: AiCreateSummary;
      question?: { text: string; slot: string };
      pastDate?: { given: string; suggested: string };
      note?: string;
      venues?: { id: string; name: string; seating: "round" | "standing" }[];
    }
  | {
      type: "refusal";
      refusalCode:
        | "R-1X"
        | "R-EMPTY"
        | "R-INJ"
        | "PICK_EVENT"
        | "R-CF"
        | "R-DEMO"
        | "R-SIGNIN"
        | "R-GOTO-NEW";
      answer: string;
    }
  | {
      type: "error";
      code: "R-MODEL" | "TIMEOUT" | "R-QUOTA" | "BUSY";
      answer: string;
      retryable: boolean;
    };

const FRAME_TYPES = new Set([
  "progress",
  "text-delta",
  "sources",
  "proposal-row",
  "done",
  "refusal",
  "error",
]);

/**
 * Read an SSE response body, calling `onFrame` for every typed
 * frame. `: ping` comments and unknown event types are ignored
 * (never rendered). Throws on abort (the caller's AbortSignal);
 * resolves when the server closes the stream.
 */
export async function readChatFrames(
  res: Response,
  signal: AbortSignal,
  onFrame: (frame: AiPanelFrame) => void,
): Promise<void> {
  const reader = res.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf("\n\n")) !== -1) {
        const raw = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        let event: string | null = null;
        let data = "";
        for (const line of raw.split("\n")) {
          if (line.startsWith(":")) continue; // comment / ping
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) data += line.slice(5).trim();
        }
        if (!event || !FRAME_TYPES.has(event)) continue;
        try {
          const parsed = JSON.parse(data) as AiPanelFrame;
          if (parsed && parsed.type === event) onFrame(parsed);
        } catch {
          // A malformed frame is dropped, never rendered.
        }
      }
    }
  } finally {
    try {
      reader.cancel();
    } catch {
      // Already closed.
    }
  }
}
