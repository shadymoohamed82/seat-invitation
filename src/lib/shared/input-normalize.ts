/**
 * Input normalization — the ONE leaf every text-ish input passes
 * through (all-inputs slice C; matrix in docs/input-handling.md).
 *
 * The rule: normalize what a human plainly meant (Arabic-Indic
 * digits, a phone pasted from WhatsApp as +20 …, a maps link with
 * no scheme, a code typed with spaces), refuse calmly what is
 * truly invalid (letters in a phone, javascript: links, a decimal
 * where a count belongs), and NEVER silently corrupt (no rounding
 * 10.5 to 10, no stripping junk out of a code until it becomes a
 * different code, no rolling Feb 30 into March).
 *
 * Client-safe pure leaf: no DB, no zod — schemas in sanitize.ts
 * and the api-schemas wrap these; components import them directly.
 * Patterns studied, never copied: libphonenumber's E.164 canonical
 * form (a full phone library is overkill for one canonical shape),
 * WHATWG URL parsing for links, Unicode bidi-control stripping
 * (UAX #9 explicit controls have no place in a stored name).
 */

/** Arabic-Indic (٠-٩) and Extended Arabic-Indic/Persian (۰-۹) → Latin. */
export function normaliseAllDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

/**
 * Invisible / bidi-control characters: zero-width space/joiner
 * marks, word joiner, soft hyphen, BOM, and the explicit bidi
 * embeddings/overrides/isolates (U+202A–202E, U+2066–2069) plus
 * LRM/RLM. Pasted from WhatsApp they ride along invisibly; stored,
 * a bidi override can visually reorder a name on the door list —
 * spoofing, not formatting. ZWJ (U+200D) is KEPT: it joins emoji
 * sequences and Persian/Arabic-script words legitimately.
 */
const INVISIBLE_OR_BIDI =
  /[\u00AD\u180E\u200B\u200C\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;

export function stripInvisible(text: string): string {
  return text.replace(INVISIBLE_OR_BIDI, "");
}

/**
 * Canonical phone, E.164-shaped ("+201001234567"), or null.
 * Egyptian shapes a host/guest actually types — 0100…, +20 100…,
 * 0020…, bare 20100…, Arabic-Indic digits, spaces/dashes/parens/
 * dots from a WhatsApp paste — all land on the ONE canonical form,
 * so storage and the resend lookup compare equal. Egyptian
 * landlines (02/03… + 7–8 digits) canonicalize the same way.
 * Other countries: an explicit + or 00 prefix with 7–15 digits.
 * Letters (including "ext") refuse — dropping them would store a
 * number the human did not write.
 */
export function canonicalPhone(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = stripInvisible(normaliseAllDigits(raw)).trim();
  if (!cleaned || /[^\d+\s().-]/.test(cleaned)) return null;
  const plus = cleaned.startsWith("+");
  const digits = cleaned.replace(/\D/g, "");
  if (!digits) return null;
  // Egyptian mobile: 01[0125] + 8 digits, in any prefix dress
  // (9-digit subscriber accepted too — legacy stored numbers and
  // pre-renumbering shapes canonicalize instead of orphaning).
  const egMobile = (d: string): string | null =>
    /^1[0125]\d{7,8}$/.test(d) ? `+20${d}` : null;
  if (plus || digits.startsWith("00")) {
    const intl = plus ? digits : digits.slice(2);
    if (intl.startsWith("20")) {
      // "+20 0100…" — trunk 0 kept after the country code, a very
      // common Egyptian paste shape; it is the same number.
      const national = intl.slice(2).replace(/^0/, "");
      const mobile = egMobile(national);
      if (mobile) return mobile;
      // Egyptian landline after the country code: 2/3 + 7–8 digits.
      if (/^[23]\d{7,8}$/.test(national)) return `+20${national}`;
      return null;
    }
    return intl.length >= 7 && intl.length <= 15 ? `+${intl}` : null;
  }
  if (digits.startsWith("0")) {
    const mobile = egMobile(digits.slice(1));
    if (mobile) return mobile;
    if (/^0[23]\d{7,8}$/.test(digits)) return `+20${digits.slice(1)}`;
    return null;
  }
  // Bare international Egyptian (20100…), as WhatsApp shows it.
  if (digits.startsWith("20")) return egMobile(digits.slice(2));
  return null;
}

/**
 * Entry code as typed at the door / in resend: case, spaces,
 * missing dashes and Arabic-Indic digits are the same code
 * ("qw xr٩٥ pp" → "QW-XR95-PP"). Anything else refuses — the old
 * strip-everything transform could turn junk into a DIFFERENT
 * valid-looking code instead of saying "check the code".
 */
export function normalizeEntryCode(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const compact = stripInvisible(normaliseAllDigits(raw))
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, "");
  const m = compact.match(/^([A-Z]{2})([A-Z0-9]{4})([A-Z0-9]{2})$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Door PIN as typed: Arabic-Indic digits and stray spaces are the
 * same PIN the host set. Letters refuse. Length is the caller's
 * rule (set: 4–8; door: whatever was set). */
export function normalizePin(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const compact = stripInvisible(normaliseAllDigits(raw)).replace(/\s+/g, "");
  return /^\d+$/.test(compact) ? compact : null;
}

/**
 * A link a host pastes (maps, gift registry): bare domain or short
 * link ("maps.app.goo.gl/…") gains https://, http:// upgrades to
 * https:// (the platform's https-only rule, met by normalization
 * instead of a refusal the host cannot act on), surrounding
 * whitespace/invisibles from the paste drop. Refused: non-web
 * schemes (javascript:, data:, file:…), credentials in the URL
 * (user:pass@ — a phishing shape, never a maps link), a bare word
 * with no dot, and anything the URL parser cannot read.
 */
export function normalizeHttpsUrl(raw: string): string | null {
  if (typeof raw !== "string") return null;
  let value = stripInvisible(raw).trim();
  if (!value || /\s/.test(value)) return null;
  if (/^http:\/\//i.test(value)) value = `https://${value.slice(7)}`;
  else if (!/^https:\/\//i.test(value)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null; // other scheme
    value = `https://${value.replace(/^\/+/, "")}`;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * A count typed as text (seat cap and friends): Arabic-Indic
 * digits, comma / Arabic thousands separator (٬), spaces, and a
 * trailing ".0" a spreadsheet paste carries. A real decimal
 * (10.5), a negative, or exponent notation refuses — a count is
 * never rounded or reinterpreted silently. (A native
 * type="number" input swallows Arabic digits into "" — callers
 * use text + inputMode="numeric" with this parser instead.)
 */
export function parseCountInput(raw: string): number | null {
  if (typeof raw !== "string") return null;
  const cleaned = stripInvisible(normaliseAllDigits(raw))
    .trim()
    .replace(/[,٬\s]/g, "")
    .replace(/٫/g, ".");
  const m = cleaned.match(/^(\d+)(?:\.0+)?$/);
  if (!m) return null;
  const value = Number(m[1]);
  return Number.isSafeInteger(value) ? value : null;
}

/**
 * Date-time as typed/sent: Arabic-Indic digits, unpadded parts,
 * a space instead of "T", and a 12-hour clock with AM/PM or the
 * Arabic ص/م (صباحًا/مساءً) all normalize to the ISO-ish shape
 * isRealDateTime then judges. This only reshapes — an impossible
 * date (Feb 30) still refuses downstream, never rolls forward.
 * A value it cannot reshape returns digit-normalized as-is, so
 * the caller's validity check refuses it with the calm message.
 */
export function normalizeDateTimeInput(raw: string): string {
  if (typeof raw !== "string") return "";
  let value = stripInvisible(normaliseAllDigits(raw)).trim();
  let meridiem: "am" | "pm" | null = null;
  const mer = value.match(/\s*(AM|PM|صباحًا|صباحا|مساءً|مساء|ص|م)\.?$/i);
  if (mer) {
    const tag = mer[1].toLowerCase();
    meridiem = tag === "am" || tag.startsWith("ص") ? "am" : "pm";
    value = value.slice(0, mer.index).trim();
  }
  const m = value.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?(Z|[+-]\d{2}:?\d{2})?$/,
  );
  if (!m) return value;
  const [, y, mo, d, h, mi, s, zone] = m;
  const pad = (n: string) => n.padStart(2, "0");
  if (h === undefined) return `${y}-${pad(mo)}-${pad(d)}`;
  let hour = Number(h);
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  const time = `${pad(String(hour))}:${mi}${s ? `:${s}` : ""}`;
  return `${y}-${pad(mo)}-${pad(d)}T${time}${zone ?? ""}`;
}

/**
 * Digits for a wa.me link (E.164 without the plus), or null when
 * the stored phone cannot be dialed internationally. The old
 * replace(/\D/g) turned a local "0100…" into wa.me/0100… (dead —
 * WhatsApp needs the country code) and Arabic-Indic digits into
 * an empty number.
 */
export function whatsappDigits(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const canonical = canonicalPhone(phone);
  return canonical ? canonical.slice(1) : null;
}

/**
 * Strict calendar check: Date.parse alone rolls an impossible
 * date forward silently ("2027-02-30" becomes 2 March). Parse
 * the components and round-trip them, so an impossible date is
 * refused, never turned into a different day. (Moved here from
 * sanitize.ts, which re-exports it, so pure client leaves can
 * judge dates without pulling zod in.)
 */
export function isRealDateTime(v: string): boolean {
  const m = v.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/,
  );
  if (!m) return false;
  const [, y, mo, d, h = "0", mi = "0", sec = "0"] = m;
  const dt = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(sec));
  return (
    dt.getFullYear() === Number(y) &&
    dt.getMonth() === Number(mo) - 1 &&
    dt.getDate() === Number(d) &&
    dt.getHours() === Number(h) &&
    dt.getMinutes() === Number(mi)
  );
}

/** The stored phone form: canonical when it parses (every shape a
 * human types lands on one value), otherwise the host's text kept
 * whole up to 32 chars — never silently truncated at 20, which
 * used to cut a formatted paste into a number nobody could match. */
export function storedPhone(phone: string | null | undefined): string | null {
  if (!phone || !phone.trim()) return null;
  const fallback = stripInvisible(phone).replace(/<[^>]*>/g, "").trim().slice(0, 32);
  return canonicalPhone(phone) ?? (fallback || null);
}
