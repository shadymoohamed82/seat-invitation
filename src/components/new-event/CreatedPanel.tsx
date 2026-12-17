"use client";

/**
 * The success screen (Wave 6 P2 split of NewEventForm.tsx) — after
 * creation the page IS the handover checklist: save the host link,
 * save the recovery code, name a deputy, send a test guest link,
 * then continue to the dashboard. Moved verbatim; no copy, class,
 * or behaviour change. The router stays in the hook — this panel
 * only calls form.openGuests / form.openDashboard.
 */
import Link from "next/link";
import { LanguageToggle } from "@/components/LanguageProvider";
import { publishHrefFor } from "@/lib/shared/self-serve-journey";
import { CopyButton, SansDigits, ThemeToggle } from "@/components/ui";
import type { NewEventFormState } from "./useNewEventForm";

export default function CreatedPanel({
  form,
  publishFunnelEnabled = false,
}: {
  form: NewEventFormState;
  publishFunnelEnabled?: boolean;
}) {
  const {
    dict,
    created,
    deputyName,
    setDeputyName,
    deputyLink,
    deputyBusy,
    deputyError,
    nameDeputy,
    openGuests,
    openDashboard,
    previewTheme,
    selected,
    roundDefault,
    dark,
  } = form;
  // v2.23 tokens: the created event's venue theme — the handover
  // panels used to hardcode the Grand Hall surface (#FFFDF8) and
  // gold (#C9A227); a Metropolitan event got Grand Hall colours.
  const pageTheme = previewTheme(selected?.theme ?? roundDefault.theme);
  // F-A (v2.24): the white deputy field keeps the page's ink, not
  // the venue's (see StepDescribe's fieldInk).
  const fieldInk = dark ? undefined : "#3B2A1E";
  if (!created) return null;
  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow" style={{ color: pageTheme.gold }}>
            {dict.createEvent}
          </p>
          <h1 className="font-serif mt-2 break-words text-4xl font-semibold [overflow-wrap:anywhere]">
            <SansDigits text={created.eventName} />
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>
      {/* v2.6 (P0-1): the success screen is a handover checklist,
          not a receipt — save the link, save the recovery code, name
          a deputy, send yourself a test guest link. The recovery code
          is shown ONCE here, like the host link. */}
      <div className="mt-6 space-y-4">
        <h2 className="font-serif text-2xl font-semibold">{dict.handoverTitle}</h2>
        {created.claimFailed && (
          <p
            data-testid="created-claim-warning"
            className="rounded-xl border p-3 text-sm font-bold"
            style={{ borderColor: "var(--chrome-danger-hairline)", background: "var(--danger-bg)", color: "var(--danger)" }}
          >
            {dict.claimNotSavedWarning}
          </p>
        )}
        {/* Slice 6: account-born events have no host link to save —
            the account is the door. Legacy creation keeps the
            save-the-link handover exactly as before. */}
        {!created.hostLink ? (
          <div
            data-testid="created-account-home"
            className="rounded-2xl border-2 p-5 shadow-md"
            style={{ borderColor: pageTheme.gold, background: pageTheme.surface, color: pageTheme.ink }}
          >
            <p className="text-sm font-bold">{dict.createdAccountTitle}</p>
            <p className="mt-1 text-sm opacity-80">{dict.createdAccountWhat}</p>
          </div>
        ) : (
        <div
          data-testid="created-host-link"
          className="rounded-2xl border-2 p-5 shadow-md"
          // F-A (v2.24): themed surface ⇒ themed ink (see StepLook).
          style={{ borderColor: pageTheme.gold, background: pageTheme.surface, color: pageTheme.ink }}
        >
          <p className="text-sm font-bold">
            <span dir="ltr">1.</span> {dict.handoverStepSaveLink}
          </p>
          {/* F-A (v2.24): the warning sits on the themed surface, not
              on its own light chip — dark red on a dark Gala surface
              is unreadable in light mode (the text-red-800 it
              replaces went dim there, and only dark mode lifted it).
              The light chip is the claim warning's pattern above:
              the --danger / --danger-bg token pair on its own ground,
              readable in both modes without a light card in dark. */}
          <p className="mt-1 rounded-xl border p-3 text-sm font-bold" style={{ borderColor: "var(--chrome-danger-hairline)", background: "var(--danger-bg)", color: "var(--danger)" }}>
            {dict.hostLinkSaveWarning}
          </p>
          <p className="mt-1 text-xs opacity-80">
            {dict.linkReopenable} — {dict.hostAccessWhat}
          </p>
          <div className="mt-3 flex items-center gap-2 rounded-xl border px-3 py-2" style={{ background: pageTheme.bg }}>
            <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">
              {created.hostLink}
            </code>
            <CopyButton text={created.hostLink} label={dict.copyLink} />
          </div>
        </div>
        )}
        {created.hostLink && (
          <div
            data-testid="created-account-keep"
            className="rounded-2xl border p-5"
            style={{ borderColor: `${pageTheme.gold}44`, background: pageTheme.surface, color: pageTheme.ink }}
          >
            <p className="text-sm font-bold">{dict.handoverKeepTitle}</p>
            <p className="mt-1 text-sm opacity-80">{dict.handoverKeepWhat}</p>
            <Link
              href="/home#signin"
              className="mt-3 inline-flex min-h-11 items-center rounded-full border px-4 py-2.5 text-sm font-semibold"
              style={{ borderColor: `${pageTheme.gold}88` }}
            >
              {dict.handoverKeepAction}
            </Link>
          </div>
        )}
        {created.recoveryCode && (
          <div
            data-testid="created-recovery-code"
            className="rounded-2xl border-2 p-5 shadow-md"
            // F-A (v2.24): themed surface ⇒ themed ink (see StepLook).
            style={{ borderColor: pageTheme.gold, background: pageTheme.surface, color: pageTheme.ink }}
          >
            <p className="text-sm font-bold">
              <span dir="ltr">2.</span> {dict.handoverStepRecovery}
            </p>
            <p className="mt-1 text-sm opacity-80">{dict.recoveryCodeWhy}</p>
            <div className="mt-3 flex items-center gap-2 rounded-xl border px-3 py-2" style={{ background: pageTheme.bg }}>
              <code className="min-w-0 flex-1 break-all text-center font-mono text-lg font-bold tracking-[0.15em]" dir="ltr">
                {created.recoveryCode}
              </code>
              <CopyButton text={created.recoveryCode} label={dict.copyLink} />
            </div>
          </div>
        )}
        {created.hostLink && (
        <div className="rounded-2xl border p-5" style={{ borderColor: `${pageTheme.gold}44`, background: pageTheme.surface, color: pageTheme.ink }}>
          <p className="text-sm font-bold">
            <span dir="ltr">3.</span> {dict.handoverStepDeputy}
          </p>
          <p className="mt-1 text-sm opacity-80">{dict.deputySecretWhy}</p>
          {deputyLink ? (
            <div className="mt-3">
              <p className="text-sm font-semibold">{dict.deputySet}</p>
              <div className="mt-2 flex items-center gap-2 rounded-xl border px-3 py-2" style={{ background: pageTheme.bg }}>
                <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">
                  {deputyLink}
                </code>
                <CopyButton text={deputyLink} label={dict.copyLink} />
              </div>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input
                value={deputyName}
                onChange={(e) => setDeputyName(e.target.value)}
                placeholder={dict.deputyNamePlaceholder}
                maxLength={120}
                className="min-h-11 min-w-0 flex-1 rounded-xl border bg-white px-3 py-2.5 text-sm"
                style={{ borderColor: `${pageTheme.gold}66`, color: fieldInk }}
              />
              <button
                type="button"
                onClick={nameDeputy}
                disabled={deputyBusy || !deputyName.trim()}
                className="pill-action rounded-full border px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
                style={{ borderColor: `${pageTheme.gold}88` }}
              >
                {deputyBusy ? dict.pendingNamingDeputy : dict.deputySave}
              </button>
            </div>
          )}
          {deputyError && (
            // F-A (v2.24): same light chip as the save warning above
            // — dark red on the dark surface is unreadable in light
            // mode (see the save-warning comment).
            <p className="mt-2 rounded-xl border p-3 text-sm font-semibold" style={{ borderColor: "var(--chrome-danger-hairline)", background: "var(--danger-bg)", color: "var(--danger)" }}>{deputyError}</p>
          )}
        </div>
        )}
        <div className="rounded-2xl border p-5" style={{ borderColor: `${pageTheme.gold}44`, background: pageTheme.surface, color: pageTheme.ink }}>
          <p className="text-sm font-bold">
            <span dir="ltr">{created.hostLink ? "4." : "2."}</span> {dict.handoverStepTestGuest}
          </p>
          <p className="mt-1 text-sm opacity-80">{dict.handoverTestGuestWhat}</p>
          <button
            type="button"
            onClick={openGuests}
            className="pill-action mt-3 rounded-full border px-4 py-2.5 text-sm font-semibold"
            style={{ borderColor: `${pageTheme.gold}88` }}
          >
            {dict.handoverGoGuests}
          </button>
        </div>
        {/* Market journey: create → publish is one named step,
            only while the funnel exists (flag on). A fresh event
            is a draft by construction in that regime. */}
        {publishHrefFor({
          funnelEnabled: publishFunnelEnabled,
          eventId: created.eventId,
          isDraft: true,
        }) && (
          <Link
            href={`/events/${created.eventId}/open`}
            data-publish-draft
            className="btn-gold block w-full rounded-full px-5 py-3.5 text-center text-sm font-bold tracking-wide"
          >
            {dict.draftOpenButton}
          </Link>
        )}
        <button
          type="button"
          onClick={openDashboard}
          className="btn-gold w-full rounded-full px-5 py-3.5 text-sm font-bold tracking-wide"
        >
          {dict.hostGateButton}
        </button>
      </div>
    </main>
  );
}
