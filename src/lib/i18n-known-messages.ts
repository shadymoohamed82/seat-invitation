/**
 * Known English producer messages translated at render time
 * (agentic8 slice D; extracted verbatim from i18n-core for the
 * file-size ratchet). Imports the Dict TYPE only — erased at
 * compile time, so no runtime cycle back into i18n-core and no
 * import-time construction; i18n-core re-exports
 * translateKnownMessage so the public surface is unchanged.
 */
import type { Dict } from "./i18n-core";

/**
 * Messages produced in English OUTSIDE the dictionary, translated at
 * render time (v1.3.1).
 *
 * Three producers write plain English strings that used to reach the
 * screen untouched: the guest-list parser (row warnings), the server
 * (skipped-row reasons, general-link registration errors, photo-upload
 * errors) and the photo validator/resizer on the device. Changing
 * those producers to return keys would change their contracts and
 * their tests, so instead this table translates each KNOWN English
 * string to the dict entry that says the same thing — the UI never
 * shows the English original. An unknown string is handled by
 * the wrapper below: in the English UI it is returned as-is (it is already
 * English), but in the Arabic UI it would read as untranslated English, so
 * the generic in-language message is shown instead — the clue itself stays
 * in the server logs. Keep this table in step with the producers: if a
 * producer gains a new message, add its translation here
 * (tests/language-purity.test.ts fails otherwise).
 */
function translateKnown(text: string, dict: Dict): string | null {
  switch (text) {
    // Guest-list parser (src/lib/shared/parse-guest-list.ts).
    case "Could not read a name from this line.":
      return dict.warnNoName;
    case "This line is only a number — no name found.":
      return dict.warnOnlyNumber;
    case "Name looks too short — please check it.":
      return dict.warnShortName;
    case "Party size 0 doesn't make sense — counted as 1 seat.":
      return dict.warnPartyZero;
    case "Party size over 20 — capped at 20 seats.":
      return dict.warnPartyCap;
    case "This name appears more than once — check it isn't the same guest twice.":
    case "This phone number appears more than once — check it isn't the same guest twice.":
      return dict.warnDuplicateName;
    // Guest-file refusals + file-level warnings (all-inputs B).
    case "Guest file is empty.":
      return dict.fileEmpty;
    case "Guest file expands too large to import safely.":
      return dict.fileExpands;
    case "Unsupported guest file format: expected a spreadsheet (.xlsx, .xls, .xlsb, .ods), CSV, TSV or a text list.":
      return dict.fileUnsupported;
    case "That file is damaged and could not be read.":
      return dict.fileDamaged;
    case "No guests found in that file — check it holds the guest list.":
      return dict.fileNoGuests;
    case "That workbook is password-protected. Remove the password, or export it as CSV, and try again.":
      return dict.filePassword;
    case "That is an Apple Numbers file, which we cannot read yet. In Numbers, export it as Excel (.xlsx) or CSV and try again.":
      return dict.fileNumbers;
    case "That is a PDF file, not a guest list. Export the list as a spreadsheet or CSV and try again.":
      return dict.filePdf;
    case "That is a photo, not a guest list. Choose a spreadsheet, CSV or text file instead.":
      return dict.fileIsPhoto;
    case "Guest file has too many rows (limit 10,000). Split the list and import in parts.":
      return dict.fileTooManyRows;
    case "This file has more than one sheet with guests — only the first was read. Import the other sheets separately.":
      return dict.warnExtraSheets;
    case "Some columns or very long cells were cut to fit — check the imported rows.":
      return dict.warnFileCut;
    case "Too many rows — only the first 10,000 lines were read. Paste the rest separately.":
      return dict.warnPasteCap;
    case "This name looks like a spreadsheet formula — check it before saving.":
      return dict.warnFormulaName;
    case "The seats value could not be read — counted as 1 seat.":
      return dict.warnSeatsUnreadable;
    // Guest import, skipped rows (src/app/api/events/[id]/guests/route.ts).
    case "Name is too long — at most 120 characters":
      return dict.guestNameTooLong;
    // Step 4 (integration round): the organizer-profile save
    // (src/lib/organizer-profiles.ts + the sanitize.ts meal
    // schemas). The PUT route returns these zod messages verbatim
    // in `error`, and the profile editor renders them through
    // translateKnownMessage — without a case here the Arabic UI
    // would show the generic error instead of the reason. Count:
    // 15 distinct messages reach the client this way; "Name is too
    // long" above was already covered, the other 14 are new here.
    // The profile name-script messages are the same English
    // sentences as mealNameEnScript / mealNameArScript, so they
    // reuse those entries (the English UI passes them through
    // unchanged via the dict-value guard; the case is what the
    // Arabic UI needs).
    case "The brand colour must be a hex colour like #C9A227":
      return dict.profileColourHex;
    case "That colour is too dark on black — pick a brighter accent":
      return dict.profileColourLow;
    case "The English name must use English letters — Arabic text would show up in the English invitation.":
      return dict.mealNameEnScript;
    case "The Arabic name must use Arabic letters — English text would show up in the Arabic invitation.":
      return dict.mealNameArScript;
    case "Contact is too long — at most 120 characters":
      return dict.profileContactTooLong;
    case "Logo is too large — at most 400,000 characters":
      return dict.profileLogoTooLargeServer;
    case "Logo must be an image data URL":
      return dict.profileLogoNotDataUrl;
    case "That default hall could not be found — pick it from the list.":
      return dict.profileDefaultHallNotFound;
    case "A meal option needs a name":
      return dict.mealOptionNeedsName;
    case "A meal option is too long — at most 40 characters":
      return dict.mealOptionTooLong;
    case "The English meal name must use English letters — Arabic text would show up in the English invitation.":
      return dict.mealOptionEnScript;
    case "An Arabic meal name is too long — at most 40 characters":
      return dict.mealOptionArTooLong;
    case "The Arabic meal name must use Arabic letters — English text would show up in the Arabic invitation.":
      return dict.mealOptionArScript;
    case "Too many meal options (max 8)":
      return dict.mealOptionsTooMany;
    // Step 4, server-side logo gates (src/lib/shared/organizer-logo-server.ts):
    // the dimension / type / unreadable refusals use the editor's
    // own dict sentences verbatim, so the same entries translate
    // them back in both languages.
    case "That logo is too small — at least 256 px on the short side, or it turns blurry.":
      return dict.profileLogoTooSmall;
    case "That logo is too wide or too tall to read as a mark — a square-ish image works best.":
      return dict.profileLogoTooWide;
    case "That file is not an image. Choose a PNG, JPG, WebP or SVG file.":
      return dict.profileLogoWrongType;
    case "That image could not be read. Try another file.":
      return dict.profileLogoUnreadable;
    case "The name is empty or unreadable after removing markup — fix it on the review screen.":
      return dict.skippedNameReason;
    // Demo template-save refusal (POST /api/templates, Wave 1 slice 3):
    // the 400's message becomes the dashboard's inline notice.
    case "Templates cannot be saved from the demo event.":
      return dict.templatesDemoRefusal;
    // General-link registration (src/features/guests/guests.ts).
    case "General link is closed for this event":
      return dict.generalLinkClosedWhy;
    case "This event is full":
      return dict.eventFull;
    case "Event not found":
      return dict.invalidLinkWhy;
    // Venue photo (src/lib/photo.ts, src/app/api/venues/[id]/photo/route.ts).
    case "No photo was uploaded. Choose a JPG, PNG or WebP image.":
      return dict.photoNoUpload;
    case "That file is not a photo. Please choose a JPG, PNG or WebP image.":
    case "That file is not a photo. Please upload a JPG, PNG or WebP image.":
      return dict.photoNotPhoto;
    case "That photo is over 5 MB. Please choose a smaller one.":
    case "That photo is too large. Please choose a smaller one.":
      return dict.photoTooBig;
    case "That photo is too big (over 2 MB). Please choose a smaller one.":
      return dict.photoTooBigServer;
    case "Could not process this photo.":
      return dict.photoProcessFailed;
    // All-inputs A: empty / bomb-size photo refusals and the raised
    // logo source cap. No new dict keys (dicts at cap): Arabic gets
    // the existing calm sentence, English keeps the precise one.
    case "That photo file is empty. Please choose another one.":
      return dictIsArabic(dict) ? dict.photoNotPhoto : text;
    case "That photo is too large to open here. Please choose a smaller one.":
      return dictIsArabic(dict) ? dict.photoTooBig : text;
    case "That file is over 25 MB. Choose a smaller one.":
      return dictIsArabic(dict) ? dict.profileLogoTooBig : text;
    // Custom venue (v2.3): the description parser + the generator.
    case "That description is too long — at most 500 characters.":
      return dict.venueDescTooLong;
    case "No dance floor fits with this many tables.":
      return dict.noDanceFloorNote;
    // v2.24 (F34): the draw-failure notice itself — the title, the
    // generic why and the action. drawHall stores these in English
    // and the render sites translate them (see translateKnownMessage
    // + StepReview / EventDetails / StepDescribe), so switching
    // language after a failed draw re-translates the notice instead
    // of leaving the English strings on screen.
    case "We couldn't draw that hall":
      return dict.customDrawFailed;
    case "Check the numbers — the hall may be too big for this version, or the long tables may not fit beside the round ones.":
      return dict.customDrawFailedWhy;
    case "Change the numbers below and draw again.":
      return dict.customDrawFailedNext;
    // v2.5 (A1): the hall generator's refusal reasons.
    case "Round tables hold 6 to 12 seats.":
      return dict.hallRoundSeats;
    case "Long tables hold 8 to 20 seats.":
      return dict.hallLongSeats;
    case "VIP tables must be between 0 and 4.":
      return dict.hallVipRange;
    case "Dance floor must be on or off.":
      return dict.hallDanceFloorBool;
    case "A hall needs at least one table.":
      return dict.hallNeedsTable;
    case "There are more VIP tables than round tables.":
      return dict.hallVipMore;
    case "Long tables do not fit beside 17 or more round tables — the five columns fill the room. Use 16 round tables or fewer, or drop the long tables.":
      return dict.hallLongNoFit17;
    case "Only one long table fits beside 9 to 16 round tables — it lies along the bottom of the hall. Use 8 round tables or fewer for more long tables, or keep just one.":
      return dict.hallLongOneOnly;
    case "Seat and meal changes closed at the venue-numbers deadline — ask the host to change them for you":
      return dict.frozenChange;
    case "That table holds a guest you must not sit with — please pick another table, or ask the host":
      return dict.keepApartRefusal;
    case "That seat is kept free for a guest who asked for step-free access — please pick another seat":
      return dict.accessibleHeld;
    case "That recovery code does not match this event — check it and try again, or ask your helper for the management link.":
      return dict.recoveryCodeWrong;
    case "That meal is not on this event's menu — please choose one of the listed meals.":
      return dict.mealNotOnMenu;
    case "The photo did not show any tables clearly — try a photo taken from the entrance, with the whole room in one shot, or describe the hall instead.":
      return dict.visionUnavailable;
    case "That photo could not be read — choose a JPG, PNG or WebP image.":
      return dict.photoNotPhoto;
    case "No invitation matches those details — check the name and entry code, or ask the host for your link.":
      return dict.resendNoMatch;
    case "Those long tables are too tall to stack two on one side — use fewer seats per long table (18 or fewer fits two per side), or fewer long tables.":
      return dict.hallLongTooTall;
    // v2.28: the new validateHallSpec reasons.
    case "Those long tables are too tall to stand four rows deep — use 8 seats per long table (four rows of 10-seat tables do not fit), or fewer long tables.":
      return dict.hallLongTooTallFourRows;
    case "Those long tables are too tall to stack three or more on one side — use fewer seats per long table, or fewer long tables.":
      return dict.hallLongTooTallThree;
    case "Square tables hold 4 to 8 seats.":
      return dict.hallSquareSeats;
    case "Oval tables hold 6 to 10 seats.":
      return dict.hallOvalSeats;
    case "Oval tables need room to breathe — with ovals in the hall, 15 tables fit at most (3 columns). Use fewer tables, or drop the ovals.":
      return dict.hallOvalBreathe;
    case "Long tables hold 8 to 20 seats, an even number.":
      return dict.hallLongSeatsEven;
    // v2.24 (small fixes): the head-table / table-group / clearing
    // refusal reasons — exact validateHallSpec strings.
    case "A head table leaves room for 20 round tables at most — use fewer round tables, or drop the head table.":
      return dict.hallHeadMax;
    case "A head table holds 8 to 20 seats.":
      return dict.hallHeadSeats;
    case "Table groups must list at least one group.":
      return dict.hallGroupEmpty;
    case "Each table group must hold 1 to 30 tables.":
      return dict.hallGroupCount;
    case "A dance-floor clearing needs a dance floor — turn the dance floor on first.":
      return dict.hallClearingNeedsFloor;
    case "The centre clearing fits halls of 9 to 12 round tables — with 8 or fewer the dance floor already fits, and with 13 or more the room is too full to clear.":
      return dict.hallClearingRange;
    default:
      // v2.5 (A1): three refusal reasons carry numbers baked in —
      // match them by shape and rebuild from the dictionary, so the
      // Arabic UI shows Arabic instead of the English sentence.
      if (/^Guest file is too large: \d+ bytes \(limit \d+\)\.$/.test(text)) {
        return dict.fileTooBig;
      }
      const roundRange = text.match(
        /^Round tables must be between 0 and (\d+)\.$/,
      );
      if (roundRange) {
        return dict.hallRoundRange.replace("{max}", roundRange[1]);
      }
      const longRange = text.match(/^Long tables must be 0 to (\d+)\.$/);
      if (longRange) {
        return dict.hallLongRange.replace("{max}", longRange[1]);
      }
      const squareRange = text.match(
        /^Square tables must be between 0 and (\d+)\.$/,
      );
      if (squareRange) {
        return dict.hallSquareRange.replace("{max}", squareRange[1]);
      }
      const ovalRange = text.match(
        /^Oval tables must be between 0 and (\d+)\.$/,
      );
      if (ovalRange) {
        return dict.hallOvalRange.replace("{max}", ovalRange[1]);
      }
      // v2.28: the per-table seat limit — "Table T-01 must hold 4
      // to 8 seats." The label is data (same in both languages);
      // the numbers are rebuilt from the dictionary.
      const tableSeats = text.match(
        /^Table (.+) must hold (\d+) to (\d+) seats\.$/,
      );
      if (tableSeats) {
        return dict.tableSeatsRange
          .replace("{label}", tableSeats[1])
          .replace("{min}", tableSeats[2])
          .replace("{max}", tableSeats[3]);
      }
      // v2.28: the long-table even-count reason — "Long table T-03
      // needs an even seat count — seats run down both sides."
      const longEven = text.match(
        /^Long table (.+) needs an even seat count — seats run down both sides\.$/,
      );
      if (longEven) {
        return dict.longTableEvenSeats.replace("{label}", longEven[1]);
      }
      // v2.28: the custom-layout gate prefixes — translate the
      // reason inside and keep the prefix in-language. An unknown
      // inner reason (e.g. an overlap at a pixel width) stays
      // untranslated, so the whole string falls back to the generic
      // error in Arabic, exactly as before.
      const cannotDraw = text.match(/^This hall cannot be drawn — (.+)$/);
      if (cannotDraw) {
        const inner = translateKnown(cannotDraw[1], dict);
        if (inner !== null) {
          return dict.hallCannotDraw.replace("{reason}", inner);
        }
      }
      const doesNotFit = text.match(/^This hall does not fit — (.+)$/);
      if (doesNotFit) {
        const inner = translateKnown(doesNotFit[1], dict);
        if (inner !== null) {
          return dict.hallDoesNotFit.replace("{reason}", inner);
        }
      }
      const tooMany = text.match(
        /^This version draws up to (\d+) seats — this hall would have (\d+)\. Use fewer tables or fewer seats per table\.$/,
      );
      if (tooMany) {
        return dict.hallTooManySeats
          .replace("{max}", tooMany[1])
          .replace("{total}", tooMany[2]);
      }
      // Vision count clamp (full-team round, Phase 2, feature #1):
      // "Your photo showed 10 long tables — the hall holds at most
      // 8, so we kept the 8 clearest. Left out: … . If your hall
      // really has more than 8, add the rest in the editor. Check
      // this one." The dropped list ({dropped}) is model vocabulary
      // (position + confidence) and stays English in both languages,
      // like the vision notes. NOTE: the review screen renders
      // vision warnings raw today (StepReview.tsx) — this case makes
      // the warning translatable wherever translateKnownMessage is
      // applied; the one-line render-site change is recorded in the
      // coordinator's report, not made here.
      const longClamp = text.match(
        /^Your photo showed (\d+) long tables — the hall holds at most (\d+), so we kept the (\d+) clearest\. Left out: (.+)\. If your hall really has more than (\d+), add the rest in the editor\. Check this one\.$/,
      );
      if (longClamp) {
        return dict.visionLongCountClamp
          .replace("{shown}", longClamp[1])
          .replaceAll("{max}", longClamp[2])
          .replace("{kept}", longClamp[3])
          .replace("{dropped}", longClamp[4]);
      }
      // All-inputs A: format-naming refusals. English names the
      // format and the next step; Arabic gets the existing calm
      // dictionary sentence (no new keys — dicts at cap).
      if (/^That [A-Z0-9 ]+ file can't be opened here\. Please export it as JPG or PNG first\.$/.test(text)) {
        return dictIsArabic(dict) ? dict.photoNotPhoto : text;
      }
      if (/^That (HEIC|HEIF|TIFF|AVIF) photo could not be opened in this browser\. Please export it as JPG or PNG and try again\.$/.test(text)) {
        return dictIsArabic(dict) ? dict.photoProcessFailed : text;
      }
      return null;
  }
}

/**
 * Whether this dictionary is the Arabic one (v2.23, F34): the
 * translator only has the dict, not the language, so the Arabic
 * script in a known key tells it.
 */
function dictIsArabic(dict: Dict): boolean {
  return /[\u0600-\u06FF]/.test(dict.loading);
}

export function translateKnownMessage(text: string, dict: Dict): string {
  // v2.24 (F34): a string that is ALREADY a value in the current
  // dictionary is in-language — pass it through unchanged. The
  // render sites now translate stored errors at render time, and
  // most stored errors were translated when they were set; without
  // this guard an Arabic reason would fall through to the generic
  // message below (it matches no English pattern).
  if (Object.values(dict).includes(text)) return text;
  const translated = translateKnown(text, dict);
  if (translated !== null) return translated;
  // v2.5 (B): the parser joins several warnings into one string
  // ("Party size 0… This name appears…") — translate it sentence
  // by sentence, but only when EVERY sentence is known: a half
  // translated warning still leaks English into the Arabic UI.
  if (text.includes(". ")) {
    const parts = text.split(/(?<=\.) /);
    if (parts.length > 1) {
      const translatedParts = parts.map((p) => translateKnown(p, dict));
      if (translatedParts.every((t): t is string => t !== null)) {
        return translatedParts.join(" ");
      }
    }
  }
  // v2.23 (F34): an unknown server message is already English, so
  // the English UI shows it as-is — but in the Arabic UI it would
  // surface as untranslated English. Show the generic in-language
  // message instead; the original stays in the server logs.
  return dictIsArabic(dict) ? dict.error : text;
}
