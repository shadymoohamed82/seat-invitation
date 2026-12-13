"use client";

/**
 * Social sign-in buttons (Track B slice 4, Better Auth staged).
 * Renders NOTHING while the flag is off or no provider is configured
 * (status endpoint 404 / empty list) — today's sign-in form is
 * unchanged. When on, each button starts the provider flow through
 * Better Auth; email+password below stays always visible, nothing
 * is forced. Brand names are the only Latin words in Arabic mode.
 */
import { useEffect, useState } from "react";
import { useLang } from "@/components/LanguageProvider";

type Provider = "google" | "microsoft";

export default function SocialSignInButtons() {
  const { dict } = useLang();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [busy, setBusy] = useState<Provider | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/better/status")
      .then(async (res) => {
        if (!alive || !res.ok) return;
        const data = (await res.json().catch(() => ({}))) as { providers?: Provider[] };
        if (alive && Array.isArray(data.providers)) setProviders(data.providers);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (providers.length === 0) return null;

  async function start(provider: Provider) {
    if (busy) return;
    setBusy(provider);
    try {
      const res = await fetch("/api/auth/better/sign-in/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, callbackURL: "/home" }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string };
      if (data.url) {
        window.location.href = data.url;
        return;
      }
    } catch {
      // Provider unreachable: password sign-in below still works.
    }
    setBusy(null);
  }

  const label: Record<Provider, string> = {
    google: dict.authBetterGoogle,
    microsoft: dict.authBetterMicrosoft,
  };

  return (
    <div className="mt-4">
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
      <p className="mt-2 text-xs leading-relaxed opacity-70">{dict.authBetterWhat}</p>
      <div className="mt-4 flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1" style={{ backgroundColor: "#C9A22744" }} />
        <span className="text-xs font-semibold opacity-70">{dict.authBetterOr}</span>
        <span className="h-px flex-1" style={{ backgroundColor: "#C9A22744" }} />
      </div>
    </div>
  );
}
