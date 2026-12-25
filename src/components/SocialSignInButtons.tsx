"use client";

/**
 * Social sign-in buttons (Track B slice 4, Better Auth staged).
 * Renders NOTHING while the flag is off or no provider is configured
 * — today's sign-in form is unchanged. The flag is read on the
 * SERVER (authBetterEnabled) and passed in as `enabled`: while off
 * this component never even calls the status endpoint (ci318-b —
 * probing it on every /home load answered 404 in the console of a
 * flag-off product; the route still 404s direct probes, so the
 * staged surface stays invisible). When on, the status call lists
 * only providers that can actually work, and each button starts
 * the provider flow through Better Auth; email+password below
 * stays always visible, nothing is forced. Brand names are the
 * only Latin words in Arabic mode.
 *
 * R1 silent-failure: a failed / non-ok / malformed status answer is
 * a NAMED failure with in-place retry — it never reads as "no
 * provider configured" (a real empty list still renders nothing).
 * A failed provider start (non-ok, malformed 200 with no url, a
 * non-https url, network) is likewise named, never raw server
 * text, and the button stays for retry. Seq guard: a stale status
 * answer never overwrites a fresher retry.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang } from "@/components/LanguageProvider";

type Provider = "google" | "microsoft";

function isProvider(value: unknown): value is Provider {
  return value === "google" || value === "microsoft";
}

/** Only a real provider authorize URL is ever navigated to. */
function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export default function SocialSignInButtons({
  enabled = false,
}: {
  /** Server-read AUTH_BETTER_ENABLED; false = no probe, no UI. */
  enabled?: boolean;
}) {
  const { dict } = useLang();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [busy, setBusy] = useState<Provider | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadBusy, setLoadBusy] = useState(false);
  const [startFailed, setStartFailed] = useState(false);
  const loadSeq = useRef(0);
  const startBusy = useRef(false);

  const loadProviders = useCallback(async () => {
    if (!enabled) return;
    const seq = ++loadSeq.current;
    setLoadBusy(true);
    try {
      const res = await fetch("/api/auth/better/status");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: unknown = await res.json();
      const list = (data as { providers?: unknown } | null)?.providers;
      // Malformed 200 = named failure, never an empty provider list.
      if (!Array.isArray(list) || !list.every(isProvider)) {
        throw new Error("Malformed provider status");
      }
      if (seq !== loadSeq.current) return;
      setProviders([...new Set(list)]);
      setLoadFailed(false);
    } catch {
      if (seq === loadSeq.current) setLoadFailed(true);
    } finally {
      if (seq === loadSeq.current) setLoadBusy(false);
    }
  }, [enabled]);

  useEffect(() => {
    void loadProviders();
    return () => {
      loadSeq.current += 1;
    };
  }, [loadProviders]);

  async function start(provider: Provider) {
    if (startBusy.current) return;
    startBusy.current = true;
    setBusy(provider);
    setStartFailed(false);
    try {
      const res = await fetch("/api/auth/better/sign-in/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, callbackURL: "/home" }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: unknown = await res.json();
      const url = (data as { url?: unknown } | null)?.url;
      if (typeof url !== "string" || !isHttpsUrl(url)) {
        throw new Error("Malformed provider start");
      }
      window.location.href = url;
      return; // navigating away; stay busy
    } catch {
      // Named in place; password sign-in below still works and the
      // button re-enables for retry. Never the raw server error.
      setStartFailed(true);
    }
    startBusy.current = false;
    setBusy(null);
  }

  if (providers.length === 0 && !loadFailed) return null;

  const label: Record<Provider, string> = {
    google: dict.authBetterGoogle,
    microsoft: dict.authBetterMicrosoft,
  };

  return (
    <div className="mt-4">
      {loadFailed && providers.length === 0 ? (
        <div>
          <p className="text-sm font-semibold text-red-800" role="alert">
            {dict.authBetterLoadFailed}
          </p>
          <button
            type="button"
            disabled={loadBusy}
            onClick={() => void loadProviders()}
            className="mt-2 inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-bold disabled:opacity-50"
            style={{ borderColor: "#C9A22788" }}
          >
            {dict.tryAgain}
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            {providers.map((provider) => (
              <button
                key={provider}
                type="button"
                disabled={busy !== null}
                onClick={() => void start(provider)}
                className="w-full rounded-full border px-5 py-3 text-sm font-bold tracking-wide disabled:opacity-50"
                style={{ borderColor: "#C9A22788" }}
              >
                {label[provider]}
              </button>
            ))}
          </div>
          {startFailed && (
            <p className="mt-2 text-sm font-semibold text-red-800" role="alert">
              {dict.authBetterStartFailed}
            </p>
          )}
          <p className="mt-2 text-xs leading-relaxed opacity-70">{dict.authBetterWhat}</p>
        </>
      )}
      <div className="mt-4 flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1" style={{ backgroundColor: "#C9A22744" }} />
        <span className="text-xs font-semibold opacity-70">{dict.authBetterOr}</span>
        <span className="h-px flex-1" style={{ backgroundColor: "#C9A22744" }} />
      </div>
    </div>
  );
}
