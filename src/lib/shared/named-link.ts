/**
 * Named couple link (close slice 2) — pure leaf.
 *
 * A wedding's ONE general link may carry the couple's names:
 *   /invite/general/layla-omar--<eventId>
 * The slug is DECORATION ONLY. It grants nothing and resolves
 * nothing by itself: the unguessable event id (a UUID, as before)
 * is still required and is the only part the server ever looks
 * up. That is what makes collisions harmless (two couples with
 * the same names get different ids, so different links) and
 * enumeration useless (guessing "layla-omar" — or any slug —
 * resolves to null here and the page answers the same 404 as an
 * unknown id; there is no slug directory to probe).
 *
 * Old links keep working byte-for-byte: a bare event id (UUID or
 * the demo id) parses as itself. Private per-guest links are
 * untouched — they still require their 256-bit token and have no
 * slug form. Renaming the event changes future copied links;
 * links already shared keep working because only the id matters.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEMO_ID = "demo-meridian-labs-annual-dinner";
export const SLUG_MAX = 48;

/** Is this a real event locator (never a slug)? */
export function isEventLocator(value: string): boolean {
  return UUID_RE.test(value) || value === DEMO_ID;
}

/**
 * Event/couple name -> readable slug. Latin accents fold to
 * ASCII; Arabic (and other scripts) keep their letters so the
 * couple's own names stay readable in the link they send.
 * Anything else becomes a single hyphen; empty when nothing
 * readable remains (caller falls back to the bare-id link).
 */
export function slugifyEventName(name: string): string {
  const folded = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  if (folded.length <= SLUG_MAX) return folded;
  return folded.slice(0, SLUG_MAX).replace(/-+$/g, "");
}

/** The named segment, or the bare id when the name has no slug. */
export function namedGeneralSegment(eventName: string, eventId: string): string {
  const slug = slugifyEventName(eventName);
  return slug ? `${slug}--${eventId}` : eventId;
}

/**
 * Resolve a general-link segment to its event id, or null.
 * Accepts the named form and the legacy bare id; rejects
 * slug-only guesses, empty tails and path tricks. A wrong slug
 * with a right id still resolves — the slug was never a secret,
 * and breaking a shared link over a rename would punish guests.
 */
export function parseGeneralSegment(segment: string): string | null {
  let value = segment;
  try {
    value = decodeURIComponent(segment);
  } catch {
    return null;
  }
  if (!value || value.includes("/") || value.includes("\\")) return null;
  if (isEventLocator(value)) return value;
  const sep = value.indexOf("--");
  if (sep <= 0) return null;
  const tail = value.slice(sep + 2);
  return isEventLocator(tail) ? tail : null;
}
