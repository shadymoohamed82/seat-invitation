"use client";
/**
 * Guest Q&A (Wave 4 Slice 5, AI Stage 2) — "Ask about your
 * evening", a quiet line on the invitation, never a floating
 * robot on a guest page (icon honesty). State-aware chips answer
 * from the guest's own record; free text is secondary. An
 * unknown answer offers a draft the guest copies and sends to
 * the host themselves — nothing is ever sent automatically.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { guestChipsFor, type GuestChip } from "@/lib/shared/guest-qa";
import { eyebrowGold, type VenueTheme } from "@/lib/types";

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
  theme: VenueTheme;
}) {
  const { dict, lang } = useLang();
  const d = dict as unknown as Record<string, string>;
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<AskResult | null>(null);
  const [lastQuestion, setLastQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const chips = guestChipsFor({ status, hasSeat, hasMeal });

  const ask = async (body: { chip?: GuestChip; question?: string }) => {
    if (busy) return;
    setBusy(true);
    setCopied(false);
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
        <button type="button" onClick={() => setOpen(true)}
          className="text-sm font-semibold underline"
          style={{ color: eyebrowGold(theme) }}>
          {d.askTitle}
        </button>
      </p>
    );
  }

  return (
    <section aria-label={d.askTitle}
      className="mx-auto mt-6 max-w-md rounded-3xl border p-4 text-start"
      style={{ borderColor: `${theme.gold}66`, background: theme.surface }}>
      <h2 className="font-serif text-lg font-semibold">{d.askTitle}</h2>
      <p className="mt-1 text-sm opacity-70">{d.askWhat}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {chips.map((chip) => (
          <button key={chip} type="button" disabled={busy}
            className="pill-action rounded-full border px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
            onClick={() => void ask({ chip })}>
            {d[CHIP_LABEL[chip]]}
          </button>
        ))}
      </div>
      {status !== "PENDING_APPROVAL" && (
        <div className="mt-3 flex gap-2">
          <input value={question} onChange={(e) => setQuestion(e.target.value)}
            placeholder={d.askPlaceholder} aria-label={d.askPlaceholder}
            className="min-w-0 flex-1 rounded-full border bg-transparent px-3 py-2 text-sm"
            onKeyDown={(e) => {
              if (e.key === "Enter" && question.trim()) {
                void ask({ question: question.trim() });
                setQuestion("");
              }
            }} />
          <button type="button" disabled={busy || !question.trim()}
            className="pill-action shrink-0 rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"
            onClick={() => {
              void ask({ question: question.trim() });
              setQuestion("");
            }}>
            {d.askButton}
          </button>
        </div>
      )}
      {result && (
        <div className="mt-3 rounded-2xl border p-3 text-sm" aria-live="polite">
          <p>{result.answer}</p>
          {result.link && (
            <p className="mt-2">
              <a href={result.link} target="_blank" rel="noreferrer"
                className="font-semibold underline" style={{ color: eyebrowGold(theme) }}>
                {d.askDirections}
              </a>
            </p>
          )}
          {!result.known && lastQuestion && (
            <button type="button"
              className="pill-action mt-2 rounded-full border px-3 py-1 font-semibold"
              onClick={() => {
                void navigator.clipboard?.writeText(lastQuestion);
                setCopied(true);
              }}>
              {copied ? d.askCopied : d.askDraftToHost}
            </button>
          )}
        </div>
      )}
      <p className="mt-3 text-xs opacity-60">{d.askDisclosure}</p>
    </section>
  );
}
