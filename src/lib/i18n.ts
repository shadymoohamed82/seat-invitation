/**
 * Bilingual UI — English (primary) + Arabic, full RTL.
 *
 * BEST PRACTICE (researched): set `lang` and `dir` on <html> server-side
 * from the active locale (never in a useEffect — that paints LTR then
 * flips), and write spacing/position with Tailwind LOGICAL utilities
 * (ms-/me-/ps-/pe-/text-start), never physical ones (ml-/pl-/text-left).
 * Flex/grid rows flip automatically with dir. Numbers, codes and the QR
 * stay LTR (wrapped in dir="ltr" spans where they sit in Arabic text).
 */
export type Lang = "en" | "ar";

export const LANG_COOKIE = "seat-invitation-lang";

const en = {
  brand: "Seat Invitation",
  // v1.5 (P1-4): the home headline is the decided positioning, word for
  // word — "The invitation that seats itself."
  tagline: "The invitation that seats itself.",
  taglineSub:
    "Every guest picks their seat in seconds. The host watches the hall fill live. One event, one price.",
  // Guest counts on the home cards (v1.5 P1-7) — English has one plural.
  guestCountZero: "0 guests",
  guestCountOne: "1 guest",
  guestCountTwo: "2 guests",
  guestCountFew: "{count} guests",
  guestCountMany: "{count} guests",
  hostHome: "Host home",
  events: "Events",
  newEvent: "New event",
  noEvents: "No events yet. Create your first one.",
  // Home guidance (v2.2): a first-time host must see what to do first.
  homeGuideTitle: "How it works",
  homeGuideIntro:
    "Send each guest a beautiful invitation. They pick their seat in seconds. You watch the hall fill live.",
  homeGuideStep1: "Create your event",
  homeGuideStep2: "Import your guests",
  homeGuideStep3: "Send the links",
  homeGuideStep4: "Watch the hall fill",
  homeGuideStep5: "Check guests in at the door",
  exploreDemo: "Explore the demo as host",
  exploreDemoWhat:
    "Open the demo dinner's dashboard — no host link needed. Add guests, book seats, and try the door check-in.",
  createEvent: "Create event",
  chooseVenue: "Choose your venue",
  newEventStep: "New event — Step 1",
  eventName: "Event name",
  eventDate: "Date & time",
  continue: "Continue",
  venueNote: "The invitation and seat map will take this venue's look.",
  venuePhotoHint:
    "Optional — one photo of your venue. It is resized on your device first, then shown as a small thumbnail guests can tap.",
  addVenuePhoto: "Add a photo of the venue (optional)",
  // v1.5 (P2-1): was "Live dashboard" — the eyebrow already adds "· Live",
  // so it read "LIVE DASHBOARD · LIVE". The word now lives in one place.
  dashboard: "Dashboard",
  hallFillingUp: "The hall is filling up",
  // v2.4 (item 2): at zero check-ins "The hall is filling up" is a
  // lie — the dashboard says so plainly instead.
  noCheckInsYet: "No one has checked in yet",
  live: "Live",
  invited: "Invited",
  confirmed: "Confirmed",
  declined: "Declined",
  pending: "Pending",
  attendance: "Attendance",
  hallMap: "Hall map",
  free: "Available",
  booked: "Booked",
  vipReserved: "VIP reserved",
  yourSeat: "Your seat",
  meat: "Meat",
  vegetarian: "Vegetarian",
  stillWaiting: "Still waiting",
  // v1.5 (P1-5): "Still waiting" shows only the first 20 — say so, and
  // let the host see them all.
  showingOf: "Showing {shown} of {total}",
  showAll: "Show all",
  showLess: "Show less",
  remind: "Remind",
  reminded: "Reminder noted",
  guests: "Guests",
  importGuests: "Import guests",
  pasteList: "Paste your guest list",
  pasteHint:
    "One guest per line: name, optional seat count, optional group after |. Example: Sara — 2 | VIP",
  uploadExcel: "Upload an Excel file",
  parse: "Review list",
  reviewTitle: "Review before saving",
  saveGuests: "Save guests",
  name: "Name",
  partySize: "Seats",
  group: "Group",
  groupLabel: "Group",
  warning: "Needs attention",
  invitationLinks: "Invitation links",
  privatePerGuest: "Private per guest",
  generalLink: "One general link",
  generalLinkOpen: "General link is open",
  generalLinkClosed: "General link is closed",
  // What a guest sees when they open a general link that is no longer
  // open: say so BEFORE they type their name, not after they submit.
  // (v1.1 — the register form used to accept a name and then fail.)
  generalLinkClosedTitle: "This invitation link is closed",
  generalLinkClosedWhy:
    "The host switched this event to private invitations, or closed the general link.",
  generalLinkClosedNext: "Ask the host for your personal invitation link.",
  // What a general-link guest sees while waiting for the host to approve
  // them. The page updates by itself when they're approved (the live
  // version already counts approved guests). (v1.1)
  waitingApprovalTitle: "You're on the list",
  waitingApprovalWhy:
    "The host hasn't approved your invitation yet — this usually takes a moment.",
  waitingApprovalNext:
    "Keep this page open; it will update when you're approved. Or ask the host to approve you.",
  copyLink: "Copy link",
  copyCode: "Copy code",
  copied: "Copied",
  seatCap: "Seat cap for the general link",
  approve: "Approve",
  remove: "Remove",
  fromGeneralLink: "from general link",
  vip: "VIP",
  assignSeat: "Assign seat",
  // VIP, explained in one line: the host books FOR the guest in advance —
  // the guest's link never asks them to choose. (v1.1)
  vipWhat:
    "VIP — you reserve their seat for them. Their link only shows the reserved seat and asks them to confirm and choose a meal.",
  vipPickGuest: "Choose a guest to reserve a seat for",
  vipTapSeat:
    "Then tap a free gold seat on the map above — it will show as reserved on their invitation.",
  getSuggestions: "Get suggestions",
  swapSeats: "Swap seats",
  swapSeatsHint: "Pick two guests who already have seats, then swap them.",
  suggestions: "Seating suggestions",
  apply: "Apply",
  noSuggestions: "No suggestions right now.",
  checkIn: "Check-in",
  // Door check-in, explained in one line: what it is, when it happens,
  // and what the host does. A first-time host must get it at a glance —
  // "Check-in" on its own is jargon. (v1.1)
  doorCheckIn: "Door check-in",
  doorCheckInWhat:
    "On the day, guests show the QR card from their invitation at the door — you scan it with your phone to let them in.",
  checkInStep1: "The guest shows their QR card at the door",
  checkInStep2: "You scan it here, or type the entry code",
  checkInStep3: "You see their name and table — green means they're in",
  scanCamera: "Scan with camera",
  scanOrType: "Scan a QR or type the entry code",
  entryCode: "Entry code",
  checkInButton: "Check in",
  alreadyEntered: "Already entered",
  enteredAt: "Entered at",
  welcomeBack: "Welcome",
  unknownCode: "Unknown entry code",
  queuedOffline: "Saved offline — will sync when you're back online",
  pendingSync: "waiting to sync",
  syncNow: "Sync now",
  synced: "Synced",
  welcome: "Welcome",
  cordiallyInvited: "You are cordially invited",
  chooseYourSeat: "Choose your seat",
  cantMakeIt: "Can't make it?",
  pickYourSeat: "Pick your seat",
  // v1.5 (P1-6): the "The real place" eyebrow is gone — the map shows
  // the venue photo thumbnail when one exists, and nothing when not.
  confirmYourSeat: "Confirm your seat",
  almostThere: "Almost there",
  heldForYou: "Held for you",
  chooseYourMeal: "Choose your meal",
  anythingWeShouldKnow: "Anything we should know? — e.g. allergies",
  confirmBooking: "Confirm booking",
  changeSeat: "Change seat",
  youAreIn: "You are in",
  seeYouThere: "See you there",
  addToCalendar: "Add to Calendar",
  showAtDoor: "Show this card at the door",
  table: "Table",
  seat: "Seat",
  row: "Row",
  stage: "Stage",
  danceFloor: "Dance floor",
  entrance: "Entrance",
  longTable: "Long table",
  holdExpired: "Your hold expired — please pick a seat again",
  seatTaken: "That seat was just taken — please pick another",
  declinedTitle: "We'll miss you",
  declinedBody: "Thanks for letting us know. Your seat has been released.",
  undoDecline: "Actually, I'll come",
  registerName: "Your name, please",
  registerHint: "The host will see your name when you book.",
  registerButton: "Continue to your invitation",
  eventFull: "This event is full.",
  backToDashboard: "Back to dashboard",
  viewGuests: "Guests & links",
  settings: "Settings",
  mealOptions: "Meal options",
  linkMode: "Link mode",
  openGeneralLink: "Open the general link",
  closeGeneralLink: "Close the general link",
  yourReservedSeat: "Your seat is reserved",
  confirmMealOnly: "Just confirm and choose your meal.",
  loading: "Loading…",
  error: "Something went wrong. Please try again.",
  // Error notices — NN/g: every error says WHAT happened, WHY it
  // happened, and WHAT TO DO NEXT, in plain language, next to the thing
  // that failed. No bare "something went wrong".
  thePlace: "The place",
  viewPhoto: "Tap to see the place",
  hidePhoto: "Hide the photo",
  seatTakenTitle: "That seat was just taken",
  seatTakenWhy: "Another guest confirmed it a moment before you.",
  seatTakenNext: "Pick another gold seat — your invitation is still open.",
  holdExpiredTitle: "Your hold ran out",
  holdExpiredWhy:
    "A seat is held for 5 minutes. After that it goes back to the hall so other guests can take it.",
  holdExpiredNext: "Pick your seat again — it only takes a few seconds.",
  partyLimitTitle: "That is more seats than your invitation covers",
  partyLimitWhy: "Your invitation covers a fixed number of seats.",
  partyLimitNext: "Choose fewer seats, or ask the host for a bigger invitation.",
  // v2.4 (item 1): a party of N holds N seats before confirming — the
  // map shows the running count, so the guest knows where they stand.
  seatsHeldProgress: "{held} of {total} seats held",
  seatsHeldMore: "Tap another gold seat to hold {remaining} more",
  seatsHeldDone: "All seats held — confirm below",
  invalidLinkTitle: "This invitation link doesn't work",
  invalidLinkWhy: "The link may be mistyped, revoked by the host, or expired.",
  invalidLinkNext: "Ask the host to send you a fresh link.",
  // v2.4 (item 5): a guest opening a link to an event the host has
  // deleted must hear that plainly — not "An error occurred".
  eventDeletedTitle: "This event was deleted by the host",
  eventDeletedWhy: "The host deleted “{name}”. Your invitation no longer works.",
  rateLimitedTitle: "Too many tries — please wait a moment",
  rateLimitedWhy: "We slow down repeated tries to keep bookings fair.",
  rateLimitedNext: "Wait a few seconds and try again.",
  badFileTitle: "That file couldn't be read",
  badFileWhy:
    "It may be the wrong type or damaged. We accept Excel (.xlsx, .xls) and CSV files up to 5 MB.",
  badFileNext: "Check the file and try again, or paste the list as text instead.",
  offlineTitle: "You're offline",
  offlineWhy:
    "The check-in was saved on this device and will sync when you're back online.",
  offlineNext: "Keep checking guests in — nothing is lost.",
  unknownCodeTitle: "No guest has this code",
  unknownCodeWhy:
    "The code may be mistyped, or the guest may not be on this event's list.",
  unknownCodeNext: "Check the code on the guest's card and try again.",
  errorTitle: "Something went wrong",
  errorWhy: "We couldn't finish that. Nothing was saved.",
  errorNext: "Try again — if it keeps happening, refresh the page.",
  // v2.5 — held vs confirmed, shortfall, removed guests, door PIN,
  // invalid codes, camera errors, CSV, venue change, saved feedback.
  // v2.8 Wave 2 — door tool.
  doorTitle: "Door",
  doorProgress: "Arrived {arrived} / Expected {expected} — {pct}%",
  doorStillOutsideCount: "Still outside: {count}",
  doorScanQr: "Scan QR",
  doorTypeCode: "Type the entry code",
  doorGo: "Go",
  doorPinGateTitle: "Enter the door PIN",
  doorPinGateWhy: "This door is protected by a PIN the host set.",
  doorPinGateWrong:
    "Wrong PIN — this door PIN was set by the host. Ask the host for the door PIN.",
  doorPinSetMark: "PIN set",
  doorIn: "In — {time}",
  doorAlreadyIn: "Already in — entered {time}",
  doorPartySize: "Party of {n}",
  doorPartyWith: "Party of {n} — {name} + {rest}",
  doorMeal: "Meal: {meal}",
  doorUnknownCodeNext: "Check the code and try again, or search the name below.",
  doorSearchLabel: "Search by name or entry code",
  doorSearchPlaceholder: "Name or entry code",
  doorSearchNoResults: "No guest matches that name or code on this event.",
  doorNotComing: "Not coming — do not admit on this code",
  doorStillOutsideHeader: "Still outside — {count}",
  doorOfflineWaiting: "Offline — {n} scans waiting to sync",
  doorQueued: "Queued — will sync when Wi-Fi returns",
  doorFinishedTitle: "This event is finished",
  doorFinishedWhy:
    "The door is closed — this view is history now. Check-ins are no longer possible.",
  doorNoManage: "The door can't change guests, links or settings — ask the host.",
  doorAskHost: "Ask the host",
  doorSetupTitle: "Door setup",
  doorSetupStep1: "Set a door PIN",
  doorSetupStep2: "Open the door view on the door phone and test one scan",
  doorSetupStep3: "Tell the door team the PIN",
  doorSetupPinSet: "Door PIN is set",
  doorSetupPinNotSet: "No door PIN yet",
  doorSetupSettingsLink: "Set the door PIN in Settings",
  doorSetupOpenDoor: "Open the door view",
  doorArrivedList: "Arrived — {count}",
  doorGuestDetail: "Guest",
  seatHeldTitle: "That seat is held right now",
  seatHeldWhy:
    "Another guest is holding it — it frees up if they don't confirm within 5 minutes.",
  seatHeldNext: "Pick another gold seat, or wait a moment and try again.",
  partyShortfallTitle: "You held {held} of {party} seats",
  partyShortfallWhy:
    "Your invitation covers {party} seats and only {held} are held. Hold the rest, or tell us fewer of you are coming.",
  partyShortfallNext:
    "Pick the missing seats on the map, or choose how many are coming below.",
  comingCountLabel: "How many of you are coming?",
  comingCountHint: "Fewer than your invitation covers — the host will see the shortfall.",
  hostQuestionsTitle: "A few questions from the host",
  declineConfirmTitle: "Are you sure you can't make it?",
  declineConfirmBody:
    "Your seat will be released for someone else. Your link stays valid if you change your mind.",
  declineConfirmYes: "Yes, I can't make it",
  declineConfirmNo: "Keep my invitation",
  guestRemovedTitle: "This invitation was removed",
  guestRemovedWhy: "The host removed {guest} from “{event}”.",
  invalidHostLinkTitle: "This host link doesn't work",
  invalidHostLinkWhy:
    "The link may be mistyped, or it was replaced — ask the person who created the event for the current link.",
  seatStateHeld: "Held",
  checkinsStarted: "Check-ins have started",
  invalidCodeTitle: "That code doesn't look right",
  invalidCodeWhy:
    "Entry codes look like QW-XXXX-XX — two letters, four characters, two letters.",
  invalidCodeNext: "Check the code on the guest's card and type it again.",
  noCameraTitle: "No camera found",
  noCameraWhy: "This device has no camera — type the entry code instead.",
  cameraDeniedTitle: "Camera blocked",
  cameraDeniedWhy:
    "The browser blocked camera access — allow it in your browser settings, or type the entry code instead.",
  cameraErrorTitle: "The camera couldn't start",
  cameraErrorWhy: "Something went wrong with the camera — type the entry code instead.",
  entryCodePlaceholder: "QW-XXXX-XX",
  doorPinLabel: "Door PIN",
  doorPinHint:
    "Optional — when set, the door page asks for this PIN before checking anyone in.",
  doorPinPlaceholder: "4–8 digits",
  doorPinWrong: "Wrong PIN — try again.",
  notConfirmedTitle: "No confirmed booking",
  notConfirmedWhy:
    "This guest hasn't confirmed a seat yet — their code only works once they confirm.",
  notConfirmedNext: "Ask the guest to confirm from their invitation link first.",
  csvExport: "Download guest list (CSV)",
  phoneLabel: "Phone",
  phonePlaceholder: "WhatsApp number, e.g. +20 100 123 4567",
  guestRemovedNotice: "{name} was removed",
  guestRemovedUndo: "Undo",
  guestAnswers: "Answers",
  guestNote: "Note",
  removeGuestConfirm: "Remove {name}?",
  shortfallsTitle: "Fewer seats than invited",
  shortfallLine: "{name} — {booked} of {party} seats ({missing} short)",
  savedToast: "Saved",
  cancel: "Cancel",
  timeChangeNotice:
    "Guests are not told automatically when the time changes — send them the new time with the invite link.",
  nameLimitHint: "Up to 120 characters.",
  assumedCheck:
    "Some details were assumed from your description — check them in the form below before continuing.",
  venueChangeTitle: "Change venue",
  venueChangeConfirm: "Change the venue — booked seats may move",
  currentVenue: "current",
  venueChangeWarning:
    "Guests already booked keep their seats when the new hall has them. Guests whose seat disappears go back to picking a seat — their link tells them.",
  venueChangedMoved: "{name} went back to picking a seat",
  mapLockedEdit:
    "Seats are already booked — you can still change the map, but booked guests keep their seats when the new map has them.",
  mealDeleteWarning:
    "This meal is chosen by {seats} {seatWord}. Deleting it removes those guests from the meal count.",
  mealDeleteConfirm: "Delete anyway",
  themeLineCinema: "Dark cinema rows under a big screen — a film-night feel",
  // v2.8 Wave 2 (§e.2): three short lines — greet by name first,
  // event + date in one line, link last. The host edits it in
  // WhatsApp before sending; nothing is sent automatically.
  inviteMessage:
    "{name}, you're invited!\n{event} — {date} at {time}\nPick your seat here: {link}",
  reminderMessage:
    "{name}, a quick reminder!\n{event} — {date} at {time}\nYour seat is waiting: {link}",
  swapSeatOf: "{name} — seat {n} of {total} at {table}",
  vipGroupExplain:
    "VIP assigns one seat at a time. For a group of {n}, assign {n} {seatWord} — each guest confirms their own meal.",
  notFoundTitle: "This page doesn't exist",
  notFoundWhy: "The link may be wrong, or the page was removed.",
  notFoundBack: "Back to the home page",
  yourInvitation: "Your invitation",
  seatOne: "seat",
  seatMany: "seats",
  checkinOne: "check-in",
  checkinMany: "check-ins",
  nameRequired: "Please enter a name.",
  nameRequiredWhy: "The host needs a name to know who is coming.",
  eventNameRequired: "Please name the event.",
  dateInvalid: "Please pick a valid date and time.",
  dateInvalidWhy: "The date couldn't be read — pick it from the calendar.",
  datePast: "That date is in the past.",
  datePastWhy: "An invitation needs a date that hasn't happened yet.",
  fileTooBig: "That file is too big (over 5 MB).",
  pasteEmpty: "Paste your guest list first.",
  pasteEmptyWhy: "One guest per line — a name, an optional seat count.",
  pasteEmptyNext: "Paste the list into the box, then press Review.",
  skippedRows: "rows could not be saved — they need fixing:",
  // v2.6.1: the singular — "1 rows could not be saved" rendered the
  // same raw-plural bug as "1 Seats" on the guests list.
  skippedRowOne: "row could not be saved — it needs fixing:",
  file: "File",
  // Hall shapes (v1.2): the venue changes the SHAPE, not just the theme.
  layoutRound: "Round tables",
  layoutCinema: "Cinema rows",
  shapeRound: "Round tables around a dance floor — dinner style",
  shapeCinema: "Cinema rows facing a stage and main screen",
  mainScreen: "Main screen",
  // Host access — the secret link (v1.2). Plain language about what the
  // link does and what it does NOT do: anyone with it can manage the event.
  hostAccess: "Host access",
  hostAccessWhat:
    "This link opens the dashboard. Anyone with it can manage this event — keep it private. Regenerating it ends the old link.",
  hostLink: "Host link",
  regenerateHostLink: "Regenerate host link",
  hostLinkRegenerateConfirm: "Click again — the old link stops working",
  hostLinkRegenerated:
    "New host link created — the old one no longer works. Save the new link now.",
  // Demo reset (Phase 2): the hosted demo event only — never on a real event.
  demoReset: "Reset demo",
  demoResetWhat:
    "Wipes every guest, booking and check-in on the demo event and frees all seats — back to the empty hall visitors first see.",
  demoResetConfirm: "Click again — every guest and booking on the demo is deleted",
  demoResetDone: "Demo reset — the hall is empty again.",
  // Demo explore (v2.2): the demo opens without a host link; taking one
  // is optional, and only unlocks the Reset demo button.
  demoExploreNote: "You are exploring the demo — no host link needed.",
  demoClaim: "Get a host link for this demo",
  demoClaimWhat:
    "Take a host link if you want one saved for this event — it also unlocks the Reset demo button below.",
  hostGateTitle: "This is the host's dashboard",
  hostGateWhy:
    "Only the host's link opens this page. Paste your host link or secret below — or create a host link if this event has none yet.",
  // v2.5 (A15): the "shown once" sentence is GONE — the host link
  // stays retrievable in the host-gated Host access panel, so the
  // copy says where it lives instead of warning it will vanish.
  hostGateWhereFrom:
    "The host link lives on the dashboard, in the Host access panel — ask the person who created the event for it.",
  hostGatePlaceholder: "Paste the host link or secret…",
  hostGateButton: "Open dashboard",
  hostGateNoLink: "No host link for this event yet?",
  hostGateCreate: "Create a host link",
  hostGateCreated: "Host link created — save it now.",
  // v2.4 (item 3): the creation success panel sits at the top of the
  // page — this is the note inside it, impossible to miss.
  hostLinkSaveWarning:
    "Save this link now — it also lives in the Host access panel on your dashboard.",
  hostGateWrong: "That link doesn't work for this event — check it and try again.",
  // Host accounts (v2.11, Phase 3). One account for all of a host's
  // events — optional, never required; the host link keeps working.
  accountTitle: "Your account",
  accountWhat:
    "One account for all your events — sign in once, and your events are yours on any device. Your host links keep working too.",
  accountEmail: "Email",
  accountPassword: "Password",
  accountPasswordPlaceholder: "At least 8 characters",
  accountSignIn: "Sign in",
  accountCreate: "Create account",
  accountSignOut: "Sign out",
  accountSignedInAs: "Signed in as",
  accountNeedAccount: "No account yet? Create one — it takes a minute.",
  accountHaveAccount: "Already have an account? Sign in.",
  accountResetCode: "Reset code",
  accountResetCodeWhat:
    "Save this code somewhere safe — it is the only way back in if you forget your password. There is no email reset.",
  accountResetCodeSaved: "Reset code saved — keep it somewhere safe.",
  accountForgot: "Forgot your password?",
  accountReset: "Reset password",
  accountResetDone: "Password changed — sign in with your new password.",
  accountClaim: "Save this event to my account",
  accountClaimWhat:
    "Claiming never changes your host link — it keeps working. It just ties this event to your account, so you can open it by signing in.",
  accountClaimed: "This event is saved to your account.",
  accountClaimedByOther: "This event already belongs to another account.",
  accountClaimedByOtherNext:
    "If this is your event, sign in with the account that claimed it — or use your host link.",
  accountSessions: "Signed-in devices",
  accountRevoke: "Sign out this device",
  accountCurrentDevice: "This device",
  accountLastSeen: "Last seen",
  accountNewResetCode: "Get a new reset code",
  accountNewResetCodeWhat: "The old code stops working at once.",
  accountSaveToAccount: "Save this event to my account",
  accountSaveToAccountWhat:
    "Sign in, and the event is tied to your account as well as the host link.",
  accountWrong: "That email or password is wrong — check both and try again.",
  accountWrongWhy: "The email or the password does not match the account.",
  accountExists: "An account with this email already exists — sign in instead.",
  accountExistsWhy: "That email is already registered.",
  accountClaimedByOtherWhy: "Another account claimed this event first.",
  accountWrongResetWhy: "The code does not match the one saved for this account.",
  accountClaimNeedsProof: "Claiming needs the host link or the recovery code for this event.",
  accountWrongReset: "That reset code is wrong.",
  accountWrongResetNext: "Check the code you saved when you created the account, and try again.",
  accountSignInFirst: "Sign in to save this event to your account.",
  csrfTitle: "That change could not be verified",
  csrfWhy: "The page could not prove this change came from you.",
  csrfNext: "Reload the page and try again.",
  // Invitation links, explained (v1.2 — the P0-1 fix).
  privateLinksWhat:
    "Each guest gets their own link — copy it and send it on WhatsApp.",
  generalLinkWhat:
    "One link anyone can open — guests write their name first, then you approve them.",
  // v2.12 (Wave 3, Worker C): the open count, honestly — one count
  // per browser, not per person (see recordGeneralLinkOpen).
  generalLinkOpens: "General link opens: {n}",
  generalLinkOpensWhat:
    "One count per browser — the same browser reopening the link does not count again. Browsers, not people.",
  sendWhatsApp: "WhatsApp",
  manageGuests: "Manage guests",
  // Remind, honestly (v1.2): nothing is sent automatically — the button
  // opens WhatsApp with a ready message and the host sends it.
  remindWhat:
    "Remind opens WhatsApp with a ready message — you pick the guest and send it yourself. Nothing is sent automatically.",
  remindOpened: "Reminder ready",
  // Disabled buttons must say why (v1.2 — P1-4).
  pickMealFirst: "Pick a meal to continue.",
  enterNameFirst: "Enter your name to continue.",
  enterCodeFirst: "Type the entry code to continue.",
  enterHostLinkFirst: "Paste your host link to continue.",
  // Camera.
  stopCamera: "Stop camera",
  backToInvitation: "Back to invitation",
  waitingLive: "Waiting for approval — this page updates itself.",
  linesSkipped: "lines will be skipped",
  // v2.6.1: the singular — "1 lines will be skipped" is the same
  // raw-plural bug as "1 Seats".
  lineSkippedOne: "line will be skipped",
  // Settings (v1.2 — P0-4).
  eventSettings: "Event settings",
  settingsSaved: "Settings saved",
  inviteText: "Invitation text",
  inviteTextHint: "Shown on the guest's invitation, under their name.",
  mealNameAr: "Arabic name (optional)",
  addMeal: "Add a meal",
  customQuestions: "Extra questions",
  customQuestionsHint:
    "Asked when the guest confirms — for example food allergies.",
  addQuestion: "Add a question",
  questionPlaceholder: "e.g. Any food allergies?",
  eventTheme: "Theme",
  themeHint: "The invitation and seat map follow this look.",
  themeVenueDefault: "Venue's own theme",
  saveSettings: "Save settings",
  // Delete event (v2.2): host-only, two-tap confirm, cannot be undone.
  deleteEvent: "Delete this event",
  deleteEventWhat:
    "Deletes the event, its guests, bookings and check-ins. This cannot be undone.",
  deleteEventConfirm: "Click again — the event and everything in it will be deleted",
  // Theme toggle — light / dark / system (v1.3, dark mode).
  themeMode: "Theme",
  themeLight: "Light",
  themeDark: "Dark",
  themeSystem: "System",
  // Two-step venue picker (v1.3): shape first, look second. Each card
  // gets one line saying exactly what it changes.
  pickerStepShape: "Step 1 — The shape",
  pickerStepTheme: "Step 2 — The look",
  chooseTheme: "Choose the look",
  backToShape: "Back to shape",
  themeLineGrand: "Warm ivory and wood — the classic dinner look",
  themeLineBlackGold: "Black and gold — the gala look",
  themeLineGarden: "Fresh green — the outdoor evening look",
  themeCinemaFixed:
    "Cinema rows keep their dark theme — one look, made for the screen.",
  // Seat map, explained in one line (v1.3): what gold and burgundy mean.
  mapHint: "Tap a gold seat to hold it — gold is free, burgundy is taken.",
  // The create button stays disabled until the event has a name and a
  // date — and says so (v1.3).
  createNeedsDetails: "Name the event and pick a date to continue.",
  // Empty states (v1.3): every empty list says what will appear there.
  allReplied: "Everyone has replied — nothing to chase.",
  // v1.5 (P1-2): at 0 guests "Everyone has replied" is a lie — the
  // empty state says what is missing instead.
  noGuestsWaiting: "No guests yet — import your list to see who hasn't replied.",
  noGuestsYet: "No guests yet — import your list above and their links will appear here.",
  noGuestsLinks:
    "No guests yet — add them on the Guests page and their links will appear here.",
  noUnseated: "Everyone has a seat.",
  // v1.5 (P1-2): at 0 guests "Everyone has a seat" is a lie — same
  // rule as noGuestsWaiting above.
  noGuestsSeats: "No guests yet — add guests first.",
  noSeated: "No one has a seat yet — seats appear here once guests book.",
  suggestionsWhat: "We fill tables up before opening a new one, and keep groups together.",
  // Meal limits, explained where the button goes quiet (v1.3).
  mealRequired: "At least one meal is required — the guest picks one when they confirm.",
  mealMax: "Up to 6 meal options.",
  questionMax: "Up to 4 extra questions.",
  // Language purity (v1.3.1): every user-visible string lives here, in
  // the language of the UI — nothing is hardcoded in a component, and
  // nothing the server or parser produces in English is shown raw.
  // The paste-box example, in the language of the UI.
  pastePlaceholder: "Omar Hassan\nFamily of Laila (4)\nSara — 2 | VIP\nAhmed ٣",
  // The English-name meal field: its label and placeholder, in the
  // language of the UI (never a bare "(English)").
  mealNameEn: "English name",
  switchLanguage: "Switch language",
  dismiss: "Dismiss",
  arrived: "Arrived",
  waitingApproval: "Waiting approval",
  addToCalendarGoogle: "Add to Calendar — Google",
  addToCalendarFile: "Add to Calendar — .ics",
  metaDescription:
    "A cinematic invitation where each guest picks their seat in seconds, and the host watches the hall fill live.",
  // Guest-list parser warnings (the parser produces these in English;
  // they are translated at render — see translateKnownMessage).
  warnNoName: "Could not read a name from this line.",
  warnOnlyNumber: "This line is only a number — no name found.",
  warnShortName: "Name looks too short — please check it.",
  warnPartyZero: "Party size 0 doesn't make sense — counted as 1 seat.",
  warnPartyCap: "Party size over 20 — capped at 20 seats.",
  warnDuplicateName:
    "This name appears more than once — check it isn't the same guest twice.",
  skippedNameReason:
    "The name is empty or unreadable after removing markup — fix it on the review screen.",
  guestNameTooLong: "Name is too long — at most 120 characters",
  // Venue-photo problems (validator / upload route / resizer, English).
  photoNoUpload: "No photo was uploaded. Choose a JPG, PNG or WebP image.",
  photoNotPhoto: "That file is not a photo. Please choose a JPG, PNG or WebP image.",
  photoTooBig: "That photo is over 5 MB. Please choose a smaller one.",
  photoTooBigServer: "That photo is too big (over 2 MB). Please choose a smaller one.",
  photoProcessFailed: "Could not process this photo.",
  // v1.4 — event state, duplicate, two-tap VIP, scoped check-in.
  upcoming: "Upcoming",
  finished: "Finished",
  duplicateEvent: "Duplicate event",
  duplicateTitle: "Duplicate this event",
  duplicateWhat:
    "A new copy starts from this event's setup — venue, theme, meals, invitation text, questions, link mode and seat cap. Nothing is booked yet.",
  duplicateCopies: "Copied from this event",
  duplicateNewName: "New event name",
  duplicateNewNamePlaceholder: "e.g. Annual Dinner 2028",
  duplicateNewDate: "New date & time",
  duplicateDateWhy: "Pick a new date — the old date is never copied.",
  duplicateGuests: "Bring the guest list too",
  duplicateGuestsWhat:
    "Names only — nobody is booked yet, and everyone gets a fresh invitation link.",
  duplicateNoGuests: "No guests on this event.",
  duplicateCreated:
    "Copy created — save the host link now.",
  inviteTextPlaceholder: "e.g. We can't wait to celebrate with you!",
  noCap: "No cap",
  vipSelectedSeat: "Selected seat",
  vipConfirmAssign: "Reserve this seat",
  vipCancelSelection: "Cancel",
  vipConfirmWhat: "Nothing is reserved until you confirm.",
  checkinScoped: "Checking in guests for this event only.",
  // Custom venue (v2.3): the host describes the place, the site draws
  // the map, the host checks it and corrects small things.
  customVenueCard: "My own hall",
  customVenueLine: "Tell us about your place — we draw the map",
  customVenueTitle: "Describe your place",
  customVenuePhotoLabel: "A photo of the place — guests see it on their invitation",
  customVenueDescLabel: "Describe the tables and chairs",
  customVenueDescPlaceholder:
    "e.g. 10 round tables of 10, 2 VIP tables at the front, dance floor in the middle",
  drawMyHall: "Draw my hall",
  youSaid: "You said:",
  checkMapTitle: "Check the map",
  understoodTitle: "What we understood",
  assumed: "assumed",
  understood: "understood",
  notUsedPart: "We didn't use this part:",
  couldNotRead: "We couldn't read that — fill in the numbers below",
  looksRight: "This looks right — continue",
  adjustMap: "Adjust the map",
  rowsSuggestion: "Rows of chairs — use the Cinema rows shape",
  stageFixed: "The stage stays at the far end in this version.",
  guestCountNote: "You mentioned {count} {guestWord} — this map has {seats} {seatWord}.",
  capacitySeats: "{seats} seats",
  capacitySeatOne: "1 seat",
  capacityTables: "{tables} tables",
  capacityTableOne: "1 table",
  seatsPerRound: "Seats per round table",
  seatsPerLong: "Seats per long table",
  vipTablesLabel: "VIP tables",
  longTablesLabel: "Long tables",
  customVenueName: "Name your hall",
  customVenueNamePlaceholder: "e.g. Al-Azhar Hall",
  customVenueNameDefault: "My hall — {seatCount}",
  // v2.4 (item 4): custom halls are HIDDEN from the picker — the
  // "Saved halls" keys are gone with the section. A custom hall is
  // reachable only through Duplicate, until host accounts exist.
  venueDescTooLong: "That description is too long — at most 500 characters.",
  customDrawFailed: "We couldn't draw that hall",
  customDrawFailedWhy:
    "Check the numbers — the hall may be too big for this version, or the long tables may not fit beside the round ones.",
  customDrawFailedNext: "Change the numbers below and draw again.",
  // v2.5 (A1): the hall generator's refusal reasons — the exact
  // strings validateHallSpec throws, so the creation form can show
  // the REASON instead of the generic "couldn't draw that hall".
  // {max}/{total} are numbers, filled in by translateKnownMessage.
  hallRoundRange: "Round tables must be between 0 and {max}.",
  hallRoundSeats: "Round tables hold 6 to 12 seats.",
  hallLongRange: "Long tables must be 0 to {max}.",
  hallLongSeats: "Long tables hold 6 to 20 seats.",
  hallVipRange: "VIP tables must be between 0 and 4.",
  hallDanceFloorBool: "Dance floor must be on or off.",
  hallNeedsTable: "A hall needs at least one table.",
  hallVipMore: "There are more VIP tables than round tables.",
  hallTooManySeats:
    "This version draws up to {max} seats — this hall would have {total}. Use fewer tables or fewer seats per table.",
  hallLongNoFit17:
    "Long tables do not fit beside 17 or more round tables — the five columns fill the room. Use 16 round tables or fewer, or drop the long tables.",
  hallLongOneOnly:
    "Only one long table fits beside 9 to 16 round tables — it lies along the bottom of the hall. Use 8 round tables or fewer for more long tables, or keep just one.",
  hallLongTooTall:
    "Those long tables are too tall to stack two on one side — use fewer seats per long table (18 or fewer fits two per side), or fewer long tables.",
  tableRound: "Table {label} · Round table",
  tableLong: "Table {label} · Long table",
  moveUp: "Move up",
  moveDown: "Move down",
  moveLeft: "Move left",
  moveRight: "Move right",
  rowFront: "Front row",
  rowMiddle: "Middle row",
  rowBack: "Back row",
  editorDelete: "Remove table",
  editorDeleteConfirm: "Remove {label}?",
  editorAddTable: "Add a table",
  editorNoRoom: "No room for another table in this hall",
  editorReset: "Reset to what I described",
  done: "Done",
  editorMoveBlocked: "That move would overlap another table — try a different spot.",
  editorMoveBlockedWhy: "That would put {label} on top of {other}.",
  editorMove: "Move",
  editorMinTable: "A hall needs at least one table.",
  editorSeatLimitsRound: "Round tables hold 6 to 12 seats.",
  editorSeatLimitsLong: "Long tables hold 10 to 20 seats.",
  mapLocked: "Seats are already booked — the map is locked so nobody's seat moves",
  editMap: "Change the map",
  noDanceFloorNote: "No dance floor fits with this many tables.",
  stepDescribe: "Step 2a — Describe your place",
  stepReview: "Step 2b — Check the map",
  // v2.6 — host recovery + deputy, freeze, keep-apart, access, resend, vision, hall types.
  // v2.8 Wave 2 — seating rules.
  rulesTitle: "Seating rules",
  rulesWhat: "Who must sit together, who must sit apart — the seating engine respects these on every seating action.",
  rulesCount: "{count} rules — {hard} hard, {soft} soft",
  // Wave 4 D4: the singular, same pattern as capacitySeatOne /
  // capacityTableOne — "1 rule", never "1 rules". 0 and 2+ keep the
  // plural template above.
  rulesCountOne: "1 rule — {hard} hard, {soft} soft",
  rulesEmpty: "No seating rules yet — add one below.",
  rulesHard: "Hard",
  rulesSoft: "Soft",
  rulesChipTogether: "Together",
  rulesChipNear: "Near",
  rulesChipApart: "Apart",
  rulesChipVip: "VIP near stage",
  rulesRuleTogether: "{a} and {b} must sit together",
  rulesRuleNear: "{a} and {b} prefer to sit near each other",
  rulesRuleApart: "{a} and {b} must sit apart",
  rulesRuleVip: "{a} sits near the stage",
  rulesRemove: "Remove",
  rulesRemoveConfirm: "Tap again to remove",
  rulesRemoved: "Rule removed.",
  rulesAddTitle: "Add a rule",
  rulesTypeLabel: "Rule type",
  rulesExplainTogether: "These guests sit at the same table, always.",
  rulesExplainNear: "Same table if possible, or a neighbouring table.",
  rulesExplainApart: "These guests never share a table.",
  rulesExplainVip: "This guest sits at a table near the stage.",
  rulesPickGuests: "Pick guests",
  rulesSearchGuests: "Search guests by name",
  rulesPickOne: "Pick one guest for this rule.",
  rulesPickTwo: "Pick at least two guests for this rule.",
  rulesPartyOf: "party of {n}",
  rulesAdd: "Add rule",
  rulesAdded: "Rule added.",
  rulesAddedMany: "{count} rules added — they link the picked guests together.",
  rulesTooBig: "These {count} guests cannot sit at one table — the largest table seats {max}. Split them, or use Prefer near instead.",
  rulesConflict: "This contradicts “{existing}” — remove that rule first, or change this one.",
  rulesOverlapWarning: "This may be hard to satisfy — {a} sits with {c}, who must sit apart from {b}.",
  rulesDuplicate: "That rule already exists.",
  rulesLoadFailed: "Could not load the seating rules — check the connection and try again.",
  rulesAddFailed: "Could not add that rule — check it and try again.",
  rulesRemoveFailed: "Could not remove that rule — try again.",
  rulesApplyToNew: "Rules apply to new seating. Guests who already have a seat stay where they are.",
  rulesSeatedAgainst: "{count} guests are already seated against a rule — see the warnings below.",
  rulesCannot: "Cannot be satisfied",
  rulesChange: "Change the rule",
  rulesMoveGuest: "Move a guest",
  rulesWarnTogether: "{a} and {b} must sit together, but are at {tableA} and {tableB}.",
  rulesWarnApart: "{a} and {b} must not share a table, but both sit at {table}.",
  rulesWarnNear: "{a} and {b} would rather sit near each other, but are at {tableA} and {tableB}.",
  rulesWarnVip: "{a} should sit near the stage, but is at {table}.",
  rulesWarnGeneric: "This rule cannot be satisfied right now.",
  bulkVerdictFits: "Fits the rules",
  bulkVerdictSoft: "Breaks a soft rule ({reason})",
  bulkVerdictBlockedApart: "Blocked — must-apart",
  bulkVerdictBlockedTogether: "Blocked — must sit together",
  bulkVerdictWhyApart: "{a} must sit apart from {b}, who is at {table}.",
  bulkVerdictWhyTogether: "{a} must sit together with {b}, who is at {table}.",
  bulkVerdictWhyNear: "{a} prefers to sit near {b}, who is at {table}.",
  bulkVerdictWhyVip: "{a} should sit near the stage.",
  bulkSoftConfirm: "This breaks a soft rule: {reason}. Seat them here anyway?",
  bulkSeatAnyway: "Seat anyway",
  recoveryCodeTitle: "Your recovery code",
  recoveryCodeWhy: "Save this code somewhere safe. If you lose your host link, this code gets you back in — no one else can use it.",
  recoveryCodeWrong: "That recovery code does not match this event — check it and try again, or ask the deputy for the host link.",
  deputyTitle: "Deputy host",
  deputyName: "Deputy name",
  deputySecretWhy: "Your deputy can run the dashboard with their own link. Revoking them changes nothing for you.",
  deputyRevoked: "Deputy revoked — only their access was removed.",
  frozenChange: "Seat and meal changes closed at the venue-numbers deadline — ask the host to change them for you",
  frozenMeal: "Meal choices closed at the venue-numbers deadline — ask the host.",
  keepApartRefusal: "That table holds a guest you must not sit with — please pick another table, or ask the host",
  accessibleHeld: "That seat is kept free for a guest who asked for step-free access — please pick another seat",
  accessEntrance: "Near the entrance",
  accessStepFree: "Step-free access",
  accessRequestLabel: "Access needs",
  resendTitle: "Lost your link?",
  resendWhy: "Enter your name and entry code — your invitation link appears here. The host can see that you asked.",
  resendNoMatch: "No invitation matches those details — check the name and entry code, or ask the host for your link.",
  stillOutsideTitle: "Still outside",
  // v2.6 frontend (final review round) — 3D hall view, 2D zoom,
  // and the bare-/checkin event picker. Arabic strings carry no
  // Latin letters (the purity test enforces it) — "3D" is spelled
  // out as "ثلاثية الأبعاد" in Arabic.
  // v2.8 Wave 2 — ticket + error UI.
  ticketPartyOf: "Party of {n}",
  ticketPlusOthers: "{name} + {n}",
  ticketAccessEntrance: "Seat near the entrance",
  ticketAccessStepFree: "Step-free — seat near the entrance",
  errKeepApartTitle: "That seat isn't available for you",
  errKeepApartWhy: "This table is kept separate for another guest.",
  errKeepApartNext: "Pick a gold seat at another table, or ask the host.",
  errShortfallTitle: "You held fewer seats than your invitation covers",
  errShortfallWhy:
    "Your invitation covers a fixed number of seats — hold them all, or tell us fewer of you are coming.",
  errDeclinedNext: "Your invitation link still works if you change your mind.",
  errNotYourSeatTitle: "That seat isn't yours to change",
  errNotYourSeatWhy: "Only the guest who booked a seat can change it.",
  errNotYourSeatNext: "Pick your own seat on the map, or ask the host.",
  errFrozenTitle: "Seat and meal changes are closed",
  errFrozenNext: "Ask the host to change them for you.",
  errAccessibleHeldTitle: "That seat is kept free",
  errAccessibleHeldWhy: "It is kept free for a guest who asked for step-free access.",
  errAccessibleHeldNext: "Pick another gold seat.",
  errHoldPendingTitle: "Your seat pick is waiting for the host",
  errHoldPendingWhy: "The host reviews each seat pick before it is confirmed.",
  errHoldPendingNext: "You'll see your entry card here when it's approved.",
  errWrongPinTitle: "Wrong door PIN",
  errWrongPinWhy: "This door PIN was set by the host.",
  errWrongPinNext: "Ask the host for the door PIN.",
  errGeneralClosedTitle: "This invitation link is closed",
  errGeneralClosedWhy: "The host closed the general link.",
  errGeneralClosedNext: "Ask the host for your personal invitation link.",
  errEventFullWhy: "Every seat for this event is taken.",
  errEventFullNext: "Ask the host — they may open more seats.",
  errEventDeletedWhy: "The host deleted this event, so your invitation no longer works.",
  errEventDeletedNext: "Ask the host if there is a new invitation.",
  errGuestRemovedWhy: "The host removed this guest from the event.",
  errGuestRemovedNext: "Ask the host for a new invitation.",
  errNoKeyTitle: "Photo reading is unavailable",
  errNoKeyWhy: "No vision key is set up for this site yet.",
  errNoKeyNext: "Describe the hall in words instead.",
  errWrongRecoveryTitle: "That recovery code is wrong",
  errWrongRecoveryWhy: "Check the code and try again — it has 12 characters.",
  errWrongRecoveryNext: "Use the code from the event's handover checklist.",
  errForbiddenTitle: "This needs the host link",
  errForbiddenWhy: "Only the host link opens the dashboard.",
  errForbiddenNext: "Open the dashboard from your host link and try again.",
  errUnauthorizedTitle: "Sign-in is required",
  errUnauthorizedWhy: "This page needs you to be signed in.",
  errUnauthorizedNext: "Sign in and try again.",
  errValidationTitle: "That didn't look right",
  errValidationWhy: "Something in what was sent was missing or invalid.",
  errValidationNext: "Check the details and try again.",
  errRuleConflictTitle: "That seating rule conflicts with an existing rule",
  errRuleConflictWhy: "Two rules ask for opposite things about the same guests.",
  errRuleConflictNext: "Remove or change the existing rule first.",
  errRuleNotFoundTitle: "That seating rule isn't there anymore",
  errRuleNotFoundWhy: "It may have been removed already.",
  errRuleNotFoundNext: "Refresh the page to see the current rules.",
  errHoldRequestNotFoundTitle: "That seat request isn't there anymore",
  errHoldRequestNotFoundWhy: "It may have been decided or withdrawn already.",
  errHoldRequestNotFoundNext: "Refresh the page to see the current requests.",
  errGuestNotFoundWhy: "That guest isn't on this event's list anymore.",
  view3D: "See the hall in 3D",
  backToMap: "Back to the map",
  findMyTable: "Find my table",
  showWholeHall: "Show the whole hall",
  threeDUnavailable: "3D isn't available on this device — the map works the same way.",
  threeDLoading: "Loading the 3D hall…",
  threeDLoadFailed: "The 3D hall didn't load — the map works the same way.",
  checkinPickEvent: "Which event is this door for?",
  checkinPickEventWhy: "Pick the event before scanning, so a guest is never checked into the wrong night.",
  checkinNoEvents: "No upcoming events — ask the host to create one.",
  checkinEventsFailed: "Couldn't load the events — check the connection and try again.",
  tryAgain: "Try again",
  visionUnavailable: "Photo reading is unavailable right now — describe the hall instead.",
  visionNoKey: "Photo reading needs a Google AI Studio key (GEMINI_API_KEY). Create one free at https://aistudio.google.com/apikey and set it on the deployment — one photo costs well under $0.001. Until then, describe the hall instead.",
  hallGala: "Charity Gala",
  hallCabaret: "Cabaret",
  hallTheatre: "Theatre",
  hallGarden: "Garden",
  hallBanquet: "Banquet",
  numbersDeadline: "Venue-numbers deadline",
  numbersDeadlineWhy: "After this date and time, meal options and guest seat and meal changes freeze — the kitchen gets its final numbers.",
  // v2.6 UI (final review round) — handover, deputy, recovery.
  handoverTitle: "Your event is ready — save these first",
  // P1-8 (Wave 5): shown when the signed-in account's claim failed —
  // the event is still theirs through the host link below.
  claimNotSavedWarning:
    "The event was created, but it was not saved to your account. It is still yours — use the host link below.",
  handoverStepSaveLink: "Save your host link",
  handoverStepRecovery: "Save your recovery code",
  handoverStepDeputy: "Name a deputy (optional)",
  handoverStepTestGuest: "Send yourself a test guest link",
  handoverTestGuestWhat:
    "Add yourself as a guest on the Guests page — your own link is the fastest way to check the whole journey.",
  handoverGoGuests: "Go to the Guests page",
  deputySet: "Deputy set — send them this link",
  deputyLinkLabel: "Deputy link",
  deputyNone: "No deputy named yet.",
  deputyRevoke: "Revoke deputy",
  deputyRevokeConfirm: "Click again — only the deputy's access ends",
  deputyNamePlaceholder: "e.g. Layla, office manager",
  deputySave: "Name deputy",
  recoveryTitle: "Lost your host link?",
  recoveryCodeLabel: "Recovery code",
  recoveryUse: "Recover my host link",
  recoveryNewLink: "New host link — the old one no longer works. Save it now.",
  linkReopenable: "Link you can re-open",
  secretNotForward: "Secret you must not forward",
  secretNotForwardWhy:
    "The link above contains the secret. If you share it, anyone can manage this event — regenerate the link instead.",
  // v2.6 UI — guest seat/meal change + resend.
  changeMySeat: "Change my seat",
  changeMyMeal: "Change my meal",
  changeTitle: "Change your seat",
  changeMealTitle: "Change your meal",
  changePickNew: "Tap your new seats on the map",
  changeConfirm: "Save the change",
  changeDone: "Changed — your new seat is saved.",
  changeMealDone: "Meal changed.",
  mealNotOnMenu: "That meal is not on this event's menu — choose one of the listed meals.",
  resendName: "Your name",
  resendFindLink: "Find my invitation",
  resendYourLink: "Your invitation link",
  resendOpenLink: "Open my invitation",
  resendByPhone: "Or use your phone and the event",
  // v2.8 Wave 2 — control dial.
  dialTitle: "How guests pick their seats",
  dialInstant: "Instant",
  dialInstantHelp: "Guests pick a seat and it's theirs straight away.",
  dialApproval: "Approval",
  dialApprovalHelp: "Each seat pick waits for your approval.",
  dialWorkload:
    "With {count} guests, expect up to {count} requests. Use bulk approve — or keep Instant and use seating rules to keep control without the queue.",
  dialExpectation: "When do you approve requests?",
  dialExpectationHint:
    "Shown to waiting guests. Leave it empty and they see a general message instead — never a date you did not set.",
  dialExpectationPlaceholder: "e.g. within a day",
  dialAutoClean: "Approve clean picks automatically",
  dialAutoCleanHelp:
    "Only picks that break no rule. You will only review picks that break a rule.",
  dialDeadlineRule:
    "At the numbers deadline, requests still waiting are declined and the seats are released. The guest is told to ask the host.",
  dialSwitchInstantKeep:
    "{count} guests have confirmed seats — they keep them. New picks will wait for your approval.",
  dialSwitchToInstant: "{count} requests are waiting — choose what happens to them.",
  dialDispositionClean: "Approve the clean ones now, decline the rest",
  dialDispositionAll: "Approve them all now",
  dialDispositionDecline: "Decline them all with a message",
  dialDispositionMessage: "Message to declined guests (optional)",
  dialDispositionMessagePlaceholder:
    "That table is reserved for another group — please pick another seat",
  queueTitle: "Seat requests",
  queueEmpty: "No seat requests waiting.",
  queueApprove: "Approve",
  queueDecline: "Decline",
  queueDeclineReason: "Reason guests will see (optional)",
  queueDeclineReasonPlaceholder: "That table is reserved for another group",
  queueApproveClean: "Approve all clean ({count})",
  queueApproveAll: "Approve all ({count})",
  queueApproveAllWarn:
    "This approves {count} requests, including {soft} that break a soft rule. Hard-blocked requests stay blocked.",
  queueApproveSelected: "Approve selected ({count})",
  queueFilterAll: "All",
  queueFilterClean: "Clean",
  queueFilterSoft: "Soft warning",
  queueFilterBlocked: "Blocked",
  queueFilterTable: "Table {table}",
  queueRequested: "Requested {date}",
  queueFlagSoft: "Breaks a soft rule",
  queueFlagHard: "Must-apart — blocked",
  queuePartySize: "Party of {count}",
  queueBulkDone: "Approved {approved} · declined {declined}.",
  queueHardBlockedNote: "Blocked requests cannot be approved.",
  waitingTitle: "Your seat request is with the host",
  waitingSeat: "Table {table} · Seat {seat}",
  waitingExpectation: "The host expects to approve requests {expectation}",
  waitingSoon: "The host will approve your request soon.",
  waitingHeld: "Held for you while the host decides — until {deadline}",
  waitingDeclined:
    "The host couldn't approve {seat}. Pick another seat — your invitation is still open.",
  waitingBackToMap: "Pick another seat",
  approvalModeMapLine:
    "Your seat pick goes to the host for approval — you'll see it here when it's approved.",
  needsSeatRequests: "{count} seat requests waiting",
  dialDeadlinePassedGuest:
    "The numbers deadline passed, so unapproved picks were released. Ask the host.",
  // v2.6 UI — accessibility.
  accessChoiceTitle: "Do you need a seat that is easy to reach?",
  accessNone: "No, any seat is fine",
  accessStepFreeTables: "Step-free tables",
  accessRequestsTitle: "Access requests",
  noAccessRequests: "No guest asked for an easy-to-reach seat.",
  holdExplainer:
    "A seat is held for 5 minutes while you decide — then it goes back, so no one can block the hall.",
  // v2.6 UI — pick your hall.
  pickYourHall: "Pick your hall",
  linkModeTitle: "How do guests get in?",
  linkPrivateGuide:
    "Private links — best for a known list. Each guest gets their own link.",
  linkGeneralGuide:
    "One general link — only when the list spreads inside the company. You approve every guest.",
  hostAssignedNote:
    "Banquet default: the host assigns seats — guests do not pick their own.",
  theatreLinkNote: "Theatre default: a general link, approved by you.",
  // v2.6 UI — vision.
  visionTitle: "Or let the photo draw the hall",
  visionHint:
    "Stand at the entrance, get the whole room in one shot, tables set as they will be on the night.",
  visionReadPhoto: "Read my photo",
  visionReading: "Reading your photo…",
  visionConfidenceClear: "clearly seen",
  visionConfidencePartial: "partly hidden — check this one",
  visionConfidenceGuessed: "guessed from the pattern",
  visionFromPhoto: "from your photo",
  visionFromWords: "from your words",
  visionCouldNotShow: "What the photo could not show",
  visionPeople: "This photo has people in it — counts may be off.",
  visionTablesFound: "We found {count} tables",
  visionCheckTable: "Check the tables marked below — they need your eye first.",
  // v2.6 UI — bulk seating + print.
  bulkTitle: "Seat groups in bulk",
  bulkWhat:
    "Pick a group and a table — or let the suggestions seat everyone unplaced, and review the plan before anything is applied.",
  bulkGroupLabel: "Group",
  bulkTableLabel: "Table",
  bulkSeatGroup: "Seat this group here",
  bulkAutoSeat: "Seat everyone unplaced",
  bulkReviewPlan: "Review the plan",
  bulkApplyGroup: "Apply this group",
  bulkApplied: "Seated.",
  bulkFreeSeats: "{count} free seats",
  printTitle: "Print the seating plan",
  printWhat:
    "A paper plan for the venue and the kitchen — hall map with names per table, and a caterer sheet with meal counts.",
  printButton: "Print seating plan",
  printCatererTitle: "Caterer sheet",
  printCovers: "Total covers",
  printMealCounts: "Meal counts",
  printDietary: "Notes and answers",
  printNamesPerTable: "Names per table",
  // v2.6 UI — needs-you strip.
  needsYouTitle: "Needs you",
  needsApprovals: "{count} waiting for approval",
  needsNonResponders: "{count} haven't replied",
  needsDeadline: "Meal numbers due {date}",
  needsNoDeadline: "No numbers deadline set",
  needsVipUnseated: "{count} VIP guests without a seat",
  needsAccess: "{count} access requests",
  needsNone: "Nothing needs you right now.",
  // v2.6 UI — home hero + links panel + import.
  heroTryDemo: "Try it yourself — book a seat",
  heroDemoWhat:
    "Open the demo dinner, add yourself as a guest, and book a seat — the whole journey, in under a minute.",
  waitingCount: "{count} waiting",
  resendsTitle: "Guests who lost their link",
  noResends: "No one asked for their link back.",
  importSummary: "{total} names, {saved} will be saved, {skipped} skipped, {duplicates} duplicates",
  importSummaryAnchor: "Review the skipped rows below before saving.",
  importOneRound:
    "One import round is included per event — check the list carefully before saving.",
  deadlineAffected: "This freezes changes for {names}.",
  deadlineSet: "Set the deadline",
  stillOutsideCount: "{arrived} of {expected} inside — {outside} still outside",
  stillOutsideEmpty: "Everyone is inside.",
  stillOutsideShow: "Show who is still outside",
  stillOutsideHide: "Hide the list",
  stillOutsideNoTable: "No seat yet",
  pickEventFirst: "Pick an event first",
  contradictionFlag:
    "You changed a number mid-description — we used the last one. Check the numbers below.",
  unsupportedFlag:
    "Something you described is not drawn in this version — check the map carefully.",
} as const;

export type Dict = { [K in keyof typeof en]: string };

const ar: Dict = {
  brand: "دعوة المقعد",
  // v1.5 (P1-4): العنوان في الرئيسية هو الوضعية المتفق عليها، حرفياً —
  // "الدعوة التي تُجلسك."
  tagline: "الدعوة التي تُجلسك.",
  taglineSub:
    "كل ضيف يختار مقعده في ثوانٍ. المضيف يشاهد القاعة تمتلئ مباشرة. فعالية واحدة، سعر واحد.",
  // عدد الضيوف على بطاقات الرئيسية (v1.5 P1-7) — العربية لها صيغ جمع
  // مختلفة حسب العدد: واحد، اثنان، ٣–١٠، ١١ فأكثر.
  guestCountZero: "0 ضيوف",
  guestCountOne: "ضيف واحد",
  guestCountTwo: "ضيفان",
  guestCountFew: "{count} ضيوف",
  guestCountMany: "{count} ضيفاً",
  hostHome: "الرئيسية",
  events: "الفعاليات",
  newEvent: "فعالية جديدة",
  noEvents: "لا توجد فعاليات بعد. أنشئ أول فعالية.",
  // Home guidance (v2.2): a first-time host must see what to do first.
  homeGuideTitle: "كيف يعمل",
  homeGuideIntro:
    "أرسل لكل ضيف دعوة جميلة. يختار مقعده في ثوانٍ. وتتابع القاعة وهي تمتلئ مباشرة.",
  homeGuideStep1: "أنشئ فعاليتك",
  homeGuideStep2: "استورد ضيوفك",
  homeGuideStep3: "أرسل الروابط",
  homeGuideStep4: "تابع القاعة وهي تمتلئ",
  homeGuideStep5: "سجّل دخول الضيوف عند الباب",
  exploreDemo: "جرّب العرض كمضيف",
  exploreDemoWhat:
    "افتح لوحة عشاء العرض التجريبي — لا حاجة لرابط مضيف. أضف ضيوفاً، واحجز مقاعد، وجرّب تسجيل الدخول عند الباب.",
  createEvent: "إنشاء الفعالية",
  chooseVenue: "اختر المكان",
  newEventStep: "فعالية جديدة — الخطوة ١",
  eventName: "اسم الفعالية",
  eventDate: "التاريخ والوقت",
  continue: "متابعة",
  venueNote: "الدعوة وخريطة المقاعد ستأخذان شكل هذا المكان.",
  venuePhotoHint:
    "اختياري — صورة واحدة لمكانك. يتم تصغيرها على جهازك أولاً، ثم تظهر كمصغّرة صغيرة يمكن للضيوف الضغط عليها.",
  addVenuePhoto: "أضف صورة للمكان (اختياري)",
  // v1.5 (P2-1): كانت "لوحة المتابعة الحيّة" — والعنوان يضيف "· مباشر"
  // فتتكرر كلمة "حيّ". الكلمة الآن في مكان واحد.
  dashboard: "لوحة المتابعة",
  hallFillingUp: "القاعة تمتلئ",
  // v2.4 (item 2): عند عدم تسجيل دخول أحد، جملة "القاعة تمتلئ" كذب —
  // اللوحة تقول ذلك بوضوح بدلاً منها.
  noCheckInsYet: "لم يسجّل أحد دخوله بعد",
  live: "مباشر",
  invited: "مدعو",
  confirmed: "أكّد",
  declined: "اعتذر",
  pending: "بانتظار الرد",
  attendance: "نسبة الحضور",
  hallMap: "خريطة القاعة",
  free: "متاح",
  booked: "محجوز",
  vipReserved: "محجوز لكبار الضيوف",
  yourSeat: "مقعدك",
  meat: "لحوم",
  vegetarian: "نباتي",
  stillWaiting: "ما زلنا بانتظار",
  // v1.5 (P1-5): "ما زلنا بانتظار" تعرض أول ٢٠ فقط — نقول ذلك، ونترك
  // للمضيف رؤية الجميع.
  showingOf: "عرض {shown} من {total}",
  showAll: "عرض الكل",
  showLess: "عرض أقل",
  remind: "ذكّر",
  reminded: "تم تسجيل التذكير",
  guests: "الضيوف",
  importGuests: "استيراد الضيوف",
  pasteList: "الصق قائمة الضيوف",
  pasteHint: "ضيف في كل سطر: الاسم، وعدد مقاعد اختياري، ومجموعة اختيارية بعد |. مثال: سارة — 2 | كبار الضيوف",
  uploadExcel: "ارفع ملف جدول بيانات",
  parse: "مراجعة القائمة",
  reviewTitle: "راجع قبل الحفظ",
  saveGuests: "حفظ الضيوف",
  name: "الاسم",
  partySize: "المقاعد",
  group: "المجموعة",
  groupLabel: "المجموعة",
  warning: "يحتاج مراجعة",
  invitationLinks: "روابط الدعوة",
  privatePerGuest: "رابط خاص لكل ضيف",
  generalLink: "رابط عام واحد",
  generalLinkOpen: "الرابط العام مفتوح",
  generalLinkClosed: "الرابط العام مغلق",
  generalLinkClosedTitle: "رابط الدعوة هذا مغلق",
  generalLinkClosedWhy:
    "قام المضيف بتحويل الفعالية إلى دعوات خاصة، أو أغلق الرابط العام.",
  generalLinkClosedNext: "اطلب من المضيف رابط دعوتك الشخصي.",
  waitingApprovalTitle: "أنت على القائمة",
  waitingApprovalWhy:
    "لم يوافق المضيف على دعوتك بعد — يستغرق هذا عادةً لحظة.",
  waitingApprovalNext:
    "أبقِ هذه الصفحة مفتوحة؛ ستتحدث عند الموافقة عليك. أو اطلب من المضيف الموافقة عليك.",
  copyLink: "نسخ الرابط",
  copyCode: "نسخ الرمز",
  copied: "تم النسخ",
  seatCap: "الحد الأقصى لمقاعد الرابط العام",
  approve: "موافقة",
  remove: "إزالة",
  fromGeneralLink: "من الرابط العام",
  vip: "كبار الضيوف",
  assignSeat: "حجز مقعد",
  vipWhat:
    "كبار الضيوف — أنت تحجز مقعدهم بنفسك. رابطهم يعرض المقعد المحجوز فقط ويطلب منهم التأكيد واختيار الوجبة.",
  vipPickGuest: "اختر ضيفاً لتحجز له مقعداً",
  vipTapSeat:
    "ثم اضغط على مقعد ذهبي متاح في الخريطة أعلاه — وسيظهر كمحجوز في دعوتهم.",
  getSuggestions: "احصل على اقتراحات",
  swapSeats: "تبديل المقاعد",
  swapSeatsHint: "اختر ضيفين لديهما مقعدان بالفعل، ثم بدّل بينهما.",
  suggestions: "اقتراحات الجلوس",
  apply: "تطبيق",
  noSuggestions: "لا توجد اقتراحات الآن.",
  checkIn: "تسجيل الدخول",
  doorCheckIn: "تسجيل الدخول عند الباب",
  doorCheckInWhat:
    "يوم الفعالية، يُظهر الضيوف بطاقة رمز الاستجابة السريعة من دعوتهم عند الباب — وتمسحها بهاتفك لتُدخلهم.",
  checkInStep1: "يُظهر الضيف بطاقة رمز الاستجابة السريعة عند الباب",
  checkInStep2: "تمسحها هنا، أو تكتب كود الدخول",
  checkInStep3: "ترى اسمه وطاولته — الأخضر يعني أنه دخل",
  scanCamera: "امسح بالكاميرا",
  scanOrType: "امسح رمز الاستجابة السريعة أو اكتب كود الدخول",
  entryCode: "كود الدخول",
  checkInButton: "تسجيل الدخول",
  alreadyEntered: "تم الدخول من قبل",
  enteredAt: "وقت الدخول",
  welcomeBack: "أهلاً",
  unknownCode: "كود دخول غير معروف",
  queuedOffline: "تم الحفظ دون اتصال — سيتم المزامنة عند عودة الإنترنت",
  pendingSync: "بانتظار المزامنة",
  syncNow: "مزامنة الآن",
  synced: "تمت المزامنة",
  welcome: "أهلاً",
  cordiallyInvited: "يسعدنا دعوتك",
  chooseYourSeat: "اختر مقعدك",
  cantMakeIt: "لن أستطيع الحضور؟",
  pickYourSeat: "اختر مقعدك",
  // v1.5 (P1-6): عنوان "المكان الحقيقي" أُزيل — الخريطة تعرض مصغّرة
  // صورة المكان عند وجودها، ولا شيء عند عدم وجودها.
  confirmYourSeat: "أكّد مقعدك",
  almostThere: "أوشكنا على الانتهاء",
  heldForYou: "محجوز لك",
  chooseYourMeal: "اختر وجبتك",
  anythingWeShouldKnow: "هل هناك ما يجب أن نعرفه؟ — مثلاً حساسية",
  confirmBooking: "تأكيد الحجز",
  changeSeat: "تغيير المقعد",
  youAreIn: "تم تأكيد حضورك",
  seeYouThere: "نراك هناك",
  addToCalendar: "أضف إلى التقويم",
  showAtDoor: "أظهر هذه البطاقة عند الباب",
  table: "طاولة",
  seat: "مقعد",
  row: "صف",
  stage: "المسرح",
  danceFloor: "حلبة الرقص",
  entrance: "المدخل",
  longTable: "طاولة طويلة",
  holdExpired: "انتهت مدة الحجز المؤقت — اختر مقعداً مجدداً",
  seatTaken: "تم حجز هذا المقعد للتو — اختر مقعداً آخر",
  declinedTitle: "سنفتقدك",
  declinedBody: "شكراً لإخبارنا. تم تحرير مقعدك.",
  undoDecline: "في الحقيقة، سأحضر",
  registerName: "اسمك من فضلك",
  registerHint: "سيظهر اسمك للمضيف عند حجزك.",
  registerButton: "متابعة إلى دعوتك",
  eventFull: "هذه الفعالية ممتلئة.",
  backToDashboard: "عودة إلى اللوحة",
  viewGuests: "الضيوف والروابط",
  settings: "الإعدادات",
  mealOptions: "خيارات الوجبات",
  linkMode: "نوع الرابط",
  openGeneralLink: "فتح الرابط العام",
  closeGeneralLink: "إغلاق الرابط العام",
  yourReservedSeat: "مقعدك محجوز",
  confirmMealOnly: "فقط أكّد واختر وجبتك.",
  loading: "جارٍ التحميل…",
  error: "حدث خطأ. حاول مرة أخرى.",
  thePlace: "المكان",
  viewPhoto: "اضغط لرؤية المكان",
  hidePhoto: "إخفاء الصورة",
  seatTakenTitle: "تم حجز هذا المقعد للتو",
  seatTakenWhy: "ضيف آخر أكّده قبلك بلحظات.",
  seatTakenNext: "اختر مقعداً ذهبياً آخر — دعوتك ما زالت مفتوحة.",
  holdExpiredTitle: "انتهت مدة حجزك المؤقت",
  holdExpiredWhy:
    "يُحجز المقعد لمدة 5 دقائق، وبعدها يعود إلى القاعة ليتمكن ضيوف آخرون من اختياره.",
  holdExpiredNext: "اختر مقعدك مجدداً — الأمر يستغرق ثوانٍ فقط.",
  partyLimitTitle: "هذا أكثر من عدد المقاعد التي تغطيها دعوتك",
  partyLimitWhy: "دعوتك تغطي عدداً محدداً من المقاعد.",
  partyLimitNext: "اختر مقاعد أقل، أو اطلب من المضيف دعوة أكبر.",
  // v2.4 (item 1): ضيف معه دعوة لعدد من المقاعد يحجزها كلها قبل
  // التأكيد — والخريطة تعرض العدّ الجاري ليعرف أين وصل.
  seatsHeldProgress: "حجزت {held} من {total} مقاعد",
  seatsHeldMore: "اضغط على مقعد ذهبي آخر لحجز {remaining}",
  seatsHeldDone: "تم حجز كل المقاعد — أكّد بالأسفل",
  invalidLinkTitle: "رابط الدعوة هذا لا يعمل",
  invalidLinkWhy: "قد يكون الرابط مكتوباً بشكل خاطئ أو ألغاه المضيف أو انتهت صلاحيته.",
  invalidLinkNext: "اطلب من المضيف إرسال رابط جديد.",
  // v2.4 (item 5): ضيف يفتح رابط فعالية حذفها المضيف يجب أن يسمع ذلك
  // بوضوح — لا "حدث خطأ ما".
  eventDeletedTitle: "حذف المضيف هذه الفعالية",
  eventDeletedWhy: "حذف المضيف فعالية «{name}». دعوتك لم تعد تعمل.",
  rateLimitedTitle: "محاولات كثيرة — انتظر لحظة",
  rateLimitedWhy: "نبطئ المحاولات المتكررة للحفاظ على عدالة الحجز.",
  rateLimitedNext: "انتظر بضع ثوانٍ وحاول مجدداً.",
  badFileTitle: "تعذّرت قراءة هذا الملف",
  badFileWhy:
    "قد يكون نوعه غير صحيح أو تالفاً. نقبل ملفات جداول البيانات (.xlsx، .xls، .csv) حتى 5 ميغابايت.",
  badFileNext: "تحقق من الملف وحاول مجدداً، أو الصق القائمة كنص بدلاً من ذلك.",
  offlineTitle: "أنت غير متصل",
  offlineWhy:
    "تم حفظ تسجيل الدخول على هذا الجهاز وسيتم مزامنته عند عودة الإنترنت.",
  offlineNext: "تابع تسجيل الضيوف — لن يضيع شيء.",
  unknownCodeTitle: "لا يوجد ضيف بهذا الكود",
  unknownCodeWhy:
    "قد يكون الكود مكتوباً بشكل خاطئ، أو قد لا يكون الضيف في قائمة هذه الفعالية.",
  unknownCodeNext: "تحقق من الكود على بطاقة الضيف وحاول مجدداً.",
  errorTitle: "حدث خطأ ما",
  errorWhy: "تعذّر إكمال ذلك. لم يتم حفظ أي شيء.",
  errorNext: "حاول مجدداً — وإذا تكرر الأمر، حدّث الصفحة.",
  // v2.5 — محجوز مؤقتاً مقابل مؤكد، النقص، ضيوف أُزيلوا، الرقم السري
  // للباب، أكواد غير صحيحة، أخطاء الكاميرا، CSV، تغيير القاعة، تأكيد الحفظ.
  // v2.8 Wave 2 — door tool.
  doorTitle: "الباب",
  doorProgress: "وصل {arrived} من {expected} — {pct}٪",
  doorStillOutsideCount: "لسه برّه: {count}",
  doorScanQr: "امسح الرمز",
  doorTypeCode: "اكتب كود الدخول",
  doorGo: "تم",
  doorPinGateTitle: "اكتب الرقم السري للباب",
  doorPinGateWhy: "الباب ده محمي برقم سري حدده المضيف.",
  doorPinGateWrong:
    "الرقم خطأ — الرقم السري ده حدده المضيف. اطلب الرقم السري من المضيف.",
  doorPinSetMark: "الرقم متعيّن",
  doorIn: "دخل — {time}",
  doorAlreadyIn: "دخل قبل كده — دخل الساعة {time}",
  doorPartySize: "المجموعة: {n}",
  doorPartyWith: "المجموعة {n} — {name} + {rest}",
  doorMeal: "الوجبة: {meal}",
  doorUnknownCodeNext: "تحقق من الكود وحاول مجدداً، أو ابحث بالاسم بالأسفل.",
  doorSearchLabel: "ابحث بالاسم أو كود الدخول",
  doorSearchPlaceholder: "الاسم أو كود الدخول",
  doorSearchNoResults: "مفيش ضيف بالاسم أو الكود ده في الفعالية دي.",
  doorNotComing: "مش جاي — متدخلوش بالكود ده",
  doorStillOutsideHeader: "لسه برّه — {count}",
  doorOfflineWaiting: "غير متصل — {n} عمليات تسجيل بانتظار المزامنة",
  doorQueued: "في الانتظار — ستتم المزامنة عند عودة الإنترنت",
  doorFinishedTitle: "الفعالية دي خلصت",
  doorFinishedWhy: "الباب اتقفل — العرض ده سجل بس. مينفعش تسجيل دخول بعد كده.",
  doorNoManage: "الباب مبيغيّرش الضيوف أو الروابط أو الإعدادات — اسأل المضيف.",
  doorAskHost: "اسأل المضيف",
  doorSetupTitle: "تجهيز الباب",
  doorSetupStep1: "عيّن الرقم السري للباب",
  doorSetupStep2: "افتح صفحة الباب على تليفون الباب وجرّب مسحة واحدة",
  doorSetupStep3: "قول لفريق الباب الرقم السري",
  doorSetupPinSet: "الرقم السري للباب متعيّن",
  doorSetupPinNotSet: "لسه مفيش رقم سري للباب",
  doorSetupSettingsLink: "عيّن الرقم السري من الإعدادات",
  doorSetupOpenDoor: "افتح صفحة الباب",
  doorArrivedList: "اللي دخلوا — {count}",
  doorGuestDetail: "ضيف",
  seatHeldTitle: "هذا المقعد محجوز مؤقتاً الآن",
  seatHeldWhy:
    "ضيف آخر يحجزه مؤقتاً — يتحرر إذا لم يؤكد خلال 5 دقائق.",
  seatHeldNext: "اختر مقعداً ذهبياً آخر، أو انتظر لحظة وحاول مجدداً.",
  partyShortfallTitle: "حجزت {held} من {party} مقاعد",
  partyShortfallWhy:
    "دعوتك تغطي {party} مقاعد وحجزت {held} فقط. احجز الباقي، أو أخبرنا أن عددكم أقل.",
  partyShortfallNext:
    "اختر المقاعد الناقصة من الخريطة، أو اختر عدد القادمين بالأسفل.",
  comingCountLabel: "كم عدد القادمين منكم؟",
  comingCountHint: "أقل من عدد دعوتك — سيرى المضيف النقص.",
  hostQuestionsTitle: "بعض الأسئلة من المضيف",
  declineConfirmTitle: "هل أنت متأكد أنك لن تحضر؟",
  declineConfirmBody:
    "سيتم تحرير مقعدك لضيف آخر. رابطك يبقى صالحاً إذا غيّرت رأيك.",
  declineConfirmYes: "نعم، لن أحضر",
  declineConfirmNo: "احتفظ بدعوتي",
  guestRemovedTitle: "تمت إزالة هذه الدعوة",
  guestRemovedWhy: "أزال المضيف {guest} من «{event}».",
  invalidHostLinkTitle: "رابط المضيف هذا لا يعمل",
  invalidHostLinkWhy:
    "قد يكون الرابط مكتوباً بشكل خاطئ، أو تم استبداله — اطلب الرابط الحالي من الشخص الذي أنشأ الفعالية.",
  seatStateHeld: "محجوز مؤقتاً",
  checkinsStarted: "بدأ تسجيل الدخول",
  invalidCodeTitle: "هذا الكود لا يبدو صحيحاً",
  invalidCodeWhy:
    "أكواد الدخول تبدو مثل QW-XXXX-XX — حرفان، ثم أربعة أحرف، ثم حرفان.",
  invalidCodeNext: "تحقق من الكود على بطاقة الضيف واكتبه مجدداً.",
  noCameraTitle: "لم يتم العثور على كاميرا",
  noCameraWhy: "هذا الجهاز ليس به كاميرا — اكتب كود الدخول بدلاً من ذلك.",
  cameraDeniedTitle: "الكاميرا محظورة",
  cameraDeniedWhy:
    "منع المتصفح الوصول إلى الكاميرا — اسمح به من إعدادات المتصفح، أو اكتب كود الدخول بدلاً من ذلك.",
  cameraErrorTitle: "تعذّر تشغيل الكاميرا",
  cameraErrorWhy: "حدث خطأ ما مع الكاميرا — اكتب كود الدخول بدلاً من ذلك.",
  entryCodePlaceholder: "QW-XXXX-XX",
  doorPinLabel: "الرقم السري للباب",
  doorPinHint:
    "اختياري — عند تعيينه، تطلب صفحة الباب هذا الرقم قبل تسجيل دخول أي ضيف.",
  doorPinPlaceholder: "4–8 أرقام",
  doorPinWrong: "الرقم خطأ — حاول مجدداً.",
  notConfirmedTitle: "لا يوجد حجز مؤكد",
  notConfirmedWhy:
    "هذا الضيف لم يؤكد مقعداً بعد — كوده يعمل فقط بعد التأكيد.",
  notConfirmedNext: "اطلب من الضيف التأكيد من رابط دعوته أولاً.",
  csvExport: "تنزيل قائمة الضيوف كملف",
  phoneLabel: "الهاتف",
  phonePlaceholder: "رقم واتساب، مثال +20 100 123 4567",
  guestRemovedNotice: "تمت إزالة {name}",
  guestRemovedUndo: "تراجع",
  guestAnswers: "الإجابات",
  guestNote: "ملاحظة",
  removeGuestConfirm: "إزالة {name}؟",
  shortfallsTitle: "مقاعد أقل من الدعوة",
  shortfallLine: "{name} — {booked} من {party} مقاعد (ينقص {missing})",
  savedToast: "تم الحفظ",
  cancel: "إلغاء",
  timeChangeNotice:
    "لا يتم إخبار الضيوف تلقائياً عند تغيير الوقت — أرسل لهم الوقت الجديد مع رابط الدعوة.",
  nameLimitHint: "حتى 120 حرفاً.",
  assumedCheck:
    "تم افتراض بعض التفاصيل من وصفك — تحقق منها في النموذج بالأسفل قبل المتابعة.",
  venueChangeTitle: "تغيير القاعة",
  venueChangeConfirm: "غيّر القاعة — قد تتحرك المقاعد المحجوزة",
  currentVenue: "الحالية",
  venueChangeWarning:
    "الضيوف المحجوزون يحتفظون بمقاعدهم إذا وجدت في القاعة الجديدة. ومن يختفي مقعده يعود لاختيار مقعد — ورابطه يخبره بذلك.",
  venueChangedMoved: "عاد {name} لاختيار مقعد",
  mapLockedEdit:
    "المقاعد محجوزة بالفعل — يمكنك تغيير الخريطة، لكن الضيوف المحجوزين يحتفظون بمقاعدهم إذا وجدت في الخريطة الجديدة.",
  mealDeleteWarning:
    "هذه الوجبة مختارة من {seats} {seatWord}. حذفها يزيل هؤلاء الضيوف من عدّ الوجبات.",
  mealDeleteConfirm: "احذف على أي حال",
  themeLineCinema: "صفوف سينما داكنة تحت شاشة كبيرة — أجواء ليلة سينمائية",
  inviteMessage:
    "{name}، أنت مدعو!\n{event} — {date} في {time}\nاختار مقعدك من هنا: {link}",
  reminderMessage:
    "{name}، تذكير سريع!\n{event} — {date} في {time}\nمقعدك مستنيك: {link}",
  swapSeatOf: "{name} — المقعد {n} من {total} في {table}",
  vipGroupExplain:
    "تعيين كبار الشخصيات يكون مقعداً في كل مرة. لمجموعة من {n}، عيّن {n} {seatWord} — وكل ضيف يؤكد وجبته بنفسه.",
  notFoundTitle: "هذه الصفحة غير موجودة",
  notFoundWhy: "قد يكون الرابط خاطئاً أو تمت إزالة الصفحة.",
  notFoundBack: "العودة إلى الصفحة الرئيسية",
  yourInvitation: "دعوتك",
  seatOne: "مقعد",
  seatMany: "مقاعد",
  checkinOne: "تسجيل دخول",
  checkinMany: "تسجيلات دخول",
  nameRequired: "من فضلك أدخل اسماً.",
  nameRequiredWhy: "يحتاج المضيف إلى اسم ليعرف من القادم.",
  eventNameRequired: "من فضلك سمِّ الفعالية.",
  dateInvalid: "من فضلك اختر تاريخاً ووقتاً صحيحين.",
  dateInvalidWhy: "تعذّرت قراءة التاريخ — اختره من التقويم.",
  datePast: "هذا التاريخ في الماضي.",
  datePastWhy: "الدعوة تحتاج تاريخاً لم يحدث بعد.",
  fileTooBig: "هذا الملف كبير جداً (أكثر من 5 ميغابايت).",
  pasteEmpty: "الصق قائمة الضيوف أولاً.",
  pasteEmptyWhy: "ضيف في كل سطر — الاسم، وعدد مقاعد اختياري.",
  pasteEmptyNext: "الصق القائمة في المربع، ثم اضغط «مراجعة».",
  skippedRows: "صفوف لم تُحفَظ — تحتاج تصحيحاً:",
  skippedRowOne: "صف لم يُحفَظ — يحتاج تصحيحاً:",
  file: "الملف",
  layoutRound: "طاولات مستديرة",
  layoutCinema: "صفوف سينما",
  shapeRound: "طاولات مستديرة حول حلبة رقص — أسلوب عشاء",
  shapeCinema: "صفوف سينما تواجه مسرحاً وشاشة رئيسية",
  mainScreen: "الشاشة الرئيسية",
  hostAccess: "وصول المضيف",
  hostAccessWhat:
    "هذا الرابط يفتح اللوحة. أي شخص معه الرابط يمكنه إدارة هذه الفعالية — احتفظ به لنفسك. إعادة توليده تُنهي الرابط القديم.",
  hostLink: "رابط المضيف",
  regenerateHostLink: "إعادة توليد رابط المضيف",
  hostLinkRegenerateConfirm: "اضغط مجدداً — الرابط القديم سيتوقف عن العمل",
  hostLinkRegenerated:
    "تم إنشاء رابط مضيف جديد — الرابط القديم لم يعد يعمل. احفظ الرابط الجديد الآن.",
  // Demo reset (Phase 2): the hosted demo event only — never on a real event.
  demoReset: "إعادة تعيين العرض",
  demoResetWhat:
    "يمسح كل الضيوف والحجوزات وعمليات الدخول في الفعالية التجريبية ويحرر جميع المقاعد — وتعود القاعة فارغة كما يراها الزوار أول مرة.",
  demoResetConfirm: "اضغط مجدداً — سيتم حذف كل الضيوف والحجوزات في العرض",
  demoResetDone: "تمت إعادة تعيين العرض — القاعة فارغة مجدداً.",
  // Demo explore (v2.2): the demo opens without a host link; taking one
  // is optional, and only unlocks the Reset demo button.
  demoExploreNote: "أنت تستكشف العرض — لا حاجة لرابط مضيف.",
  demoClaim: "احصل على رابط مضيف لهذا العرض",
  demoClaimWhat:
    "خذ رابط مضيف إذا أردت واحداً محفوظاً لهذه الفعالية — وهو يفتح أيضاً زر إعادة تعيين العرض بالأسفل.",
  hostGateTitle: "هذه لوحة المضيف",
  hostGateWhy:
    "رابط المضيف فقط هو الذي يفتح هذه الصفحة. الصق رابط المضيف أو السر أدناه — أو أنشئ رابط مضيف إذا لم يكن لهذه الفعالية رابط بعد.",
  // v2.5 (A15): جملة "يُعرض مرة واحدة" حُذفت — رابط المضيف يبقى
  // متاحاً في قسم وصول المضيف داخل اللوحة، فالنص يقول أين يوجد
  // بدلاً من التحذير بأنه سيختفي.
  hostGateWhereFrom:
    "رابط المضيف موجود في اللوحة، في قسم وصول المضيف — اطلبه من الشخص الذي أنشأ الفعالية.",
  hostGatePlaceholder: "الصق رابط المضيف أو السر…",
  hostGateButton: "فتح اللوحة",
  hostGateNoLink: "لا يوجد رابط مضيف لهذه الفعالية بعد؟",
  hostGateCreate: "إنشاء رابط مضيف",
  hostGateCreated: "تم إنشاء رابط المضيف — احفظه الآن.",
  // v2.4 (item 3): لوحة النجاح بعد الإنشاء في أعلى الصفحة — وهذه هي
  // الملاحظة داخلها، يستحيل تفويتها.
  hostLinkSaveWarning:
    "احفظ هذا الرابط الآن — وهو موجود أيضاً في قسم وصول المضيف في لوحتك.",
  hostGateWrong: "هذا الرابط لا يعمل لهذه الفعالية — تحقق منه وحاول مجدداً.",
  // حسابات المضيف (الإصدار ٢٫١١، المرحلة ٣). حساب واحد لكل مناسبات
  // المضيف — اختياري، وليس إلزامياً أبداً؛ رابط المضيف يظل يعمل.
  accountTitle: "حسابك",
  accountWhat:
    "حساب واحد لكل مناسباتك — سجّل دخولك مرة واحدة، ومناسباتك لك على أي جهاز. وروابط المضيف تظل تعمل أيضًا.",
  accountEmail: "البريد الإلكتروني",
  accountPassword: "كلمة المرور",
  accountPasswordPlaceholder: "٨ أحرف على الأقل",
  accountSignIn: "تسجيل الدخول",
  accountCreate: "إنشاء حساب",
  accountSignOut: "تسجيل الخروج",
  accountSignedInAs: "مسجَّل دخولك باسم",
  accountNeedAccount: "ليس لديك حساب بعد؟ أنشئ واحدًا — يستغرق دقيقة.",
  accountHaveAccount: "لديك حساب بالفعل؟ سجّل دخولك.",
  accountResetCode: "رمز الاستعادة",
  accountResetCodeWhat:
    "احفظ هذا الرمز في مكان آمن — إنه الطريقة الوحيدة للعودة إذا نسيت كلمة المرور. لا توجد استعادة بالبريد.",
  accountResetCodeSaved: "تم حفظ رمز الاستعادة — احتفظ به في مكان آمن.",
  accountForgot: "نسيت كلمة المرور؟",
  accountReset: "إعادة تعيين كلمة المرور",
  accountResetDone: "تم تغيير كلمة المرور — سجّل دخولك بكلمة المرور الجديدة.",
  accountClaim: "احفظ هذه المناسبة في حسابي",
  accountClaimWhat:
    "المطالبة لا تغيّر رابط المضيف أبدًا — يظل يعمل. هي فقط تربط هذه المناسبة بحسابك، لتفتحها بتسجيل الدخول.",
  accountClaimed: "هذه المناسبة محفوظة في حسابك.",
  accountClaimedByOther: "هذه المناسبة تخص حسابًا آخر بالفعل.",
  accountClaimedByOtherNext:
    "إذا كانت هذه مناسبتك، سجّل دخولك بالحساب الذي طالب بها — أو استخدم رابط المضيف.",
  accountSessions: "الأجهزة المسجَّل دخولها",
  accountRevoke: "سجّل خروج هذا الجهاز",
  accountCurrentDevice: "هذا الجهاز",
  accountLastSeen: "آخر استخدام",
  accountNewResetCode: "احصل على رمز استعادة جديد",
  accountNewResetCodeWhat: "الرمز القديم يتوقف عن العمل فورًا.",
  accountSaveToAccount: "احفظ هذه المناسبة في حسابي",
  accountSaveToAccountWhat:
    "سجّل دخولك، وستُربط المناسبة بحسابك إضافةً إلى رابط المضيف.",
  accountWrong: "البريد الإلكتروني أو كلمة المرور خطأ — تحقق منهما وحاول مجددًا.",
  accountWrongWhy: "البريد الإلكتروني أو كلمة المرور لا يطابقان الحساب.",
  accountExists: "يوجد حساب بهذا البريد الإلكتروني بالفعل — سجّل دخولك بدلًا من ذلك.",
  accountExistsWhy: "هذا البريد الإلكتروني مسجَّل بالفعل.",
  accountClaimedByOtherWhy: "حساب آخر طالب بهذه المناسبة أولًا.",
  accountWrongResetWhy: "الرمز لا يطابق الرمز المحفوظ لهذا الحساب.",
  accountClaimNeedsProof: "المطالبة تحتاج رابط المضيف أو رمز الاستعادة الخاص بهذه المناسبة.",
  accountWrongReset: "رمز الاستعادة هذا خطأ.",
  accountWrongResetNext: "تحقق من الرمز الذي حفظته عند إنشاء الحساب، وحاول مجددًا.",
  accountSignInFirst: "سجّل دخولك لحفظ هذه المناسبة في حسابك.",
  csrfTitle: "تعذّر التحقق من هذا التغيير",
  csrfWhy: "تعذّر على الصفحة إثبات أن هذا التغيير جاء منك.",
  csrfNext: "أعد تحميل الصفحة وحاول مجددًا.",
  privateLinksWhat:
    "كل ضيف له رابط خاص به — انسخه وأرسله على واتساب.",
  generalLinkWhat:
    "رابط واحد يمكن لأي شخص فتحه — يكتب الضيوف أسماءهم أولاً، ثم توافق عليهم.",
  generalLinkOpens: "فتحات الرابط العام: {n}",
  generalLinkOpensWhat:
    "عدد واحد لكل متصفح — نفس المتصفح لو فتح الرابط تاني مش بيتحسب تاني. دي متصفحات، مش ناس.",
  sendWhatsApp: "واتساب",
  manageGuests: "إدارة الضيوف",
  remindWhat:
    "التذكير يفتح واتساب برسالة جاهزة — تختار الضيف وترسلها بنفسك. لا يتم إرسال أي شيء تلقائياً.",
  remindOpened: "التذكير جاهز",
  pickMealFirst: "اختر وجبة للمتابعة.",
  enterNameFirst: "أدخل اسمك للمتابعة.",
  enterCodeFirst: "اكتب كود الدخول للمتابعة.",
  enterHostLinkFirst: "الصق رابط المضيف للمتابعة.",
  stopCamera: "إيقاف الكاميرا",
  backToInvitation: "عودة إلى الدعوة",
  waitingLive: "بانتظار الموافقة — هذه الصفحة تتحدث من تلقاء نفسها.",
  linesSkipped: "أسطر سيتم تخطيها",
  lineSkippedOne: "سطر سيتم تخطيه",
  eventSettings: "إعدادات الفعالية",
  settingsSaved: "تم حفظ الإعدادات",
  inviteText: "نص الدعوة",
  inviteTextHint: "يظهر في دعوة الضيف، تحت اسمه.",
  mealNameAr: "الاسم بالعربية (اختياري)",
  addMeal: "إضافة وجبة",
  customQuestions: "أسئلة إضافية",
  customQuestionsHint: "تُسأل عند تأكيد الضيف — مثلاً حساسية الطعام.",
  addQuestion: "إضافة سؤال",
  questionPlaceholder: "مثلاً: أي حساسية طعام؟",
  eventTheme: "السمة",
  themeHint: "الدعوة وخريطة المقاعد تتبعان هذا الشكل.",
  themeVenueDefault: "سمة المكان نفسه",
  saveSettings: "حفظ الإعدادات",
  // Delete event (v2.2): host-only, two-tap confirm, cannot be undone.
  deleteEvent: "احذف هذه الفعالية",
  deleteEventWhat:
    "يحذف الفعالية وضيوفها وحجوزاتها وعمليات الدخول. لا يمكن التراجع عن هذا.",
  deleteEventConfirm: "اضغط مجدداً — سيتم حذف الفعالية وكل ما فيها",
  themeMode: "السمة",
  themeLight: "فاتح",
  themeDark: "داكن",
  themeSystem: "النظام",
  pickerStepShape: "الخطوة ١ — الشكل",
  pickerStepTheme: "الخطوة ٢ — الشكل النهائي",
  chooseTheme: "اختر الشكل النهائي",
  backToShape: "عودة إلى الشكل",
  themeLineGrand: "عاجي دافئ وخشب — الشكل الكلاسيكي للعشاء",
  themeLineBlackGold: "أسود وذهبي — شكل الحفل الرسمي",
  themeLineGarden: "أخضر منعش — شكل الأمسية الخارجية",
  themeCinemaFixed: "صفوف السينما تحتفظ بسمتها الداكنة — شكل واحد صُمم للشاشة.",
  mapHint: "اضغط على مقعد ذهبي لحجزه — الذهبي متاح، والعنابي محجوز.",
  createNeedsDetails: "سمِّ الفعالية واختر التاريخ للمتابعة.",
  allReplied: "ردّ الجميع — لا شيء لمتابعته.",
  // v1.5 (P1-2): عند ٠ ضيوف "ردّ الجميع" كذبة — الحالة الفارغة تقول
  // ما ينقص بدلاً من ذلك.
  noGuestsWaiting: "لا ضيوف بعد — استورد قائمتك لترى من لم يردّ بعد.",
  noGuestsYet: "لا ضيوف بعد — استورد قائمتك أعلاه وستظهر روابطهم هنا.",
  noGuestsLinks: "لا ضيوف بعد — أضفهم من صفحة الضيوف وستظهر روابطهم هنا.",
  noUnseated: "الجميع لديهم مقاعد.",
  // v1.5 (P1-2): عند ٠ ضيوف "الجميع لديهم مقاعد" كذبة — نفس القاعدة
  // مثل noGuestsWaiting أعلاه.
  noGuestsSeats: "لا ضيوف بعد — أضف الضيوف أولاً.",
  noSeated: "لا أحد لديه مقعد بعد — ستظهر المقاعد هنا بعد حجز الضيوف.",
  suggestionsWhat: "نملأ الطاولات قبل فتح طاولة جديدة، ونُبقي المجموعات معاً.",
  mealRequired: "وجبة واحدة على الأقل مطلوبة — يختار الضيف واحدة عند التأكيد.",
  mealMax: "حتى ٦ خيارات وجبات.",
  questionMax: "حتى ٤ أسئلة إضافية.",
  // نقاء اللغة (v1.3.1): كل نص يظهر للمستخدم يعيش هنا، بلغة الواجهة —
  // لا شيء مكتوب مباشرة في المكوّنات، ولا شيء ينتجه الخادم أو المحلّل
  // بالإنجليزية يُعرض كما هو.
  pastePlaceholder: "عمر حسن\nعائلة ليلى (4)\nسارة — 2 | كبار الضيوف\nأحمد ٣",
  mealNameEn: "الاسم بالإنجليزية",
  switchLanguage: "تغيير اللغة",
  dismiss: "إغلاق",
  arrived: "وصل",
  waitingApproval: "بانتظار الموافقة",
  addToCalendarGoogle: "أضف إلى التقويم — جوجل",
  addToCalendarFile: "أضف إلى التقويم — .ics",
  metaDescription:
    "دعوة سينمائية يختار فيها كل ضيف مقعده في ثوانٍ، ويشاهد المضيف القاعة تمتلئ مباشرة.",
  warnNoName: "تعذّرت قراءة اسم من هذا السطر.",
  warnOnlyNumber: "هذا السطر رقم فقط — لا يوجد اسم.",
  warnShortName: "الاسم يبدو قصيراً جداً — تحقق منه.",
  warnPartyZero: "عدد المقاعد 0 لا معنى له — حُسب كمقعد واحد.",
  warnPartyCap: "عدد المقاعد فوق 20 — تم تحديده بـ 20 مقعداً.",
  warnDuplicateName:
    "هذا الاسم يظهر أكثر من مرة — تأكد أنه ليس نفس الضيف مرتين.",
  skippedNameReason:
    "الاسم فارغ أو غير مقروء بعد إزالة التنسيق — صحّحه في شاشة المراجعة.",
  guestNameTooLong: "الاسم طويل جداً — 120 حرفاً كحد أقصى",
  photoNoUpload: "لم يتم رفع أي صورة. اختر صورة JPG أو PNG أو WebP.",
  photoNotPhoto: "هذا الملف ليس صورة. اختر صورة JPG أو PNG أو WebP.",
  photoTooBig: "هذه الصورة أكبر من 5 ميغابايت. اختر صورة أصغر.",
  photoTooBigServer: "هذه الصورة كبيرة جداً (أكثر من 2 ميغابايت). اختر صورة أصغر.",
  photoProcessFailed: "تعذّرت معالجة هذه الصورة.",
  // v1.4 — event state, duplicate, two-tap VIP, scoped check-in.
  upcoming: "قادمة",
  finished: "منتهية",
  duplicateEvent: "تكرار الفعالية",
  duplicateTitle: "تكرار هذه الفعالية",
  duplicateWhat:
    "نسخة جديدة تبدأ من إعدادات هذه الفعالية — المكان، والسمة، والوجبات، ونص الدعوة، والأسئلة، ونوع الرابط، والحد الأقصى للمقاعد. لا يوجد أي حجز بعد.",
  duplicateCopies: "يُنسخ من هذه الفعالية",
  duplicateNewName: "اسم الفعالية الجديدة",
  duplicateNewNamePlaceholder: "مثال: العشاء السنوي ٢٠٢٨",
  duplicateNewDate: "التاريخ والوقت الجديد",
  duplicateDateWhy: "اختر تاريخاً جديداً — التاريخ القديم لا يُنسخ أبداً.",
  duplicateGuests: "أحضر قائمة الضيوف أيضاً",
  duplicateGuestsWhat:
    "الأسماء فقط — لا أحد محجوز بعد، وسيحصل الجميع على رابط دعوة جديد.",
  duplicateNoGuests: "لا يوجد ضيوف في هذه الفعالية.",
  duplicateCreated:
    "تم إنشاء النسخة — احفظ رابط المضيف الآن.",
  inviteTextPlaceholder: "مثال: لا نستطيع الانتظار للاحتفال معك!",
  noCap: "بلا حد",
  vipSelectedSeat: "المقعد المختار",
  vipConfirmAssign: "احجز هذا المقعد",
  vipCancelSelection: "إلغاء",
  vipConfirmWhat: "لن يتم حجز أي شيء حتى تؤكد.",
  checkinScoped: "تسجيل دخول ضيوف هذه الفعالية فقط.",
  // قاعة مخصصة (v2.3): المضيف يوصف المكان، والموقع يرسم الخريطة،
  // والمضيف يراجعها ويصحّح الحاجات الصغيرة.
  customVenueCard: "قاعتي الخاصة",
  customVenueLine: "اوصف مكانك — هنرسم الخريطة",
  customVenueTitle: "اوصف مكانك",
  customVenuePhotoLabel: "صورة المكان — الضيوف هيشوفوها في الدعوة",
  customVenueDescLabel: "اوصف الطاولات والكراسي",
  customVenueDescPlaceholder:
    "مثال: ١٠ ترابيزات مدورة كل واحدة ١٠ كراسي، ترابيزتين للضيوف المهمين قدام، وساحة رقص في النص",
  drawMyHall: "ارسم قاعتي",
  youSaid: "قلت:",
  checkMapTitle: "راجع الخريطة",
  understoodTitle: "اللي فهمناه",
  assumed: "افتراضي",
  understood: "مفهوم",
  notUsedPart: "ما استخدمناش الجزء ده:",
  couldNotRead: "مقدرناش نفهم الوصف — املى الأرقام دي",
  looksRight: "الخريطة مظبوطة — كمّل",
  adjustMap: "ظبّط الخريطة",
  rowsSuggestion: "صفوف كراسي — استخدم شكل صفوف السينما",
  stageFixed: "المسرح هيفضل في الآخر في النسخة دي.",
  guestCountNote: "عدد الضيوف اللي قلته {count} — والخريطة دي فيها {seats} مقعد.",
  capacitySeats: "{seats} مقعد",
  capacitySeatOne: "مقعد واحد",
  capacityTables: "{tables} طاولة",
  capacityTableOne: "طاولة واحدة",
  seatsPerRound: "عدد الكراسي في الطاولة المدورة",
  seatsPerLong: "عدد الكراسي في الطاولة الطويلة",
  vipTablesLabel: "طاولات كبار الضيوف",
  longTablesLabel: "طاولات طويلة",
  customVenueName: "سمّي قاعتك",
  customVenueNamePlaceholder: "مثال: قاعة الأزهر",
  customVenueNameDefault: "قاعتي — {seatCount}",
  // v2.4 (item 4): القاعات المخصصة مخفية من الاختيار — ومفاتيح
  // "القاعات المحفوظة" ذهبت مع القسم.
  venueDescTooLong: "الوصف ده طويل أوي — ٥٠٠ حرف بالكتير.",
  customDrawFailed: "مقدرناش نرسم القاعة دي",
  customDrawFailedWhy:
    "راجع الأرقام — ممكن القاعة تكون أكبر من النسخة دي، أو الطاولات الطويلة مش نافعة جنب المدورة.",
  customDrawFailedNext: "غيّر الأرقام اللي تحت وارسم تاني.",
  // v2.5 (A1): أسباب رفض مولّد القاعة — نفس نصوص validateHallSpec،
  // عشان شاشة الإنشاء تعرض السبب مش الرسالة العامة.
  hallRoundRange: "الطاولات المدورة لازم تكون بين ٠ و {max}.",
  hallRoundSeats: "الطاولة المدورة بتشيل من ٦ لـ ١٢ مقعد.",
  hallLongRange: "الطاولات الطويلة لازم تكون من ٠ لـ {max}.",
  hallLongSeats: "الطاولة الطويلة بتشيل من ٦ لـ ٢٠ مقعد.",
  hallVipRange: "طاولات كبار الضيوف لازم تكون بين ٠ و ٤.",
  hallDanceFloorBool: "ساحة الرقص لازم تكون شغالة أو مطفية.",
  hallNeedsTable: "القاعة محتاجة طاولة واحدة على الأقل.",
  hallVipMore: "طاولات كبار الضيوف أكتر من الطاولات المدورة.",
  hallTooManySeats:
    "النسخة دي بترسم لحد {max} مقعد — القاعة دي فيها {total}. قلّل الطاولات أو المقاعد في كل طاولة.",
  hallLongNoFit17:
    "الطاولات الطويلة مش نافعة جنب ١٧ طاولة مدورة أو أكتر — الأعمدة الخمسة مالية القاعة. استخدم ١٦ طاولة مدورة أو أقل، أو شيل الطاولات الطويلة.",
  hallLongOneOnly:
    "طاولة طويلة واحدة بس تنفع جنب ٩ لـ ١٦ طاولة مدورة — بتتحط تحت في آخر القاعة. استخدم ٨ طاولات مدورة أو أقل لو عايز طاولات طويلة أكتر، أو خلّي واحدة بس.",
  hallLongTooTall:
    "الطاولات الطويلة دي أطول من إن اتنين يتكوموا على جنب واحد — قلّل المقاعد في كل طاولة طويلة (١٨ أو أقل ينفع اتنين على كل جنب)، أو قلّل الطاولات الطويلة.",
  tableRound: "طاولة {label} · مدورة",
  tableLong: "طاولة {label} · طويلة",
  moveUp: "حرّك لفوق",
  moveDown: "حرّك لتحت",
  moveLeft: "حرّك للشمال",
  moveRight: "حرّك لليمين",
  rowFront: "الصف الأول",
  rowMiddle: "الصف اللي في النص",
  rowBack: "الصف الأخير",
  editorDelete: "شيل الطاولة",
  editorDeleteConfirm: "تشيل {label}؟",
  editorAddTable: "ضيف طاولة",
  editorNoRoom: "مفيش مكان لطاولة تانية في القاعة دي",
  editorReset: "رجّع اللي وصفته",
  done: "تمام",
  editorMoveBlocked: "الحركة دي هتحط الطاولة فوق طاولة تانية — جرّب مكان تاني.",
  editorMoveBlockedWhy: "ده هيحط {label} فوق {other}.",
  editorMove: "حرّك",
  editorMinTable: "القاعة لازم يكون فيها طاولة واحدة على الأقل.",
  editorSeatLimitsRound: "الطاولة المدورة بتشيل من ٦ لـ ١٢ كرسي.",
  editorSeatLimitsLong: "الطاولة الطويلة بتشيل من ١٠ لـ ٢٠ كرسي.",
  mapLocked: "في ضيوف حجزوا خلاص — الخريطة اتقفلت عشان مقعد حد ميتحركش",
  editMap: "غيّر الخريطة",
  noDanceFloorNote: "مفيش مكان لحلبة رقص مع العدد ده من الطاولات.",
  stepDescribe: "الخطوة ٢ أ — اوصف مكانك",
  stepReview: "الخطوة ٢ ب — راجع الخريطة",
  // v2.6 — استرجاع المضيف + النائب، التجميد، الفصل، الوصول، إعادة الإرسال، الرؤية، أنواع القاعات.
  // v2.8 Wave 2 — seating rules.
  rulesTitle: "قواعد الجلوس",
  rulesWhat: "مين لازم يقعد مع مين، ومين لازم يبعد عن مين — محرك الجلوس بيلتزم بالقواعد دي في كل خطوة جلوس.",
  rulesCount: "{count} قواعد — {hard} ملزمة، {soft} تفضيلية",
  rulesCountOne: "قاعدة واحدة — {hard} ملزمة، {soft} تفضيلية",
  rulesEmpty: "لسه مفيش قواعد جلوس — ضيف واحدة من تحت.",
  rulesHard: "ملزمة",
  rulesSoft: "تفضيلية",
  rulesChipTogether: "مع بعض",
  rulesChipNear: "قريبين",
  rulesChipApart: "بعيد عن بعض",
  rulesChipVip: "كبار الضيوف قريب من المسرح",
  rulesRuleTogether: "{a} و {b} لازم يقعدوا مع بعض",
  rulesRuleNear: "{a} و {b} يفضّلوا يقعدوا قريبين من بعض",
  rulesRuleApart: "{a} و {b} لازم يبعدوا عن بعض",
  rulesRuleVip: "{a} بيقعد قريب من المسرح",
  rulesRemove: "شيل",
  rulesRemoveConfirm: "اضغط تاني عشان تشيلها",
  rulesRemoved: "القاعدة اتشالت.",
  rulesAddTitle: "ضيف قاعدة",
  rulesTypeLabel: "نوع القاعدة",
  rulesExplainTogether: "الضيوف دول بيقعدوا على نفس الطاولة دايماً.",
  rulesExplainNear: "نفس الطاولة لو أمكن، أو طاولة جنبها.",
  rulesExplainApart: "الضيوف دول مبيقعدوش على نفس الطاولة أبداً.",
  rulesExplainVip: "الضيف ده بيقعد على طاولة قريبة من المسرح.",
  rulesPickGuests: "اختار الضيوف",
  rulesSearchGuests: "دوّر على ضيف بالاسم",
  rulesPickOne: "اختار ضيف واحد للقاعدة دي.",
  rulesPickTwo: "اختار ضيفين على الأقل للقاعدة دي.",
  rulesPartyOf: "مجموعة من {n}",
  rulesAdd: "ضيف القاعدة",
  rulesAdded: "القاعدة اتضافت.",
  rulesAddedMany: "اتضافت {count} قواعد — بيربطوا الضيوف اللي اخترتهم ببعض.",
  rulesTooBig: "الضيوف دول {count} مينفعش يقعدوا على طاولة واحدة — أكبر طاولة بتشيل {max}. قسّمهم، أو استخدم «يفضّلوا قريبين» بدل كده.",
  rulesConflict: "ده بيتعارض مع «{existing}» — شيل القاعدة دي الأول، أو غيّر القاعدة دي.",
  rulesOverlapWarning: "دي ممكن تكون صعبة تتحقق — {a} بيقعد مع {c}، و{c} لازم يبعد عن {b}.",
  rulesDuplicate: "القاعدة دي موجودة أصلاً.",
  rulesLoadFailed: "مقدرناش نحمّل قواعد الجلوس — اتأكد من الاتصال وحاول تاني.",
  rulesAddFailed: "مقدرناش نضيف القاعدة دي — راجعها وحاول تاني.",
  rulesRemoveFailed: "مقدرناش نشيل القاعدة دي — حاول تاني.",
  rulesApplyToNew: "القواعد بتتطبق على الجلوس الجديد. الضيوف اللي ليهم مقعد خلاص هيفضلوا مكانهم.",
  rulesSeatedAgainst: "{count} ضيوف قاعدين خلاص ضد قاعدة — شوف التحذيرات اللي تحت.",
  rulesCannot: "مش ممكن تتحقق",
  rulesChange: "غيّر القاعدة",
  rulesMoveGuest: "انقل ضيف",
  rulesWarnTogether: "{a} و {b} لازم يقعدوا مع بعض، بس قاعدين في {tableA} و {tableB}.",
  rulesWarnApart: "{a} و {b} مينفعش يقعدوا على نفس الطاولة، بس الاتنين قاعدين في {table}.",
  rulesWarnNear: "{a} و {b} كانوا يفضّلوا يقعدوا قريبين من بعض، بس قاعدين في {tableA} و {tableB}.",
  rulesWarnVip: "{a} المفروض يقعد قريب من المسرح، بس قاعد في {table}.",
  rulesWarnGeneric: "القاعدة دي مش ممكن تتحقق دلوقتي.",
  bulkVerdictFits: "مناسبة للقواعد",
  bulkVerdictSoft: "بتكسر قاعدة تفضيلية ({reason})",
  bulkVerdictBlockedApart: "مقفولة — لازم يبعدوا عن بعض",
  bulkVerdictBlockedTogether: "مقفولة — لازم يقعدوا مع بعض",
  bulkVerdictWhyApart: "{a} لازم يبعد عن {b}، اللي قاعد في {table}.",
  bulkVerdictWhyTogether: "{a} لازم يقعد مع {b}، اللي قاعد في {table}.",
  bulkVerdictWhyNear: "{a} يفضّل يقعد قريب من {b}، اللي قاعد في {table}.",
  bulkVerdictWhyVip: "{a} المفروض يقعد قريب من المسرح.",
  bulkSoftConfirm: "دي بتكسر قاعدة تفضيلية: {reason}. تقعّدهم هنا برضه؟",
  bulkSeatAnyway: "قعّدهم برضه",
  recoveryCodeTitle: "كود الاسترجاع بتاعك",
  recoveryCodeWhy: "احفظ الكود ده في مكان آمن. لو ضيّعت لينك المضيف، الكود ده بيرجّعك — ومحدش غيرك يقدر يستخدمه.",
  recoveryCodeWrong: "الكود ده مش مطابق للفعالية دي — راجعه وحاول تاني، أو اسأل النائب عن لينك المضيف.",
  deputyTitle: "نائب المضيف",
  deputyName: "اسم النائب",
  deputySecretWhy: "النائب يقدر يشغّل لوحة التحكم باللينك بتاعه. لو لغيت صلاحيته، مفيش حاجة بتتغير بالنسبة لك.",
  deputyRevoked: "تم إلغاء النائب — صلاحيته هو بس اللي اتشالت.",
  frozenChange: "تغيير المقعد والوجبة اتقفل عند موعد أعداد المكان — اسأل المضيف يغيّرهملك",
  frozenMeal: "اختيار الوجبات اتقفل عند موعد أعداد المكان — اسأل المضيف.",
  keepApartRefusal: "الطاولة دي فيها ضيف لازم متقعدش معاه — اختار طاولة تانية، أو اسأل المضيف",
  accessibleHeld: "المقعد ده محجوز لضيف طلب وصول بدون درجات — اختار مقعد تاني",
  accessEntrance: "قريب من المدخل",
  accessStepFree: "وصول بدون درجات",
  accessRequestLabel: "احتياجات الوصول",
  resendTitle: "ضيّعت اللينك؟",
  resendWhy: "اكتب اسمك وكود الدخول — لينك دعوتك هيظهر هنا. المضيف هيشوف إنك طلبت.",
  resendNoMatch: "مفيش دعوة مطابقة للبيانات دي — راجع الاسم وكود الدخول، أو اسأل المضيف عن اللينك بتاعك.",
  stillOutsideTitle: "لسه برّه",
  // v2.6 frontend (final review round) — 3D hall view, 2D zoom,
  // and the bare-/checkin event picker.
  // v2.8 Wave 2 — ticket + error UI.
  ticketPartyOf: "عدد الضيوف {n}",
  ticketPlusOthers: "{name} + {n}",
  ticketAccessEntrance: "مقعد قريب من المدخل",
  ticketAccessStepFree: "بدون درجات — مقعد قريب من المدخل",
  errKeepApartTitle: "هذا المقعد غير متاح لك",
  errKeepApartWhy: "هذه الطاولة محفوظة لضيف آخر.",
  errKeepApartNext: "اختر مقعداً ذهبياً في طاولة أخرى، أو اسأل المضيف.",
  errShortfallTitle: "عدد المقاعد اللي حجزتها أقل من عدد دعوتك",
  errShortfallWhy:
    "دعوتك بتغطي عدد ثابت من المقاعد — احجزهم كلهم، أو قولنا إن عددكم أقل.",
  errDeclinedNext: "رابط دعوتك لسه شغال لو غيّرت رأيك.",
  errNotYourSeatTitle: "المقعد ده مش بتاعك عشان تغيّره",
  errNotYourSeatWhy: "اللي حجز المقعد بس هو اللي يقدر يغيّره.",
  errNotYourSeatNext: "اختار مقعدك من الخريطة، أو اسأل المضيف.",
  errFrozenTitle: "تغيير المقعد والوجبة اتقفل",
  errFrozenNext: "اطلب من المضيف يغيّرهم لك.",
  errAccessibleHeldTitle: "المقعد ده متساب فاضي",
  errAccessibleHeldWhy: "متساب فاضي لضيف طلب وصول بدون درجات.",
  errAccessibleHeldNext: "اختار مقعد ذهبي تاني.",
  errHoldPendingTitle: "اختيار مقعدك مستني موافقة المضيف",
  errHoldPendingWhy: "المضيف بيراجع كل اختيار مقعد قبل ما يتأكد.",
  errHoldPendingNext: "هتشوف بطاقة دخولك هنا لما تتوافق عليها.",
  errWrongPinTitle: "الرقم السري للباب غلط",
  errWrongPinWhy: "الرقم السري ده حطّه المضيف.",
  errWrongPinNext: "اطلب الرقم السري للباب من المضيف.",
  errGeneralClosedTitle: "رابط الدعوة ده اتقفل",
  errGeneralClosedWhy: "المضيف قفل الرابط العام.",
  errGeneralClosedNext: "اطلب من المضيف رابط دعوتك الشخصي.",
  errEventFullWhy: "كل مقاعد الفعالية دي اتاخدت.",
  errEventFullNext: "اسأل المضيف — ممكن يفتح مقاعد زيادة.",
  errEventDeletedWhy: "المضيف مسح الفعالية دي، فدعوتك مبقتش شغالة.",
  errEventDeletedNext: "اسأل المضيف لو فيه دعوة جديدة.",
  errGuestRemovedWhy: "المضيف شال الضيف ده من الفعالية.",
  errGuestRemovedNext: "اطلب من المضيف دعوة جديدة.",
  errNoKeyTitle: "قراءة الصورة مش متاحة",
  errNoKeyWhy: "لسه مفيش مفتاح رؤية متظبط للموقع ده.",
  errNoKeyNext: "اوصف القاعة بالكلام بدل كده.",
  errWrongRecoveryTitle: "كود الاسترجاع ده غلط",
  errWrongRecoveryWhy: "راجع الكود وحاول تاني — الكود ١٢ حرف.",
  errWrongRecoveryNext: "استخدم الكود من قائمة تسليم الفعالية.",
  errForbiddenTitle: "ده محتاج رابط المضيف",
  errForbiddenWhy: "رابط المضيف بس هو اللي بيفتح لوحة التحكم.",
  errForbiddenNext: "افتح لوحة التحكم من رابط المضيف وحاول تاني.",
  errUnauthorizedTitle: "لازم تسجّل دخولك",
  errUnauthorizedWhy: "الصفحة دي محتاجة تكون مسجّل دخولك.",
  errUnauthorizedNext: "سجّل دخولك وحاول تاني.",
  errValidationTitle: "البيانات دي مش مظبوطة",
  errValidationWhy: "حاجة في اللي اتبعت ناقصة أو مش صح.",
  errValidationNext: "راجع البيانات وحاول تاني.",
  errRuleConflictTitle: "قاعدة الجلوس دي بتتعارض مع قاعدة موجودة",
  errRuleConflictWhy: "قاعدتين بيطلبوا حاجتين عكس بعض عن نفس الضيوف.",
  errRuleConflictNext: "شيل أو غيّر القاعدة الموجودة الأول.",
  errRuleNotFoundTitle: "قاعدة الجلوس دي مبقتش موجودة",
  errRuleNotFoundWhy: "ممكن تكون اتشالت خلاص.",
  errRuleNotFoundNext: "حدّث الصفحة عشان تشوف القواعد الحالية.",
  errHoldRequestNotFoundTitle: "طلب المقعد ده مبقاش موجود",
  errHoldRequestNotFoundWhy: "ممكن يكون اتقرر فيه أو اتسحب خلاص.",
  errHoldRequestNotFoundNext: "حدّث الصفحة عشان تشوف الطلبات الحالية.",
  errGuestNotFoundWhy: "الضيف ده مبقاش في قائمة الفعالية دي.",
  view3D: "شاهد القاعة ثلاثية الأبعاد",
  backToMap: "ارجع للخريطة",
  findMyTable: "أين طاولتي؟",
  showWholeHall: "اعرض القاعة كلها",
  threeDUnavailable: "العرض ثلاثي الأبعاد غير متاح على هذا الجهاز — الخريطة تعمل بنفس الطريقة.",
  threeDLoading: "جارٍ تحميل القاعة ثلاثية الأبعاد…",
  threeDLoadFailed: "تعذّر تحميل القاعة ثلاثية الأبعاد — الخريطة تعمل بنفس الطريقة.",
  checkinPickEvent: "الباب ده لأي فعالية؟",
  checkinPickEventWhy: "اختار الفعالية قبل المسح، عشان مفيش ضيف يتسجّل في ليلة غلط.",
  checkinNoEvents: "مفيش فعاليات جاية — اطلب من المنظم ينشئ واحدة.",
  checkinEventsFailed: "مقدرناش نحمّل الفعاليات — اتأكد من الاتصال وحاول تاني.",
  tryAgain: "حاول تاني",
  visionUnavailable: "قراءة الصورة مش متاحة دلوقتي — اوصف القاعة بدل كده.",
  visionNoKey: "قراءة الصورة محتاجة مفتاح من جوجل — اعمله مجاناً من موقع جوجل وحطّه على النشر. الصورة الواحدة بتكلف أقل من ٠٫٠٠١ دولار. لحد ما يتحط، اوصف القاعة.",
  hallGala: "حفل خيري",
  hallCabaret: "كباريه",
  hallTheatre: "مسرح",
  hallGarden: "حديقة",
  hallBanquet: "وليمة",
  numbersDeadline: "موعد أعداد المكان",
  numbersDeadlineWhy: "بعد التاريخ والوقت ده، خيارات الوجبات وتغييرات مقاعد ووجبات الضيوف بتتجمد — والمطبخ بياخد الأعداد النهائية.",
  // v2.6 UI (final review round) — handover, deputy, recovery.
  handoverTitle: "فعاليتك جاهزة — احفظ دول الأول",
  // P1-8 (Wave 5): shown when the signed-in account's claim failed —
  // the event is still theirs through the host link below.
  claimNotSavedWarning:
    "تم إنشاء الفعالية، لكنها لم تُحفظ في حسابك. ما زالت لك — استخدم رابط المضيف بالأسفل.",
  handoverStepSaveLink: "احفظ رابط المضيف",
  handoverStepRecovery: "احفظ كود الاسترجاع",
  handoverStepDeputy: "سمِّ نائباً (اختياري)",
  handoverStepTestGuest: "ابعت لنفسك رابط ضيف تجريبي",
  handoverTestGuestWhat:
    "ضيف نفسك كضيف من صفحة الضيوف — رابطك هو أسرع طريقة لتجربة كل الخطوات.",
  handoverGoGuests: "روح لصفحة الضيوف",
  deputySet: "تم تعيين النائب — ابعت له الرابط ده",
  deputyLinkLabel: "رابط النائب",
  deputyNone: "لسه مفيش نائب.",
  deputyRevoke: "إلغاء النائب",
  deputyRevokeConfirm: "اضغط تاني — صلاحية النائب بس اللي هتنتهي",
  deputyNamePlaceholder: "مثال: ليلى، مديرة المكتب",
  deputySave: "سمِّ النائب",
  recoveryTitle: "ضيّعت رابط المضيف؟",
  recoveryCodeLabel: "كود الاسترجاع",
  recoveryUse: "استرجع رابط المضيف",
  recoveryNewLink: "رابط مضيف جديد — القديم مبقاش شغال. احفظه دلوقتي.",
  linkReopenable: "رابط تقدر تفتحه تاني",
  secretNotForward: "سر مينفعش تبعته لحد",
  secretNotForwardWhy:
    "الرابط اللي فوق فيه السر. لو بعتّه لحد، أي حد يقدر يدير الفعالية — جدّد الرابط بدل كده.",
  // v2.6 UI — guest seat/meal change + resend.
  changeMySeat: "غيّر مقعدي",
  changeMyMeal: "غيّر وجبتي",
  changeTitle: "غيّر مقعدك",
  changeMealTitle: "غيّر وجبتك",
  changePickNew: "اضغط على مقاعدك الجديدة في الخريطة",
  changeConfirm: "احفظ التغيير",
  changeDone: "اتغيّر — مقعدك الجديد اتحفظ.",
  changeMealDone: "الوجبة اتغيّرت.",
  mealNotOnMenu: "الوجبة دي مش في قائمة فعاليتك — اختار واحدة من الوجبات المعروضة.",
  resendName: "اسمك",
  resendFindLink: "لاقي دعوتي",
  resendYourLink: "رابط دعوتك",
  resendOpenLink: "افتح دعوتي",
  resendByPhone: "أو استخدم تليفونك والفعالية",
  // v2.8 Wave 2 — control dial.
  dialTitle: "الضيوف يختاروا مقاعدهم إزاي؟",
  dialInstant: "فوري",
  dialInstantHelp: "الضيف يختار المقعد ويبقى بتاعه على طول.",
  dialApproval: "بموافقة",
  dialApprovalHelp: "كل اختيار مقعد بيستنى موافقتك.",
  dialWorkload:
    "مع {count} ضيف، توقّع لحد {count} طلب. استخدم الموافقة الجماعية — أو خلّيها فوري واستخدم قواعد الجلوس عشان تفضل متحكّم من غير قائمة انتظار.",
  dialExpectation: "هتوافق على الطلبات إمتى؟",
  dialExpectationHint:
    "بتظهر للضيوف اللي مستنيين. سيبها فاضية وهيشوفوا رسالة عامة — مش تاريخ انت محددتوش.",
  dialExpectationPlaceholder: "مثال: خلال يوم",
  dialAutoClean: "وافق تلقائيًا على الاختيارات السليمة",
  dialAutoCleanHelp:
    "بس الاختيارات اللي مش بتكسر أي قاعدة. هتراجع بس الاختيارات اللي بتكسر قاعدة.",
  dialDeadlineRule:
    "عند موعد الأرقام النهائية، الطلبات اللي لسه مستنية بتترفض والمقاعد بتتحرر. الضيف بيتقاله يسأل المضيف.",
  dialSwitchInstantKeep:
    "{count} ضيف أكّدوا مقاعدهم — هتفضل بتاعتهم. الاختيارات الجديدة هتستنى موافقتك.",
  dialSwitchToInstant: "{count} طلب مستني — اختار هيحصلهم إيه.",
  dialDispositionClean: "وافق على السليمة دلوقتي، وارفض الباقي",
  dialDispositionAll: "وافق عليهم كلهم دلوقتي",
  dialDispositionDecline: "ارفضهم كلهم برسالة",
  dialDispositionMessage: "رسالة للضيوف اللي اترفضوا (اختياري)",
  dialDispositionMessagePlaceholder:
    "الطاولة دي محجوزة لمجموعة تانية — اختار مقعد تاني",
  queueTitle: "طلبات المقاعد",
  queueEmpty: "مفيش طلبات مقاعد مستنية.",
  queueApprove: "وافق",
  queueDecline: "ارفض",
  queueDeclineReason: "السبب اللي الضيف هيشوفه (اختياري)",
  queueDeclineReasonPlaceholder: "الطاولة دي محجوزة لمجموعة تانية",
  queueApproveClean: "وافق على كل السليمة ({count})",
  queueApproveAll: "وافق على الكل ({count})",
  queueApproveAllWarn:
    "ده هيوافق على {count} طلب، منهم {soft} بيكسروا قاعدة بسيطة. الطلبات المحظورة هتفضل محظورة.",
  queueApproveSelected: "وافق على المحدد ({count})",
  queueFilterAll: "الكل",
  queueFilterClean: "سليمة",
  queueFilterSoft: "تحذير بسيط",
  queueFilterBlocked: "محظورة",
  queueFilterTable: "طاولة {table}",
  queueRequested: "اتطلب {date}",
  queueFlagSoft: "بيكسر قاعدة بسيطة",
  queueFlagHard: "لازم يبعدوا — محظور",
  queuePartySize: "مجموعة من {count}",
  queueBulkDone: "اتقبل {approved} · اترفض {declined}.",
  queueHardBlockedNote: "الطلبات المحظورة مينفعش يتوافق عليها.",
  waitingTitle: "طلب مقعدك عند المضيف",
  waitingSeat: "طاولة {table} · مقعد {seat}",
  waitingExpectation: "المضيف متوقّع يوافق على الطلبات {expectation}",
  waitingSoon: "المضيف هيوافق على طلبك قريب.",
  waitingHeld: "محجوز ليك لحد ما المضيف يقرر — لحد {deadline}",
  waitingDeclined:
    "المضيف مقدرش يوافق على {seat}. اختار مقعد تاني — دعوتك لسه مفتوحة.",
  waitingBackToMap: "اختار مقعد تاني",
  approvalModeMapLine:
    "اختيارك للمقعد بيروح للمضيف للموافقة — وهتشوفه هنا لما يتوافق عليه.",
  needsSeatRequests: "{count} طلب مقعد مستني",
  dialDeadlinePassedGuest:
    "موعد الأرقام النهائية عدّى، فالاختيارات اللي متوافقش عليها اتحررت. اسأل المضيف.",
  // v2.6 UI — accessibility.
  accessChoiceTitle: "محتاج مقعد سهل الوصول ليه؟",
  accessNone: "لا، أي مقعد يناسبني",
  accessStepFreeTables: "طاولات بدون درجات",
  accessRequestsTitle: "طلبات الوصول",
  noAccessRequests: "محدش طلب مقعد سهل الوصول ليه.",
  holdExplainer:
    "المقعد بيتحجز ٥ دقايق وانت بتقرر — وبعدها بيرجع، عشان محدش يعطّل القاعة.",
  // v2.6 UI — pick your hall.
  pickYourHall: "اختار قاعتك",
  linkModeTitle: "الضيوف هيدخلوا إزاي؟",
  linkPrivateGuide:
    "روابط خاصة — أحسن لقائمة معروفة. كل ضيف له رابط خاص بيه.",
  linkGeneralGuide:
    "رابط عام واحد — بس لما القائمة تنتشر جوه الشركة. بتوافق على كل ضيف بنفسك.",
  hostAssignedNote:
    "الافتراضي للوليمة: المضيف هو اللي بيوزّع المقاعد — الضيوف مش بيختاروا بنفسهم.",
  theatreLinkNote: "الافتراضي للمسرح: رابط عام، بتوافق عليه بنفسك.",
  // v2.6 UI — vision.
  visionTitle: "أو خلّي الصورة ترسم القاعة",
  visionHint:
    "قف عند المدخل، وهات القاعة كلها في صورة واحدة، والترابيزات متظبطة زي ما هتكون ليلة الفعالية.",
  visionReadPhoto: "اقرأ صورتي",
  visionReading: "بنقرأ صورتك…",
  visionConfidenceClear: "باينة بوضوح",
  visionConfidencePartial: "مخفيّة جزئياً — راجع دي",
  visionConfidenceGuessed: "متخمنة من النمط",
  visionFromPhoto: "من صورتك",
  visionFromWords: "من كلامك",
  visionCouldNotShow: "اللي الصورة مقدرتش توضحه",
  visionPeople: "الصورة دي فيها ناس — العدّ ممكن يكون مش مظبوط.",
  visionTablesFound: "لقينا {count} طاولات",
  visionCheckTable: "راجع الطاولات المتعلمة تحت — دي محتاجة عينك الأول.",
  // v2.6 UI — bulk seating + print.
  bulkTitle: "وزّع المجموعات دفعة واحدة",
  bulkWhat:
    "اختار مجموعة وطاولة — أو خلّي الاقتراحات تقعّد كل اللي لسه مالهمش مكان، وراجع الخطة قبل ما يتنفذ أي حاجة.",
  bulkGroupLabel: "المجموعة",
  bulkTableLabel: "الطاولة",
  bulkSeatGroup: "قعّد المجموعة دي هنا",
  bulkAutoSeat: "قعّد كل اللي لسه مالهمش مكان",
  bulkReviewPlan: "راجع الخطة",
  bulkApplyGroup: "نفّذ المجموعة دي",
  bulkApplied: "اتقعّدوا.",
  bulkFreeSeats: "{count} مقاعد فاضية",
  printTitle: "اطبع خطة الجلوس",
  printWhat:
    "خطة ورقية للمكان والمطبخ — خريطة القاعة بالأسماء على كل طاولة، وورقة للمطبخ بعدد الوجبات.",
  printButton: "اطبع خطة الجلوس",
  printCatererTitle: "ورقة المطبخ",
  printCovers: "إجمالي الضيوف",
  printMealCounts: "عدد الوجبات",
  printDietary: "ملاحظات وإجابات",
  printNamesPerTable: "الأسماء على كل طاولة",
  // v2.6 UI — needs-you strip.
  needsYouTitle: "محتاجك",
  needsApprovals: "{count} بانتظار الموافقة",
  needsNonResponders: "{count} لسه مردّوش",
  needsDeadline: "أعداد الوجبات مستحقة {date}",
  needsNoDeadline: "مفيش موعد لأعداد المكان",
  needsVipUnseated: "{count} من كبار الضيوف من غير مقعد",
  needsAccess: "{count} طلبات وصول",
  needsNone: "مفيش حاجة محتاجاك دلوقتي.",
  // v2.6 UI — home hero + links panel + import.
  heroTryDemo: "جرّبه بنفسك — احجز مقعد",
  heroDemoWhat:
    "افتح عشاء العرض، وضيف نفسك كضيف، واحجز مقعد — كل الخطوات في أقل من دقيقة.",
  waitingCount: "{count} بانتظار الموافقة",
  resendsTitle: "ضيوف ضيّعوا رابطهم",
  noResends: "محدش طلب رابطهم تاني.",
  importSummary: "{total} أسماء، {saved} هيتحفظوا، {skipped} هيتخطوا، {duplicates} مكررين",
  importSummaryAnchor: "راجع الصفوف المتخطاة تحت قبل الحفظ.",
  importOneRound:
    "جولة استيراد واحدة مشمولة لكل فعالية — راجع القائمة كويس قبل الحفظ.",
  deadlineAffected: "ده بيجمّد التغييرات لـ {names}.",
  deadlineSet: "حدّد الموعد",
  stillOutsideCount: "{arrived} من {expected} دخلوا — {outside} لسه برّه",
  stillOutsideEmpty: "الكل دخل.",
  stillOutsideShow: "أظهر مين لسه برّه",
  stillOutsideHide: "اخفي القائمة",
  stillOutsideNoTable: "لسه مالوش مقعد",
  pickEventFirst: "اختار فعالية الأول",
  contradictionFlag:
    "غيّرت رقم في نص الوصف — استخدمنا آخر رقم. راجع الأرقام تحت.",
  unsupportedFlag:
    "حاجة وصفتها مش مرسومة في النسخة دي — راجع الخريطة كويس.",
};

export const dicts: Record<Lang, Dict> = { en, ar };

export function getDict(lang: Lang): Dict {
  return dicts[lang] ?? dicts.en;
}

export function dirOf(lang: Lang): "ltr" | "rtl" {
  return lang === "ar" ? "rtl" : "ltr";
}

export function parseLang(value: string | null | undefined): Lang {
  return value === "ar" ? "ar" : "en";
}

/**
 * Venue names, cities and taglines in both languages (v1.2 — P1-3).
 * The venue is a product choice, not user input, so it has fixed
 * translations here. A venue id with no entry falls back to the stored
 * English text — never to a blank.
 */
export const VENUE_I18N: Record<
  string,
  { name: Record<Lang, string>; city: Record<Lang, string>; tagline: Record<Lang, string> }
> = {
  "grand-hall": {
    name: { en: "The Grand Hall", ar: "القاعة الكبرى" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Round tables · Wooden dance floor · White drapery",
      ar: "طاولات مستديرة · حلبة رقص خشبية · ستائر بيضاء",
    },
  },
  "metropolitan-ballroom": {
    name: { en: "Metropolitan Ballroom", ar: "قاعة متروبوليتان" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Black & gold · Chandeliers · Gala",
      ar: "أسود وذهبي · ثريات · حفل رسمي",
    },
  },
  "garden-terrace": {
    name: { en: "The Garden Terrace", ar: "شرفة الحديقة" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Outdoor · Evening · String lights",
      ar: "في الهواء الطلق · مساءً · أضواء معلّقة",
    },
  },
  "gala-hall": {
    name: { en: "Charity Gala", ar: "حفل خيري" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Gala — sponsors at the front, auction at the side",
      ar: "حفل خيري — الرعاة في الأمام، والمزاد على الجنب",
    },
  },
  "cabaret-hall": {
    name: { en: "Cabaret Hall", ar: "قاعة الكباريه" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Cabaret — every table faces the stage",
      ar: "كباريه — كل طاولة بتواجه المسرح",
    },
  },
  "theatre-hall": {
    name: { en: "Theatre Hall", ar: "قاعة المسرح" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Theatre — straight rows facing stage and screen",
      ar: "مسرح — صفوف مستقيمة بتواجه المسرح والشاشة",
    },
  },
  "garden-hall": {
    name: { en: "Garden Hall", ar: "قاعة الحديقة" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Garden — clusters under the trees, paths between",
      ar: "حديقة — مجموعات تحت الشجر، وممرات بينها",
    },
  },
  "banquet-hall": {
    name: { en: "Banquet Hall", ar: "قاعة الوليمة" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Banquet — long tables, head table at the front",
      ar: "وليمة — طاولات طويلة، وطاولة رئيسية في الأمام",
    },
  },
  "summit-hall": {
    name: { en: "The Summit Hall", ar: "قاعة القمة" },
    city: { en: "Cairo", ar: "القاهرة" },
    tagline: {
      en: "Cinema rows · Main screen · Keynotes",
      ar: "صفوف سينما · شاشة رئيسية · مؤتمرات",
    },
  },
};

/**
 * The demo event's display name (v2.6 UI, P2-5): the demo is a product
 * fixture, not a host's event, so in Arabic it carries an Arabic name
 * instead of reading as an English name inside an Arabic UI. Any other
 * event keeps its name exactly as the host typed it.
 */
export const DEMO_EVENT_ID_UI = "demo-meridian-labs-annual-dinner";
export function demoEventName(eventId: string, eventName: string, lang: Lang): string {
  if (eventId === DEMO_EVENT_ID_UI && lang === "ar") {
    return "العشاء السنوي لمختبرات ميريديان";
  }
  return eventName;
}

export function venueName(venue: { id: string; name: string }, lang: Lang): string {
  return VENUE_I18N[venue.id]?.name[lang] ?? venue.name;
}
export function venueCity(venue: { id: string; city: string }, lang: Lang): string {
  return VENUE_I18N[venue.id]?.city[lang] ?? venue.city;
}
export function venueTagline(venue: { id: string; tagline: string }, lang: Lang): string {
  return VENUE_I18N[venue.id]?.tagline[lang] ?? venue.tagline;
}

/**
 * The meal name to show in a locale: the host's Arabic name when the UI
 * is Arabic and the host entered one, otherwise the English name.
 * Used everywhere a meal is shown (invite, QR card, dashboard chips).
 */
export function mealDisplayName(
  mealOptions: string[],
  mealOptionsAr: string[],
  meal: string,
  lang: Lang,
): string {
  if (lang !== "ar") return meal;
  const i = mealOptions.indexOf(meal);
  if (i >= 0 && mealOptionsAr[i]) return mealOptionsAr[i];
  return meal;
}

/**
 * Dates and times — ONE format on every screen (v1.3).
 *
 * Before, each screen formatted dates inline: most used the same
 * options, but the home page and check-in used the browser-default
 * locale, so the same event could read differently on two screens.
 * Everything now goes through these two helpers — the format cannot
 * drift again. English: "Friday, March 12, 2027 · 7:00 PM". Arabic:
 * the same shape in ar-EG (Arabic-Indic digits, as the rest of the
 * Arabic UI already uses).
 */
export function formatEventDate(date: Date, lang: Lang): string {
  return date.toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function formatEventTime(date: Date, lang: Lang): string {
  return date.toLocaleTimeString(lang === "ar" ? "ar-EG" : "en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatEventDateTime(date: Date, lang: Lang): string {
  return `${formatEventDate(date, lang)} · ${formatEventTime(date, lang)}`;
}

/**
 * How a guest count reads on a home card (v1.5 P1-7): "1 guest",
 * "12 guests". Arabic plural rules are not one-form-fits-all — 1 and 2
 * have their own words, 3–10 take the plural, 11+ take the accusative
 * singular — so the words live in the dictionary and this helper picks
 * the right one by the count.
 */
/**
 * Seat / table counts with a real singular (v2.5.1, 5a): a 1-seat hall
 * used to read "1 Seats" — the "{seats} seats" template has no
 * singular. One seat is "1 seat" / "مقعد واحد", one table is
 * "1 table" / "طاولة واحدة".
 */
export function formatSeatCount(seats: number, lang: Lang): string {
  const d = dicts[lang];
  if (seats === 1) return d.capacitySeatOne;
  return d.capacitySeats.replace("{seats}", String(seats));
}

/**
 * Rules count with a real singular (Wave 4 D4): "1 rule — 1 hard,
 * 0 soft" / "قاعدة واحدة — 1 ملزمة، 0 تفضيلية", never "1 rules".
 * Same pattern as formatSeatCount — the singular lives in the
 * dictionary (rulesCountOne) and the helper picks it at count 1;
 * 0 and 2+ keep the plural template.
 */
export function formatRulesCount(count: number, hard: number, soft: number, lang: Lang): string {
  const d = dicts[lang];
  const template = count === 1 ? d.rulesCountOne : d.rulesCount;
  return template
    .replace("{count}", String(count))
    .replace("{hard}", String(hard))
    .replace("{soft}", String(soft));
}

/**
 * The counted noun, singular-aware (v2.5.1, 5a): "1 seats" rendered
 * from several templates, not just the capacity line — the meal-delete
 * warning ("chosen by 1 seats"), the guest-count note ("1 guests"),
 * the VIP explain ("assign 1 seats"). EN: seat/seats, guest/guests.
 * AR: 1 مقعد, 2 مقعدان, 3+ مقاعد. The AR guest-count note carries no
 * guest noun, so guestNoun's AR branch is never rendered (it returns
 * the plural as a safe fallback).
 */
export function seatNoun(n: number, lang: Lang): string {
  if (lang === "ar") return n === 1 ? "مقعد" : n === 2 ? "مقعدان" : "مقاعد";
  return n === 1 ? "seat" : "seats";
}

export function guestNoun(n: number, lang: Lang): string {
  if (lang === "ar") return "ضيوف";
  return n === 1 ? "guest" : "guests";
}

export function formatTableCount(tables: number, lang: Lang): string {
  const d = dicts[lang];
  if (tables === 1) return d.capacityTableOne;
  return d.capacityTables.replace("{tables}", String(tables));
}

export function formatGuestCount(count: number, lang: Lang): string {
  const d = dicts[lang];
  if (count === 0) return d.guestCountZero;
  if (count === 1) return d.guestCountOne;
  if (count === 2 && lang === "ar") return d.guestCountTwo;
  if (lang === "ar" && count >= 3 && count <= 10) return d.guestCountFew.replace("{count}", String(count));
  if (lang === "ar") return d.guestCountMany.replace("{count}", String(count));
  return d.guestCountMany.replace("{count}", String(count));
}

/**
 * Venue + city on one line (v2.5 B): the " · " separator is dropped
 * when the city is empty — "QA Hall · ·" was a separator with nothing
 * after it. Used everywhere a venue line is shown.
 */
export function venueLine(
  venue: { id: string; name: string; city: string },
  lang: Lang,
): string {
  const city = venueCity(venue, lang).trim();
  return city ? `${venueName(venue, lang)} · ${city}` : venueName(venue, lang);
}

/**
 * Seat and check-in counts with real plurals (v2.5 B): "1 seat" /
 * "2 seats", never "1 Seats"; Arabic uses the dual for 2 ("مقعدان").
 */
export function countSeats(count: number, lang: Lang): string {
  const d = dicts[lang];
  if (lang === "ar") {
    if (count === 1) return "مقعد واحد";
    if (count === 2) return "مقعدان";
    if (count >= 3 && count <= 10) return `${count} ${d.seatMany}`;
    return `${count} مقعداً`;
  }
  return `${count} ${count === 1 ? d.seatOne : d.seatMany}`;
}

export function countCheckins(count: number, lang: Lang): string {
  const d = dicts[lang];
  if (lang === "ar") {
    if (count === 1) return "تسجيل دخول واحد";
    if (count === 2) return "تسجيلا دخول";
    if (count >= 3 && count <= 10) return `${count} ${d.checkinMany}`;
    return `${count} ${d.checkinOne}`;
  }
  return `${count} ${count === 1 ? d.checkinOne : d.checkinMany}`;
}

/**
 * How a booked seat reads to a human: "T-03 · 4" at a round table,
 * "Row C · Seat 12" in a cinema row. Used by the QR card, dashboard
 * and check-in.
 */
export function seatDisplayLabel(
  tableKind: string,
  tableLabel: string,
  seatLabel: string,
  dict: Dict,
): string {
  if (tableKind === "row") return `${dict.row} ${tableLabel} · ${dict.seat} ${seatLabel}`;
  return `${tableLabel} · ${seatLabel}`;
}

/**
 * Guest status, as a human word in the UI language (v1.3.1).
 *
 * The database stores statuses as English codes (INVITED, CONFIRMED,
 * …) and the guests page used to render the raw code as the badge —
 * English in the middle of the Arabic UI. Every code maps to a dict
 * word here; an unknown code falls back to "invited", never to the raw
 * code.
 */
export function guestStatusLabel(status: string, dict: Dict): string {
  switch (status) {
    case "CONFIRMED":
      return dict.confirmed;
    case "DECLINED":
      return dict.declined;
    case "PENDING_APPROVAL":
      return dict.waitingApproval;
    case "ARRIVED":
      return dict.arrived;
    default:
      return dict.invited;
  }
}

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
 * shows the English original. An unknown string is returned as-is:
 * it can only come from an unexpected server failure, and hiding it
 * would lose the only clue about what happened. Keep this table in
 * step with the producers: if a producer gains a new message, add its
 * translation here (tests/language-purity.test.ts fails otherwise).
 */
export function translateKnownMessage(text: string, dict: Dict): string {
  switch (text) {
    // Guest-list parser (src/lib/parse-guest-list.ts).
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
      return dict.warnDuplicateName;
    // Guest import, skipped rows (src/app/api/events/[id]/guests/route.ts).
    case "Name is too long — at most 120 characters":
      return dict.guestNameTooLong;
    case "The name is empty or unreadable after removing markup — fix it on the review screen.":
      return dict.skippedNameReason;
    // General-link registration (src/lib/guests.ts).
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
      return dict.photoTooBig;
    case "That photo is too big (over 2 MB). Please choose a smaller one.":
      return dict.photoTooBigServer;
    case "Could not process this photo.":
      return dict.photoProcessFailed;
    // Custom venue (v2.3): the description parser + the generator.
    case "That description is too long — at most 500 characters.":
      return dict.venueDescTooLong;
    case "No dance floor fits with this many tables.":
      return dict.noDanceFloorNote;
    // v2.5 (A1): the hall generator's refusal reasons.
    case "Round tables hold 6 to 12 seats.":
      return dict.hallRoundSeats;
    case "Long tables hold 6 to 20 seats.":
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
    case "That recovery code does not match this event — check it and try again, or ask the deputy for the host link.":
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
    default:
      // v2.5 (A1): three refusal reasons carry numbers baked in —
      // match them by shape and rebuild from the dictionary, so the
      // Arabic UI shows Arabic instead of the English sentence.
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
      const tooMany = text.match(
        /^This version draws up to (\d+) seats — this hall would have (\d+)\. Use fewer tables or fewer seats per table\.$/,
      );
      if (tooMany) {
        return dict.hallTooManySeats
          .replace("{max}", tooMany[1])
          .replace("{total}", tooMany[2]);
      }
      // v2.5 (B): the parser joins several warnings into one string
      // ("Party size 0… This name appears…") — translate it sentence
      // by sentence, so a combined warning still reads in the UI
      // language instead of falling back to English.
      if (text.includes(". ")) {
        const parts = text.split(/(?<=\.) /);
        if (parts.length > 1) {
          const translated = parts.map((p) => translateKnownMessage(p, dict));
          if (translated.some((t, i) => t !== parts[i])) {
            return translated.join(" ");
          }
        }
      }
      return text;
  }
}
