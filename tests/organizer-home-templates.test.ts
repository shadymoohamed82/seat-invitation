/**
 * Organizer Home templates (Phase 4, O3).
 *
 * The rule this file pins (proposal §6 O3, §7 "Reuse"):
 *
 *   - the home surfaces the account's OWN templates only — with a
 *     second account's template present, getHomeTemplates(A)
 *     returns A's rows and nothing of B's (the same listTemplates
 *     scoping GET /api/templates enforces; another account's
 *     templates 404 there and never appear here).
 *   - a template saved from a secret host link (owner NULL) is NOT
 *     in any account's home list — the host sees it from the source
 *     event's dashboard, as before; the home widens no scope.
 *   - the demo can never be a template source, so no demo row can
 *     ever surface (the POST /api/templates route refuses it — step 2,
 *     2e, pinned in templates.test.ts; here the home list of an account
 *     that only ever touched the demo is empty).
 *   - the "Use template" landing is the EXISTING creation flow:
 *     homeTemplateUseHref pins /events/new?template=<id> — the
 *     TemplatePicker reads it on mount and the apply follows the
 *     existing all-or-nothing rules (pinned in templates.test.ts);
 *     the home applies nothing itself.
 *   - the new home-templates copy is language-pure in both
 *     languages (EN shows English only, AR Arabic only).
 *
 * Runs on the temp SQLite DB from tests/setup.ts (useTempDb), never
 * on live.
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { createAccount } from "@/lib/host-accounts";
import { createTemplateFromEvent } from "@/features/templates";
import { getHomeTemplates } from "@/app/home/organizer-home";
import { homeTemplateUseHref } from "@/lib/shared/template-display";
import { getDict } from "@/lib/i18n";

await useTempDb();

const PASSWORD = "correct-horse-battery-staple";

describe("getHomeTemplates — the account's own library, nothing else", () => {
  it("returns only the caller's templates, never another account's", async () => {
    const { account: accountA } = await createAccount(
      "home-tpl-a@example.com",
      PASSWORD,
    );
    const { account: accountB } = await createAccount(
      "home-tpl-b@example.com",
      PASSWORD,
    );
    const eventA = await makeEvent(`Tpl A ${Date.now()}`);
    const eventB = await makeEvent(`Tpl B ${Date.now()}`);
    const tplA = await createTemplateFromEvent(
      eventA.id,
      "A's annual dinner",
      accountA.id,
    );
    await createTemplateFromEvent(eventB.id, "B's annual dinner", accountB.id);

    const mine = await getHomeTemplates(accountA.id);
    expect(mine.map((t) => t.id)).toEqual([tplA.id]);
    expect(mine[0].name).toBe("A's annual dinner");
    // The summary carries no snapshot photo and no secret of any
    // kind — the home list is a list, not a data leak.
    expect(JSON.stringify(mine)).not.toContain("host_secret");
    expect(JSON.stringify(mine)).not.toContain("data:image");

    const theirs = await getHomeTemplates(accountB.id);
    expect(theirs.map((t) => t.id)).not.toContain(tplA.id);
    expect(theirs).toHaveLength(1);
  });

  it("returns an empty list for an account with no templates", async () => {
    const { account } = await createAccount(
      "home-tpl-none@example.com",
      PASSWORD,
    );
    expect(await getHomeTemplates(account.id)).toEqual([]);
  });

  it("never surfaces a secret-link template in any account's list", async () => {
    const event = await makeEvent(`Tpl secret ${Date.now()}`);
    // Saved from the host link, with no account — owner NULL.
    const secretTpl = await createTemplateFromEvent(
      event.id,
      "Secret-link setup",
      null,
    );
    const { account } = await createAccount(
      "home-tpl-secret@example.com",
      PASSWORD,
    );
    const mine = await getHomeTemplates(account.id);
    expect(mine.map((t) => t.id)).not.toContain(secretTpl.id);
  });
});

describe("homeTemplateUseHref — the existing creation flow, pre-loaded", () => {
  it("lands on /events/new with the template pre-loaded", () => {
    expect(homeTemplateUseHref("tpl_abc123")).toBe(
      "/events/new?template=tpl_abc123",
    );
  });

  it("encodes the id — the href is built, never concatenated raw", () => {
    expect(homeTemplateUseHref("tpl a/b")).toBe(
      "/events/new?template=tpl%20a%2Fb",
    );
  });
});

describe("home templates copy — language purity", () => {
  it("has the new strings in both languages, pure in each", () => {
    const en = getDict("en");
    const ar = getDict("ar");
    expect(en.homeTemplatesTitle).toBe("My templates");
    expect(en.homeTemplatesWhat).toContain("Start a new event");
    expect(en.homeTemplatesWhat).not.toMatch(/[\u0600-\u06FF]/);
    expect(ar.homeTemplatesTitle).toBe("قوالبي");
    expect(ar.homeTemplatesWhat).toContain("فعالية جديدة");
    expect(ar.homeTemplatesWhat).not.toMatch(/[A-Za-z]/);
    // The "Use" action reuses the creation flow's own label — the
    // same words for the same thing, on the dashboard and the home.
    expect(en.templatesUse).toBe("Use for a new event");
    expect(ar.templatesUse).toBe("استخدمه لفعالية جديدة");
  });

  it("reuses the home title for the AccountPanel return link — same words, same place", () => {
    expect(getDict("en").homeTitle).toBe("My events");
    expect(getDict("ar").homeTitle).toBe("فعالياتي");
  });
});
