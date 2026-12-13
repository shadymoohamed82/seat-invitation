/**
 * Hall API schemas (Wave 3 Slice 3) — shared by the /api/halls
 * routes. Layout/theme bounds mirror the event-create custom-venue
 * schema: the route is never stricter than the geometry it
 * validates, and the service re-validates server-side regardless.
 */
import { z } from "@/lib/zod";
import { nameSchema } from "@/lib/sanitize";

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
