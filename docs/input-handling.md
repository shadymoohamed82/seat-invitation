# Input handling — every text-ish input, one rule

Rule (all-inputs slice C): **normalize what a human plainly meant,
refuse calmly what is truly invalid, never silently corrupt.**
No rounding a decimal count, no stripping junk out of a code until
it becomes a different code, no rolling Feb 30 into March, no
truncating a pasted phone into a number nobody can match.

One leaf owns the shapes: `src/lib/shared/input-normalize.ts`
(client-safe, no zod/DB). Schemas in `src/lib/sanitize.ts` and
`src/lib/shared/api-schemas/*` wrap it; components import it
directly. Proof: `tests/input-handling.test.ts`.

## Matrix

| Input | Accepted shapes | Normalization | Refusal (calm, plain) |
|---|---|---|---|
| Guest phone (set-phone, import storage, resend lookup) | `0100…`, `+20 100…`, `+20 0100…` (trunk 0 kept), `0020…`, bare `20100…`, Egyptian landline `02/03…`, other countries with `+`/`00`, spaces/dashes/parens/dots, Arabic-Indic `٠١٠٠…` and Persian digits, WhatsApp paste | One canonical E.164 form (`+201001234567`) stored; resend compares canonical on **both** sides, so legacy rows in any dress match; wa.me links dial canonical digits (local `0100…` used to build a dead `wa.me/0100…`, Arabic digits an empty one) | Letters (incl. `ext`), too short/long, unknown Egyptian prefix → set-phone refuses with a plain sentence; resend answers the same 404 as a wrong number (no malformed/wrong oracle). Import rows keep an unparseable phone whole (≤32 chars, never truncated at 20) for the host to fix |
| Entry code (door typed code, resend) | Lower case, spaces, missing dashes, underscores, Arabic-Indic digits (`qw xr٩٥ pp`) | `QW-XR95-PP` canonical everywhere (schema, door pre-check `isEntryCodeFormat`, resend lookup + rate-limit scope) | Anything else refuses — the old strip-everything transform could turn junk into a *different* valid-looking code |
| Door PIN (set in Settings, typed at door) | Latin or Arabic-Indic digits, stray spaces | Same PIN either keyboard, at set, hash, and door compare (incl. legacy plaintext rows) | Non-digits, or not 4–8 digits when setting |
| Recovery / reset code | Lower case, spaces/dashes optional, Arabic-Indic digits for the code's digits | Hash of the canonical form | Wrong code: same refusal, no hint which half |
| Host secret / management link paste | Full link, raw secret, WhatsApp-wrapped paste with spaces/newlines inside, invisible marks | Secret extracted, whitespace/invisibles dropped (the secret itself contains none) | Not 43-char base64url after extraction |
| Maps / gift-registry link | `https://…`, bare short link `maps.app.goo.gl/…`, `www.…`, `http://…`, surrounding whitespace/invisibles | Gains/upgrades to `https://`, stored normalized; legacy stored bare/http links normalize on read (directions button) | `javascript:`/`data:`/`file:`/any non-web scheme, credentials in URL (`user:pass@`), bare word with no dot, internal spaces |
| Event date / numbers deadline / hall start time | ISO, `datetime-local`, space instead of `T`, unpadded parts, Arabic-Indic digits, 12-hour `7:05 PM` / `٧:٠٥ م` (ص/م, صباحًا/مساءً) | One ISO-ish shape, then a strict calendar round-trip | Feb 30 and friends refuse (never roll into March — the deadline previously used `Date.parse` only and did roll); past date on create / moved-to-past in Settings refuses calmly, unmoved past date still saves (month-later rule) |
| Count typed as text (seat cap) | `100`, `١٠٠`, `1,000`, `١٬٠٠٠`, `10.0` from a spreadsheet paste | Integer; text input + numeric keypad (native `type="number"` swallows Arabic digits into `""` — it silently *cleared* the cap) | `10.5`, negative, exponent, letters → value reverts, nothing patched (never rounded). Empty = no cap, explicitly |
| Names (guest, event, deputy, walk-in, resend) | Unicode, Arabic, emoji beside a real name, extra spaces | Markup stripped, whitespace collapsed, bidi overrides/isolates + invisible marks stripped (a stored U+202E can visually reorder a name on the door list — spoofing, not formatting; ZWJ kept for emoji/Arabic-script joining). Resend name compares folded (ة/ه, ي/ى, diacritics, case) — the code/phone stays the proof; two guests matching phone+folded name = ambiguous, neither link handed out | Only spaces / only invisibles / only emoji-punctuation (no letter or number), over 120 chars |
| Free text (note, answers, invite text, questions) | Any prose within cap | `cleanText`: markup, control chars, bidi/invisibles stripped (custom-question answers previously stored raw) | Over cap refuses with the cap named; never silent truncation at the schema layer |
| Email (account, team invite) | Upper case, surrounding spaces/invisibles, plus-addressing (`dana+wedding@…`) | Trim + lower-case before format check, one stored form (team invites previously stored as typed) | Internal spaces, missing dot/domain → plain sentence |
| AI describe / chat message | Any text ≤ 2000 chars | Trimmed | Whitespace-only is empty (previously passed `min(1)` and could burn quota); over cap refuses calmly |
| Search / filter (guest list) | Arabic ة/ه, ي/ى, hamza forms, diacritics, tatweel, Persian ی/ک, Arabic-Indic digits, phone fragments in any prefix dress, Latin diacritics/case | Search-key folding only; displayed names never altered | — (already excellent before this slice; verified, untouched) |
| JSON / API bodies | Any well-formed body within caps | Zod schemas are the one runtime validator + OpenAPI source | Malformed JSON → 400 `INVALID_JSON`; oversized → 413 before buffering (12 MB bounded read, chunked cut mid-stream); schema failure → 400 `VALIDATION_FAILED` with the field's plain message; unknown keys dropped (strict where mass-assignment matters) |
| Organizer contact (WhatsApp/email) | Free text by design ("never format-guessed" — display only, no link is built from it) | Cleaned, capped | Over 120 chars. Deliberately not canonicalized: guessing a format for a display string would corrupt what the organizer wrote |
| Password | 12–128 chars, any script | **Never** normalized — spaces and case are the password | Too short/long, plain sentence |

## Deliberately not done

- **Arabic-keyboard letter mapping for codes** (typing `QW` on an
  Arabic layout produces Arabic letters): guessing QWERTY positions
  could turn one code into another; refused calmly instead.
- **Party-size review input** (`GuestReviewSection`, import-adjacent,
  another slice's surface): still `type="number"`; `parseCountInput`
  is ready for it. Same for operator price/minutes fields (internal
  surface).
- **Free-text programme/doors times** (`"7 PM"`, `"بعد العشاء"`):
  display prose by design, not parsed instants — left as written.
- **Internationalized email** (Arabic letters in the address):
  accepted as-is by the format check, never digit-converted —
  converting `١` to `1` would address a different mailbox.
- Client-side EN/AR wording for the new server refusals rides the
  existing error-code/dictionary path (`VALIDATION_FAILED`); the
  server sentences above are the developer-facing text, as with
  every other schema message.
