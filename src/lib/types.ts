/**
 * Domain types. The service layer works with these plain objects; the
 * repository functions in db.ts / services map SQLite rows onto them.
 */

export type LinkMode = "private" | "general";
export type SeatStatus = "FREE" | "HELD" | "BOOKED";
export type GuestStatus =
  | "INVITED"
  | "CONFIRMED"
  | "DECLINED"
  | "PENDING_APPROVAL"
  | "ARRIVED";

/**
 * Hall layout geometry (promoted from src/lib/layout.ts, step 0c).
 * These types are shared: the seating twin, the event/venue rows
 * and the vision/generation paths all describe the same hall.
 * src/lib/layout.ts re-exports them during the migration; the
 * re-exports die in row 3.
 */
/** Geometry for the hall twin map — no runtime imports (pure data + math). */

export interface TableSpec {
  label: string;
  kind: TableKind;
  x: number;
  y: number;
  vip: boolean;
  seats: number;
  /**
   * v2.5 (A1): visual scale for dense custom halls. A round table at
   * scale 0.8 is 12% wide instead of 15% — the same table, drawn
   * smaller, so 17–25 round tables fit the room. 1 (default) is the
   * standard size every built-in hall uses; nothing existing changes.
   */
  scale?: number;
  /**
   * v2.5 (A1): long-table height, % of hall height. A long table's
   * height is proportional to its seats (a 10-seat long table is half
   * as tall as a 20-seat one), so two shorter long tables can stack on
   * one side. Default: LONG_TABLE_H_PCT (the 20-seat height).
   */
  hPct?: number;
  /**
   * v2.5 (A1): long-table orientation. "v" (default) stands vertical
   * on the far sides; "h" lies horizontal along the bottom of the
   * hall — the only place a long table fits beside 9–16 round tables,
   * whose side columns already cover the far sides.
   */
  orient?: "v" | "h";
  /**
   * v2.6 (P0-4): this table's seats are step-free / near the entrance.
   */
  accessible?: boolean;
  /**
   * v2.6 (P0-5): a display name for a named table — a sponsor table
   * or the head table. Undefined = the label is the name.
   */
  displayName?: string;
  /**
   * v2.6 (P0-5): a STRAIGHT row, not a curved row.
   * A straight row has no arc sag, so its footprint is only the
   * seat dots tall — that is what lets 15 straight rows reach 300
   * seats where 8 curved rows reach 128.
   */
  straight?: boolean;
}

/** The table shapes a hall can hold (v2.28). "round" and "long" are
 * the original two; "square" (seats around all four sides) and
 * "oval" (seats on an elliptical ring) were added when Shady pointed
 * out two shapes is not flexibility. Every kind renders in BOTH the
 * 2D SeatMap and the 3D view and is validated by checkLayout.
 * A U-shape was considered and NOT shipped: at phone widths the seat
 * dots (12px at a 256px map) cannot fit more than 2 seats on a U
 * arm, so a grid-sized U holds 6 seats at most, and a room-sized U
 * breaks the grid pitch and column rules — it needs a dedicated U
 * layout engine, not a shape flag. */
export type TableKind = "round" | "long" | "row" | "square" | "oval";

/** The hall shape a NEW event can pick (v2.23: round tables only —
 * the cinema-rows shape was retired from the options). */
export type LayoutKind = "round";

/**
 * The layout stored on an existing venue row. "cinema" survives
 * ONLY for venues created before the cinema shape was retired
 * (v2.23): their events keep rendering from their stored tables,
 * and duplicating one rebuilds its rows from LEGACY_CINEMA_LAYOUT
 * in src/lib/layout.ts. It is never offered anywhere — no picker, no API option —
 * and no new venue row is ever stored with it.
 */
export type StoredLayoutKind = "round" | "cinema";

export interface Footprint {
  label: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Fixed features of a hall, in % of the container (x0/x1/y0/y1). */
export interface HallFeature {
  label: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface VenueTheme {
  /** Page background (60%). */
  bg: string;
  /** Card / surface background. */
  surface: string;
  /** Primary text (30%). */
  ink: string;
  /** Muted text. */
  muted: string;
  /** Accent (10%). */
  gold: string;
  goldDeep: string;
  /** Booked-seat colour. */
  burgundy: string;
}

/**
 * The product-default theme (Phase 3, M1): the theme an event renders
 * with when it has NO venue and NO theme override — i.e. a no-hall
 * event, where there is no venue to take a theme from. The values are
 * the Grand Hall's theme (venues.ts DEFAULT_VENUES "grand-hall"):
 * the first/default venue, the demo's venue, the flagship's look.
 * A test pins the two equal (tests/migration-016-event-modularity
 * .test.ts) so a drift in either place fails loudly instead of
 * silently re-theming every no-hall event. `as const` would freeze
 * the object; the plain literal keeps the VenueTheme shape.
 */
export const DEFAULT_EVENT_THEME: VenueTheme = {
  bg: "#FAF6EF",
  surface: "#FFFDF8",
  ink: "#3B2A1E",
  muted: "#6B543F",
  gold: "#C9A227",
  goldDeep: "#B08D3C",
  burgundy: "#6D1A2D",
};

/**
 * The theme an event actually renders with: the host's Settings override
 * wins, otherwise the venue's own theme. Every event screen (dashboard,
 * invitation, general link, check-in) must use this — never
 * `venue.theme` directly — or a theme picked in Settings silently does
 * nothing. Pure and client-safe: it lives here (not in venues.ts, which
 * imports the server-only database) so client components can use it.
 *
 * `dark` is the viewer's dark-mode choice (from next-themes). It only
 * re-derives colours — the venue's identity (which hues, which shape)
 * is unchanged. A dark theme is NOT the light theme inverted: see
 * toDarkTheme below.
 *
 * Phase 3 (M1): `venue` may be null — a no-hall event has no venue
 * to take a theme from. With no override and no venue the
 * product-default theme applies (DEFAULT_EVENT_THEME above), so a
 * no-hall screen renders themed, never unthemed and never crashed.
 * Seated events are untouched: they always pass a venue.
 *
 * Phase 4 (O5, decision D5 as revised): `accent` is the organizer's
 * ONE brand colour, taking gold's place in the same spots (gold and
 * goldDeep). Precedence: the event's theme_override is a full theme
 * and wins outright — an accent never overrides it. With no
 * theme_override the accent replaces gold on the base theme (the
 * venue's theme, or the product default for a no-hall event). Null
 * reads as gold, as before. The accent is already contrast-gated
 * (4.5:1 on black) where it is stored — this function trusts it,
 * it does not re-gate.
 */
export function effectiveTheme(
  event: { themeOverride: VenueTheme | null },
  venue: Venue | null | undefined,
  dark = false,
  accent: string | null = null,
): VenueTheme {
  const base = event.themeOverride ?? venue?.theme ?? DEFAULT_EVENT_THEME;
  // D5 (revised): the brand accent takes gold's place — but only
  // when the event has no theme override of its own. The override
  // is the host's explicit per-event choice; the accent is the
  // organizer default underneath it.
  const accented =
    event.themeOverride === null && accent !== null
      ? { ...base, gold: accent, goldDeep: accent }
      : base;
  return dark ? toDarkTheme(accented) : accented;
}

/**
 * Single source of truth for "does this event have seating?"
 * (Phase 3, M1 — proposal §3.2). Seating exists exactly when the
 * event has a venue AND tables exist: a hall event always fans its
 * layout out into tables at creation, and a no-hall event has zero
 * tables by construction. Behaviour is decided by DATA, never by
 * the event-type label — a seated event cannot accidentally read
 * as seatless, and vice versa. M2–M4 branch on this helper; M1
 * only defines it (no caller changes yet).
 */
export function hasSeating(
  event: { venueId: string | null },
  tables: readonly unknown[] | null | undefined,
): boolean {
  return event.venueId !== null && (tables?.length ?? 0) > 0;
}

/**
 * An event's visible state, derived from its date (v1.4) — never stored.
 * "Finished" is the past: the card offers Duplicate, not another live
 * dashboard push. The date is the only input, so a finished event that
 * gets a new date in Settings becomes upcoming again on its own.
 */
export function eventState(event: { date: string }): "upcoming" | "finished" {
  const t = new Date(event.date).getTime();
  return Number.isNaN(t) || t >= Date.now() ? "upcoming" : "finished";
}

/** Parse "#RRGGBB" into 0–255 channels. */
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) =>
    Math.round(Math.max(0, Math.min(255, v)))
      .toString(16)
      .padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Linear mix of two hex colours: t=0 gives a, t=1 gives b. */
export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(
    r1 + (r2 - r1) * t,
    g1 + (g2 - g1) * t,
    b1 + (b2 - b1) * t,
  );
}

/** WCAG relative luminance (0–1) for a hex colour. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two hex colours (1–21). */
export function contrastRatio(a: string, b: string): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The eyebrow gold for a venue theme (Wave 1 a11y): the venue's own
 * gold, deepened (light background) or lightened (dark background)
 * in small hue-preserving steps until it reads at AA (≥4.75:1, a
 * margin over the 4.5 bar) on the theme's real background. The raw
 * gold #C9A227 is 2.25:1 on paper — beautiful as a solid, unreadable
 * as 11px text — while a fixed deep gold would vanish on the dark
 * venues (Metropolitan #14100D) in light mode and would erase an
 * organizer accent. Deriving from theme.gold keeps the venue/accent
 * hue and passes on every background; on a dark venue the gold
 * already passes and is returned untouched.
 */
export function eyebrowGold(theme: VenueTheme): string {
  if (contrastRatio(theme.gold, theme.bg) >= 4.75) return theme.gold;
  const toward =
    relativeLuminance(theme.bg) > relativeLuminance(theme.gold)
      ? "#000000"
      : "#FFFFFF";
  for (let t = 0.025; t <= 1; t += 0.025) {
    const candidate = mixHex(theme.gold, toward, t);
    if (contrastRatio(candidate, theme.bg) >= 4.75) return candidate;
  }
  // Mid-tone background where neither direction reaches the margin:
  // the stronger of black/white is the honest maximum.
  return contrastRatio("#000000", theme.bg) >=
    contrastRatio("#FFFFFF", theme.bg)
    ? "#000000"
    : "#FFFFFF";
}

/**
 * Derive a venue's dark-mode palette from its light palette.
 *
 * Researched dark-mode rules (Material Design / WCAG 2.2):
 * - Never pure black (#000) — halation makes text edges shimmer; the
 *   darkest surface here is the venue's own dark tone, deepened 8%.
 * - Never pure white text — the light tone is used as-is (all four
 *   venues' light tones are warm off-whites, ~#F5EEDD–#FAF6EF).
 * - Depth comes from lightness, not shadow (shadows don't read on
 *   dark): surface is one step lighter than the background.
 * - Brand colours are lightened slightly for dark backgrounds so the
 *   gold accent still reads as gold, not neon; burgundy is lightened
 *   more, because dark red on a dark background is invisible.
 * - Luminance-aware: the darker of (bg, ink) becomes the background,
 *   the lighter becomes the text — so the already-dark venues
 *   (Metropolitan, Summit) barely change, and the light venues
 *   (Grand Hall, Garden Terrace) invert cleanly while keeping their
 *   own hues. The venue's identity survives the switch.
 * - Contrast is proven, not assumed: tests/dark-theme.test.ts asserts
 *   ≥4.5:1 for text on background and muted text on surface, for
 *   every venue.
 */
export function toDarkTheme(theme: VenueTheme): VenueTheme {
  const darkBg = relativeLuminance(theme.bg) <= relativeLuminance(theme.ink)
    ? mixHex(theme.bg, "#000000", 0.08)
    : mixHex(theme.ink, "#000000", 0.08);
  const darkInk = relativeLuminance(theme.bg) >= relativeLuminance(theme.ink)
    ? theme.bg
    : theme.ink;
  return {
    bg: darkBg,
    surface: mixHex(darkBg, darkInk, 0.09),
    ink: darkInk,
    muted: mixHex(darkInk, darkBg, 0.25),
    gold: mixHex(theme.gold, "#FFFFFF", 0.12),
    goldDeep: theme.goldDeep,
    burgundy: mixHex(theme.burgundy, "#FFFFFF", 0.3),
  };
}

export interface Venue {
  id: string;
  name: string;
  city: string;
  capacity: number;
  /** Which hall shape this venue uses — the venue changes the SHAPE,
   * not just the theme (v1.2): "round" is round tables around a dance
   * floor. "cinema" (curved rows facing a stage and main screen) is
   * a STORED value only, for venues created before the shape was
   * retired (v2.23) — never offered, never created. */
  layout: StoredLayoutKind;
  /**
   * v2.6 (P0-5): the hall TYPE — "gala" | "cabaret" |
   * "garden" | "banquet" — or null for the two original shapes. The
   * type is a shape + feature set + segment story, not a colour; the
   * picker pre-fills segment-correct defaults from it.
   */
  hallType: string | null;
  /**
   * v2.6 (P0-5): first-class feature geometry for the hall type
   * (stage, screen, auction area, head table, paths, trees) — data,
   * not labels. Null for the original shapes (their features live in
   * layout.ts constants).
   */
  features: HallFeature[] | null;
  /**
   * Optional photo of the venue, provided by the ORGANIZER (uploaded
   * when they set up the event). Local path under /public — never an
   * external URL, never a hardcoded demo photo. `null` means the venue
   * has no photo and the experience is built from its layout data
   * (tables, stage, dance floor, entrance) only.
   */
  photo: string | null;
  tagline: string;
  theme: VenueTheme;
  /**
   * Custom venues (v2.3): the generated twin map, stored as JSON.
   * NULL for the built-in venues, whose layout comes from
   * LAYOUTS[venue.layout] (round) or LEGACY_CINEMA_LAYOUT (a stored
   * "cinema" venue). When present, createEvent uses this layout
   * instead of the built-in one — everything downstream consumes
   * tables, not layouts, so booking, check-in and SeatMap work
   * unchanged.
   */
  layoutJson: TableSpec[] | null;
  /** 1 for host-created venues, 0 for built-ins. Saved halls are
   * visible to anyone on the deployment (no host accounts yet) —
   * labelled "Saved halls", never claimed private. */
  isCustom: boolean;
}

export type DoorMode = "qr" | "name-list";

/**
 * How a guest entered (full-team round, Phase 2, door mode — design
 * §5). Recorded on checkin_events.method, one row per entry attempt.
 * - 'qr': camera scan of the entry card's QR.
 * - 'typed-code': the door typed the entry code by hand.
 * - 'manual-name': the door found the guest by name and checked them
 *   in from the guest detail (the name-list path, or the no-phone
 *   escape hatch in QR mode).
 * - 'manual-host-confirmed': as manual-name, but only after the host
 *   confirmed the guest by phone — the door could not verify them
 *   alone. The host sees afterwards exactly which entries were
 *   their call.
 * NULL (old rows, pre-migration) = method unknown, never guessed.
 */
export type CheckInMethod = "qr" | "typed-code" | "manual-name" | "manual-host-confirmed" | "walk-in";

export interface Event {
  id: string;
  name: string;
  /** ISO date-time of the event. */
  date: string;
  /**
   * Phase 3 (M1, migration 016): the venue, or null for a no-hall
   * event. NULL *is* the "no hall" flag — there is no separate
   * has_hall column. Every existing event reads its venue as
   * before; only events created without a hall (M2) read null.
   */
  venueId: string | null;
  /**
   * Phase 3 (M1, migration 016): the preset label the event was
   * created as ('annual-dinner' | 'wedding' | 'standing-reception'
   * | 'conference' | 'open-house' | 'custom'), or null when it was
   * never recorded — every existing event reads null. A label only:
   * no reader branches on it; behaviour follows the data
   * (venue_id, meal_options), never the type.
   */
  eventType: string | null;
  linkMode: LinkMode;
  generalOpen: boolean;
  seatCap: number | null;
  mealOptions: string[];
  /** Arabic name per meal option, same order as mealOptions ("" = none).
   * The host enters these at creation or in Settings; the Arabic
   * invitation shows the Arabic name, the English one shows the English. */
  mealOptionsAr: string[];
  /** Short welcome text the host can set in Settings; shown on the
   * guest's invitation under their name. Null = no extra text. */
  inviteText: string | null;
  /** Theme override picked in Settings (one of the venue themes). Null
   * means "use the venue's own theme". */
  themeOverride: VenueTheme | null;
  customQuestions: string[];
  /** Optional door PIN for the check-in page (v2.5, B). Null = off:
   * the door page works exactly as before. When set, the door page
   * asks for the PIN before any code works.
   *
   * v2.5.1 (P0 SECURITY): this is NEVER the PIN itself. Since v2.5.1
   * it is stored as `sha256:<hex>` (see hashDoorPin) — a leaked
   * database backup must not hand out the door PIN, exactly like the
   * host secret hash. Rows written before v2.5.1 may still hold the
   * plaintext PIN; doorPinMatches accepts those until the host next
   * saves Settings (which re-hashes). This field must NEVER be
   * serialised to a client — use publicEvent() at every API / RSC
   * boundary. */
  doorPin: string | null;
  status: string;
  createdAt: string;
  /**
   * v2.6 (P1-4): the venue-numbers deadline (ISO date-time, null =
   * none). After it, meal options and guest seat/meal changes freeze
   * automatically; the host can move it in Settings.
   */
  numbersDeadline: string | null;
  /**
   * v2.7 (control dial): how guests pick seats — "instant" (a tap
   * holds the seat immediately, the default) or "approval" (the pick
   * waits for the host; see seat_hold_requests).
   */
  pickMode: "instant" | "approval";
  /**
   * v2.7 (door tool): what the host tells a waiting guest to expect
   * ("We approve invitations every evening"). Null = no expectation
   * set. Shown in the waiting room, in the guest's language.
   */
  approvalExpectation: string | null;
  /**
   * v2.7 (door tool): how many times the general link was opened.
   * v2.12 (Wave 3, Worker C): one count per DISTINCT BROWSER —
   * the beacon route sets a marker cookie and does not count a
   * repeat open from the same browser; still not unique people.
   * The LinksPanel copy says so ("Browsers, not people").
   */
  generalLinkOpens: number;
  /**
   * v2.8 Wave 2 (control dial): approve clean picks automatically
   * when ON — only picks that break no hard and no soft rule. The
   * host opts in, in Settings; default OFF.
   */
  autoApproveClean: boolean;
  /**
   * Full-team round, Phase 2, feature #3 — what the numbers
   * deadline does to seat requests still waiting when it passes.
   * "decline" (default, today's behaviour): every pending request
   * is declined and its seat released. "approve-clean": a pending
   * request whose pick breaks no rule at sweep time is approved
   * with a real hold; a flagged one is still declined with the
   * reason. Only matters in approval mode — instant picks never
   * wait. Stored as events.deadline_disposition (migration 014).
   */
  deadlineDisposition: "decline" | "approve-clean";
  /**
   * Per-event door mode (full-team round, Phase 2, door mode —
   * design §1). 'qr' (default): the guest's entry card (QR + code)
   * is the credential; nobody enters on a name alone. 'name-list':
   * the door finds each guest by name and checks them in — no QR
   * needed, no phone needed. The mode is NOT sensitive data: it
   * rides in the public event payload like pickMode (unlike
   * doorPin, which is never serialised). Existing events read 'qr'.
   */
  doorMode: DoorMode;
  /** Wave 4 Slice 4: walk-in policy — host choice, safe default
   * 'host-decides' (door records, host admits). Not sensitive; rides
   * the public payload like doorMode so the door knows its lane. */
  walkinPolicy: "host-decides" | "door-admits" | "closed";
  /**
   * v2.11 (Phase 3 — host accounts): the account that owns this
   * event, or null. NULL means "secret-link owned", never "public":
   * legacy events stay NULL until a host claims them into an account,
   * and claiming never retires the secret link, recovery code or
   * deputy. The demo event is never owned.
   */
  ownerAccountId: string | null;
}

export interface HallTable {
  id: string;
  eventId: string;
  label: string;
  kind: "round" | "long" | "row" | "square" | "oval";
  /** Position in the hall plan, 0–100 (x) / 0–130 (y). */
  x: number;
  y: number;
  vip: boolean;
  /** v2.5 (A1): dense-hall geometry — compact scale, long-table
   * height, long-table orientation. Undefined = standard size. */
  scale?: number;
  hPct?: number;
  orient?: "v" | "h";
  /** v2.6 (P0-4): this table's seats are step-free / near the
   * entrance. Suggestions seat access-request guests here first,
   * and the hold-back rule keeps these seats for them until the
   * numbers deadline. */
  accessible?: boolean;
  /**
   * v2.6 (P0-5): a display name for a named table — a sponsor table
   * ("Acme") or the head table — shown to the guest and the host.
   * Undefined = the label (T-01) is the name.
   */
  displayName?: string;
}

export interface Seat {
  id: string;
  tableId: string;
  eventId: string;
  label: string;
  status: SeatStatus;
  heldByGuestId: string | null;
  holdExpiresAt: string | null;
  bookedByGuestId: string | null;
}

export interface Guest {
  id: string;
  eventId: string;
  name: string;
  partySize: number;
  token: string | null;
  entryCode: string | null;
  status: GuestStatus;
  meal: string | null;
  note: string | null;
  mode: "choose" | "assigned";
  /**
   * v2.12 (Wave 3, Worker C) — REAL VIP flag, migration 007.
   * True exactly when the host reserved the guest's seat through the
   * two-tap VIP assign (POST /api/events/[id]/assign with
   * { vip: true }). The entry card shows the gold crown ONLY when
   * this is true — mode 'assigned' alone is not VIP (bulk seating
   * and suggestions also assign, and must not crown). Old assigned
   * guests read false (migration default 0). Lives on the guest row,
   * so Duplicate carries it with the guest list.
   */
  isVip: boolean;
  /**
   * Living Demo (migration 020) — a SAMPLE guest, not a real one.
   * True exactly for the 12 deterministic demo guests seeded by
   * src/features/demo-samples (8 confirmed, 4 awaiting). A visitor
   * who joins the demo through the general link reads false, and
   * every real event reads false for every guest. The dashboard,
   * door and check-in surfaces badge a sample guest; Duplicate
   * never copies one. Old guests read false (migration default 0).
   */
  isSample: boolean;
  source: "private" | "general" | "walkin";
  /** Wave 4 Slice 4: created at the door as a walk-in (migration 032). */
  isWalkin: boolean;
  /** Wave 4 Slice 4: guest asked to wait when the hall was full. */
  waitlistAt: string | null;
  approved: boolean;
  reminderSentAt: string | null;
  /** HN1 (migration 033): host tapped WhatsApp to send the invite. */
  inviteSentAt: string | null;
  /** HN1: guest's own link first opened — opened, never "read". Host-only. */
  linkOpenedAt: string | null;
  linkOpenCount: number;
  reminderCount: number;
  checkedInAt: string | null;
  createdAt: string;
  /** Phone number (v2.5, A13/A14): from the Excel Phone column, from
   * a phone in the pasted line, or entered by the host. Feeds the
   * wa.me invite/reminder links. Null = unknown. */
  phone: string | null;
  /** Group (v2.5, B): from "Name | Group" or the Excel group column.
   * Suggestions keep a group together; the guest list shows it. */
  group: string | null;
  /**
   * v2.6 (P0-4): structured access request, set at confirm time —
   * "entrance" (a seat near the entrance) or "step-free". Null =
   * no request. Visible on the dashboard as a flag, never buried
   * in the free-text note.
   */
  accessRequest: "entrance" | "step-free" | null;
  /** The guest's answers to the host's custom questions (v2.5, A4),
   * keyed by question text. Null = not answered yet. */
  answers: Record<string, string> | null;
}

export interface Booking {
  id: string;
  guestId: string;
  seatId: string;
  meal: string | null;
  createdAt: string;
}

/** A seat enriched with its table, for the map and the dashboard. */
export interface SeatView extends Seat {
  tableLabel: string;
  tableKind: "round" | "long" | "row" | "square" | "oval";
  tableVip: boolean;
  tableX: number;
  tableY: number;
}

/** A guest enriched with their booked seats, for the dashboard. */
export interface GuestView extends Guest {
  seats: { tableLabel: string; tableKind: "round" | "long" | "row" | "square" | "oval"; seatLabel: string }[];
  /**
   * How this guest entered (full-team round, Phase 2, door mode —
   * design §5): the method of their FIRST check-in row, or null
   * when they have not entered / the entry predates the method
   * column. The dashboard renders it as a per-guest tag (QR / Code
   * / Name / Host-confirmed) and a one-line breakdown.
   */
  checkinMethod: CheckInMethod | null;
}

/** A hall table with its seats attached, for the twin map. */
export interface TableWithSeats extends HallTable {
  seats: SeatView[];
}
