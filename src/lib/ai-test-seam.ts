/**
 * AI test seams (feature-boundaries row 7): the model/provider
 * injection points tests use so no live quota ever burns. They live
 * in shared code, NOT on the AI feature's public index — a test-only
 * setter is not public API. Production never sets them; the chat
 * leaf and the text-provider leaf read them, tests write them.
 * Precedent: `__setDbForTests`.
 */
import type { LanguageModel } from "ai";
import type { TextProvider } from "@/lib/ai-types";

let chatTestModel: LanguageModel | null = null;

export function __setChatModelForTests(model: LanguageModel | null): void {
  chatTestModel = model;
}

export function chatTestModelOverride(): LanguageModel | null {
  return chatTestModel;
}

let guestQaProvider: TextProvider | null = null;

export function __setGuestQaProviderForTests(p: TextProvider | null): void {
  guestQaProvider = p;
}

export function guestQaTestProvider(): TextProvider | null {
  return guestQaProvider;
}

let orgQueryProvider: TextProvider | null = null;

export function __setOrgQueryProviderForTests(p: TextProvider | null): void {
  orgQueryProvider = p;
}

export function orgQueryTestProvider(): TextProvider | null {
  return orgQueryProvider;
}
