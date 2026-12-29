/**
 * Scratch organizer for load scripts (REC-7).
 *
 * Account authority is default-on: anonymous event creation is
 * refused (403 ACCOUNT_REQUIRED) and account-created events issue
 * no host secret, so load scenarios register a throwaway organizer
 * on the scratch server and carry its session cookie + CSRF pair
 * (`si_csrf` cookie echoed in `x-csrf-token`) on every organizer
 * mutation — the same shape the real client sends. Loopback-only
 * targets are enforced by the callers (load-target-guard) before
 * this runs; the account exists only in the scratch database.
 */
export interface ScratchOrganizer {
  /** Headers for organizer mutations: cookie + CSRF + JSON. */
  headers: Record<string, string>;
}

export async function registerScratchOrganizer(
  base: string,
  label: string,
): Promise<ScratchOrganizer> {
  const email = `load-${label}-${Date.now()}-${Math.floor(Math.random() * 1e9)}@scratch.local`;
  const res = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      // Scratch-only credential on a loopback scratch DB; never a
      // real account, never logged.
      password: `Scratch-${Math.random().toString(36).slice(2)}-${Date.now()}`,
    }),
  });
  if (!res.ok) {
    throw new Error(
      `Scratch organizer register failed: ${res.status} ${(await res.text()).slice(0, 200)}`,
    );
  }
  await res.text();
  const setCookies =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : [res.headers.get("set-cookie") ?? ""];
  const pairs = setCookies
    .map((c) => c.split(";")[0]?.trim())
    .filter((c): c is string => Boolean(c && c.includes("=")));
  const csrf = pairs
    .find((c) => c.startsWith("si_csrf="))
    ?.slice("si_csrf=".length);
  if (!pairs.some((c) => c.startsWith("si_session=")) || !csrf) {
    throw new Error("Scratch organizer register set no session/CSRF cookies.");
  }
  return {
    headers: {
      "content-type": "application/json",
      cookie: pairs.join("; "),
      "x-csrf-token": decodeURIComponent(csrf),
    },
  };
}
