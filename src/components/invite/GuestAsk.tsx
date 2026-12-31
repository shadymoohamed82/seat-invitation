"use client";
/**
 * Guest Q&A (Wave 4 Slice 5, AI Stage 2) — a quiet chrome line
 * on the invitation, never a floating
 * robot on a guest page (icon honesty). State-aware chips answer
 * from the guest's own record; free text is secondary. An
 * unknown answer offers a draft the guest copies and sends to
 * the host themselves — nothing is ever sent automatically.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { guestChipsFor, type GuestChip } from "@/lib/shared/guest-qa";
import type { VenueTheme } from "@/lib/types";
import { worldCtaStyle } from "./world-cta";

const CHIP_LABEL: Record<GuestChip, string> = {
  where: "askChipWhere", when: "askChipWhen", seat: "askChipSeat",
  meal: "askChipMeal", entry: "askChipEntry", party: "askChipParty",
  approval: "askChipApproval", dress: "askChipDress",
  parking: "askChipParking", children: "askChipChildren",
};

interface AskResult {
  answer: string;
  known: boolean;
  link?: string | null;
}

export default function GuestAsk({
  token, status, hasSeat, hasMeal, theme,
}: {
  token: string;
  status: string;
  hasSeat: boolean;
  hasMeal: boolean;
  /** Kept for caller compatibility; chrome is not theme-painted. */
  theme: VenueTheme;
}) {
  const { dict, lang } = useLang();
  const d = dict as unknown as Record<string, string>;
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<AskResult | null>(null);
  const [lastQuestion, setLastQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const chips = guestChipsFor({ status, hasSeat, hasMeal });

  const ask = async (body: { chip?: GuestChip; question?: string }) => {
    if (busy) return;
    setBusy(true);
    setCopyState("idle");
    setLastQuestion(body.question ?? "");
    try {
      const res = await fetch(`/api/invite/${token}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, language: lang }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setResult(await res.json() as AskResult);
    } catch {
      setResult({ answer: d.askError, known: false });
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <p className="mt-6 text-center">
        <button type="button" onClick={() => setOpen(true)} aria-expanded={false}
          className="chrome-btn-secondary inline-flex min-h-11 items-center px-5 py-2.5 text-sm">
          {d.askTitle}
        </button>
      </p>
    );
  }

  return (
    <section aria-label={d.askTitle} aria-busy={busy}
      className="chrome-card mx-auto mt-6 max-w-md p-4 text-start">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-extrabold tracking-tight text-lg">{d.askTitle}</h2>
        <button type="button" onClick={() => setOpen(false)} aria-expanded={true}
          aria-label={dict.cancel}
          className="chrome-btn-secondary flex min-h-11 min-w-11 shrink-0 items-center justify-center text-sm">
          ✕
        </button>
      </div>
      <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">{d.askWhat}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {chips.map((chip) => (
          <button key={chip} type="button" disabled={busy}
            className="chrome-btn-secondary min-h-11 px-3.5 py-1.5 text-sm disabled:opacity-50"
            onClick={() => void ask({ chip })}>
            {d[CHIP_LABEL[chip]]}
          </button>
        ))}
      </div>
      {status !== "PENDING_APPROVAL" && (
        <div className="mt-3 flex gap-2">
          <input value={question} onChange={(e) => setQuestion(e.target.value)}
            placeholder={d.askPlaceholder} aria-label={d.askPlaceholder}
            className="chrome-input min-h-11 min-w-0 flex-1 rounded-full px-4 py-2 text-base"
            onKeyDown={(e) => {
              if (e.key === "Enter" && question.trim()) {
                void ask({ question: question.trim() });
                setQuestion("");
              }
            }} />
          <button type="button" disabled={busy || !question.trim()}
            className="min-h-11 shrink-0 rounded-full px-5 py-2 text-sm font-bold disabled:opacity-50" style={worldCtaStyle(theme)}
            onClick={() => {
              void ask({ question: question.trim() });
              setQuestion("");
            }}>
            {d.askButton}
          </button>
        </div>
      )}
      {result && (
        <div className="chrome-border mt-3 rounded-2xl border p-3 text-sm leading-relaxed" aria-live="polite">
          <p>{result.answer}</p>
          {result.link && (
            <p className="mt-2">
              <a href={result.link} target="_blank" rel="noreferrer"
                className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                {d.askDirections}
              </a>
            </p>
          )}
          {!result.known && lastQuestion && (
            <>
              <button type="button" aria-live="polite"
                className="chrome-btn-secondary mt-2 min-h-11 px-4 py-1 text-sm"
                onClick={async () => {
                  // Copy honesty (the shared CopyButton pattern in
                  // ui.tsx, inlined so the lazy guest chunk does not
                  // pull the host chrome in with it): "Copied" may
                  // only follow a copy that actually landed. A
                  // refused or absent clipboard falls back to the
                  // legacy path, whose false/throw is a failure —
                  // named in place, never a false "Copied" that
                  // sends the guest to paste an old clipboard to
                  // their host. The button stays live as the retry.
                  let ok = false;
                  try {
                    await navigator.clipboard.writeText(lastQuestion);
                    ok = true;
                  } catch {
                    const ta = document.createElement("textarea");
                    try {
                      ta.value = lastQuestion;
                      document.body.appendChild(ta);
                      ta.select();
                      ok = document.execCommand("copy");
                    } catch {
                      ok = false;
                    } finally {
                      ta.remove();
                    }
                  }
                  setCopyState(ok ? "copied" : "failed");
                }}>
                {copyState === "copied" ? d.askCopied
                  : copyState === "failed" ? d.copyFailed
                  : d.askDraftToHost}
              </button>
              {copyState === "failed" && (
                // "Copy it by hand" must be real: the draft the
                // clipboard refused is shown, selectable, instead
                // of living only in the cleared input.
                <p className="chrome-border mt-2 select-all rounded-xl border px-3 py-2">
                  {lastQuestion}
                </p>
              )}
            </>
          )}
        </div>
      )}
      <p className="chrome-ink-2 mt-3 text-[13px] leading-relaxed">{d.askDisclosure}</p>
    </section>
  );
}
