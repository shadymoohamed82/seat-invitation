"use client";

/**
 * Duplicate an event (v1.4) — the date-review step.
 *
 * The host arrives here from a finished event's Duplicate button. The
 * screen shows what the copy takes from the old event (venue + shape,
 * meals EN+AR, invitation text, questions, link mode, seat cap) and
 * asks for exactly two new things: a name and a date. Both start
 * EMPTY — the old name and date are never carried over — and the date
 * field is highlighted until it is set, so a copy can never go live
 * still saying last year's date. The guest-list checkbox brings names
 * only; nobody is booked yet.
 *
 * The copy is created only when the host saves: until then this screen
 * IS the draft — no event row exists, so nothing can go live
 * unreviewed. On save the new host link is shown at the top, like
 * creation (and it also lives in the Host access panel, v2.5 A15).
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang, LanguageToggle } from "@/components/LanguageProvider";
import { ThemeToggle, CopyButton, ErrorNotice, PendingSpinner, SansDigits, startWaitTimeout, SAVE_TIMEOUT_MS } from "@/components/ui";
import { getHostSecret, withHost, hostFetch } from "@/lib/host-client"
import {
  registerAiPanelApproveHandler,
  registerAiPanelViewHandler,
} from "@/lib/ai-panel-bridge";
import { formatEventDateTime, mealOptionsLine, venueLine } from "@/lib/i18n-client";
import type { Venue } from "@/lib/types";
import type { PublicEvent } from "@/lib/events";

export default function DuplicateForm({
  event,
  venue,
  guestCount,
  isDemo = false,
  ceremony = null,
}: {
  event: PublicEvent;
  venue: Venue | undefined;
  guestCount: number;
  /** Slice D1: ceremony/film setup that copies (counts only);
   *  null = nothing added, no row — absence is clean. */
  ceremony?: { photos: number; programme: number; music: boolean; design: boolean } | null;
  /**
   * Step 5 (integration round, D4): true only for the hosted demo
   * event — any visitor may duplicate it (the route authorizes demo
   * visitors), so the "only the host's link opens this page" hint
   * below is wrong there and hides.
   */
  isDemo?: boolean;
}) {
  const { dict, lang } = useLang();
  const router = useRouter();
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [withGuests, setWithGuests] = useState(false);
  // AI assistant (Direction 3, shell): an approved invitation draft
  // has no invite field on this page, so it lands here — shown
  // above the save button and carried in the duplicate POST as the
  // new event's invite_text override. The source event is untouched.
  const [aiInviteText, setAiInviteText] = useState<string | null>(null);
  useEffect(() => {
    const unregisterApprove = registerAiPanelApproveHandler((kind, text) => {
      if (kind !== "invitation") return false;
      setAiInviteText(text);
      return true;
    });
    const unregisterView = registerAiPanelViewHandler((kind) => {
      if (kind !== "invitation") return false;
      const el = document.querySelector<HTMLElement>("#duplicate-ai-invite");
      if (!el) return false;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      return true;
    });
    return () => {
      unregisterApprove();
      unregisterView();
    };
  }, []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{
    title: string;
    reason?: string;
    action?: string;
    /**
     * S-27 (L-11): only a failed wait is retryable — a timeout /
     * unreachable save, or a 429 / 5xx refusal. Validation errors
     * and a 403 are not: re-running the same input cannot help,
     * and the host must fix the input instead. The name + date
     * are never cleared on failure, so a retry re-runs the same
     * duplicate with the same input.
     */
    retryable?: boolean;
  } | null>(null);
  const [created, setCreated] = useState<{
    eventId: string;
    hostLink: string;
    hostSecret: string;
  } | null>(null);
  // Whether this tab holds the host secret — read AFTER mount (client
  // only). Reading it during render would differ from the server
  // render and break hydration; the hint below appears a beat later.
  const [hasHostSecret, setHasHostSecret] = useState<boolean | null>(null);
  useEffect(() => {
    setHasHostSecret(getHostSecret(event.id) !== null);
  }, [event.id]);

  function validate(): boolean {
    if (!name.trim()) {
      setError({
        title: dict.eventNameRequired,
        reason: dict.nameRequiredWhy,
        action: dict.nameRequired,
      });
      return false;
    }
    const d = new Date(date);
    if (!date || Number.isNaN(d.getTime())) {
      setError({
        title: dict.dateInvalid,
        reason: dict.dateInvalidWhy,
        action: dict.dateInvalid,
      });
      return false;
    }
    if (d.getTime() < Date.now()) {
      setError({
        title: dict.datePast,
        reason: dict.datePastWhy,
        action: dict.dateInvalid,
      });
      return false;
    }
    return true;
  }

  async function duplicate() {
    if (!validate()) return;
    setSaving(true);
    setError(null);
    // S-27 (L-11): the duplicate save ends within 15 s.
    const wait = startWaitTimeout(SAVE_TIMEOUT_MS);
    try {
      const res = await hostFetch(`/api/events/${event.id}/duplicate`, event.id, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: wait.signal,
        body: JSON.stringify({ name: name.trim(), date, withGuests, ...(aiInviteText ? { inviteText: aiInviteText } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError({
          title: res.status === 429 ? dict.rateLimitedTitle : res.status === 403 ? dict.hostGateTitle : dict.errorTitle,
          reason: res.status === 429 ? dict.rateLimitedWhy : res.status === 403 ? dict.hostGateWhy : dict.errorWhy,
          action: res.status === 429 ? dict.rateLimitedNext : res.status === 403 ? dict.hostGateButton : dict.errorNext,
          retryable: res.status === 429 || res.status >= 500,
        });
        return;
      }
      setCreated({
        eventId: data.event.id,
        hostLink: data.hostLink,
        hostSecret: data.hostSecret,
      });
    } catch {
      // Unreachable or timed out — the name + date are untouched,
      // so the retry re-runs the same duplicate. (A timeout after
      // the server already created the copy is possible; the retry
      // then creates a second copy — the host sees both on the
      // dashboard and deletes the spare. No silent loss either way.)
      setError({
        title: dict.errorTitle,
        reason: dict.errorWhy,
        action: dict.errorNext,
        retryable: true,
      });
    } finally {
      wait.done();
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 ai-icon-safe-area pt-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow" style={{ color: "#C9A227" }}>
            {dict.duplicateEvent}
          </p>
          <h1 className="font-serif mt-2 text-4xl font-semibold">
            {dict.duplicateTitle}
          </h1>
          <p className="mt-2 text-sm opacity-70">{dict.duplicateWhat}</p>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      {/* What the copy takes — a read-only summary, so the host reviews
          the setup before the copy exists. */}
      <section
        className="mt-8 rounded-2xl border bg-white/60 p-5"
        style={{ borderColor: "#C9A22744" }}
      >
        <h2 className="eyebrow opacity-70">{dict.duplicateCopies}</h2>
        <p className="font-serif mt-2 break-words text-2xl font-semibold">
          <SansDigits text={event.name} />
        </p>
        <p className="mt-1 break-words text-sm opacity-70">
          {venue ? `${venueLine(venue, lang)} · ` : ""}
          <span className="whitespace-nowrap">
            <bdi>{formatEventDateTime(new Date(event.date), lang)}</bdi>
          </span>
        </p>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex gap-2">
            <dt className="w-28 shrink-0 font-semibold opacity-70">
              {venue?.layout === "round" ? dict.layoutRound : dict.layoutCinema}
            </dt>
            <dd>{venue?.layout === "round" ? dict.shapeRound : dict.shapeCinema}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-28 shrink-0 font-semibold opacity-70">{dict.mealOptions}</dt>
            <dd>
              {/* v2.28: the meal line is language-pure — EN shows the
                  English names, AR shows the Arabic names. It used to
                  render "Meat (لحوم)" in both languages. */}
              {mealOptionsLine(event.mealOptions, event.mealOptionsAr, lang)}
            </dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-28 shrink-0 font-semibold opacity-70">{dict.inviteText}</dt>
            <dd>{event.inviteText ?? "—"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-28 shrink-0 font-semibold opacity-70">{dict.customQuestions}</dt>
            <dd>{event.customQuestions.length > 0 ? event.customQuestions.join(" · ") : "—"}</dd>
          </div>
          {ceremony && (
            <div className="flex gap-2">
              <dt className="w-28 shrink-0 font-semibold opacity-70">{dict.duplicateCeremony}</dt>
              <dd>
                {dict.duplicateCeremonyWhat}
                <span dir="ltr"> ({ceremony.photos} · {ceremony.programme})</span>
              </dd>
            </div>
          )}
          <div className="flex gap-2">
            <dt className="w-28 shrink-0 font-semibold opacity-70">{dict.linkMode}</dt>
            <dd>
              {event.linkMode === "private" ? dict.privatePerGuest : dict.generalLink}
              {event.linkMode === "general" &&
                ` · ${dict.seatCap}: ${event.seatCap ?? dict.noCap}`}
            </dd>
          </div>
        </dl>
      </section>

      <div className="mt-6 space-y-4 rounded-2xl border bg-white/60 p-5" style={{ borderColor: "#C9A22744" }}>
        {/* v2.4 (item 7): the new-name input is sans, not serif —
            digits typed here must read as digits while typing. */}
        <label className="block">
          <span className="eyebrow opacity-70">{dict.duplicateNewName}</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={dict.duplicateNewNamePlaceholder}
            className="mt-2 w-full rounded-xl border bg-white px-4 py-3 text-xl"
            style={{ borderColor: "#C9A22766" }}
          />
        </label>
        <label className="block">
          <span className="eyebrow opacity-70">{dict.duplicateNewDate}</span>
          <input
            type="datetime-local"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-invalid={!date}
            className="mt-2 w-full rounded-xl border bg-white px-4 py-3"
            style={{
              borderColor: "#C9A227",
              // Empty and highlighted: the date is the one thing the
              // host must not forget — the old date is never copied.
              boxShadow: date ? undefined : "0 0 0 2px #C9A22755",
            }}
          />
          <span className="mt-1 block text-xs opacity-60">{dict.duplicateDateWhy}</span>
        </label>
        <label className="flex items-start gap-3 rounded-xl border bg-white px-4 py-3" style={{ borderColor: "#C9A22766" }}>
          <input
            type="checkbox"
            checked={withGuests}
            onChange={(e) => setWithGuests(e.target.checked)}
            disabled={guestCount === 0}
            className="mt-1 h-4 w-4 shrink-0"
          />
          <span>
            <span className="block text-sm font-semibold">
              {dict.duplicateGuests}
              {guestCount > 0 && (
                <span className="opacity-70" dir="ltr"> ({guestCount})</span>
              )}
            </span>
            <span className="mt-0.5 block text-xs opacity-60">
              {guestCount === 0 ? dict.duplicateNoGuests : dict.duplicateGuestsWhat}
            </span>
          </span>
        </label>
        {aiInviteText && (
          <div id="duplicate-ai-invite" className="rounded-xl border bg-white px-4 py-3" style={{ borderColor: "#C9A227" }}>
            <div className="flex items-start justify-between gap-2">
              <span className="eyebrow opacity-70">{dict.inviteText}</span>
              <button type="button" onClick={() => setAiInviteText(null)} className="text-xs underline opacity-70">
                {dict.dismiss}
              </button>
            </div>
            <p className="mt-1 font-serif text-base leading-relaxed">{aiInviteText}</p>
          </div>
        )}
        {error && (
          <ErrorNotice
            title={error.title}
            reason={error.reason}
            action={error.action}
            onRetry={error.retryable ? duplicate : undefined}
            retryBusy={saving}
            onDismiss={() => setError(null)}
          />
        )}
        {created ? (
          <div
            className="rounded-2xl border bg-white p-5"
            style={{ borderColor: "#C9A227" }}
          >
            <h2 className="font-serif text-xl font-semibold">{dict.hostLink}</h2>
            <p className="mt-1 text-sm opacity-80">{dict.duplicateCreated}</p>
            <p className="mt-2 text-sm opacity-80">{dict.hostAccessWhat}</p>
            <div className="mt-3 flex items-center gap-2 rounded-xl border bg-white px-3 py-2">
              <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">
                {created.hostLink}
              </code>
              <CopyButton text={created.hostLink} label={dict.copyLink} />
            </div>
            <button
              type="button"
              onClick={() =>
                router.push(`/events/${created.eventId}?host=${created.hostSecret}`)
              }
              className="btn-gold mt-4 w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide"
            >
              {dict.hostGateButton}
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={duplicate}
              disabled={saving || !name.trim() || !date}
              aria-busy={saving}
              className={`btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide ${saving ? "btn-shimmer" : "disabled:opacity-50"}`}
            >
              {saving ? (
                <span className="inline-flex items-center justify-center gap-2">
                  <PendingSpinner />
                  {dict.pendingDuplicating}
                </span>
              ) : (
                dict.duplicateEvent
              )}
            </button>
            {(!name.trim() || !date) && (
              <p className="mt-2 text-center text-xs opacity-60">
                {dict.createNeedsDetails}
              </p>
            )}
          </>
        )}
      </div>
      {hasHostSecret === false && !created && !isDemo && (
        <p className="mt-4 text-center text-xs opacity-60">{dict.hostGateWhy}</p>
      )}
    </main>
  );
}
