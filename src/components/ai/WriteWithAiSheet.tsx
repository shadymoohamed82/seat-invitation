"use client";

/**
 * Direction 3, stage 1 — the writing-assistant sheet.
 *
 * One component, three entry points, same behaviour:
 * - event creation / Settings, beside the "Invitation message" field
 *   (kind defaults to Invitation; approve fills the field);
 * - dashboard NonResponders / LinksPanel, per guest (kind defaults
 *   to Reminder / Invitation; approve opens a per-guest composer and
 *   the host taps "Open in WhatsApp" — the product never sends).
 *
 * The sheet never blocks the rest of the page: closing without
 * approving discards the draft (D-AI4: ephemeral drafts). No spinner
 * anywhere; the loading state is a skeleton of the paper draft card.
 * No red anywhere in AI surfaces. No error codes, no stack traces.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LanguageToggle, useLang } from "@/components/LanguageProvider";
import { hostFetch } from "@/lib/host-client";
import { formatEventDate, formatEventTime } from "@/lib/i18n-client";

// Local copies of the AI kind/tone unions: shared code (src/components)
// may not import from src/features (boundary rule R5) — the sheet is
// the UI surface; the server contract lives in src/features/ai.
type AiKind = "invitation" | "reminder" | "thank-you";
type AiTone = "warm" | "formal" | "joyful";

export interface AiSheetFacts {
  name: string;
  /** ISO date-time string (or "" when not set yet). */
  date: string;
  venueName?: string | null;
}

export interface AiSheetGuest {
  id: string;
  name: string;
  phone?: string | null;
  token: string;
}

const KINDS: AiKind[] = ["invitation", "reminder", "thank-you"];
const TONES: AiTone[] = ["warm", "formal", "joyful"];

type Phase = "form" | "loading" | "draft" | "error" | "guest";
type ErrorKind = "quota" | "busy" | "model" | "timeout" | "nokey";

export default function WriteWithAiSheet({
  open,
  onClose,
  eventId,
  facts,
  defaultKind,
  guest,
  settingsHref,
  onApproveText,
  onWhatsAppOpened,
}: {
  open: boolean;
  onClose: () => void;
  /** Null on event creation — the preview scope drafts from the
   * host's own typed facts only (no event row yet). */
  eventId?: string | null;
  facts: AiSheetFacts;
  defaultKind: AiKind;
  guest?: AiSheetGuest | null;
  /** Where a facts tap goes (Settings); null on creation. */
  settingsHref?: string | null;
  /** Invitation flow: the approved text fills the field it came from. */
  onApproveText?: (text: string) => void;
  /** Remind/invite flow: the host actually opened WhatsApp. */
  onWhatsAppOpened?: (guestId: string) => void;
}) {
  const { dict, lang } = useLang();
  const [kind, setKind] = useState<AiKind>(defaultKind);
  const [tone, setTone] = useState<AiTone>("warm");
  const [extraLine, setExtraLine] = useState("");
  const [phase, setPhase] = useState<Phase>("form");
  const [errorKind, setErrorKind] = useState<ErrorKind>("model");
  const [variants, setVariants] = useState<string[]>([]);
  const [refusalNote, setRefusalNote] = useState<string | null>(null);
  const [loadingLabel, setLoadingLabel] = useState<string>("");
  const [slow, setSlow] = useState(false);
  const [retoneNote, setRetoneNote] = useState(false);
  const [guestText, setGuestText] = useState("");
  const [draftLang, setDraftLang] = useState<string>(lang);
  const abortRef = useRef<AbortController | null>(null);
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  // Switching language after a draft exists starts a fresh draft in
  // the new language — stage 1 never translates a draft.
  useEffect(() => {
    if (lang !== draftLang && variants.length > 0) {
      setVariants([]);
      setRefusalNote(null);
      setRetoneNote(false);
      setPhase("form");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  useEffect(() => {
    if (!open) return;
    setKind(defaultKind);
    setTone("warm");
    setPhase("form");
    setVariants([]);
    setRefusalNote(null);
    setRetoneNote(false);
    setErrorKind("model");
    setGuestText("");
    setDraftLang(lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open ]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (slowTimer.current) clearTimeout(slowTimer.current);
    };
  }, []);

  if (!open) return null;

  const dateObj = facts.date && !Number.isNaN(new Date(facts.date).getTime()) ? new Date(facts.date) : null;
  const factsLine = [
    facts.name || "—",
    dateObj ? formatEventDate(dateObj, lang) : "—",
    dateObj ? formatEventTime(dateObj, lang) : "—",
    facts.venueName || "—",
  ].join(" · ");

  function loadingTextFor(action: "draft" | "tone" | "shorter" | "longer", nextTone?: AiTone): string {
    if (action === "tone" && nextTone === "warm") return dict.aiWriteLoadingWarmer;
    if (action === "tone" && nextTone === "formal") return dict.aiWriteLoadingFormal;
    if (action === "tone" && nextTone === "joyful") return dict.aiWriteLoadingJoyful;
    if (action === "shorter") return dict.aiWriteLoadingShorter;
    if (action === "longer") return dict.aiWriteLoadingLonger;
    return dict.aiWriteLoadingDraft;
  }

  async function generate(opts: {
    nextKind?: AiKind;
    nextTone?: AiTone;
    lengthHint?: "shorter" | "longer";
    action?: "draft" | "tone" | "shorter" | "longer";
  }): Promise<void> {
    const useKind = opts.nextKind ?? kind;
    const useTone = opts.nextTone ?? tone;
    const action = opts.action ?? "draft";
    setLoadingLabel(loadingTextFor(action, useTone));
    setSlow(false);
    setPhase("loading");
    setRefusalNote(null);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    if (slowTimer.current) clearTimeout(slowTimer.current);
    slowTimer.current = setTimeout(() => setSlow(true), 8000);
    const timeout = setTimeout(() => controller.abort(), 18_000);
    try {
      const body: Record<string, unknown> = {
        kind: useKind,
        tone: useTone,
        language: lang,
        ...(extraLine.trim() ? { extraLine: extraLine.trim() } : {}),
        ...(opts.lengthHint ? { lengthHint: opts.lengthHint } : {}),
        ...(eventId ? { eventId } : { facts: { name: facts.name, date: facts.date, venueName: facts.venueName ?? undefined } }),
      };
      const res = eventId
        ? await hostFetch("/api/ai/write", eventId, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: controller.signal,
          })
        : await fetch("/api/ai/write", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: controller.signal,
          });
      const data = (await res.json().catch(() => null)) as
        | { draft?: string; refusalCode?: string; answer?: string }
        | null;
      if (res.status === 429) {
        setErrorKind("quota");
        setPhase("error");
        return;
      }
      if (res.status === 503) {
        setErrorKind("nokey");
        setPhase("error");
        return;
      }
      if (!res.ok || !data) {
        const code = (data as { code?: string } | null)?.code;
        setErrorKind(code === "TIMEOUT" ? "timeout" : "model");
        setPhase("error");
        return;
      }
      if (data.refusalCode && !data.draft) {
        // Content refusal: plain text, never styled as an error.
        // The form stays intact; the host tries again with clean text.
        setRefusalNote(data.answer ?? "");
        setPhase("form");
        return;
      }
      if (!data.draft) {
        setErrorKind("model");
        setPhase("error");
        return;
      }
      if (data.refusalCode === "R-1G" && data.answer) {
        setRefusalNote(data.answer);
      }
      setDraftLang(lang);
      // Maximum two stored variants per session; a third replaces
      // the oldest (the sheet says so under the card).
      setVariants((prev) => [data.draft as string, ...prev].slice(0, 2));
      setRetoneNote(action === "tone");
      setPhase("draft");
    } catch {
      if (controller.signal.aborted) {
        setErrorKind("timeout");
      } else {
        setErrorKind("model");
      }
      setPhase("error");
    } finally {
      clearTimeout(timeout);
      if (slowTimer.current) clearTimeout(slowTimer.current);
    }
  }

  const current = variants[0] ?? "";
  const tooLongForField = !guest && current.length > 200;

  function approve(text: string): void {
    if (guest) {
      setGuestText(text);
      setPhase("guest");
      return;
    }
    onApproveText?.(text);
    onClose();
  }

  const guestLink = guest ? `${origin}/invite/${guest.token}` : "";
  const whatsAppHref = guest
    ? (() => {
        const message = `${guestText
          .replace("[Guest Name]", guest.name)
          .replace("[اسم الضيف]", guest.name)}\n${guestLink}`;
        const digits = (guest.phone ?? "").replace(/\D/g, "");
        return digits
          ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
          : `https://wa.me/?text=${encodeURIComponent(message)}`;
      })()
    : "";

  const errorBody =
    errorKind === "quota"
      ? { title: dict.aiWriteQuotaTitle, body: dict.aiWriteQuotaBody, retry: false }
      : errorKind === "timeout"
        ? { title: null, body: dict.aiWriteTimeoutBody, retry: true }
        : errorKind === "nokey"
          ? { title: null, body: dict.aiWriteNoKeyBody, retry: false }
          : errorKind === "busy"
            ? { title: null, body: dict.aiWriteBusyBody, retry: true }
            : { title: null, body: dict.aiWriteModelBody, retry: true };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={dict.aiWriteSheetTitle}
    >
      <button
        type="button"
        aria-label={dict.cancel}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/60"
      />
      <div
        className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border p-5 sm:rounded-2xl"
        style={{
          // UX spec §1.2/§1.4: black sheet, paper draft card on it.
          // Tokens only: --night is the product's black surface (the
          // demo hero / live cards), --brand-paper its ivory text.
          background: "var(--night)",
          color: "var(--brand-paper)",
          borderColor: "var(--brand-gold)",
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="eyebrow opacity-70">{dict.aiWriteSheetTitle}</p>
          <button
            type="button"
            onClick={onClose}
            aria-label={dict.cancel}
            className="rounded-full border px-3 py-1 text-sm font-bold"
            style={{ borderColor: "var(--brand-gold)" }}
          >
            ✕
          </button>
        </div>

        {phase === "form" && (
          <div className="mt-4 space-y-4">
            {settingsHref ? (
              <Link href={settingsHref} onClick={onClose} className="block text-sm opacity-80 underline-offset-2 hover:underline">
                {factsLine}
              </Link>
            ) : (
              <p className="text-sm opacity-80">{factsLine}</p>
            )}
            <p className="text-xs opacity-60">{dict.aiWriteFactsHint}</p>

            <div>
              <p className="eyebrow opacity-70">{dict.aiWriteKindLabel}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKind(k)}
                    className={`rounded-full px-4 py-2 text-sm font-semibold${kind === k ? " btn-gold" : ""}`}
                    style={kind === k ? undefined : { border: "1px solid var(--brand-gold)" }}
                  >
                    {k === "invitation" ? dict.aiWriteKindInvitation : k === "reminder" ? dict.aiWriteKindReminder : dict.aiWriteKindThankYou}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="eyebrow opacity-70">{dict.aiWriteToneLabel}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {TONES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTone(t)}
                    className={`rounded-full px-4 py-2 text-sm font-semibold${tone === t ? " btn-gold" : ""}`}
                    style={tone === t ? undefined : { border: "1px solid var(--brand-gold)" }}
                  >
                    {t === "warm" ? dict.aiWriteToneWarm : t === "formal" ? dict.aiWriteToneFormal : dict.aiWriteToneJoyful}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="eyebrow opacity-70">{dict.aiWriteLanguageLabel}</p>
              <div className="mt-2">
                <LanguageToggle />
              </div>
            </div>

            <label className="block">
              <span className="eyebrow opacity-70">{dict.aiWriteAddLabel}</span>
              <input
                value={extraLine}
                onChange={(e) => setExtraLine(e.target.value.slice(0, 140))}
                placeholder={dict.aiWriteAddPlaceholder}
                maxLength={140}
                className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-sm"
                style={{ borderColor: "var(--brand-gold)", color: "var(--brand-ink)" }}
              />
              <span className="mt-1 block text-xs opacity-60">
                {dict.aiWriteAddMax} ({extraLine.length} / 140)
              </span>
            </label>

            {refusalNote && (
              <p className="rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "var(--brand-gold)" }}>
                {refusalNote}
              </p>
            )}

            <button type="button" onClick={() => generate({})} className="btn-gold w-full rounded-full px-4 py-3 text-sm font-bold">
              {dict.aiWriteDraftButton}
            </button>
            <p className="text-center text-xs opacity-60">{dict.aiWriteDisclosure}</p>
          </div>
        )}

        {phase === "loading" && (
          <div className="mt-4 space-y-4">
            <div className="animate-pulse rounded-xl border p-5" style={{ borderColor: "var(--brand-gold)" }}>
              <div className="mx-auto h-5 w-2/3 rounded bg-white/15" />
              <div className="mt-4 space-y-2">
                <div className="h-4 w-full rounded bg-white/15" />
                <div className="h-4 w-11/12 rounded bg-white/15" />
                <div className="h-4 w-4/5 rounded bg-white/15" />
              </div>
              <div className="mt-4 h-px w-1/3" style={{ background: "var(--brand-gold)" }} />
            </div>
            <p className="text-center text-sm opacity-70">{slow ? dict.aiWriteLoadingSlow : loadingLabel}</p>
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                setPhase("form");
              }}
              className="w-full text-center text-sm underline-offset-2 hover:underline"
            >
              {dict.aiWriteStartOver}
            </button>
          </div>
        )}

        {phase === "draft" && (
          <div className="mt-4 space-y-4">
            <p className="text-sm opacity-80">{dict.aiWriteDraftIntro}</p>
            {retoneNote && <p className="text-xs opacity-60">{dict.aiWriteRetoneNote}</p>}
            {refusalNote && (
              <p className="rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "var(--brand-gold)" }}>
                {refusalNote}
              </p>
            )}
            <div
              className="rounded-xl border p-5"
              style={{
                borderColor: "var(--brand-gold)",
                // Paper-white card on the black sheet (spec §1.4) —
                // the entry ticket's pair, paper in both themes.
                background: "var(--ticket-bg)",
                color: "var(--ticket-ink)",
              }}
            >
              <p className="text-center font-serif text-lg font-semibold">{facts.name}</p>
              <textarea
                value={current}
                onChange={(e) => setVariants((prev) => [e.target.value, ...prev.slice(1)])}
                rows={6}
                aria-label={dict.aiWriteDraftLabel}
                className="mt-3 w-full resize-y rounded-lg bg-transparent font-serif text-base leading-relaxed outline-none"
                style={{ color: "var(--ticket-ink)" }}
              />
              <p className="mt-1 text-xs opacity-60">
                {dict.aiWriteCharCount.replace("{n}", String(current.length))}
              </p>
            </div>

            <div>
              <p className="eyebrow opacity-70">{dict.aiWriteToneLabel}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {TONES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={t === tone}
                    onClick={() => {
                      setTone(t);
                      generate({ nextTone: t, action: "tone" });
                    }}
                    className={`rounded-full px-4 py-2 text-sm font-semibold${tone === t ? " btn-gold" : ""}`}
                    style={tone === t ? undefined : { border: "1px solid var(--brand-gold)" }}
                  >
                    {t === "warm" ? dict.aiWriteToneWarm : t === "formal" ? dict.aiWriteToneFormal : dict.aiWriteToneJoyful}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => generate({ lengthHint: "shorter", action: "shorter" })}
                className="rounded-full px-4 py-2 text-sm font-semibold"
                style={{ border: "1px solid var(--brand-gold)" }}
              >
                {dict.aiWriteShorter}
              </button>
              <button
                type="button"
                onClick={() => generate({ lengthHint: "longer", action: "longer" })}
                className="rounded-full px-4 py-2 text-sm font-semibold"
                style={{ border: "1px solid var(--brand-gold)" }}
              >
                {dict.aiWriteLonger}
              </button>
              <button
                type="button"
                onClick={() => generate({})}
                className="rounded-full px-4 py-2 text-sm font-semibold"
                style={{ border: "1px solid var(--brand-gold)" }}
              >
                {dict.aiWriteRegenerate}
              </button>
            </div>

            {variants.length > 1 && (
              <div className="space-y-2">
                <p className="text-xs opacity-60">{dict.aiWriteVariantLimit}</p>
                {variants.slice(1).map((v, i) => (
                  <div
                    key={i}
                    className="rounded-xl border p-4"
                    style={{ borderColor: "var(--brand-gold)", background: "var(--night-surface)" }}
                  >
                    <p className="eyebrow opacity-70">
                      {dict.aiWriteVariantLabel.replace("{n}", String(variants.length - i))}
                    </p>
                    <p className="mt-2 line-clamp-3 font-serif text-sm leading-relaxed opacity-80">{v}</p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => setVariants((prev) => [v, ...prev.filter((x) => x !== v)])}
                        className="rounded-full px-3 py-1.5 text-xs font-bold"
                        style={{ border: "1px solid var(--brand-gold)" }}
                      >
                        {dict.aiWriteUseDraft}
                      </button>
                      <button
                        type="button"
                        disabled={!guest && v.length > 200}
                        onClick={() => approve(v)}
                        className="btn-gold rounded-full px-3 py-1.5 text-xs font-bold disabled:opacity-50"
                      >
                        {dict.aiWriteApprove}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tooLongForField && <p className="text-sm opacity-80">{dict.aiWriteTooLongNote}</p>}
            <button
              type="button"
              disabled={tooLongForField || current.trim().length === 0}
              onClick={() => approve(current)}
              className="btn-gold w-full rounded-full px-4 py-3 text-sm font-bold disabled:opacity-50"
            >
              {dict.aiWriteApprove}
            </button>
            <p className="text-center text-xs opacity-60">{dict.aiWriteDisclosure}</p>
            <button
              type="button"
              onClick={() => setPhase("form")}
              className="w-full text-center text-sm underline-offset-2 hover:underline"
            >
              {dict.aiWriteStartOver}
            </button>
          </div>
        )}

        {phase === "guest" && guest && (
          <div className="mt-4 space-y-4">
            <p className="text-sm opacity-80">{dict.aiWriteDraftIntro}</p>
            <div
              className="rounded-xl border p-5"
              style={{
                borderColor: "var(--brand-gold)",
                background: "var(--ticket-bg)",
                color: "var(--ticket-ink)",
              }}
            >
              <textarea
                value={guestText}
                onChange={(e) => setGuestText(e.target.value)}
                rows={6}
                aria-label={dict.aiWriteDraftLabel}
                className="w-full resize-y rounded-lg bg-transparent font-serif text-base leading-relaxed outline-none"
                style={{ color: "var(--ticket-ink)" }}
              />
              <p className="mt-1 text-xs opacity-60">
                {dict.aiWriteCharCount.replace("{n}", String(guestText.length))}
              </p>
            </div>
            <a
              href={whatsAppHref}
              target="_blank"
              rel="noreferrer"
              onClick={() => onWhatsAppOpened?.(guest.id)}
              className="btn-gold block w-full rounded-full px-4 py-3 text-center text-sm font-bold"
            >
              {dict.aiWriteOpenWhatsApp}
            </a>
            <p className="text-center text-xs opacity-60">{dict.aiWriteDisclosure}</p>
            <button
              type="button"
              onClick={() => setPhase("draft")}
              className="w-full text-center text-sm underline-offset-2 hover:underline"
            >
              {dict.aiWriteBackToDraft}
            </button>
          </div>
        )}

        {phase === "error" && (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border p-5" style={{ borderColor: "var(--brand-gold)" }}>
              {errorBody.title && <p className="font-serif text-lg font-semibold">{errorBody.title}</p>}
              <p className="mt-1 text-sm leading-relaxed opacity-80">{errorBody.body}</p>
            </div>
            {errorBody.retry ? (
              <button
                type="button"
                onClick={() => generate({})}
                className="btn-gold w-full rounded-full px-4 py-3 text-sm font-bold"
              >
                {dict.aiWriteTryAgain}
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="btn-gold w-full rounded-full px-4 py-3 text-sm font-bold"
              >
                {dict.aiWriteWriteMyself}
              </button>
            )}
            {errorBody.retry && (
              <button
                type="button"
                onClick={onClose}
                className="w-full text-center text-sm underline-offset-2 hover:underline"
              >
                {dict.aiWriteWriteMyself}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
