/**
 * SeatMap props (row 3 (h); moved verbatim from SeatMap.tsx).
 */
import type { HallFeature, SeatView, TableWithSeats, VenueTheme } from "@/lib/types";

export interface SeatMapProps {
  tables: TableWithSeats[];
  theme: VenueTheme;
  /** Seat ids the current guest holds (gold ring). */
  mySeatIds?: Set<string>;
  /** Seat ids currently selected in a host flow (e.g. VIP assign). */
  selectedSeatIds?: Set<string>;
  /** Called when an available seat is tapped (guest/host flows). */
  onSeatClick?: (seat: SeatView) => void;
  /**
   * L-05 (full-team round, Phase 2): the seat whose hold request is
   * in flight right now — it glows gold immediately (optimistic,
   * local only; the confirm bar stays pending until the server
   * answers). Null = no hold in flight.
   */
  pendingSeatId?: string | null;
  /**
   * L-05: the seat whose hold just lost the race (another guest
   * took it) — it shakes once and the notice names the next step.
   * The parent clears it after the shake plays.
   */
  shakenSeatId?: string | null;
  /** Called when a TABLE is tapped (custom-venue editor). When set,
   * seat taps still work but do not select the table. */
  onTableClick?: (table: TableWithSeats) => void;
  /** The table the editor has selected — drawn with the gold ring,
   * the same "selected" meaning as VIP assign (v1.3). */
  selectedTableLabel?: string | null;
  /**
   * v2.6 (P0-7): allow the 3D hall view on this map. The toggle only
   * ever appears on an interactive GUEST map (HallStep passes
   * mySeatIds + onSeatClick) — the dashboard VIP flow stays 2D by
   * design (§2.4: assigning a seat is a precise act), the editor and
   * the picker thumbnails never get it. Pass false to suppress it
   * even on a guest map.
   */
  allow3D?: boolean;
  compact?: boolean;
  /**
   * Design40: "canvas" is the full-journey hall surface (guest hall
   * step, builder check/edit) — the plan owns >=62dvh on a phone
   * (aspect 100/152, table/feature heights rescaled so circles stay
   * circles), one control bar + legend + honesty line beneath it.
   * "embedded" (default) is every preview/thumbnail/dashboard card:
   * the historic 100/128 plan, unchanged. One seat truth, two
   * presentations — never a second map.
   */
  presentation?: "embedded" | "canvas";
  showLegend?: boolean;
  /**
   * v2.8 (§e.1): open the map zoomed to this table (guest maps —
   * the EntryCard "Find my table" target). Updates when it changes.
   */
  initialZoomTableLabel?: string | null;
  /**
   * v2.8: enable the 3D toggle on a NON-guest map (dashboard,
   * viewing only). A host assigning seats stays in 2D; in this mode
   * Hall3DView gets NO onSeatClick.
   */
  viewOnly3D?: boolean;
  /** Slice E: the parent carries its own hero 3D entry (the
   *  invitation hall moment, the hall step) — suppress the toolbar's
   *  small pill so the guest gets ONE way in, never two competing
   *  controls. The no-WebGL / failed reason line still shows. */
  hideThreeDPill?: boolean;
  /**
   * D-C4 (Step 9 polish): the ink for the map's CHROME — toolbar
   * pills, zoomed-table readout, retry link, legend — i.e. the ink
   * of the surface the map sits on, NOT the venue theme's ink. On
   * the dashboard the map lives in .card-live (dark, #faf6ef text)
   * while a light venue theme carries dark ink, so theme.ink goes
   * dark-on-dark there. Defaults to theme.ink: every light-surface
   * caller is unchanged. The map itself (tables, seats, labels)
   * always keeps the venue theme — only the chrome follows the
   * surface. The dashboard caller passes the card's ink
   * (HallMapSection — recorded for the coordinator, not this file).
   */
  chromeInk?: string;
  /**
   * 3D Option 1 (full-team round, Phase 2): the hero control lives
   * in HallStep, above this map — it opens 3D by bumping this
   * counter. open3DFocusLabel is the table 3D opens focused on
   * (the held table, from the hold card); null falls back to the
   * table the guest had zoomed in 2D, then the whole hall. No
   * signal, no open: 3D never opens by itself.
   */
  open3DSignal?: number;
  open3DFocusLabel?: string | null;
  /**
   * 3D Option 1: reports the 3D offer's state to the parent
   * (HallStep's hero button) — available means WebGL is present
   * and 3D has not failed; failed means the last load failed and
   * the parent must hide the hero button until a retry clears it;
   * mode tells the parent whether 3D is open right now, so the
   * hero (and the hold card's 3D button) hide while the guest is
   * already in 3D — an entry control must never offer the view
   * the guest is standing in.
   */
  onThreeDStatus?: (status: {
    available: boolean;
    failed: boolean;
    mode: "2d" | "3d";
  }) => void;
  /**
   * B-PATH (direction B): the seat the golden path walks to — the
   * guest's latest held seat, or their booked seat on "Find my
   * table". The path is an overlay layer only; the map is unchanged.
   * Null = no path. The path draws only while the map is unzoomed
   * (zoomed, the guest is already looking at their table) and never
   * under prefers-reduced-motion.
   */
  pathSeatId?: string | null;
  /**
   * Step 8 (F P2): seats that became booked on the last poll — the
   * host map pulses exactly these (the same night-dest-pulse the
   * guest map uses for the destination seat), WITHOUT the golden
   * path: the path is the guest's walk to their seat, it has no
   * meaning on the host map. The pulse is a once-animation, so a
   * seat that keeps the class after its 900 ms simply looks booked.
   */
  pulseSeatIds?: ReadonlySet<string>;
  /**
   * v2.23 Scope 3: the venue's own feature geometry (hall types,
   * custom halls — stored as features_json). When present (and the
   * hall is not a row hall), the venue's STAGE / ENTRANCE replace
   * the constants, extra features (AUCTION, SCREEN, PERFORMANCE
   * FLOOR, TREES, PATH, COVERED AREA) render as dashed zones, and
   * the dance floor shows only when the venue lists one. Without
   * it the constants + the old dance-floor rule stand (demo +
   * built-in round venues).
   */
  features?: HallFeature[] | null;
  /**
   * v2.28: drag tables with a pointer (custom-venue editor only).
   * A drag moves the table live (ghost) and snaps to 1% on release;
   * the editor validates the new spot (overlap is refused with a
   * reason) and the nudge buttons stay for precise moves and for
   * keyboards. A press under 6px is a tap, not a drag — tap targets
   * and table selection are untouched.
   */
  draggable?: boolean;
  /** Called on drag release with the snapped map-% position. */
  onTableDragEnd?: (table: TableWithSeats, x: number, y: number) => void;
  /**
   * Editor only: the selected table grows a 44px corner handle;
   * dragging it (or arrow keys on it) reports the requested size %
   * live, snapped by the editor. Returns whether the size was
   * accepted — a refused size (it would touch a neighbour) turns
   * the handle burgundy, so the block is visible mid-drag, not
   * only after release. Guests never pass this: no handle renders.
   */
  onTableResize?: (table: TableWithSeats, sizePct: number) => boolean;
  /** Editor only: a handle gesture ended (one undo step per gesture). */
  onTableResizeEnd?: () => void;
}
