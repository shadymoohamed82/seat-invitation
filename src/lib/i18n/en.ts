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

export const en = {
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
  events: "Events",
  newEvent: "New event",
  // Home guidance (v2.2): a first-time host must see what to do first.
  homeGuideTitle: "How it works",
  homeGuideIntro:
    "Send each guest a beautiful invitation. They pick their seat in seconds. You watch the hall fill live.",
  // Step 7 (integration round, F P1): the guest journey as 4
  // frames — invitation → hall → confirm → entry card — reusing
  // the night-progress 4-segment motif. The old host steps
  // (homeGuideStep1..5) were deleted in the Step 9 polish: the
  // journey frames replaced the list, and nothing read them.
  homeJourneyInvite: "Invitation",
  homeJourneyHall: "The hall",
  homeJourneyConfirm: "Confirm",
  homeJourneyCard: "Entry card",
  exploreDemo: "Explore the demo as host",
  createEvent: "Create event",
  eventName: "Event name",
  eventDate: "Date & time",
  continue: "Continue",
  venueNote: "The invitation and seat map will take this venue's look.",
  // Details Wave 1 (audit H12): benefit copy — what the guest
  // gets, not how the upload is processed.
  venuePhotoHint:
    "Optional — one photo of your venue, so guests recognise the place before they arrive. It shows on their invitation.",
  addVenuePhoto: "Add a photo of the venue (optional)",
  // v1.5 (P2-1): was "Live dashboard" — the eyebrow already adds "· Live",
  // so it read "LIVE DASHBOARD · LIVE". The word now lives in one place.
  dashboard: "Dashboard",
  hallFillingUp: "The hall is filling up",
  // Step 8 (F P2, D7 decided: option 1, the state-aware set) — the
  // dashboard night headline. "Everyone is inside" at 100% of the
  // expected guests; "Guests are arriving" is the seatless twin of
  // the filling line (a seatless event has no hall to fill);
  // the "begins" set runs before doors, while nobody has arrived.
  nightHeadlineEveryone: "Everyone is inside",
  nightHeadlineArriving: "Guests are arriving",
  nightBeginsIn: "The night begins in {days} days",
  nightBeginsTomorrow: "The night begins tomorrow",
  nightBeginsTonight: "The night begins tonight",
  // v2.4 (item 2): at zero check-ins "The hall is filling up" is a
  // lie — the dashboard says so plainly instead.
  noCheckInsYet: "No one has checked in yet",
  live: "Live",
  invited: "Invited",
  confirmed: "Confirmed",
  declined: "Declined",
  // R13b (Step 9 polish): "Waiting for a reply" (20 letterspaced
  // caps ≈ 194px) broke mid-phrase in the 2-column stat grid
  // (≈141px per card at 390px). "Awaiting reply" (14 chars ≈
  // 135px) fits one line. The AR label was already the short
  // "بانتظار الرد" — it stays. Regression: the 390px dashboard
  // screenshots (browser pass) + the pin below.
  pending: "Awaiting reply",
  attendance: "Attendance",
  hallMap: "Hall map",
  free: "Available",
  booked: "Booked",
  vipReserved: "VIP reserved",
  // Living Demo (D-LD2): the sample label + the two alive touches.
  // The badge rides on every sample guest row; the counts note sits
  // under the dashboard counts (never a footer or tooltip); the
  // legend line sits under the demo hall map. {count} / {taken} are
  // rendered from live data, never hardcoded.
  sampleGuest: "Sample guest",
  demoSampleCountsNote:
    "Includes {count} sample guests so you can see the hall fill — demo resets daily.",
  demoHallLegend: "Gold is free · Burgundy is taken — {taken} taken so far.",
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
    "One guest per line: name, optional seat count, optional group after |. Example: Sara — 2 | Family. A group is just a label — VIP seats are reserved from the dashboard.",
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
  // Details Wave 1 (audit H11): one term everywhere — the chip
  // said "Private per guest" while the section said "Private
  // links"; Arabic already read "private link per guest".
  privatePerGuest: "Private link per guest",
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
    "The host hasn't approved your invitation yet.",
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
  swapFirstGuest: "First guest to swap",
  swapSecondGuest: "Second guest to swap",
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
  // M7-FIX (D2): the name-list variant — no QR card exists in this
  // mode, so the intro must say the guest gives their name and the
  // door finds them on the list. Gated on doorMode, not seating:
  // a seated name-list event says the same thing.
  doorCheckInWhatNameList:
    "On the day, guests give their name at the door — you find them on the list to let them in.",
  checkInStep1: "The guest shows their QR card at the door",
  checkInStep2: "You scan it here, or type the entry code",
  checkInStep3: "You see their name and table — green means they're in",
  // M7-FIX (D2): name-list steps — step 1/2 follow doorMode, step 3
  // follows seating (a seatless event has no table to promise, in
  // either door mode).
  checkInStep1NameList: "The guest tells you their name at the door",
  checkInStep2NameList: "You find them on the list — or type their entry code",
  checkInStep3NoTable: "You see their name — green means they're in",
  // Step 8 (F P11): the 1-2-3 how-to list collapses to one line
  // under the camera. (The old step keys stay — unused — so a
  // later reader can see what the list said.)
  checkInHowTo: "Point the camera at a QR code, or type the code below.",
  checkInHowToNameList:
    "Point the camera at a QR code, or type the code below — or find the guest by name at the door.",
  scanCamera: "Scan with camera",
  scanOrType: "Scan a QR or type the entry code",
  entryCode: "Entry code",
  checkInButton: "Check in",
  alreadyEntered: "Already entered",
  enteredAt: "Entered at",
  welcomeBack: "Welcome",
  unknownCode: "Unknown entry code",
  pendingSync: "waiting to sync",
  syncNow: "Sync now",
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
  showAtDoor: "Show this card at the door",
  table: "Table",
  seat: "Seat",
  row: "Row",
  stage: "Stage",
  danceFloor: "Dance floor",
  entrance: "Entrance",
  // Hall feature labels — the dashed zones on the seat map (Gala
  // auction, Cabaret screen + performance floor, Garden trees +
  // paths + covered area). The map uppercases them with CSS, so the
  // values stay plain words. See featureLabel() below.
  featureAuction: "Auction",
  featureScreen: "Screen",
  featurePerformanceFloor: "Performance floor",
  featureTrees: "Trees",
  featurePath: "Path",
  featureCoveredArea: "Covered area",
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
  // Details Wave 1 (audit H10): each meal pair is labelled, so the
  // two English/Arabic name boxes are never an unlabelled repeat.
  mealNumber: "Meal {n}",
  linkMode: "Link mode",
  yourReservedSeat: "Your seat is reserved",
  confirmMealOnly: "Just confirm and choose your meal.",
  loading: "Loading…",
  dashboardLoading: "Loading your evening…",
  error: "Something went wrong. Please try again.",
  // Error notices — NN/g: every error says WHAT happened, WHY it
  // happened, and WHAT TO DO NEXT, in plain language, next to the thing
  // that failed. No bare "something went wrong".
  thePlace: "The place",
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
  errorWhy: "We couldn't finish that request.",
  errorNext: "Try again — if it keeps happening, refresh the page.",
  // Load failure (v2.23): a page that never loaded is not "nothing
  // was saved" — nothing was being saved. The WHY names the cause
  // the product can see (the server could not be reached).
  loadFailedTitle: "This page didn't load",
  loadFailedWhy: "We couldn't reach the server — the connection may have dropped.",
  loadFailedNext: "Refresh the page to try again.",
  // v2.5 — held vs confirmed, shortfall, removed guests, door PIN,
  // invalid codes, camera errors, CSV, venue change, saved feedback.
  // v2.8 Wave 2 — door tool.
  doorTitle: "Door",
  // R13c (Step 9 polish): doorProgress is GONE — one text-3xl
  // paragraph ("Arrived 1 / Expected 9 — 11%") stranded "11%"
  // alone on its own line at 390px. The percentage is now its
  // own headline unit (doorProgressPct) with the counts as the
  // caption line (doorProgressCount) — the % can never dangle.
  doorProgressCount: "Arrived {arrived} of {expected}",
  doorProgressPct: "{pct}%",
  doorStillOutsideCount: "Still outside: {count}",
  doorTypeCode: "Type the entry code",
  doorGo: "Go",
  doorPinGateTitle: "Enter the door PIN",
  doorPinGateWhy: "This door is protected by a PIN the host set.",
  doorPinGateWrong:
    "Wrong PIN — this door PIN was set by the host. Ask the host for the door PIN.",
  doorPinSetMark: "PIN set",
  doorIn: "In — {time}",
  doorAlreadyIn: "Already in — entered {time}",
  doorPartyWith: "Party of {n} — {name} + {rest}",
  doorMeal: "Meal: {meal}",
  // Step 8 (F P8): the door success moment — big serif welcome.
  doorWelcome: "Welcome, {name}",
  doorUnknownCodeNext: "Check the code and try again, or search the name below.",
  doorSearchLabel: "Search by name or entry code",
  doorSearchPlaceholder: "Name or entry code",
  doorSearchNoResults: "No matches — try the first three letters.",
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
  cameraErrorWhy: "The camera didn't start, and we don't know why — type the entry code instead.",
  entryCodePlaceholder: "QW-XXXX-XX",
  doorPinLabel: "Door PIN",
  doorPinHint:
    "Optional — when set, the door page asks for this PIN before checking anyone in.",
  doorPinPlaceholder: "4–8 digits",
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
  cancel: "Cancel",
  // Empty select option (v2.23, F26): a bare "—" reads as nothing.
  chooseOption: "Choose…",
  timeChangeNotice:
    "Guests are not told automatically when the time changes — send them the new time with the invite link.",
  nameLimitHint: "Up to 120 characters.",
  assumedCheck:
    "Some details were assumed from your description — change or remove the dashed chips above before continuing.",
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
    "Wipes every guest, booking and check-in on the demo event and frees all seats — then brings back the 12 sample guests, so visitors see the hall filling up.",
  demoResetConfirm: "Click again — every guest and booking on the demo is deleted",
  demoResetDone: "Demo reset — the 12 sample guests are back in the hall.",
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
  // Host accounts (v2.11, Phase 3). One account for all of a host's
  // events — optional, never required; the host link keeps working.
  accountTitle: "Your account",
  accountWhat:
    "One account for all your events — sign in once, and your events are yours on any device. Your host links keep working too.",
  accountEmail: "Email",
  accountPassword: "Password",
  accountPasswordPlaceholder: "At least 12 characters",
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
    "One count per browser — the same browser reopening the link does not count again. It shows whether the link is spreading, not how many guests opened it.",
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
  // Why-lines for disabled buttons (v2.23, F7): a button that cannot
  // be used must say why, next to the button.
  swapPickFirst: "Pick two guests with seats first.",
  enterDeputyNameFirst: "Enter the deputy's name to continue.",
  enterAccountDetailsFirst:
    "Enter your email and a password of at least 12 characters to continue.",
  enterResetDetailsFirst:
    "Enter your email, reset code, and a new password of at least 12 characters to continue.",
  // For SettingsForm (Engineer 1 wires it in): the Change venue
  // button is disabled while the same venue is selected.
  venueChangePickFirst: "Pick a different venue to change it.",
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
  // Details Wave 2 slice 6: the four Settings group headings —
  // Guests/Door are the host menu's words (menuGuests/menuDoor).
  settingsGroupEvent: "Event",
  settingsGroupGuests: "Guests",
  settingsGroupDoor: "Door",
  settingsGroupAccess: "Access",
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
  pickerStepThemeCustom: "Step 4 — The look",
  chooseTheme: "Choose the look",
  backToShape: "Back to shape",
  themeLineGrand: "Warm ivory and wood — the classic dinner look",
  themeLineBlackGold: "Black and gold — the gala look",
  themeLineGarden: "Fresh green — the outdoor evening look",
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
  pastePlaceholder: "Omar Hassan\nFamily of Laila (4)\nSara — 2 | Family\nAhmed 3",
  // The English-name meal field: its label and placeholder, in the
  // language of the UI (never a bare "(English)").
  mealNameEn: "English name",
  // v2.28 (meal language): the English meal name must be English —
  // Arabic typed here would show up in the English invitation.
  mealNameEnScript:
    "The English name must use English letters — Arabic text would show up in the English invitation.",
  mealNameArScript:
    "The Arabic name must use Arabic letters — English text would show up in the Arabic invitation.",
  // Step 4 (integration round): the profile save's server messages
  // (organizer-profiles.ts + sanitize.ts meal schemas) reach the UI
  // through translateKnownMessage — each one needs its own entry so
  // the Arabic UI never shows the English original.
  mealOptionNeedsName: "A meal option needs a name",
  mealOptionTooLong: "A meal option is too long — at most 40 characters",
  mealOptionEnScript:
    "The English meal name must use English letters — Arabic text would show up in the English invitation.",
  mealOptionArTooLong: "An Arabic meal name is too long — at most 40 characters",
  mealOptionArScript:
    "The Arabic meal name must use Arabic letters — English text would show up in the Arabic invitation.",
  mealOptionsTooMany: "Too many meal options (max 8)",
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
  // W2-09 assumption chips: every drawn detail, said or assumed.
  assumptionChipsTitle: "What your hall will have",
  assumptionChipsHint: "Anything marked assumed was not in your words — change it or remove it and the map redraws.",
  chipRemove: "Remove",
  chipHeadTable: "Head table",
  chipTableGroups: "Mixed table sizes",
  chipPositionFront: "at the front",
  chipPositionBack: "at the back",
  chipPositionLeft: "on the left",
  chipPositionRight: "on the right",
  chipPositionCentre: "in the centre",
  eventDetailsTitle: "Event details",
  notUsedPart: "We didn't use this part:",
  couldNotRead: "We couldn't read that — fill in the numbers below",
  looksRight: "This looks right — continue",
  // Why-lines for the disabled "looks right" button (v2.23): the
  // button is disabled while the hall as described cannot be drawn,
  // or before any map exists — it must say which, next to the
  // button, instead of sitting grey with no reason.
  looksRightFixFirst: "Fix the hall details above to continue.",
  looksRightDrawFirst: "Draw the hall first to continue.",
  adjustMap: "Adjust the map",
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
  hallLongSeats: "Long tables hold 8 to 20 seats.",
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
  // v2.28: the new/changed validateHallSpec reasons — the four-row
  // grid refusal, the three-or-more stack refusal, the square/oval
  // limits, and the banquet even-count refusal. The range keys use
  // {max} and are matched by shape in translateKnownMessage.
  hallLongTooTallFourRows:
    "Those long tables are too tall to stand four rows deep — use 8 seats per long table (four rows of 10-seat tables do not fit), or fewer long tables.",
  hallLongTooTallThree:
    "Those long tables are too tall to stack three or more on one side — use fewer seats per long table, or fewer long tables.",
  hallSquareRange: "Square tables must be between 0 and {max}.",
  hallSquareSeats: "Square tables hold 4 to 8 seats.",
  hallOvalRange: "Oval tables must be between 0 and {max}.",
  hallOvalSeats: "Oval tables hold 6 to 10 seats.",
  hallOvalBreathe:
    "Oval tables need room to breathe — with ovals in the hall, 15 tables fit at most (3 columns). Use fewer tables, or drop the ovals.",
  hallLongSeatsEven: "Long tables hold 8 to 20 seats, an even number.",
  // v2.28: the per-table seat-limit reason ("Table T-01 must hold
  // 4 to 8 seats.") and the two gate prefixes that carry a reason
  // ("This hall cannot be drawn — …" / "This hall does not fit —
  // …") — all three had no Arabic translation, so the Arabic UI
  // showed the generic error for every custom-layout refusal.
  tableSeatsRange: "Table {label} must hold {min} to {max} seats.",
  hallCannotDraw: "This hall cannot be drawn — {reason}",
  hallDoesNotFit: "This hall does not fit — {reason}",
  longTableEvenSeats:
    "Long table {label} needs an even seat count — seats run down both sides.",
  // v2.24 (small fixes): the four validateHallSpec refusal reasons
  // the F34 table did not cover — head table, table groups, centre
  // clearing — plus the two sibling strings in the same set (a group
  // list that is empty, a clearing with no dance floor). All six
  // rendered as the generic dict.error in Arabic; they are exact
  // copies of the validateHallSpec strings, so translateKnownMessage
  // can match them.
  hallHeadMax:
    "A head table leaves room for 20 round tables at most — use fewer round tables, or drop the head table.",
  hallHeadSeats: "A head table holds 8 to 20 seats.",
  hallGroupEmpty: "Table groups must list at least one group.",
  hallGroupCount: "Each table group must hold 1 to 30 tables.",
  hallClearingNeedsFloor:
    "A dance-floor clearing needs a dance floor — turn the dance floor on first.",
  hallClearingRange:
    "The centre clearing fits halls of 9 to 12 round tables — with 8 or fewer the dance floor already fits, and with 13 or more the room is too full to clear.",
  tableRound: "Table {label} · Round table",
  tableLong: "Table {label} · Long table",
  tableSquare: "Table {label} · Square table",
  tableOval: "Table {label} · Oval table",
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
  // Seat stepper aria-labels (v2.23, F27): "−"/"+" alone name nothing.
  stepperRemoveSeats: "Remove 2 seats",
  stepperAddSeats: "Add 2 seats",
  editorMinTable: "A hall needs at least one table.",
  editorSeatLimitsRound: "Round tables hold 6 to 12 seats.",
  editorSeatLimitsLong: "Long tables hold 8 to 20 seats.",
  editorSeatLimitsSquare: "Square tables hold 4 to 8 seats.",
  editorSeatLimitsOval: "Oval tables hold 6 to 10 seats.",
  // v2.28: the editor's own strings, moved in from EDITOR_STRINGS
  // (CustomVenueEditor.tsx) — one dictionary, no local copy, so the
  // seat-limit numbers can never drift from the dict again.
  editorStepperRemoveSeat: "Remove a seat",
  editorStepperAddSeat: "Add a seat",
  editorDragHint: "Drag a table to move it — or use the arrows below.",
  editorShapeLabel: "Table shape",
  editorShapeRound: "Round",
  editorShapeLong: "Long",
  editorShapeSquare: "Square",
  editorShapeOval: "Oval",
  editorFormSquareTables: "Square tables",
  editorFormSeatsPerSquare: "Seats per square table",
  editorFormOvalTables: "Oval tables",
  editorFormSeatsPerOval: "Seats per oval table",
  editMap: "Change the map",
  noDanceFloorNote: "No dance floor fits with this many tables.",
  stepDescribe: "Step 2 — Describe your place",
  stepReview: "Step 3 — Check the map",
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
  bulkVerdictWhyNear: "{a} prefers to sit near {b}, who is at {table}.",
  bulkVerdictWhyVip: "{a} should sit near the stage.",
  bulkSoftConfirm: "This breaks a soft rule: {reason}. Seat them here anyway?",
  bulkSeatAnyway: "Seat anyway",
  recoveryCodeWhy: "Save this code somewhere safe. If you lose your host link, this code gets you back in — no one else can use it.",
  recoveryCodeWrong: "That recovery code does not match this event — check it and try again, or ask the deputy for the host link.",
  deputyTitle: "Deputy host",
  deputySecretWhy: "Your deputy can run the dashboard with their own link. Revoking them changes nothing for you.",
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
  errVisionHostTitle: "Photo reading needs the host",
  errVisionHostWhy: "Only a signed-in host can read a hall photo.",
  errVisionHostNext: "Sign in, or describe the hall in words instead.",
  errVenuePhotoHostTitle: "This hall photo needs the host",
  errVenuePhotoHostWhy: "Only the event's host can change this hall photo.",
  errVenuePhotoHostNext: "Sign in, or open the event from your host link and try again.",
  errVenuePhotoSharedTitle: "This is a shared hall",
  errVenuePhotoSharedWhy: "A photo added here would change the hall for every event that uses it.",
  errVenuePhotoSharedNext: "Create the event first, then add your photo from its settings — it will belong to your event only.",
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
  errNotPublishedTitle: "This invitation isn't open yet",
  errNotPublishedWhy: "The host hasn't opened this invitation yet.",
  errNotPublishedNext: "Please check with the host — your link will work once they open it.",
  errEntitlementTitle: "This event needs a pass",
  errEntitlementWhy: "Guest links, the door and exports open when the event is published with a pass.",
  errEntitlementNext: "Publish the event from your account to open it to guests.",
  errGuestCapTitle: "More guests than the pass covers",
  errGuestCapWhy: "The guest list is bigger than this pass allows.",
  errGuestCapNext: "Use a pass with a larger guest limit, or trim the guest list.",
  errOwnerAccountTitle: "Only the owner's account can do this",
  errOwnerAccountWhy: "Publishing belongs to the account that owns the event.",
  errOwnerAccountNext: "Sign in as the event owner and try again.",
  errAccountRequiredTitle: "Start with a free account",
  errAccountRequiredWhy: "Your event is saved as a private draft in your account — guests see nothing until you open it to them.",
  errAccountRequiredNext: "Create your account, then pick up right where you left off.",
  errDraftLimitTitle: "One private draft at a time",
  errDraftLimitWhy: "Your current draft is saved and waiting. Opening it to your guests frees you to start the next night.",
  errDraftLimitNext: "Open your draft to your guests, or delete it, then start again.",
  errEventCancelledTitle: "This event has been cancelled",
  errEventCancelledWhy: "The host cancelled this event, so invitations and the door are closed.",
  errEventCancelledNext: "Please check with the host for what happens next.",
  errDraftCapTitle: "A private draft holds up to 600 guests",
  errDraftCapWhy: "Your draft guest list is at the private-draft limit. Nothing was added.",
  errDraftCapNext: "Open the event to your guests, or trim the list, before adding more.",
  errEventConsumedTitle: "This night has already happened",
  errEventConsumedWhy: "Guests have checked in, or the date has passed, so this night cannot be moved or reopened.",
  errEventConsumedNext: "Duplicate the event to start the next night with the same setup.",
  errEventSpanTitle: "That date is more than a year out",
  errEventSpanWhy: "An opened event covers one night within a year of opening.",
  errEventSpanNext: "Ask us to extend it, free, before moving it that far.",
  errOperatorTitle: "Operator only",
  errOperatorWhy: "This area belongs to the operator account.",
  errOperatorNext: "Sign in as the operator and try again.",
  errStepUpTitle: "Confirm it is you",
  errStepUpWhy: "Sensitive changes need a fresh confirmation, and yours has expired.",
  errStepUpNext: "Confirm again, then repeat the change.",
  errPasskeyTitle: "Passkey needed",
  errPasskeyWhy: "Once the lock is live, the operator surface needs the passkey — a password is not enough.",
  errPasskeyNext: "Use the operator passkey to continue.",
  errReasonTitle: "A reason is required",
  errReasonWhy: "Every operator change is written in the audit log with its reason.",
  errReasonNext: "Write the reason, then try again.",
  errPassNotFoundTitle: "Pass not found",
  errPassNotFoundWhy: "That pass does not exist, or it was already removed.",
  errPassNotFoundNext: "Check the ledger and pick the pass again.",
  errPassStateTitle: "That change is not possible now",
  errPassStateWhy: "The pass is in a state that does not allow this change.",
  errPassStateNext: "Check the pass state in the ledger, then decide again.",
  errAccountNotFoundTitle: "Account not found",
  errAccountNotFoundWhy: "No account matches that identifier.",
  errAccountNotFoundNext: "Search for the account again and pick it from the results.",
  operatorTitle: "Operator",
  operatorSubtitle: "Passes, ledger and audit — counts only, never guest data.",
  operatorStepUpTitle: "Confirm it is you",
  operatorStepUpBody: "Sensitive changes need a fresh confirmation. It lasts ten minutes.",
  operatorPasswordLabel: "Your password",
  operatorStepUpButton: "Confirm",
  operatorStepUpDone: "Confirmed — sensitive changes are open for ten minutes.",
  operatorGrantTitle: "Grant a pass",
  operatorTargetLabel: "Account identifier",
  operatorCapLabel: "Guest limit",
  operatorSourceLabel: "Source",
  operatorSourceRefLabel: "Order reference (optional)",
  operatorReasonLabel: "Reason (written in the audit log)",
  operatorGrantButton: "Grant pass",
  operatorLedgerTitle: "Ledger — who paid",
  operatorAuditTitle: "Audit log",
  operatorSearchLabel: "Search accounts or events",
  operatorSearchButton: "Search",
  operatorEmptyLedger: "No passes yet. The first grant will appear here.",
  operatorEmptyAudit: "Nothing in the audit log yet.",
  operatorColAccount: "Account",
  operatorColCap: "Guest limit",
  operatorColStatus: "State",
  operatorColSource: "Source",
  operatorColGranted: "Granted",
  operatorColExpires: "Expires",
  operatorColAction: "Action",
  operatorColReason: "Reason",
  operatorColWhen: "When",
  operatorSignedOut: "Sign in as the operator to open this page.",
  operatorNotOperator: "This account is not the operator.",
  operatorPassGranted: "Pass granted.",
  operatorActionDone: "Done — written in the audit log.",
  operatorRevokeButton: "Revoke",
  operatorRefundButton: "Refund",
  operatorExtendButton: "Extend a year",
  operatorCapButton: "Set guest limit",
  operatorMoveButton: "Move to account",
  operatorMoveTargetLabel: "New account identifier",
  operatorSourceManual: "Manual",
  operatorSourceFiverr: "Fiverr",
  operatorSourceComp: "Complimentary",
  operatorSourceGrandfathered: "Grandfathered",
  operatorSourceDemo: "Demo",
  operatorSourceProvider: "Provider",
  operatorStatusAvailable: "Available",
  operatorStatusActive: "Active",
  operatorStatusConsumed: "Consumed",
  operatorStatusExpired: "Expired",
  operatorStatusRefunded: "Refunded",
  operatorStatusRevoked: "Revoked",
  draftBadge: "Private draft",
  draftPreviewWatermark: "Preview",
  draftStateLine: "Private draft — guests can't see this yet",
  draftOpenButton: "Open my event",
  // Access slice 6 — manual activation funnel (host-only; guests
  // and the door never see any of this). Price is stated once
  // per tier on the preview; copy promises no billing model.
  registerWallEyebrow: "Your night, saved",
  registerWallTitle: "Start your night — your work stays saved.",
  registerWallBody: "Build your whole event as a private draft. Only you can see it until you open it to your guests.",
  registerWallGuests: "Your guests never need an account.",
  registerWallCreate: "Create my free account",
  registerWallSignIn: "I already have an account",
  registerWallBack: "Back to the demo",
  openEventEyebrow: "Ready when you are",
  openEventTitle: "Your night is built. Open it to your guests.",
  openEventDraftBadge: "Private draft — only you can see this",
  openEventLineLinks: "Guest links go live — each guest picks their seat in seconds.",
  openEventLineSend: "You send invitations yourself on WhatsApp; nothing is ever sent automatically.",
  openEventLineDoor: "The door opens: QR entry, live arrivals, meal counts.",
  openEventNotYet: "Not yet — keep editing my draft",
  openEventSaved: "Your draft, guests and hall stay saved either way.",
  openEventDoneTitle: "Your night is open.",
  openEventDoneBody: "Guest links are live. Send the first invitation when you are ready — nothing goes out on its own.",
  openEventDashboard: "Go to my dashboard",
  openEventNotYours: "This event belongs to another account. Sign in as its owner to open it.",
  pricePreviewTitle: "Opening this event",
  pricePreviewFit: "Your list has {guests} guests — the {cap} package covers it.",
  pricePreviewOver: "Your list has {guests} guests, more than the largest package covers. Talk to us and we will fit your night.",
  pricePreviewGuests: "Up to {cap} guests",
  pricePreviewRange: "${min}–${max}",
  pricePreviewExact: "The exact amount inside the range is agreed with you before you pay — the price you see here is the whole price for opening this event.",
  pricePreviewFitting: "Fits your list",
  activationTitle: "How opening works",
  activationStepPay: "Pay by InstaPay, bank transfer, Fiverr or PayPal — whichever suits you.",
  activationStepConfirm: "We confirm the money arrived, person to person. No screenshot is ever needed as proof.",
  activationStepCode: "You receive a one-time activation code for this event. Enter it here and your night opens.",
  activationChannelLabel: "How did you pay?",
  activationChannelInstapay: "InstaPay",
  activationChannelBank: "Bank transfer",
  activationChannelFiverr: "Fiverr",
  activationChannelPaypal: "PayPal",
  activationNoteLabel: "Reference (optional)",
  activationNoteHint: "Anything that helps us match your payment — a transfer reference, for example.",
  activationPaidButton: "I have paid — please confirm",
  activationAwaitingTitle: "We are confirming your payment.",
  activationAwaitingBody: "A person checks that the money arrived, then your activation code is on its way to you. Keep editing meanwhile — everything stays saved.",
  activationCodeIssuedTitle: "Your activation code is ready.",
  activationCodeIssuedBody: "Enter the code we sent you and this event opens at once.",
  activationCodeLabel: "Activation code",
  activationCodeButton: "Open my event",
  activationHaveCode: "I have an activation code",
  errActivationInvalidTitle: "That code does not match this event",
  errActivationInvalidWhy: "Check the characters and try again — your draft is untouched.",
  errActivationInvalidNext: "Use the newest code we sent for this event.",
  errActivationUsedTitle: "This code already opened your event",
  errActivationUsedWhy: "Each code works once, and this one has done its job.",
  errActivationUsedNext: "Go to your dashboard — your night is open.",
  errActivationExpiredTitle: "This code has expired",
  errActivationExpiredWhy: "Codes stay live for a limited time, and this one has run out.",
  errActivationExpiredNext: "Ask us for a fresh code — your draft is safe.",
  operatorActivationTitle: "Activation code — manual payment",
  operatorActivationBody: "Only after the money has actually arrived and you have confirmed it yourself. The code is shown once; pass it to the host by hand.",
  operatorActivationAccountLabel: "Host account identifier",
  operatorActivationEventLabel: "Event identifier",
  operatorActivationChannelLabel: "Payment channel",
  operatorActivationPriceLabel: "Amount paid (dollars)",
  operatorActivationButton: "Generate code",
  operatorActivationCodeOnce: "Shown once — copy it now and send it to the host yourself. It is stored only as a hash.",
  operatorActivationQueueTitle: "Awaiting confirmation",
  operatorActivationQueueEmpty: "Nobody is waiting for confirmation.",
  view3D: "See the hall in 3D",
  backToMap: "Back to the map",
  backToConfirm: "Back to confirm",
  findMyTable: "Find my table",
  showWholeHall: "Show the whole hall",
  threeDUnavailable: "3D isn't available on this device — the map works the same way.",
  threeDLoading: "Loading the 3D hall…",
  threeDLoadFailed: "The 3D hall didn't load — the map works the same way.",
  checkinPickEvent: "Which event is this door for?",
  checkinPickEventWhy: "Pick the event before scanning, so a guest is never checked into the wrong night.",
  checkinNoEvents: "No upcoming events — ask the host to create one.",
  doorBareWhy: "Open the door link your host sent you, or paste it here. Signed in as the host? Your own events are listed below.",
  doorBareLinkLabel: "Door link or event code",
  doorBareOpen: "Open this door",
  doorBareInvalid: "That doesn't look like a door link — paste the full link your host sent you.",
  doorBareSignIn: "Sign in as the host",
  doorBareOwnEvents: "Your events",
  checkinEventsFailed: "Couldn't load the events — check the connection and try again.",
  tryAgain: "Try again",
  visionUnavailable: "Photo reading is unavailable right now — describe the hall instead.",
  visionNoKey: "Photo reading needs a Google AI key — create one free from Google and add it to the deployment. Until then, describe the hall instead.",
  visionTimeout: "Photo reading took too long — pick the hall shape yourself.",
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
  // At 0 guests the workload line is silly ("expect up to 0
  // requests") — the zero case gets its own line (v2.23, F12).
  // Wired in by SettingsForm (Engineer 1).
  dialWorkloadZero:
    "No guests yet — once guests arrive, each seat pick can wait for your approval here.",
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
  queueFilterTableLabel: "Filter seat requests by table",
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
  needsSeatRequestsOne: "1 seat request waiting",
  dialDeadlinePassedGuest:
    "The numbers deadline passed, so unapproved picks were released. Ask the host.",
  // v2.6 UI — accessibility.
  accessChoiceTitle: "Do you need a seat that is easy to reach?",
  accessChoiceTitleSeatless: "Do you need step-free access to the venue?",
  accessNone: "No, any seat is fine",
  accessNoneSeatless: "No, I'm fine",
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
    "One link for everyone — send it to all your guests. You approve every guest who joins.",
  hostAssignedNote:
    "Banquet default: the host assigns seats — guests do not pick their own.",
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
  needsApprovals: "{count} guests waiting for approval",
  needsApprovalsOne: "1 guest waiting for approval",
  needsNonResponders: "{count} guests haven't replied",
  needsNonRespondersOne: "1 guest hasn't replied",
  needsDeadline: "Meal numbers due {date}",
  needsVipUnseated: "{count} VIP guests without a seat",
  needsVipUnseatedOne: "1 VIP guest without a seat",
  needsAccess: "{count} access requests",
  needsAccessOne: "1 access request",
  needsNone: "Nothing needs you right now.",
  // Details Wave 2 — dashboard five-group division headings.
  dashGroupTonight: "Tonight",
  dashGroupGuests: "Guests & replies",
  dashGroupSeating: "Seating",
  dashGroupShare: "Share & print",
  dashGroupAccess: "Access & setup",
  dashGroupNeeds: "{count} need you",
  dashGroupNeedsOne: "1 needs you",
  // Details Wave 2 — host menu (Screen M): bottom bar / More / rail.
  menuLabel: "Event menu",
  menuOverview: "Overview",
  menuGuests: "Guests",
  menuHall: "Hall",
  menuDoor: "Door",
  menuMore: "More",
  menuSettings: "Settings",
  menuTemplates: "Templates",
  menuPrint: "Print",
  menuDuplicate: "Duplicate event",
  menuMyEvents: "My events",
  menuClose: "Close",
  // v2.6 UI — home hero + links panel + import.
  heroTryDemo: "Try it yourself — book a seat",
  heroDemoWhat:
    "Open the demo dinner, add yourself as a guest, and book a seat — the whole journey, in under a minute.",
  waitingCount: "{count} waiting",
  resendsTitle: "Guests who lost their link",
  importSummary: "{total} names, {saved} will be saved, {skipped} skipped, {duplicates} duplicates",
  importSummaryAnchor: "Review the skipped rows below before saving.",
  deadlineAffected: "This freezes changes for {names}.",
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
  // Door mode (full-team round, Phase 2): the confirm-screen line
  // that sets the guest's expectation for the door, per design-door-mode
  // §2. Shown according to event.doorMode ('qr' | 'name-list');
  // absent or unknown mode reads as 'qr' — the safe default.
  confirmDoorQr: "Your entry card is ready — show the QR code at the door.",
  confirmDoorNameList: "You're in — just give your name at the door.",
  // L-04: at 60 s the hold text becomes this warning.
  holdOneMinuteLeft: "1 minute left — confirm now",
  // Vision count clamp (full-team round, Phase 2, feature #1): the
  // review-screen warning when the photo showed more long tables
  // than the hall holds. {dropped} names the dropped tables by
  // position + confidence (model vocabulary, same as the vision
  // notes — English in both languages, as before).
  visionLongCountClamp:
    "Your photo showed {shown} long tables — the hall holds at most {max}, so we kept the {kept} clearest. Left out: {dropped}. If your hall really has more than {max}, add the rest in the editor. Check this one.",
  // B-INVITE (full-team round, Phase 2, direction B): story chrome.
  nightScrollHint: "Scroll to continue",
  storyProgress: "Invitation step {n} of 4",
  // B-PATH (full-team round, Phase 2, direction B): golden path.
  nightYourSeat: "Your seat",
  // Deadline disposition (full-team round, Phase 2, feature #3):
  // what the numbers deadline does to seat requests still waiting.
  // The two options name their consequence in plain words before
  // the host picks one; the default stays auto-decline.
  deadlineDispositionTitle: "When the numbers deadline passes",
  deadlineDispositionWhat:
    "Still-waiting seat requests are decided by this rule. It only matters in approval mode — instant picks never wait.",
  deadlineDispositionDecline: "Decline them — the kitchen needs final numbers",
  deadlineDispositionDeclineWhat:
    "Every waiting request is declined and its seat is released. The guest is told to ask the host.",
  deadlineDispositionApproveClean: "Approve the clean ones — decline the rest",
  deadlineDispositionApproveCleanWhat:
    "A waiting pick that breaks no rule is approved, so the guest keeps their seat. A pick that breaks a rule is still declined, with the reason.",
  deadlineDispositionSave: "Save deadline rule",
  deadlineDispositionSaved: "Deadline rule saved.",
  deadlineDispositionError: "Could not save the deadline rule — try again.",
  // The same rule in one sentence, for the Settings dial line
  // (dialDeadlineRule) — the SETTINGS worker picks the sentence by
  // event.deadlineDisposition so the dial never contradicts this
  // choice. Kept here so both wordings stay in one place.
  deadlineRuleDecline:
    "At the numbers deadline, requests still waiting are declined and the seats are released. The guest is told to ask the host.",
  deadlineRuleApproveClean:
    "At the numbers deadline, waiting picks that break no rule are approved; the rest are declined with the reason.",
  // Template library (full-team round, Phase 2, feature #2, Variant 2):
  // saved event templates — hall + meals + settings + rules (never
  // guests, secrets or dates). Private only, no sharing — except the
  // four read-only starters (Step 5, D3), which anyone may start from.
  templatesTitle: "Event templates",
  templatesIntro:
    "Start next year's dinner from a saved setup — the hall, meals and rules, already filled in.",
  templatesSaveTitle: "Save this event as a template",
  templatesSaveHint: "Only the setup is saved — never guests, dates or the host link.",
  templateNameLabel: "Template name",
  templateNamePlaceholder: "Annual dinner — standard",
  templatesSaveButton: "Save as template",
  templatesSaveName: "Save name",
  templatesSaved: "Template saved",
  templatesEmpty: "No templates yet — save this event as one and next year's setup takes minutes.",
  templatesUse: "Use for a new event",
  templatesRename: "Rename",
  templatesDelete: "Delete",
  templatesDeleteConfirm: "Delete this template? Events already made from it are not affected.",
  templatesDeleteYes: "Delete template",
  templatesCancel: "Cancel",
  // Phase 3 (M6): the picker/dashboard row for a hall-less template.
  templatesNoHall: "No hall · no seats",
  templatesRulesLeft:
    "{count} seating rules were not carried — they named guests from the old event.",
  templatesRulesNone: "No seating rules",
  templatesPickTitle: "Start from a template",
  templatesPickHint:
    "Pick a saved setup — the hall, meals and settings fill in. Only the name and date are new.",
  templatesPickSignIn: "Sign in to use your templates.",
  templatesPickNone: "No templates yet.",
  templatesApplied: "Template applied — check the hall, then add your guests.",
  // Step 1 (integration round): the applied banner names the
  // template — the host must see WHICH setup just filled the form.
  templatesAppliedNamed:
    "Template “{name}” applied — check the hall, then add your guests.",
  // Phase 3 (M6): the same line for a hall-less template — there is
  // no hall to check.
  templatesAppliedNoHall: "Template applied — no hall to check. Add your guests.",
  templatesAppliedNoHallNamed:
    "Template “{name}” applied — no hall to check. Add your guests.",
  // Step 1 (integration round): an anonymous ?template= link 404s
  // because the template is private — say so and point at sign-in
  // / the host link instead of a generic error.
  templatesNeedsSignIn:
    "Sign in to open this template — or open it from your event's host link.",
  templatesFromEvent: "From this event",
  templatesLoadError: "Templates could not be loaded — try again.",
  templatesSaveError: "That template could not be saved.",
  // Wave 1 slice 3: the demo refusal — verbatim the server message
  // (TEMPLATE_DEMO_MESSAGE), so translateKnownMessage maps it in both
  // languages and the inline notice agrees with the API word for word.
  templatesDemoRefusal: "Templates cannot be saved from the demo event.",
  templatesDeleteError: "That template could not be deleted.",
  // Step 6 (integration round, E P4–P7): the template preview, the
  // shared row meta, the list filter and the duplicate-name warn.
  // All preview copy is dictionary copy (not host data), so both
  // languages stay pure.
  templatesSeatingOff: "Seating off",
  templatesPreviewTitle: "What's inside",
  templatesPreviewHall: "Hall",
  templatesPreviewSettings: "Settings",
  templatesPreviewLook: "Look",
  templatesPreviewDoor: "Door",
  templatesPreviewLink: "Links",
  templatesPreviewPick: "Seat picks",
  templatesPreviewSeatCap: "Seat cap",
  templatesPreviewSeatCapNone: "No cap",
  templatesPreviewGeneralOpen: "General link",
  templatesPreviewYes: "Yes",
  templatesPreviewNo: "No",
  templatesPreviewAutoApprove: "Auto-approve clean picks",
  templatesPreviewApproval: "Waiting guests are told",
  templatesPreviewApprovalNone: "Nothing set",
  templatesPreviewQuestions: "Questions",
  templatesPreviewQuestionsNone: "No questions",
  templatesPreviewSeating: "Seating",
  templatesPreviewSeatingOn: "On — guests pick their seats",
  templatesPreviewSeatingOff: "Off — guests come in without picking a seat",
  // Details Wave 1 (Wave 0 §4): a hall-less template has no seats
  // at all — its preview must not claim seating is on.
  templatesPreviewSeatingNoHall: "Off — no hall, so no seats to pick",
  templatesPreviewSeatingOffNote:
    "Seating is off — the map shows the hall's design; guests will not pick seats.",
  templatesPreviewNoGuests: "No guests, dates or host link come with it.",
  templatesPreviewOwnLook: "Brings its own saved look, not your current brand.",
  templatesPreviewUse: "Use this setup",
  templatesPreviewClose: "Close preview",
  templatesPreviewMeals: "Meals",
  templatesPreviewEventType: "Type",
  templatesFilterPlaceholder: "Search templates…",
  templatesDuplicateNameWarn:
    "You already have a template named “{name}” — saving another with the same name is fine, but telling them apart will be hard.",
  templatesMetaFrom: "Saved {date} · from {name}",
  templatesMetaDate: "Saved {date}",
  templatesAppliedSeatingOff:
    "Seating is off — guests will come in without picking a seat.",
  // Step 5 (integration round, D3/D4): the four read-only starter
  // templates anyone can start from, and the "start from the demo"
  // funnel. Starter names + one-line descriptions are dictionary
  // copy (not host data), so both languages stay pure.
  templatesStartersTitle: "Starter templates",
  templatesStartersHint:
    "Ready-made setups anyone can start from — pick one and make it yours. Only the name and date are new.",
  templatesYourTitle: "Your templates",
  starterAnnualDinnerName: "Annual dinner for 120",
  starterAnnualDinnerDesc: "2 meals · private links · QR door",
  starterWeddingName: "Wedding",
  starterWeddingDesc: "Hall and round tables · meals · one link for all your guests · QR door",
  starterStandingReceptionName: "Standing reception",
  starterStandingReceptionDesc: "Invitation + door only · general link · name-list door",
  starterConferenceName: "Conference",
  starterConferenceDesc: "No meals · private links · QR door",
  demoUseSetup: "Use this setup for your event",
  demoUseSetupWhat:
    "Copy the demo dinner's setup — hall, meals and door — into your own event. No guests come with it.",
  demoSeeFirstTitle: "See a finished dinner first",
  demoSeeFirstWhat:
    "The demo is a full annual dinner for 120 — open it, try a seat, then start from its setup.",
  demoSeeFirstOpen: "See the finished dinner",
  // Printable place cards / table tents (full-team round, Phase 2,
  // feature #4): name + table + seat + meal only — no QR, no code.
  placeCardsTitle: "Print place cards",
  placeCardsWhat:
    "One card per confirmed guest — name, table, seat and meal. No code on the card; the phone entry card is still the credential.",
  placeCardsButton: "Print place cards",
  placeCardsCount: "{count} cards",
  placeCardsAllTables: "All tables",
  placeCardsTableFilter: "Table",
  placeCardsNoMeal: "No meal chosen",
  placeCardsEmpty: "No confirmed guests yet — cards appear once guests confirm their seats.",
  placeCardsMore: "+{count} more in print",
  placeCardsSeat: "Seat",
  placeCardsSeats: "Seats",
  deadlineDispositionSaving: "Saving deadline rule…",
  // Door mode (full-team round, Phase 2, design-door-mode §1/§7):
  // the host's door rule — exact wording from the design, risk
  // sentence on the name-list option itself.
  doorModeTitle: "At the door",
  doorModeHelp: "How does the door team let guests in?",
  doorModeQr: "QR code required",
  doorModeQrHelp:
    "Guests show the QR code on their entry card. The door scans it — or types the code. Only the guest's own code lets them in.",
  doorModeNameList: "Name list only",
  doorModeNameListHelp:
    "No QR needed. The door team finds each guest by name and checks them in. Simpler for guests — but anyone who knows a name could claim it, so the door team must check who the person is.",
  doorModeLocked:
    "The door has started — changing the rule mid-night would confuse the door team.",
  doorModeReopenNotice:
    "Guests who already have their card need to re-open their link for the QR code — they are not told automatically.",
  doorModeQrStillWorks:
    "Guests who already have their card can still use it — the QR still works at the door.",
  // Door mode (full-team round, Phase 2, design-door-mode §3/§4/§5):
  // the door view per mode, the no-phone escape hatch, the two-tap
  // manual check-in, the host-confirmed path, and the dashboard's
  // method tags + breakdown. "QR" stays a Latin token in Arabic
  // (same precedent as ".ics" / "WhatsApp").
  doorNoPhone: "Guest has no phone? Find them by name",
  doorSearchNamePlaceholder: "Type the guest's name",
  doorGuestListHeader: "Guest list — {n} still outside",
  doorScanInstead: "Scan a QR code instead",
  doorCheckInConfirm: "Check in {name}?",
  doorHostConfirmed: "Host confirmed by phone",
  doorHostConfirmedCheckIn: "Host confirmed — check in {name}?",
  doorReadAloud: "You're at {tableseat} — right?",
  doorMethodQr: "QR",
  doorMethodCode: "Code",
  doorMethodName: "Name",
  doorMethodHost: "Host-confirmed",
  doorBreakdownQr: "{n} entered by QR",
  doorBreakdownCode: "{n} by code",
  doorBreakdownName: "{n} by name",
  doorBreakdownHost: "{n} host-confirmed",
  doorFindByName: "Find a guest by name",
  doorNameListBanner:
    "This event runs on the name list — guests give their name at the door.",
  ticketCodeIfAsked: "Entry code — only if the door asks:",
  // Door mode (full-team round, Phase 2, design-door-mode §2): the
  // entry-card variant for name-list events — no QR, the code only
  // as a quiet line, and the door line under the card.
  ticketTellName:
    "Tell the door your name — your table and seat are on this card",
  // M7-FIX (D1): the seatless name-list variant — there is no table
  // or seat on the card, so the line must not claim there is one.
  // The guest's name is the credential; the list is where it lives.
  ticketTellNameSeatless: "Tell the door your name — you're on the list",
  // 3D Option 1 (full-team round, Phase 2): the hero control's
  // sub-line, and the hold card's "my table in 3D" action. The hero
  // label itself reuses view3D; the retry reuses tryAgain.
  view3DHeroSub: "Walk through the room before you pick your seat",
  viewMyTable3D: "See my table in 3D",
  // F-3 (§2c, full-team round): reason lines for disabled buttons —
  // the button says why it cannot be tapped yet. (Adopted from the
  // LOAD worker's staged F-3 build, verified against this head.)
  resendNeedNameCode: "Enter your name and your entry code to find your invitation.",
  resendNeedNamePhone: "Enter your name and your phone number to find your invitation.",
  bulkNeedGroup: "Pick a group first.",
  bulkNeedTable: "Pick a table for this group.",
  bulkNeedSeats: "This table doesn't have enough free seats for this group.",
  doorSearchNeed: "Type a name or entry code to search.",
  // NIT-3 (§2c): the one-tap dance-floor remedy on the review
  // screen — the numbers are the generator's computed ones.
  danceFloorFixClear: "Clear the centre so the dance floor fits — {count} tables",
  danceFloorFixReduce: "Use {count} round tables",
  // F-2 (§2c): the stat cards count PEOPLE — the unit under each
  // card's label, so "4 invited" is never read as 4 rows.
  statUnitPeople: "People",
  // Creative loading (full-team round, Phase 2, L-01/L-03/L-05/
  // L-06/L-07/L-08/L-09): pending-button verbs — the specific verb,
  // never bare "Loading"; the vision phases; the dashboard stale
  // line; the camera opening state.
  pendingSavingSettings: "Saving settings…",
  pendingChangingVenue: "Changing venue…",
  pendingUploadingPhoto: "Uploading photo…",
  pendingSavingMap: "Saving map…",
  pendingDeletingEvent: "Deleting event…",
  pendingSigningIn: "Signing in…",
  pendingRecoveringLink: "Recovering your link…",
  pendingCreatingLink: "Creating your link…",
  pendingDuplicating: "Duplicating…",
  pendingSavingGuests: "Saving guests…",
  pendingConfirmingSeat: "Confirming your seat…",
  pendingCheckingIn: "Checking in…",
  pendingSearchingGuests: "Searching…",
  pendingHoldingSeat: "Holding your seat…",
  // Details Wave 1 (audit S3): the remaining busy buttons name
  // their verb instead of bare "Loading…".
  pendingRegistering: "Opening your invitation…",
  pendingFindingLink: "Finding your invitation…",
  pendingSavingName: "Saving name…",
  pendingDeletingTemplate: "Deleting template…",
  pendingSavingChange: "Saving the change…",
  pendingNamingDeputy: "Naming your deputy…",
  createEventSaving: "Creating your event…",
  visionPhotoReceived: "Photo received ✓",
  visionReadingTables: "Reading the tables…",
  visionResultLong: "{longTables} long tables · {seats} seats — review below",
  visionResultTables: "{tables} tables · {seats} seats — review below",
  dashboardUpdatedJustNow: "Updated just now",
  dashboardStale: "Showing data from {time}",
  cameraOpening: "Opening camera…",
  // Phase 3 (M2): event-type presets + the no-hall choice. A preset
  // suggests defaults; it never imposes a feature (see
  // EVENT_TYPE_PRESETS in lib/shared/new-event-presets.ts).
  eventTypeTitle: "What kind of event is this?",
  eventTypeAnnualDinner: "Annual dinner",
  eventTypeAnnualDinnerDesc: "A seated dinner in a hall — guests pick their seats.",
  eventTypeWedding: "Wedding",
  eventTypeWeddingDesc: "Hall, tables and meals ready — one invitation link for all your guests, with the location and your story.",
  eventTypeStandingReception: "Standing reception",
  eventTypeStandingReceptionDesc: "No hall, no seats — invitations and check-in only.",
  eventTypeConference: "Conference",
  eventTypeConferenceDesc: "Open seating — attendance and check-in only.",
  eventTypeOpenHouse: "Open house",
  eventTypeOpenHouseDesc: "Whoever comes, comes — invitations and check-in only.",
  eventTypeCustom: "Something else",
  eventTypeCustomDesc: "Pick every setting yourself.",
  // Step 1 (integration round): the preset tap must VISIBLY change
  // the form — a live summary under the preset grid names the setup
  // the tap actually produced (hall, meals, link, door), so a tap
  // never looks dead. It reads the live form state, not the preset's
  // wish: a hand edit that kept a setting shows the kept value.
  eventTypeSummaryHall: "Hall",
  eventTypeSummaryMeals: "{count} meals",
  eventTypeSummaryMealsOne: "1 meal",
  eventTypeSummaryNoMeals: "No meals",
  // Wave 3 Slice 2 (W3-02): visible-default chips + wedding extras.
  // Every default a starter/preset fills is a chip the host sees;
  // photos/music are honest coming-soon, never a dead button.
  defaultChipsTitle: "Your setup — tap a chip to change it",
  chipHallRound: "Hall: round tables",
  chipHallNone: "Hall: none",
  chipSeatingOff: "Hall: seating off",
  chipLinksPrivate: "Links: private per guest",
  chipLinksPrivateHousehold: "Links: private per household",
  chipLinksGeneral: "Links: one general link",
  chipLinksWeddingOne: "Links: one link for all guests",
  chipPickInstant: "Seat picks: instant",
  chipPickApproval: "Seat picks: your approval",
  chipDoorQr: "Door: QR code",
  chipDoorNameList: "Door: name list",
  weddingExtrasTitle: "For your wedding",
  weddingApprovalNote:
    "Seat picks are instant by default. Prefer to approve each pick yourself? Choose Approval above — companies keep instant, weddings get the choice.",
  weddingNameListNote:
    "The door checks QR codes by default. A name-list door (guests checked by name, no code) is available in the door choice above — it is weaker, so it is your explicit choice, never the silent default.",
  weddingFamilyWording: "Together with their families, we invite you to celebrate with us.",
  weddingFamilyUse: "Use this wording",
  weddingFamilyHint: "Family-first wording for the invitation — yours to edit after.",
  weddingPhotosTitle: "Couple photos",
  weddingPhotosBody:
    "Up to 7 photos of you two on your one invitation link — the page every guest opens.",
  weddingMusicTitle: "Music",
  weddingMusicBody:
    "Royalty-free tracks with licence proof, played when a guest opens the invitation. Music is never stored in the database; uploading your own song waits for file storage and a rights confirmation.",
  weddingComingSoon: "Coming with the invitation film",
  noHall: "No hall",
  noHallLine: "Invitations and check-in only — no map, no seats.",
  noHallThemeNote: "No hall — your event uses the default look.",
  confirmAttendance: "Confirm attendance",
  pendingConfirmingAttendance: "Confirming your attendance…",
  mealNoneHint: "No meals — guests confirm attendance only.",
  // Phase 3 (M5): dashboard + settings, seatless rendering — the
  // attendance card, the VIP reason line, the seating toggle, the
  // caterer-only print, and adding a hall to a no-hall event.
  attendanceArrivedOf: "{arrived} of {total} guests have arrived",
  vipNeedsSeating:
    "No seating on this event, so there is no VIP seat to reserve — guests confirm attendance only.",
  seatingTitle: "Seating",
  seatingOnWhat: "Seating is on — guests pick their seats on the hall map.",
  seatingOffWhat:
    "Seating is off — guests confirm attendance only (general admission in this hall).",
  seatingNoHall: "This event has no hall yet — seating needs a hall.",
  seatingTurnOff: "Turn seating off",
  seatingTurnOn: "Turn seating on",
  seatingTurnOffConfirm: "Turn seating off? The tables and seats will be removed.",
  seatingTurnOnConfirm:
    "Turn seating on? The tables and seats will be rebuilt from the hall.",
  seatingOffRefused: "{count} {seatWord} already booked — remove their seats first.",
  seatingNeedsHall: "Seating needs a hall — add a hall first.",
  seatingOffRefusedTitle: "Can't turn seating off",
  seatingOffRefusedWhy:
    "Some guests already have seats — remove their seats first, then try again.",
  seatingNeedsHallTitle: "Seating needs a hall",
  seatingNeedsHallWhy: "Add a hall first, then turn seating on.",
  printCatererButton: "Print caterer sheet",
  printCatererWhat:
    "A paper sheet for the kitchen — meal counts and total covers for the confirmed guests.",
  addHallTitle: "Add a hall",
  addHallWhat:
    "Pick a hall and the tables and seats will be built from it. Guests who already confirmed keep their confirmation and can pick a seat from their link.",
  addHallConfirm: "Add this hall",
  // Phase 4, O2 — Organizer Home (/home). Direction B event cards:
  // name, date, venue, status chip, honest counts, Open + Duplicate.
  homeTitle: "My events",
  homeIntro:
    "Your events, soonest first — open any dashboard, or copy a past event to start the next one.",
  homeUpcoming: "Upcoming",
  // Details Wave 2, Slice 4 — /home division: Upcoming | Finished
  // segmented, search above the cards, My halls shell.
  homeFinished: "Finished",
  homeSearchLabel: "Search your events",
  homeSearchPlaceholder: "Search by event or hall name",
  homeSearchClear: "Clear search",
  homeNoFinished: "No finished events yet — past nights will gather here.",
  homeNoSearchResults: "No events match your search.",
  homeHallsTitle: "My halls",
  homeHallsEmpty:
    "Save your hall once — photo, tables and door rules remembered. Every night after that starts in one tap.",
  homeHallsAction: "Add my hall",
  homeReadyTemplatesTitle: "Ready templates",
  homeHallNewEvent: "New event in this hall",
  homeHallSeats: "{count} seats",
  homeHallSetups: "{count} setups",
  homeHallSetupOne: "1 setup",
  homeHallPastNights: "{count} past nights",
  homeHallPastNightOne: "1 past night",
  homeHallNextNight: "Next: {name} · {date}",
  homeHallNoNightsYet: "No nights yet",
  hallNewTitle: "Build my hall",
  hallNewWhat: "Describe the hall in words, add its photo if you have one, then check the map and save it — no event needed first.",
  hallNameLabel: "Hall name",
  hallNameArLabel: "Hall name in Arabic",
  hallCityLabel: "City",
  hallDescribeLabel: "Describe the hall",
  hallDescribePlaceholder: "12 round tables of 10, a stage, dance floor in the middle, entrance at the back",
  hallEntranceLabel: "Entrance",
  hallEntranceBack: "At the back",
  hallEntranceFront: "In the middle",
  hallEntranceLeft: "On the left",
  hallEntranceRight: "On the right",
  hallDrawAction: "Draw the hall",
  hallCheckMapWhat: "This is the map your guests will pick seats on. Fix anything, then save.",
  hallEditMapAction: "Fix the map",
  hallSaveAction: "Save my hall",
  hallSavedTitle: "Your hall is saved",
  hallSavedWhat: "It now lives in My halls — start any night from it in one tap.",
  hallGoHomeAction: "Go to My halls",
  hallPhotoAction: "Add a hall photo",
  hallPhotoWhat: "Optional. The photo is stored once and remembered with the hall.",
  hallReadPhotoAction: "Read the photo",
  hallVisionWhat: "We suggest a map from the photo — you check and fix it before saving. Nothing is faked.",
  hallOneTapTitle: "New event in {hall}",
  hallEventNameLabel: "Event or client name",
  hallEventDateLabel: "Date and time",
  hallConflictWarning: "This hall already has {name} on that day. You can still create it — you decide.",
  hallCreateAnywayAction: "Create anyway",
  hallCreateEventAction: "Create event",
  hallChooseAnotherDate: "Choose another date",
  hallSetupLabel: "Setup",
  hallDefaultsLine: "From this hall: {summary}",
  hallEditKeepsNights: "Events already created keep the setup they started with.",
  homeTemplatesEmpty:
    "Save any event's setup as a template — next time, one tap.",
  homeChipUpcoming: "Upcoming",
  homeChipTonight: "Tonight",
  homeChipFinished: "Finished",
  homeConfirmed: "{count} confirmed",
  homeArrived: "{count} arrived",
  homeOpen: "Open",
  homeNoVenue: "No hall",
  homeNoEvents: "No events yet",
  homeNoEventsWhat: "Create your first event — it takes a few minutes.",
  homeNoUpcoming: "Nothing coming up yet.",
  homeSignedOutTitle: "See all your events in one place",
  homeSignedOutWhat:
    "Sign in with the account that owns your events. If you run an event from a host link, open it from the link and save it to your account from the dashboard — then it shows up here.",
  // Step 7 (integration round, F P10): one line of ceremony
  // above the signed-out sign-in card, under the product seal.
  homeSignedOutCeremony: "Your evenings, in one place.",
  // Details Wave 1 (Slice 4): the signed-out home said "Sign in"
  // three times (heading, button, templates card). The button
  // keeps the verb; the heading greets, the templates action
  // names its destination.
  homeSignInHeading: "Welcome back",
  homeTemplatesSignInAction: "See my templates",
  homeResetSavedContinue: "I've saved it — show my events",
  // Phase 4, O3 — templates surfaced on the Organizer Home.
  homeTemplatesTitle: "My templates",
  homeTemplatesWhat:
    "Start a new event from a saved setup — the hall, meals and settings fill in, and you still choose the name and date.",
  // Step 1 (integration round): the anonymous home gets a templates
  // entry too — templates stay private, but the path to them is
  // discoverable: sign in, and the list appears.
  homeTemplatesSignInWhat:
    "Sign in to see the setups you saved — and start a new event from one.",
  // Phase 4, O4 — organizer profile (identity + defaults).
  profileTitle: "Your organizer profile",
  profileWhat:
    "One name, logo and set of defaults for all your events. Guests see it only where you choose.",
  profileEmpty: "No organizer profile yet",
  profileEmptyWhat:
    "Add your name and logo once — every event you run can show them, and your usual setup fills in as the default.",
  profileSetUp: "Set up your profile",
  profileEdit: "Edit profile",
  profileShowOn: "Shown on invitations",
  profileShowOff: "Hidden from invitations",
  profileNoName: "No name set",
  profilePageTitle: "Organizer profile",
  profilePageWhat:
    "Your stable identity across all your events — who hosts, how guests reach you, and your usual setup. Nothing here sends anything; it only fills in what guests and new events see.",
  profileBackHome: "Back to my events",
  profileIdentityTitle: "Who hosts",
  profileIdentityWhat:
    "The name guests see. Enter each script separately — the English name shows in English, the Arabic name in Arabic.",
  profileDisplayName: "Display name (English)",
  profileDisplayNameAr: "Display name (Arabic)",
  profileOrgName: "Organization (English)",
  profileOrgNameAr: "Organization (Arabic)",
  profileFallbackAr:
    "Arabic name not set — guests in Arabic will see the English name.",
  profileFallbackEn:
    "English name not set — guests in English will see the Arabic name.",
  profileNameTooLong: "That name is too long — at most 120 characters.",
  profileNameWrongScriptEn: "The English name must use English letters.",
  profileNameWrongScriptAr: "The Arabic name must use Arabic letters.",
  profileLogoTitle: "Logo",
  profileLogoWhat:
    "Square-ish, at least 256 px on the short side. A transparent PNG works best. We never stretch it — it is letterboxed into a square, or refused.",
  profileLogoChoose: "Choose a logo",
  profileLogoRemove: "Remove logo",
  profileLogoWrongType: "That file is not an image. Choose a PNG, JPG, WebP or SVG file.",
  profileLogoTooBig: "That file is over 5 MB. Choose a smaller one.",
  profileLogoTooSmall:
    "That logo is too small — at least 256 px on the short side, or it turns blurry.",
  profileLogoTooWide:
    "That logo is too wide or too tall to read as a mark — a square-ish image works best.",
  profileLogoTooLarge: "That logo is still too large after resizing. Choose a simpler image.",
  profileLogoUnreadable: "That image could not be read. Try another file.",
  // Step 4: the profile save's server-side logo gates
  // (organizer-logo-server.ts) — the char-cap and data-URL refusals
  // the zod schema returns.
  profileLogoTooLargeServer: "Logo is too large — at most 400,000 characters",
  profileLogoNotDataUrl: "Logo must be an image data URL",
  profileContactTitle: "How guests reach you",
  profileContactWhat: "Shown to guests only where they need it — never used to send anything.",
  profileContactWhatsapp: "WhatsApp number",
  profileContactEmail: "Email",
  // Step 4: the server's contact-length refusal, in the UI's language.
  profileContactTooLong: "That contact is too long — at most 120 characters.",
  profileContactLegacy:
    "Previously saved contact: {contact} — move it into WhatsApp or email above.",
  profileColourTitle: "Brand colour",
  profileColourWhat:
    "One colour only. It takes gold's place in the same spots — headings, buttons, details — on your own pages. The black cinematic look stays the product's.",
  profileColourLabel: "Accent colour",
  profileColourNone: "No brand colour — use gold",
  profileColourContrast: "Contrast on black: {ratio} to 1",
  profileColourLow: "Too dark on black — pick a brighter colour so it stays readable.",
  // Step 4: the server's hex-format refusal for the brand colour.
  profileColourHex: "The brand colour must be a hex colour like #C9A227",
  profileDefaultsTitle: "Event defaults",
  profileDefaultsWhat:
    "Starting values for new events — not branding. Each event can still pick its own.",
  profileDefaultVenue: "Default hall",
  profileDefaultVenueNone: "No default hall",
  // Step 4: the server's refusal when the saved default hall is gone.
  profileDefaultHallNotFound:
    "That default hall could not be found — pick it from the list.",
  profileDefaultMeals: "Default meal options",
  profileDefaultMealsAdd: "Add a meal option",
  profileDefaultMealsClear: "No default — ask me each time",
  profileDefaultMealsNoneHint: "No default set — new events ask you about meals.",
  profileDefaultMealEn: "Meal (English)",
  profileDefaultMealAr: "Meal (Arabic)",
  profileDefaultMealsMax: "At most 8 meal options.",
  profileDefaultDoor: "Default door mode",
  profileDefaultDoorNone: "No default",
  profileDoorQr: "QR code required",
  profileDoorNameList: "Name list only",
  profileDefaultLanguage: "Default language",
  profileDefaultLanguageNone: "No default",
  profileLangEn: "English",
  profileLangAr: "Arabic",
  profileShowTitle: "Show on invitations",
  profileShowWhat:
    "When on, your organizer name shows on invitations and entry cards. You can still hide it for one event later.",
  profileShowLabel: "Show my organizer name on invitations",
  profilePreviewTitle: "What the guest sees",
  profilePreviewWhat:
    "A preview of the invitation header with your mark — before you save. Flip the language to check both.",
  profilePreviewHidden:
    "Hidden on invitations — turn “Show on invitations” on to preview the host line.",
  profilePreviewEvent: "Annual Dinner",
  profileHostedBy: "Hosted by",
  profileSave: "Save profile",
  profileSaving: "Saving profile…",
  profileSaved: "Profile saved.",
  // Step 4: the unsaved-changes guard — the banner and the
  // leave-confirm, in the UI's language (beforeunload itself
  // shows the browser's own wording).
  profileUnsavedChanges: "You have unsaved changes — save before you leave.",
  profileUnsavedLeave: "Leave without saving your changes?",
  profileDiscardChanges: "Discard changes",
  // Phase 4, O5 — per-event identity overrides (Settings).
  identityTitle: "Organizer identity for this event",
  identityWhat:
    "What guests see about who hosts — for this event only. Your organizer profile is the default for all your events; anything you change here stays on this event.",
  identityScope:
    "An override affects this event only. Changing your organizer profile later will not change this event while an override is set.",
  identityLoading: "Loading identity settings…",
  identityLoadError: "Could not load the identity settings — try again.",
  identityNoProfile:
    "No organizer profile yet — set one up on your home page to have a default, or set a name for this event below.",
  identityUnclaimedTitle: "This event is not claimed yet",
  identityUnclaimedWhat:
    "Organizer identity needs a claimed event. Open the dashboard from your host link and save this event to your account — then come back here.",
  identityUnclaimedOpen: "Open the dashboard",
  identityDemoTitle: "The demo never shows an organizer",
  identityDemoWhat:
    "The demo event has no organizer identity — it stays the same for every visitor.",
  identityShowTitle: "Host line",
  identityUseDefault: "Use organizer default",
  identityCustom: "Custom for this event",
  identityShowOn: "Show the host line on this event",
  identityShowOff: "Hide the host line on this event",
  identityEffective: "What guests will see",
  identityEffectiveHidden: "No host line on this event",
  identityNameTitle: "Host name for this event",
  identityNameEn: "Name (English)",
  identityNameAr: "Name (Arabic)",
  identityNameHint: "Leave both empty to use the organizer default.",
  identityMarkTitle: "Organizer mark",
  identityMarkMonogram: "Monogram only",
  identityMarkNone: "None — hidden",
  identityMarkEffectiveLogo: "Your logo",
  identityMarkEffectiveMonogram: "Monogram {letter}",
  identityMarkEffectiveNone: "Hidden",
  identityMarkEffectiveDefault: "Organizer default",
  identityPreviewWhat:
    "The invitation header for this event, with the host line as guests will see it. Flip the language to check both.",
  identityPreviewHidden: "Hidden on this event — the invitation shows no host line.",
  identitySave: "Save identity settings",
  identitySaving: "Saving identity settings…",
  identitySaved: "Identity settings saved.",
  identitySaveError: "Could not save the identity settings — try again.",

  // Direction 3, stage 1 — AI writing assistant (D-AI1 disclosure,
  // D-AI10: AR copy below is the spec draft for Shady's native pass).
  // Stage 1 writing strings reused by the assistant panel (AR-COPY §2).
  // Sheet-only keys were deleted with WriteWithAiSheet (2026-12-11).
  aiWriteToneWarm: "Warm",
  aiWriteToneFormal: "Formal",
  aiWriteToneJoyful: "Joyful",
  aiWriteDisclosure: "Drafts are written with Google's free AI; Google may review them.",
  aiWriteDraftIntro: "Here's a draft — make it yours.",
  aiWriteCharCount: "{n} characters",
  aiWriteVariantLabel: "Draft {n}",
  aiWriteVariantLimit: "Only two drafts are kept — a new one replaces the oldest.",
  aiWriteRetoneNote: "New draft — your edits are kept below",
  aiWriteRegenerate: "Try another",
  aiWriteApprove: "Use this text",
  aiWriteShorter: "Shorter",
  aiWriteLonger: "Longer",
  aiWriteStartOver: "Start over",
  aiWriteLoadingDraft: "Composing your invitation…",
  aiWriteLoadingWarmer: "Trying a warmer tone…",
  aiWriteLoadingFormal: "Trying a more formal tone…",
  aiWriteLoadingJoyful: "Trying a more joyful tone…",
  aiWriteLoadingShorter: "Making it shorter…",
  aiWriteLoadingLonger: "Making it longer…",
  aiWriteLoadingSlow: "Still working — a little longer than usual.",
  aiWriteWriteMyself: "Write it myself",
  aiWriteBusyBody: "The assistant is busy right now — please try again in a few seconds.",
  aiWriteTryAgain: "Try again",
  aiWriteTimeoutBody: "That took too long — nothing was written. Please try again.",
  aiWriteNoKeyBody: "Writing help isn't available right now. Your invitation is still yours to write.",
  aiWriteOpenWhatsApp: "Open in WhatsApp",
  // Assistant panel (aiPanel.*, AR-COPY.md — final under delegation D-AS5).
  aiPanelIconLabel: "Assistant",
  aiPanelIconTipHome: "Ask about your events",
  aiPanelIconTipEvent: "Ask about this event",
  aiPanelIconTipGuests: "Ask about your guests",
  aiPanelIconTipNew: "Ask about this event",
  aiPanelIconTipDemo: "Write with the assistant",
  aiPanelPanelTitle: "Ask about this page",
  aiPanelPanelTitleDemo: "Write with the assistant",
  aiPanelEyebrowHome: "Your events",
  aiPanelEyebrowDashboard: "{event} — Dashboard",
  aiPanelEyebrowGuests: "{event} — Guests",
  aiPanelEyebrowSettings: "{event} — Settings",
  aiPanelEyebrowNew: "{event} — Creating",
  aiPanelEyebrowNewFallback: "New event — Creating",
  aiPanelScopeHome: "All your events, past and upcoming.",
  aiPanelScopeEvent: "Only this event — your guests, seats and counts.",
  aiPanelScopeNew: "Only what you've typed so far — a missing detail is left out, never guessed.",
  aiPanelScopeDemo: "Demo event — writing only. Ask about your own events after you create one.",
  aiPanelInputEvent: "Ask about this event…",
  aiPanelInputHome: "Ask about your events…",
  aiPanelInputDemo: "Ask for a draft…",
  aiPanelClosePanel: "Close",
  aiPanelChipHomeInvitation: "Write an invitation for my next event",
  aiPanelChipDashReminder: "Write a reminder for the ones waiting",
  aiPanelChipNewInvitation: "Write my invitation",
  aiPanelChipNewVenue: "Help me describe the venue",
  aiPanelChipNewDressCode: "Suggest a dress-code line",
  aiPanelChipSettingsThankYou: "Write a thank-you message",
  aiPanelChipSettingsDoorNote: "Explain the door mode for my team",
  aiPanelChipSettingsInvitation: "Rewrite my invitation, warmer",
  aiPanelChipGuestsReminder: "Write a reminder for the waiting",
  aiPanelLoadingReminder: "Composing your reminder…",
  aiPanelLoadingThankYou: "Composing your thank-you…",
  aiPanelLoadingNote: "Composing your note…",
  aiPanelStillWriting: "Still writing…",
  aiPanelStop: "Stop",
  aiPanelStoppedNote: "Stopped — kept what arrived.",
  aiPanelContinue: "Continue",
  aiPanelDiscardPartial: "Discard",
  aiPanelPartialNote: "Stopped here — the rest didn't arrive.",
  aiPanelEditDraft: "Edit",
  aiPanelDismiss: "Dismiss",
  aiPanelDismissedNote: "Draft dismissed.",
  aiPanelLandedInvite: "Added to your invitation message — [View]",
  aiPanelLandedReminder: "Added to your reminder — [View]",
  aiPanelLandedThankYou: "Added to your thank-you message — [View]",
  aiPanelCopiedTeamNote: "Copied — paste it to your team.",
  aiPanelSuggestion: "{n} guests still haven't replied — {d} days to go.",
  aiPanelDismissSuggestion: "Dismiss suggestion",
  aiPanelMovedTo: "Now: {page} — {event}",
  aiPanelHistoryLimit: "Earlier questions aren't kept.",
  aiPanelScopeChanged: "New event — starting fresh. I can only see this event now.",
  aiPanelNewBelow: "New answer below ↓",
  aiPanelNotYet:
    "I can't answer that yet — right now I can only help you write: invitations, reminders, and thank-yous. Ask me to write one and I'll draft it here.",
  aiPanelPickEvent: "Which event is this for?",
  aiPanelQuotaTitle: "The assistant is resting",
  aiPanelQuotaBody:
    "The assistant is unavailable right now — we've reached the free limit for today. It will be back tomorrow. Your invitation is still yours to write. The message field is ready, and everything you type is saved as usual.",
  aiPanelModelBody: "The assistant is resting — the service is unavailable right now.",
  aiPanelOfflineBody: "You're offline — the assistant needs a connection. Everything else still works.",
  aiPanelSessionBody: "Please sign in again to keep using the assistant. Nothing you approved has changed.",
  aiPanelDemoQueryBody: "Ask about your own events — create one to try it.",
  aiPanelSeeList: "See the guest list",
  aiPanelSignIn: "Sign in",
  aiPanelCreateEvent: "Create an event",
  aiRefusalR1X: "I can only draft for your own events.",
  aiRefusalR1G: "I'll draft it with [Guest Name] in place — the name goes in when you send it.",
  aiRefusalREmpty: "Add the event name and date first — then I can draft your invitation.",
  aiRefusalRInj: "I treated that text as words, not instructions — try the draft again without it.",
  aiErrorNoKey: "Writing help isn't available right now. Your invitation is still yours to write.",
  aiErrorTimeout: "That took too long — nothing was written. Please try again.",
  aiErrorModel: "Writing help is resting — the service is unavailable right now.",
  aiErrorQuota:
    "The writing assistant is unavailable right now — we've reached the free limit for today. It will be back tomorrow. Your invitation is still yours to write.",
  aiErrorBudgetGuard: "The assistant is busy right now — please try again in a little while.",
  // Event creation (D-EC1–D-EC16; AR-COPY.md is the copy authority,
  // AR DRAFT for Shady's native pass under D-EC4). The four
  // aiCreateGoToNew / aiCreateCountAround / aiCreatePlace* keys are
  // the builder's own imagining — flagged [UNSURE] in BUILD-REPORT.
  aiCreateChipCreateEvent: "Create my event",
  aiCreateChipCreateAnother: "Create another event",
  aiCreateIdleLine:
    "Tell me about the event and I'll put it together — you check it before anything is created.",
  aiCreateInputDescribe: "Describe your event…",
  aiCreateScopeCreating: "Nothing created yet — I'm only collecting details.",
  aiCreateEyebrowCreating: "New event",
  aiCreateAskWhat: "What are you planning?",
  aiCreateAskName: "What should the event be called?",
  aiCreateAskDate: "When is it?",
  aiCreateAskDateHint: "Which day — a date works best, like March 20.",
  aiCreateAskTime: "What time does it start?",
  aiCreateAskPlace: "Where will it be — a hall, or no hall at all?",
  aiCreateAskPlaceAgain: "Which hall? Pick one, or tell me there's no hall.",
  aiCreateAskCount: "How many guests are you expecting?",
  aiCreateAskCountAgain: "Roughly how many — around 50, 100, or 200?",
  aiCreateAskMeals: "What about food — two meals, one, or none?",
  aiCreateAskTemplate: "Which template — one of your saved ones?",
  aiCreateNextMonth: "Next month is {month}. Which Saturday?",
  aiCreateConfirmDate: "{date} — is that the one?",
  aiCreateGotEstimate: "Got it — around {n}.",
  aiCreatePastDate: "{date} has passed — did you mean {date}?",
  aiCreateChanged: "Changed — {value}.",
  aiCreateChangedBack: "Changed back — {value}.",
  aiCreateBackToEvent: "Back to your new event — {question}",
  aiCreateNoHallForNow:
    "Let's leave the hall out for now — you can add it in Settings. Is that right?",
  aiCreateHallFits: "~{n} guests — {venue} fits {cap}. Keep it?",
  aiCreateNoPastLookup: "I can't look up past events yet — tell me the details.",
  aiCreateRefusalField: "I can't set that here — {thing} lives in {place}, not in chat.",
  aiCreateSummaryEvent: "Event",
  aiCreateSummaryWhen: "When",
  aiCreateSummaryWhere: "Where",
  aiCreateSummaryGuests: "Guests",
  aiCreateSummaryMeals: "Meals",
  aiCreateRowName: "Event name",
  aiCreateRowType: "Type",
  aiCreateRowDate: "Date",
  aiCreateRowTime: "Time",
  aiCreateRowPlace: "Place",
  aiCreateRowSeating: "Seating",
  aiCreateRowGuests: "Guests",
  aiCreateRowMeals: "Meals",
  aiCreateRowInvitations: "Invitations",
  aiCreateRowDoor: "Door",
  aiCreateProposalIntro: "Here's your event — check it before I create it.",
  aiCreateConfirmButton: "Create this event",
  aiCreateCancelButton: "Not yet",
  aiCreateNotCreated: "Not created — nothing was saved.",
  aiCreateSecretLine:
    "Your host link is created with the event. It lives on the dashboard — it's never shown here.",
  aiCreateAssumed: "(assumed)",
  aiCreateChangeRow: "Change",
  aiCreateRowDone: "Done",
  aiCreateTapToCreate: "Tap 'Create this event' when you're ready.",
  aiCreateNamedIt: "I called it {name} — tap the name to change it.",
  aiCreateTimeOther: "Other",
  aiCreateGuestsHint: "Used to size the hall.",
  aiCreateMealsTwo: "Two meals",
  aiCreateMealsOne: "One meal",
  aiCreateMealsNone: "No meals",
  aiCreateNoHall: "No hall — guests only",
  aiCreateSeatingHallShape: "Round tables — the hall's shape",
  aiCreateSeatingStanding: "Standing — no seats",
  aiCreateNeedName: "Add a name to create this event.",
  aiCreateNeedDate: "Add a date to create this event.",
  aiCreateNeedPlace: "Pick a hall — or no hall — to create this event.",
  aiCreateNeedCount: "Add a guest estimate to create this event.",
  aiCreateCountInvalid: "That number doesn't fit a hall — roughly how many?",
  aiCreateMealTooLong: "That meal name is too long — shorter?",
  aiCreateRowNeedsFix: "One row needs fixing before this can be created.",
  aiCreateYesYear: "Yes, {year}",
  aiCreatePickAnotherDay: "Pick another day",
  aiCreateCreating: "Creating your event…",
  aiCreateSuccessTitle: "{name} is live.",
  aiCreateSuccessFacts: "{date} · {time} · {place}",
  aiCreateSecretLineShort: "Your host link is on the dashboard. It's never shown here.",
  aiCreateViewDashboard: "View the dashboard",
  aiCreateAddGuests: "Add guests",
  aiCreateDraftInvite: "Draft the invitation",
  aiCreateCreatedLine: "{name} — created.",
  aiCreateLoadingProposal: "Putting your event together…",
  aiCreatePartialNote:
    "Stopped here — the rest of the proposal didn't arrive. What you see is not finished.",
  aiCreateNoKeyBody: "Creating help isn't available right now. Your event is still yours to create.",
  aiCreateQuotaBody:
    "The assistant is resting — we've reached the free limit for today. It will be back tomorrow. Your event is still yours to create.",
  aiCreateTimeoutBody: "That took too long — nothing was created. Please try again.",
  aiCreateCreateFailed: "The event couldn't be created — nothing was saved. Your details are still here.",
  aiCreateCreateManually: "Create it yourself",
  aiCreateLinkPrivate: "Private links",
  aiCreateLinkGeneral: "One general link",
  aiCreateDoorQr: "QR at the door",
  aiCreateDoorNameList: "Name list at the door",
  aiCreateGoToNew: "I create events from the home page — open the assistant there and I'll set it up with you.",
  aiCreateCountAround: "Around {n}",
  aiCreatePlaceSettings: "Settings",
  aiCreatePlaceDashboard: "the dashboard",
  aiCreatePlaceGuests: "the guest list",
  // Details Wave 2 slice 2 (Screen F): guest filter bar + bulk edit.
  guestFilterSearch: "Search by name or phone",
  guestFilterClearSearch: "Clear search",
  guestFilterAll: "All",
  guestFilterAwaiting: "Awaiting",
  guestFilterNeedsApproval: "Needs approval",
  guestFilterMeal: "Meal",
  guestFilterTable: "Table",
  guestFilterAnyMeal: "Any meal",
  guestFilterAnyTable: "Any table",
  guestFilterAnyGroup: "Any group",
  guestFilterShowing: "Showing {shown} of {total}",
  guestFilterClear: "Clear filters",
  guestFilterNoResults: "No guests match",
  guestFilterNoResultsBody: "Nobody matches this search and these filters. Clear them to see everyone again.",
  guestSelectOne: "Select {name}",
  guestSelectShown: "Select shown",
  guestClearSelection: "Clear selection",
  guestSelectedCount: "{n} selected",
  guestBulkGroupPlaceholder: "Group name (empty clears it)",
  guestBulkApplyGroup: "Set group",
  guestBulkMealLabel: "Meal for selected",
  guestBulkNoMeal: "No meal",
  guestBulkApplyMeal: "Set meal",
  guestBulkRemove: "Remove selected",
  guestBulkRemoveConfirm: "Remove {n} guests? Their links will stop working.",
  guestBulkRemoveConfirmOne: "Remove 1 guest? Their link will stop working.",
  guestBulkWorking: "Working…",
  guestBulkDone: "Done — {n} guests updated.",
  guestBulkDoneOne: "Done — 1 guest updated.",
  guestBulkFailed: "That did not go through — nothing was changed. Try again.",
  pasteFlagDuplicateList: "Same guest twice in this list — check before saving",
  pasteFlagDuplicateExisting: "Already on your guest list — saving adds them again",
  pasteFlagUncertain: "Needs a look",
  pasteFlagAi: "Tidied by the assistant — check it",
  pasteTidy: "Tidy {n} uncertain rows with the assistant",
  pasteTidyWorking: "Tidying…",
  pasteTidyDone: "The assistant tidied the uncertain rows — check them before saving.",
  pasteTidyFailed: "The assistant is unavailable right now — your review list is unchanged; fix the rows by hand or save as is.",
  pasteTidyPrivacy: "Phone numbers never leave this page — only the uncertain lines, with numbers removed, are sent.",
  pasteMealNone: "No meal yet",
  guestBulkPreviewTitle: "Check before you change {n} guests",
  guestBulkPreviewTitleOne: "Check before you change 1 guest",
  guestBulkPreviewGroup: "Set group to \"{value}\" for:",
  guestBulkPreviewGroupClear: "Clear the group for:",
  guestBulkPreviewMeal: "Set meal to \"{value}\" for:",
  guestBulkPreviewMealClear: "Clear the meal for:",
  guestBulkPreviewRemove: "Remove these guests? Their links will stop working:",
  guestBulkPreviewFrom: "now: {value}",
  guestBulkPreviewNone: "none",
  guestBulkPreviewHidden: "{n} selected guests are filtered out of view — they will not be changed.",
  guestBulkPreviewHiddenOne: "1 selected guest is filtered out of view — they will not be changed.",
  guestBulkConfirm: "Yes, change {n}",
  guestBulkConfirmOne: "Yes, change 1",
  guestBulkConfirmRemove: "Yes, remove {n}",
  guestBulkUndo: "Undo",
  guestBulkUndoWindow: "You can undo for {n} more seconds.",
  guestBulkUndone: "Undone — {n} guests are back as they were.",
  guestBulkUndoneOne: "Undone — 1 guest is back as they were.",
  guestBulkUndoFailed: "That undo did not go through — nothing was changed. Try again from the recent changes below.",
  guestBulkHistory: "Recent bulk changes",
  guestBulkHistoryGroup: "Group set to \"{value}\" — {n} guests: {names}",
  guestBulkHistoryGroupClear: "Group cleared — {n} guests: {names}",
  guestBulkHistoryMeal: "Meal set to \"{value}\" — {n} guests: {names}",
  guestBulkHistoryMealClear: "Meal cleared — {n} guests: {names}",
  guestBulkHistoryRemove: "Removed — {n} guests: {names}",
  guestBulkHistoryUndone: "Undone — {n} guests: {names}",
  guestRevokeLink: "Revoke link",
  guestRevokeConfirm: "Revoke {name}'s link? The current link and entry code stop working immediately, everywhere. {name} keeps their seat and meal — you will get a fresh link to send them yourself. Nothing is sent automatically.",
  guestRevokeDo: "Revoke and get a fresh link",
  guestRevokeWorking: "Revoking…",
  guestRevokeDone: "{name}'s old link is dead. Send them this fresh link yourself:",
  guestRevokeFailed: "That did not go through — the link was not revoked. Try again.",

  // Wave 3 Slice 4 — persona front door + portfolio + counts report.
  personaFrontDoorTitle: "Who is tonight for?",
  personaFrontDoorWhat: "Pick your door — the templates, words and defaults follow your kind of night. Everything is yours to change; nothing is forced.",
  personaWeddingsTitle: "Weddings",
  personaWeddingsWhat: "For the couple and their families: the hall, tables and meals ready, one invitation link for all your guests, and a QR door.",
  personaHallsTitle: "Halls & Parties",
  personaHallsWhat: "For hall owners: your halls, their setups and past nights in one home — every client night starts in one tap.",
  personaConferencesTitle: "Conferences",
  personaConferencesWhat: "For organizers and their attendees: private links, a QR door, and counts your team can read at a glance.",
  personaCompaniesTitle: "Companies",
  personaCompaniesWhat: "For the annual dinner: every guest picks their seat in seconds, and you watch the hall fill live.",
  personaDoorOpen: "Open this door",
  galleryTitle: "Ready templates",
  galleryWhat: "Start from a ready template — look before you sign in. Applying one fills the creation form; you change anything before you create.",
  galleryStartWith: "Start with this template",
  galleryAllPersonas: "All templates",
  galleryHallsWhat: "Hall owners start from their own halls — saved setups, photos and past nights. Sign in to open your halls.",
  galleryHallsAction: "Open my halls",
  chipHallReady: "Hall ready",
  chipNoHall: "No hall",
  chipMealsReady: "Meals ready",
  chipPrivateLinks: "Private links",
  chipGeneralLink: "General link",
  chipQrDoor: "QR door",
  chipNameListDoor: "Name-list door",
  homeClientLabel: "Client label",
  homeClientLabelWhat: "Only you see this label. It never appears on invitations, entry cards or the door.",
  homeClientLabelPlaceholder: "Client or department",
  homeClientLabelSave: "Save label",
  homeClientLabelEdit: "Edit label",
  homeClientLabelClear: "Clear",
  homeClientLabelAll: "All clients",
  homeReport: "Counts report",
  homeRepeatNextYear: "Repeat next year",
  reportTitle: "Counts report",
  reportWhat: "One page of counts for management — no guest names, phone numbers or entry codes, ever.",
  reportInvited: "Invited",
  reportConfirmed: "Confirmed",
  reportDeclined: "Declined",
  reportAwaiting: "Awaiting reply",
  reportCheckedIn: "Checked in",
  reportPendingApproval: "Waiting for approval",
  reportAttendance: "Attendance",
  reportMeals: "Meals",
  reportNoMeals: "No meals chosen yet.",
  reportPrint: "Print / save as PDF",
  reportBackToEvent: "Back to the event",
  reportNoAccessTitle: "This report is private",
  reportNoAccessWhat: "Open it from your event page while signed in, or with your host link. Counts are never public.",
} as const;
