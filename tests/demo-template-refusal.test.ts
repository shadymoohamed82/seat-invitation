/**
 * Details Wave 1, slice 3 — demo template-save refusal is a refusal,
 * not a server failure.
 *
 * Saving a template from the demo event used to throw a plain Error
 * in POST /api/templates; handleError (fail-closed allowlist) mapped
 * the unknown message to 500 INTERNAL_ERROR with generic text, and
 * the dashboard showed that generic failure. The refusal must answer
 * 400 with the existing `{ error, code }` shape, and the dashboard
 * must show a clear inline notice in the host's language (EN + AR,
 * language purity) instead of inviting a save that always fails.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { useTempDb } from "./setup";
import { getDb, row } from "@/lib/db";
import { ensureDemoSeeded, DEMO_EVENT_ID } from "@/features/events";
import { TEMPLATE_DEMO_MESSAGE } from "@/features/templates";
import { POST as createPost } from "@/app/api/templates/route";
import { dicts, translateKnownMessage } from "@/lib/i18n";

await useTempDb();

describe("demo template-save refusal (Wave 1 slice 3)", () => {
  it("POST /api/templates for the demo event answers 400 with the error shape — nothing saved", async () => {
    await ensureDemoSeeded();
    const db = await getDb();
    const count = async () =>
      row<{ n: number }>(
        await db.prepare(`SELECT COUNT(*) AS n FROM event_templates`).get(),
      )!.n;
    const before = await count();
    // No host secret needed: demo callers short-circuit to the host
    // role, so the refusal itself — not auth — is what answers.
    const res = await createPost(
      new NextRequest(new URL("http://localhost/api/templates"), {
        method: "POST",
        body: JSON.stringify({ eventId: DEMO_EVENT_ID, name: "Demo copy" }),
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string; code?: string };
    expect(body).toEqual({
      error: TEMPLATE_DEMO_MESSAGE,
      code: "VALIDATION_FAILED",
    });
    expect(await count()).toBe(before);
  });

  it("the refusal notice is clear and language-pure in EN and AR", () => {
    // EN: the dictionary sentence is the server message verbatim, so
    // the inline notice and the API agree word for word.
    expect(dicts.en.templatesDemoRefusal).toBe(TEMPLATE_DEMO_MESSAGE);
    expect(translateKnownMessage(TEMPLATE_DEMO_MESSAGE, dicts.en)).toBe(
      dicts.en.templatesDemoRefusal,
    );
    // AR: a real Arabic sentence, never the English server text and
    // never the generic error.
    const ar = translateKnownMessage(TEMPLATE_DEMO_MESSAGE, dicts.ar);
    expect(ar).toBe(dicts.ar.templatesDemoRefusal);
    expect(ar).not.toBe(TEMPLATE_DEMO_MESSAGE);
    expect(ar).not.toBe(dicts.ar.error);
    expect(ar).not.toMatch(/[A-Za-z]/);
    expect(ar).toMatch(/[\u0600-\u06FF]/);
  });

  it("TemplatesSection shows the notice inline on the demo and disables the save", () => {
    const src = readFileSync(
      join(process.cwd(), "src/components/dashboard/TemplatesSection.tsx"),
      "utf8",
    );
    // The demo is recognised from the event id the section already
    // receives — no new prop threading through the dashboard.
    expect(src).toContain("DEMO_EVENT_ID_UI");
    expect(src).toContain("dict.templatesDemoRefusal");
    // The save control is disabled on the demo with the notice as its
    // accessible description, so the refusal is explained before a
    // tap instead of surfacing as a failure after one.
    expect(src).toContain('id="template-demo-refusal"');
    expect(src).toContain('aria-describedby={isDemo ? "template-demo-refusal" : undefined}');
    expect(src).toMatch(/disabled=\{isDemo \|\| !name\.trim\(\) \|\| saving\}/);
  });
});
