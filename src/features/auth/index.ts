/**
 * Auth feature — public API (Track B slice 4, Better Auth staged).
 *
 * Independent module behind this index (feature-boundaries rule).
 * It imports shared lib code only, never another feature: the access
 * lock / entitlement is independent of sign-in method, and this
 * module must never learn what a pass is. Guests, deputy, door PIN,
 * demo and secret links are untouched by this feature — claiming an
 * account never retires a secret link, and a secret link never
 * proves payment.
 *
 * Behind AUTH_BETTER_ENABLED (default off). Routes dynamic-import
 * this index only when the flag is on, so better-auth is never
 * loaded in today's product.
 */
export { betterAuthOptions, configuredProviders, providerReadiness, OAUTH_ONLY_PASSWORD_HASH, type AuthEnv, type ProviderBlockerCode, type ProviderReadiness, type ProviderWarningCode } from "./auth";
export {
  decideLink,
  stripProviderTokens,
  type AuthProvider,
  type LinkAction,
  type LinkDecision,
  type LinkInput,
} from "./auth";
export { getBetterAuth } from "./auth";
export {
  listIdentities,
  unlinkIdentity,
  operatorPasskeyGate,
  OPERATOR_PASSKEY_MINIMUM,
  type AccountIdentity,
} from "./identities";
