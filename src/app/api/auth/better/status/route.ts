import { NextResponse } from "next/server";
import { authBetterEnabled } from "@/lib/shared/auth-better-mode";

/**
 * GET /api/auth/better/status — which social providers the sign-in
 * UI may offer. Flag off: 404, UI renders nothing (zero change).
 * Flag on: only providers that are flag-on ready (full env pair
 * AND sound BETTER_AUTH_SECRET/URL — providerReadiness) — a
 * button that cannot work is never shown. No secrets, names only.
 */
export async function GET() {
  if (!authBetterEnabled()) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const { providerReadiness } = await import("@/features/auth");
  return NextResponse.json({ providers: providerReadiness().providers });
}
