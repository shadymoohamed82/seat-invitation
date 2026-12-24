/**
 * /home initial-load shapes (Inventory40 lane B).
 *
 * The signed-in home awaited its loaders bare: any throw — or a
 * malformed shape crashing mid-render — fell to the root error
 * boundary and took the whole page down. And a shapeless bundle
 * must never read as "no occasions yet": the teaching empty state
 * is only for a load that honestly returned empty.
 *
 * Every initial load goes through attemptHomeLoad with a shape
 * guard; the page renders the existing loadFailed* copy with an
 * in-place retry instead. All-or-nothing on purpose: halls /
 * profile / shared feed the persona derivation and templates feed
 * an empty state, so rendering the rest around a failed part
 * would present a wrong persona or a false empty. Server render
 * holds no prior data, so there is nothing stale to retain —
 * retry is a fresh load of the same route. Pure, so the shape
 * rules are testable without a browser (team-load precedent).
 */
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isArrayOf = (
  v: unknown,
  itemOk: (item: unknown) => boolean,
): boolean => Array.isArray(v) && v.every(itemOk);
const hasStringId = (v: unknown): boolean =>
  isRecord(v) && typeof v.id === "string" && v.id.length > 0;
const isHomeEvent = (v: unknown): boolean =>
  hasStringId(v) &&
  typeof (v as Record<string, unknown>).name === "string" &&
  typeof (v as Record<string, unknown>).date === "string";
const isHomeNeed = (v: unknown): boolean =>
  isRecord(v) &&
  typeof v.kind === "string" &&
  typeof v.eventId === "string" &&
  typeof v.eventName === "string";
const isFiniteNumber = (v: unknown): boolean =>
  typeof v === "number" && Number.isFinite(v);

/** A session is null (signed out) or carries an account id — never shapeless. */
export function homeSessionShapeOk(session: unknown): boolean {
  if (session === null) return true;
  return (
    isRecord(session) &&
    isRecord(session.account) &&
    typeof session.account.id === "string" &&
    session.account.id.length > 0
  );
}

/**
 * The signed-in bundle, raw before derivation. Optional-by-flag
 * parts arrive as [] (team/drafts off = no read, honest empty);
 * prepared is null when its own loader could not read (unknown,
 * renders absence — its established precedent), but a present
 * prepared must carry real numbers, never NaN into Today.
 */
export function homeBundleShapeOk(bundle: unknown): boolean {
  if (!isRecord(bundle)) return false;
  const home = bundle.home;
  if (!isRecord(home)) return false;
  if (!isArrayOf(home.upcoming, isHomeEvent)) return false;
  if (!isArrayOf(home.past, isHomeEvent)) return false;
  if (!isArrayOf(home.needs, isHomeNeed)) return false;
  if (!isArrayOf(bundle.templates, hasStringId)) return false;
  if (!(bundle.profile === null || isRecord(bundle.profile))) return false;
  if (typeof bundle.isOperator !== "boolean") return false;
  if (!isArrayOf(bundle.halls, hasStringId)) return false;
  if (!isArrayOf(bundle.shared, isHomeEvent)) return false;
  if (
    !isArrayOf(
      bundle.drafts,
      (d) => isRecord(d) && typeof d.eventId === "string",
    )
  )
    return false;
  if (!isArrayOf(bundle.venues, hasStringId)) return false;
  const prepared = bundle.prepared;
  if (prepared !== null) {
    if (!isRecord(prepared)) return false;
    if (!isFiniteNumber(prepared.waitingApproval)) return false;
    if (!isFiniteNumber(prepared.openInbox)) return false;
    if (!isFiniteNumber(prepared.agentApprovals)) return false;
  }
  return true;
}

export type HomeLoadResult<T> = { ok: true; data: T } | { ok: false };

/** Throw or malformed shape = one honest failure; never a crash, never empty. */
export async function attemptHomeLoad<T>(
  load: () => Promise<T>,
  shapeOk: (data: unknown) => boolean,
): Promise<HomeLoadResult<T>> {
  try {
    const data = await load();
    return shapeOk(data) ? { ok: true, data } : { ok: false };
  } catch {
    return { ok: false };
  }
}

/** Retry stays on /home, preserving only a known persona view. */
export function homeRetryHref(requestedView: string | undefined): string {
  return requestedView === "business" || requestedView === "personal"
    ? `/home?view=${requestedView}`
    : "/home";
}
