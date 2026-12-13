/**
 * Assistant panel — typed SSE frames + client reader (shared code,
 * feature-boundaries row 7 / D-FB3).
 *
 * This file is the ONE source for the frame union: the server chat
 * leaf emits these shapes, the assistant shell reads them. The old
 * boundary-created duplication (a second union here, "duplicated
 * from chat.ts") is deleted — `AiPanelFrame` is an alias, not a
 * copy, so the two sides cannot drift. The reader drops unknown
 * frame types rather than rendering them.
 */
import type {
  AiCreateChip,
  AiCreateProposal,
  AiCreateSlots,
  AiCreateSummary,
} from "./ai-panel-types";
import type { AiKind } from "./ai-types";

export interface ChatProgressFrame {
  type: "progress";
  stage: "writing" | "creating";
}

export interface ChatTextDeltaFrame {
  type: "text-delta";
  /** Safe, stripped prefix only — never a raw model chunk. */
  text: string;
}

export interface ChatSourcesFrame {
  /** Stage-3-only frame (source lines for counted answers). Never
   * emitted in this step — writing has no sources. The type exists
   * so the frame allow-list is complete from the shell step. */
  type: "sources";
  sources: string[];
}

/** Terminal frame. `validated` is the gate: the client enables
 * Approve / "Use this text" / copy ONLY when `done` arrives with
 * `validated: true`. `answerKind` distinguishes a streamed draft
 * from the `notYet` line (answer-styled, never an error) and from
 * the creation answers: `create-question` (one question + chips +
 * running summary), `create-proposal` (the validated proposal
 * card), `create-note` (a one-line creation answer — "like last
 * year", "changed", a tap-to-create note — never an error). */
export interface ChatDoneFrame {
  type: "done";
  validated: boolean;
  kind?: AiKind;
  answerKind: "draft" | "notYet" | "create-question" | "create-proposal" | "create-note";
  /** The validated draft text (answerKind "draft" only). The
   * terminal stage can truncate at a sentence boundary or prepend
   * the placeholder, so the validated text can differ from the
   * concatenated deltas — the client replaces its provisional text
   * with this on arrival. */
  text?: string;
  degraded?: boolean;
  /** R-1G rides on the done frame, beside the draft (Stage 1 shape). */
  refusalCode?: "R-1G";
  refusalAnswer?: string;
  // -- Creation answers (answerKind create-* only) --
  /** The validated proposal (create-proposal only). Confirm
   * renders only on this frame + validated:true. */
  proposal?: AiCreateProposal;
  /** The merged slots after this turn (question + proposal) — the
   * client keeps them as the prior for the next message. */
  slots?: AiCreateSlots;
  /** Tappable answers for the question (create-question only). */
  chips?: AiCreateChip[];
  /** Running summary, display strings ("—" for unset). */
  summary?: ChatCreateSummary;
  /** The question line (create-question only). */
  question?: { text: string; slot: string };
  /** Past-date fix (create-question only): the given date + the
   * suggested next-year date the chips offer. */
  pastDate?: { given: string; suggested: string };
  /** A one-line note above a creation question ("Changed — …"). */
  note?: string;
  /** Built-in halls for the proposal card's Place editor
   * (create-proposal only — public names, no secrets). `seating`
   * is the hall's shape, so the card's display-only Seating row
   * follows a hall change without a round-trip. */
  venues?: { id: string; name: string; seating: "round" | "standing" }[];
}

/** Running-summary display strings for a creation turn — the
 * panel-types shape, aliased (one source, D-FB3). */
export type ChatCreateSummary = AiCreateSummary;

/**
 * Proposal-row frame (event creation): the partial proposal so
 * far — only rows whose values fully validated server-side. The
 * client renders landed rows from it and keeps the rest as
 * skeleton lines; unlanded rows are never in this frame. The
 * complete proposal arrives on the `done` frame.
 */
export interface ChatProposalRowFrame {
  type: "proposal-row";
  proposal: Partial<AiCreateProposal>;
}

export interface ChatRefusalFrame {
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

export interface ChatErrorFrame {
  type: "error";
  /** BUSY = the provider refused on its per-minute (RPM/TPM)
   * limit — transient, retryable. R-QUOTA = the daily limit — not
   * retryable. TIMEOUT = the 15 s inactivity / 30 s outer bound. */
  code: "R-MODEL" | "TIMEOUT" | "R-QUOTA" | "BUSY";
  answer: string;
  retryable: boolean;
}

export type ChatFrame =
  | ChatProgressFrame
  | ChatTextDeltaFrame
  | ChatSourcesFrame
  | ChatProposalRowFrame
  | ChatDoneFrame
  | ChatRefusalFrame
  | ChatErrorFrame;


/** The client-side name for the same union (alias, not a copy). */
export type AiPanelFrame = ChatFrame;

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
