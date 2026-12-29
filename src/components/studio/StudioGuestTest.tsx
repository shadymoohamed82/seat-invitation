"use client";

/**
 * Reply-as-guest test (Design42, hall doc §3.5 S4) — the reply
 * half of the guest walk. The invitation above it is the real
 * guest renderer in guestTest mode (sealed → tap open → tap the
 * reply verb, which lands here); this section is where the
 * organizer answers as a guest would. It is labelled a test in
 * plain words and records NOTHING: no fetch, no storage, no
 * send — the answer lives in local state and dies with it.
 * Confirmation-only shape, like every Studio publish: name,
 * coming or not, done — no hall/QR/meal ghosts.
 */
import { useState } from "react";
import { useLang } from "@/components/LanguageProvider";
import { guestTestReply, GUEST_TEST_IDLE, type GuestTestAction } from "./guest-test";
import { roomFieldClass } from "@/components/shared/room-state";

export default function StudioGuestTest({
  onRestart,
}: {
  /** Re-seal the invitation above and clear the test reply. */
  onRestart: () => void;
}) {
  const { dict } = useLang();
  const [state, setState] = useState(GUEST_TEST_IDLE);
  const act = (action: GuestTestAction) =>
    setState((s) => guestTestReply(s, action));

  return (
    <section
      id="studio-guest-test-reply"
      aria-label={dict.studioGuestTest}
      data-studio-guest-test={state.phase}
      className="chrome-card mx-auto mt-4 w-full max-w-sm scroll-mt-6 border-dashed p-5"
    >
      <p className="eyebrow eyebrow-gold">{dict.studioGuestTest}</p>
      <p className="chrome-ink-2 mt-1 text-sm leading-relaxed">
        {dict.studioGuestTestWhat}
      </p>

      {state.phase === "replying" ? (
        <div className="mt-4">
          <label className="block">
            <span className="eyebrow">{dict.studioGuestTestName}</span>
            <input
              value={state.name}
              onChange={(e) => act({ type: "name", name: e.target.value })}
              maxLength={120}
              autoComplete="off"
              className={`mt-2 ${roomFieldClass}`}
            />
          </label>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => act({ type: "accept" })}
              className="btn-gold min-h-11 rounded-full px-6 py-3 font-semibold"
            >
              {dict.studioGuestTestAccept}
            </button>
            <button
              type="button"
              onClick={() => act({ type: "decline" })}
              className="min-h-11 rounded-full border px-5 py-2.5 text-sm font-semibold"
            >
              {dict.studioGuestTestDecline}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4" role="status">
          <p className="leading-relaxed">
            {state.name.trim() && (
              <>
                <bdi className="font-semibold">{state.name.trim()}</bdi>
                {" — "}
              </>
            )}
            {state.phase === "accepted"
              ? dict.studioGuestTestAccepted
              : dict.studioGuestTestDeclined}
          </p>
          <button
            type="button"
            onClick={() => {
              act({ type: "reset" });
              onRestart();
            }}
            className="mt-4 min-h-11 rounded-full border px-5 py-2.5 text-sm font-semibold"
          >
            {dict.tryAgain}
          </button>
        </div>
      )}
    </section>
  );
}
