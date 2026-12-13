/**
 * Request-body schemas for the halls API routes — the ONE schema
 * object each route validates with at runtime AND the OpenAPI
 * generator documents (scripts/openapi/). Extracted verbatim from
 * the route files for the OpenAPI contract (dual-instance rule:
 * spec schema = runtime validator, same object, no mixed tree).
 * Response schemas are NOT here: they live in scripts/openapi/
 * and are documentation-only (no transforms, never runtime-parsed).
 */
import { z } from "@/lib/zod";
import { futureEventDateSchema, idSchema, nameSchema } from "@/lib/sanitize";

export const hallLayoutSchema = z.object({
  layout: z.array(z.object({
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
  })).min(1).max(34),
  features: z.array(z.object({
    label: z.string().min(1).max(32),
    x0: z.number().min(0).max(100),
    x1: z.number().min(0).max(100),
    y0: z.number().min(0).max(100),
    y1: z.number().min(0).max(100),
  }).refine((f) => f.x0 < f.x1 && f.y0 < f.y1)).max(8).nullable().optional(),
  theme: z.object({
    bg: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    surface: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    ink: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    muted: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    gold: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    goldDeep: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    burgundy: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  }),
});

export const hallDefaultsSchema = z.object({
  mealOptions: z.array(z.string().min(1).max(64)).max(8).optional(),
  mealOptionsAr: z.array(z.string().max(64)).max(8).optional(),
  doorMode: z.enum(["qr", "name-list"]).optional(),
  linkMode: z.enum(["private", "general"]).optional(),
  pickMode: z.enum(["instant", "approval"]).optional(),
}).strict();

export const createHallSchema = hallLayoutSchema.extend({
  name: nameSchema,
  nameAr: z.string().max(120).nullable().optional(),
  city: z.string().max(80).optional(),
  photo: z.string().max(400_000).nullable().optional(),
  setupName: z.string().max(120).optional(),
  defaults: hallDefaultsSchema.optional(),
});

export const patchHallSchema = z.object({
  name: nameSchema.optional(),
  nameAr: z.string().max(120).nullable().optional(),
  city: z.string().max(80).optional(),
  photo: z.string().max(400_000).nullable().optional(),
  defaults: hallDefaultsSchema.optional(),
  archived: z.boolean().optional(),
}).strict();

export const hallNotFound = "Hall not found";

export const hallEventBodySchema = z.object({
  name: nameSchema,
  date: futureEventDateSchema,
  setupId: z.string().min(1).max(128).optional(),
  idempotencyKey: z.string().min(8).max(128),
  linkMode: z.enum(["private", "general"]).optional(),
  doorMode: z.enum(["qr", "name-list"]).optional(),
  pickMode: z.enum(["instant", "approval"]).optional(),
  clientLabel: z.string().trim().max(60).optional(),
});

export const hallSetupBodySchema = hallLayoutSchema.extend({ name: nameSchema });

export const hallFromEventBodySchema = z.object({
  eventId: idSchema,
  name: nameSchema.optional(),
});
