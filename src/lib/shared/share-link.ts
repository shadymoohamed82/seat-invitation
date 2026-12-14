/**
 * Share-link vocabulary (R2-6, DESIGN §1.4/§4.3) — pure leaf.
 *
 * One vocabulary for every link a human hands to another human:
 * host, deputy, guest-private, general, door. The ISSUED URL
 * shapes never change here (guest/host links already in the wild
 * keep working); only the label a person sees does — who it is
 * for, what it opens, who must never get it.
 *
 * Security: host/deputy secrets and guest tokens are credentials.
 * Display is masked by default (copy still copies the full link),
 * analytics redaction lives in analytics-url.ts, and nothing here
 * sends anything — sharing is always the host's own tap.
 */
import type { Dict } from "../i18n-core";
import { namedGeneralSegment } from "./named-link";

export const SHARE_LINK_ROLES = [
  "host",
  "deputy",
  "guest-private",
  "general",
  "door",
] as const;
export type ShareLinkRole = (typeof SHARE_LINK_ROLES)[number];

/** Roles whose link carries a credential that must stay masked. */
export function shareLinkIsSecret(role: ShareLinkRole): boolean {
  return role === "host" || role === "deputy" || role === "guest-private";
}

export interface ShareLinkCopyKeys {
  label: keyof Dict;
  opens: keyof Dict;
  never: keyof Dict;
}

const COPY_KEYS: Record<ShareLinkRole, ShareLinkCopyKeys> = {
  host: { label: "shareHostLabel", opens: "shareHostOpens", never: "shareHostNever" },
  deputy: { label: "shareDeputyLabel", opens: "shareDeputyOpens", never: "shareDeputyNever" },
  "guest-private": {
    label: "shareGuestPrivateLabel",
    opens: "shareGuestPrivateOpens",
    never: "shareGuestPrivateNever",
  },
  general: { label: "shareGeneralLabel", opens: "shareGeneralOpens", never: "shareGeneralNever" },
  door: { label: "shareDoorLabel", opens: "shareDoorOpens", never: "shareDoorNever" },
};

export function shareLinkCopyKeys(role: ShareLinkRole): ShareLinkCopyKeys {
  return COPY_KEYS[role];
}

/**
 * Build an issued link in its existing shape — byte-for-byte the
 * shapes already shared on WhatsApp and printed. Values are
 * encoded so a crafted id cannot inject a second param.
 */
export function buildShareLink(
  role: ShareLinkRole,
  origin: string,
  parts: { eventId?: string; secret?: string; token?: string; eventName?: string },
): string {
  const enc = encodeURIComponent;
  switch (role) {
    case "host":
    case "deputy":
      return `${origin}/events/${enc(parts.eventId ?? "")}?host=${enc(parts.secret ?? "")}`;
    case "guest-private":
      return `${origin}/invite/${enc(parts.token ?? "")}`;
    case "general": {
      // Named couple link: slug is decoration, the unguessable
      // event id stays the locator (named-link.ts). Without a
      // name the issued shape is byte-identical to before.
      const segment = parts.eventName
        ? namedGeneralSegment(parts.eventName, parts.eventId ?? "")
        : (parts.eventId ?? "");
      // Sanitized slug stays readable (Arabic names too);
      // anything outside letters/digits/hyphen is encoded.
      return `${origin}/invite/general/${/^[\p{L}\p{N}-]+$/u.test(segment) ? segment : enc(segment)}`;
    }
    case "door":
      return `${origin}/door?event=${enc(parts.eventId ?? "")}`;
  }
}

const MASK = "••••••••";

/**
 * Display form: secret roles keep their recognisable shape with
 * the credential masked (screenshot-safe); general/door links
 * carry no credential and show whole.
 */
export function maskShareLink(role: ShareLinkRole, url: string): string {
  if (role === "host" || role === "deputy") {
    return url.replace(/([?&]host=)[^&#]*/, `$1${MASK}`);
  }
  if (role === "guest-private") {
    return url.replace(/(\/invite\/)[^/?#]+/, `$1${MASK}`);
  }
  return url;
}

/**
 * Lost-invitation recovery with event context (R2-4 page, R2-6
 * wiring): the phone path is preselected because a guest who
 * lost the link usually still has their phone, not the code.
 * Only surfaces that already know the event carry it — the event
 * is never listed or guessed on the recovery page.
 */
export function recoverHref(eventId: string): string {
  return `/invite/recover?event=${encodeURIComponent(eventId)}&have=phone`;
}

/**
 * Which access banner the dashboard shows on open: a deputy must
 * know they are the deputy (their link looks like the host's),
 * the host is labelled host, demo/public see neither (the demo
 * has its own banner).
 */
export function accessRoleBanner(
  callerRole: "host" | "deputy" | "team" | null | undefined,
  isDemo: boolean,
): "host" | "deputy" | null {
  if (isDemo || !callerRole || callerRole === "team") return null;
  return callerRole;
}
