import { permanentRedirect } from "next/navigation";
import { doorRedirectTarget } from "@/lib/shared/door-route";

/**
 * Legacy door URL (atlas W3-01): /door?event=<id> is the ONE door
 * runtime. /checkin stays only so printed QR codes and old
 * bookmarks keep working — it 308-redirects (permanent, R2-6),
 * preserving the event scope
 * and any other params, and renders no scanner of its own. Internal
 * links must point at /door directly, never here.
 */
export default async function CheckInLegacyRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  permanentRedirect(doorRedirectTarget(await searchParams));
}
