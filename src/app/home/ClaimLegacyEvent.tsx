"use client";

/**
 * Bring an older event into your account (design3 slice 6 —
 * account-based entry). The host link is legacy/recovery only: it
 * proves ownership ONCE here, then the account is the door and the
 * link is never needed to manage the event again.
 *
 * The pasted link is parsed locally (parseHostLink); only
 * {eventId, secret} leave the browser, secret in the POST body —
 * never navigated to, never in a URL, cleared from the input the
 * moment the claim lands. Server verifies proof + CAS-claims.
 */
import { useState } from "react";
import { RoomField } from "@/components/shared/room-state";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Dict } from "@/lib/i18n-core";
import { csrfHeaders } from "@/lib/host-client";
import { parseHostLink } from "@/lib/shared/host-link-parse";

export default function ClaimLegacyEvent({ dict }: { dict: Dict }) {
  const router = useRouter();
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [claimedId, setClaimedId] = useState<string | null>(null);

  async function claim() {
    if (busy) return;
    const parsed = parseHostLink(link);
    if (!parsed) {
      setNotice(dict.homeClaimBadLink);
      return;
    }
    setBusy(true);
    setNotice(null);
    setClaimedId(null);
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(parsed.eventId)}/claim`, {
        method: "POST",
        headers: { ...csrfHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ secret: parsed.secret }),
      });
      const data = (await res.json().catch(() => null)) as
        { code?: string; claimed?: boolean } | null;
      if (!res.ok) {
        // Only the named refusals blame the link; anything else
        // (offline, 5xx, malformed) is a plain failure with the
        // pasted link kept, so the same button retries.
        setNotice(
          data?.code === "ALREADY_CLAIMED" ? dict.homeClaimOther
          : data?.code === "WRONG_SECRET" ? dict.homeClaimWrong
          : `${dict.errorTitle} ${dict.errorWhy} ${dict.errorNext}`,
        );
        return;
      }
      // A 200 without claimed:true proves nothing — never report
      // the event as in the account on a malformed answer.
      if (data?.claimed !== true) {
        setNotice(`${dict.errorTitle} ${dict.errorWhy} ${dict.errorNext}`);
        return;
      }
      setLink("");
      setClaimedId(parsed.eventId);
      setNotice(dict.homeClaimDone);
      router.refresh();
    } catch {
      setNotice(`${dict.errorTitle} ${dict.errorWhy} ${dict.errorNext}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="chrome-card mt-8 p-5" aria-label={dict.homeClaimTitle}>
      <h2 className="chrome-title text-2xl">{dict.homeClaimTitle}</h2>
      <p className="mt-1 max-w-xl text-sm leading-relaxed chrome-ink-2">
        {dict.homeClaimWhat}
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="min-w-52 flex-1">
        <RoomField id="home-claim-link" label={dict.homeClaimPlaceholder}
          error={notice && !claimedId ? notice : null}>
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder={dict.homeClaimPlaceholder}
          autoComplete="off"
          spellCheck={false}
          dir="ltr"
          className="chrome-input w-full rounded-full px-4 py-3"
        />
        </RoomField>
        </div>
        <button
          type="button"
          disabled={busy || !link.trim()}
          onClick={() => void claim()}
          className="chrome-btn-secondary rounded-full px-5 py-3 text-sm font-semibold"
        >
          {dict.homeClaimAction}
        </button>
      </div>
      {!busy && !link.trim() && (
        <p className="chrome-ink-2 mt-2 text-sm">{dict.enterHostLinkFirst}</p>
      )}
      {notice && claimedId && (
        <p className="mt-3 text-sm font-semibold" role="status">
          {notice}{" "}
          {claimedId && (
            <Link href={`/events/${claimedId}`} className="inline-flex min-h-11 items-center underline">
              {dict.homeClaimOpen}
            </Link>
          )}
        </p>
      )}
    </section>
  );
}
