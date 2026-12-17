/**
 * Support contact (lifecycle audit D8) — pure leaf.
 *
 * Host copy already says "ask us" in several refusals (span
 * limit, activation code, password-confirm unavailable), but no
 * contact channel exists anywhere in the product, and inventing
 * an address/handle is forbidden. The channel is therefore
 * operator-configured by environment and simply absent until
 * Shady sets it:
 * - NEXT_PUBLIC_SUPPORT_EMAIL — a support inbox, or
 * - NEXT_PUBLIC_SUPPORT_WHATSAPP — digits (country code first)
 *   for a wa.me link.
 * Unset or malformed = null, and surfaces render no contact
 * line at all (never a placeholder, never a guessed address).
 * Nothing is ever sent automatically; these are links the host
 * chooses to tap. Adoption on host surfaces (settings/help) is
 * the settings slice's wiring; this leaf is the one tested rule
 * every surface reads.
 */
import { whatsappDigits } from "./input-normalize";

export interface SupportContact {
  email: string | null;
  /** https://wa.me/<digits> or null. */
  whatsappUrl: string | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function supportContactFromEnv(env: {
  NEXT_PUBLIC_SUPPORT_EMAIL?: string;
  NEXT_PUBLIC_SUPPORT_WHATSAPP?: string;
}): SupportContact {
  const email = env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() ?? "";
  const digits = whatsappDigits(env.NEXT_PUBLIC_SUPPORT_WHATSAPP) ?? "";
  return {
    email: EMAIL_RE.test(email) ? email : null,
    // E.164 without the plus: 7–15 digits.
    whatsappUrl:
      digits.length >= 7 && digits.length <= 15
        ? `https://wa.me/${digits}`
        : null,
  };
}

/** The configured contact, or nulls when Shady has not set one. */
export function supportContact(): SupportContact {
  return supportContactFromEnv({
    NEXT_PUBLIC_SUPPORT_EMAIL: process.env.NEXT_PUBLIC_SUPPORT_EMAIL,
    NEXT_PUBLIC_SUPPORT_WHATSAPP: process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP,
  });
}

export function hasSupportContact(contact: SupportContact): boolean {
  return contact.email !== null || contact.whatsappUrl !== null;
}
