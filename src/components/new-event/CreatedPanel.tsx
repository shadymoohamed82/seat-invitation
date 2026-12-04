"use client";

/**
 * The success screen (Wave 6 P2 split of NewEventForm.tsx) — after
 * creation the page IS the handover checklist: save the host link,
 * save the recovery code, name a deputy, send a test guest link,
 * then continue to the dashboard. Moved verbatim; no copy, class,
 * or behaviour change. The router stays in the hook — this panel
 * only calls form.openGuests / form.openDashboard.
 */
import { LanguageToggle } from "@/components/LanguageProvider";
import { CopyButton, SansDigits, ThemeToggle } from "@/components/ui";
import type { NewEventFormState } from "./useNewEventForm";

export default function CreatedPanel({ form }: { form: NewEventFormState }) {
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
  } = form;
  if (!created) return null;
  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow" style={{ color: "#C9A227" }}>
            {dict.createEvent}
          </p>
          <h1 className="font-serif mt-2 text-4xl font-semibold">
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
            style={{ borderColor: "#8A1A2D", background: "#FDF0F0", color: "#8A1A2D" }}
          >
            {dict.claimNotSavedWarning}
          </p>
        )}
        <div
          data-testid="created-host-link"
          className="rounded-2xl border-2 p-5 shadow-md"
          style={{ borderColor: "#C9A227", background: "#FFFDF8" }}
        >
          <p className="text-sm font-bold">
            <span dir="ltr">1.</span> {dict.handoverStepSaveLink}
          </p>
          <p className="mt-1 text-sm font-bold" style={{ color: "#8A1A2D" }}>
            {dict.hostLinkSaveWarning}
          </p>
          <p className="mt-1 text-xs opacity-80">
            {dict.linkReopenable} — {dict.hostAccessWhat}
          </p>
          <div className="mt-3 flex items-center gap-2 rounded-xl border bg-[#FAF6EF] px-3 py-2">
            <code className="min-w-0 flex-1 break-all text-xs" dir="ltr">
              {created.hostLink}
            </code>
            <CopyButton text={created.hostLink} label={dict.copyLink} />
          </div>
        </div>
        {created.recoveryCode && (
          <div
            data-testid="created-recovery-code"
            className="rounded-2xl border-2 p-5 shadow-md"
            style={{ borderColor: "#C9A227", background: "#FFFDF8" }}
          >
            <p className="text-sm font-bold">
              <span dir="ltr">2.</span> {dict.handoverStepRecovery}
            </p>
            <p className="mt-1 text-sm opacity-80">{dict.recoveryCodeWhy}</p>
            <div className="mt-3 flex items-center gap-2 rounded-xl border bg-[#FAF6EF] px-3 py-2">
              <code className="min-w-0 flex-1 break-all text-center font-mono text-lg font-bold tracking-[0.15em]" dir="ltr">
                {created.recoveryCode}
              </code>
              <CopyButton text={created.recoveryCode} label={dict.copyLink} />
            </div>
          </div>
        )}
        <div className="rounded-2xl border p-5" style={{ borderColor: "#C9A22744", background: "#FFFDF8" }}>
          <p className="text-sm font-bold">
            <span dir="ltr">3.</span> {dict.handoverStepDeputy}
          </p>
          <p className="mt-1 text-sm opacity-80">{dict.deputySecretWhy}</p>
          {deputyLink ? (
            <div className="mt-3">
              <p className="text-sm font-semibold">{dict.deputySet}</p>
              <div className="mt-2 flex items-center gap-2 rounded-xl border bg-[#FAF6EF] px-3 py-2">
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
                className="min-w-0 flex-1 rounded-xl border bg-white px-3 py-2.5 text-sm"
                style={{ borderColor: "#C9A22766" }}
              />
              <button
                type="button"
                onClick={nameDeputy}
                disabled={deputyBusy || !deputyName.trim()}
                className="rounded-full border px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
                style={{ borderColor: "#C9A22788" }}
              >
                {deputyBusy ? dict.loading : dict.deputySave}
              </button>
            </div>
          )}
          {deputyError && (
            <p className="mt-2 text-sm font-semibold text-red-800">{deputyError}</p>
          )}
        </div>
        <div className="rounded-2xl border p-5" style={{ borderColor: "#C9A22744", background: "#FFFDF8" }}>
          <p className="text-sm font-bold">
            <span dir="ltr">4.</span> {dict.handoverStepTestGuest}
          </p>
          <p className="mt-1 text-sm opacity-80">{dict.handoverTestGuestWhat}</p>
          <button
            type="button"
            onClick={openGuests}
            className="mt-3 rounded-full border px-4 py-2.5 text-sm font-semibold"
            style={{ borderColor: "#C9A22788" }}
          >
            {dict.handoverGoGuests}
          </button>
        </div>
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
