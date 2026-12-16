/**
 * Template type surface — shared (check7 slice B, shim drain).
 *
 * The snapshot schema and the template types lived in the templates
 * feature (src/features/templates/templates.ts), so every shared
 * component/lib caller had to import the TYPES through the legacy
 * shim at src/lib/templates.ts (shared may not import a feature, R5)
 * and the shim could never drain. The schema depends only on zod and
 * the types only on shared domain types, so the whole surface moves
 * here verbatim — one definition, no copy. The feature imports and
 * re-exports it, so the feature index and the shim surface are
 * unchanged; shared callers now import from here directly.
 * Client-safe: type importers erase this module at compile time.
 */
import { z } from "@/lib/zod";
import type { DoorMode, LinkMode } from "@/lib/types";

export type BuiltinTemplateKey =
  | "annual-dinner"
  | "wedding"
  | "engagement"
  | "katb-kitab"
  | "henna"
  | "birthday"
  | "graduation"
  | "baby-shower"
  | "standing-reception"
  | "conference";


const tableSpecSchema = z.object({
  label: z.string().min(1).max(16),
  kind: z.enum(["round", "long", "row", "square", "oval"]),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(130),
  vip: z.boolean(),
  seats: z.number().int().min(1).max(20),
  scale: z.number().min(0.5).max(1).optional(),
  hPct: z.number().min(5).max(50).optional(),
  orient: z.enum(["v", "h"]).optional(),
  accessible: z.boolean().optional(),
  displayName: z.string().max(64).optional(),
});

const themeSchema = z.object({
  bg: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  surface: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  ink: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  muted: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  gold: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  goldDeep: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  burgundy: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
});

const hallFeatureSchema = z.object({
  label: z.string().min(1).max(32),
  x0: z.number().min(0).max(100),
  x1: z.number().min(0).max(100),
  y0: z.number().min(0).max(100),
  y1: z.number().min(0).max(100),
});

/**
 * Step 3 (integration round, E P1): the preset labels a snapshot
 * may carry. Mirrors EVENT_TYPE_KEYS in
 * src/lib/shared/new-event-derived.ts.
 */
export const EVENT_TYPE_VALUES = [
  "annual-dinner",
  "wedding",
  "engagement",
  "katb-kitab",
  "henna",
  "birthday",
  "graduation",
  "baby-shower",
  "standing-reception",
  "conference",
  "open-house",
  "custom",
] as const;

/**
 * The stored snapshot. A row whose JSON fails this schema is treated
 * as corrupt: reads throw, apply refuses with a plain reason, and no
 * event is ever created from it. Never trust a stored row blindly —
 * a tampered or half-written snapshot must fail loudly, not draw a
 * broken hall.
 */
export const templateSnapshotSchema = z.object({
  /**
   * Phase 3 (M6): the hall is nullable — a no-hall event saves a
   * hall-less snapshot (hall: null). When a hall IS present the
   * same validation applies as before (layout min 1: a saved hall
   * must always be drawable). Old snapshots (hall required) still
   * parse: null is an addition, not a replacement.
   */
  hall: z
    .object({
      venueId: z.string().min(1).max(128),
      venueName: z.string().min(1).max(120),
      isCustom: z.boolean(),
      hallType: z.string().nullable(),
      layout: z.array(tableSpecSchema).min(1).max(34),
      theme: themeSchema,
      features: z.array(hallFeatureSchema).max(8).nullable(),
      photo: z.string().max(400_000).nullable(),
      /**
       * Step 6 (integration round, D5 — the real fix): a hall
       * event saved with seating turned OFF carries this marker.
       * The layout is still the venue's design layout (≥1 table,
       * always drawable) — seating-off is a property of the EVENT
       * (zero tables), not of the hall design, so the snapshot
       * keeps the design and the marker says "apply with zero
       * tables". Optional so snapshots saved before Step 6 still
       * parse; absent means seating on, as before.
       */
      seatingOff: z.boolean().optional(),
    })
    .nullable(),
  /** Phase 3 (M6): mealOptions may be [] — a no-meal event. */
  mealOptions: z.array(z.string().min(1).max(64)).max(8),
  mealOptionsAr: z.array(z.string().max(64)).max(8),
  linkMode: z.enum(["private", "general"]),
  generalOpen: z.boolean(),
  seatCap: z.number().int().min(1).nullable(),
  pickMode: z.enum(["instant", "approval"]),
  autoApproveClean: z.boolean(),
  inviteText: z.string().max(500).nullable(),
  customQuestions: z.array(z.string().max(200)).max(10),
  themeOverride: themeSchema.nullable(),
  approvalExpectation: z.string().max(500).nullable(),
  doorMode: z.enum(["qr", "name-list"]),
  /**
   * Step 3 (integration round, E P1): the preset label the source
   * event was created as — a label only, never read by any behaviour
   * branch. Optional so snapshots saved before Step 3 still parse;
   * apply defaults a missing label to "custom". The values mirror
   * EVENT_TYPE_KEYS in src/lib/shared/new-event-derived.ts
   * (this server lib does not import a component module).
   */
  eventType: z.enum(EVENT_TYPE_VALUES).optional(),
});

export type TemplateSnapshot = z.infer<typeof templateSnapshotSchema>;

/** What the source event's seating rules reduce to: counts only, never guest ids. */
export interface TemplateRuleSummary {
  kind: string;
  count: number;
}

export interface EventTemplate {
  id: string;
  name: string;
  ownerAccountId: string | null;
  sourceEventId: string | null;
  snapshot: TemplateSnapshot;
  rules: TemplateRuleSummary[];
  createdAt: string;
  updatedAt: string;
}

/** The list view: everything the picker needs, without the photo or the full layout. */
export interface TemplateSummary {
  id: string;
  name: string;
  sourceEventId: string | null;
  createdAt: string;
  updatedAt: string;
  /** Phase 3 (M6): null for a hall-less template. */
  venueName: string | null;
  /**
   * Step 5 (integration round, D4 follow-up): the venue's id, null
   * for a hall-less template. The hall line localizes the venue
   * name from it (templateHallLine) — a built-in venue's Arabic
   * name lives in VENUE_I18N, so the picker row must not show the
   * English name in Arabic. Custom venues have no entry there and
   * fall back to the stored name.
   */
  venueId: string | null;
  tables: number;
  seats: number;
  meals: string[];
  /**
   * Step 6 fix (D-1): the Arabic meal names, parallel to `meals`
   * (snapshot.mealOptionsAr). Optional so hand-built summary
   * literals keep compiling; templateSummary always sets it. The
   * shared row renders meals through mealOptionsLine, which falls
   * back to the English name per item when an Arabic name is
   * missing — without this the row leaked English into Arabic.
   */
  mealsAr?: string[];
  linkMode: LinkMode;
  pickMode: "instant" | "approval";
  seatCap: number | null;
  doorMode: DoorMode;
  /** Seating rules the source event had — shown, never carried. */
  rulesCarried: 0;
  rulesNotCarried: number;
  /**
   * Step 6 (integration round, D5): true when the snapshot's hall
   * was saved with seating turned off — the hall has a venue but
   * the event has no seats. The row renders "Seating off" instead
   * of a tables/seats count. Optional so older call sites that
   * build a summary literal by hand keep compiling; templateSummary
   * always sets it.
   */
  seatingOff?: boolean;
  /**
   * Step 6 (integration round, E P6/P7): the SOURCE event's name,
   * for the "Saved … · from …" meta line every list shows. Null
   * when the template has no source event (a starter) or the source
   * event is gone. Filled by attachSourceEventNames — the summary
   * builder itself is sync and cannot read the event row, so it
   * leaves null and the list paths enrich it.
   */
  sourceEventName?: string | null;
  /**
   * Step 5 (integration round, D3): present only on a starter
   * template — the key the picker uses to render its localized
   * name + description from the dictionary. Owned templates never
   * carry it; their name is the host's own text.
   */
  builtinKey?: BuiltinTemplateKey;
}

