/**
 * Growth funnel measurement — pure leaf (agentic4-c).
 *
 * Privacy contract, structural: nothing here can carry a person.
 * Inputs are redacted route templates, raw UTM values and counts;
 * outputs are fixed-vocabulary buckets and aggregate ratios only.
 * A raw UTM value is never echoed — source/medium map through
 * alias tables to a bucket, a campaign collapses to a coarse
 * theme word, and utm_term / utm_content are dropped unread
 * (keywords and creative names are where personal data hides).
 * Guest and door routes are never growth stages:
 * a guest opening an invitation is not a marketing conversion,
 * and their journey is not measured here at all.
 *
 * No storage, no cookie, no network, no custom analytics event:
 * the one wiring point is redactAnalyticsUrl, which appends the
 * bucketed attribution to the pageview URL the existing Vercel
 * Analytics door already sends, on growth entry routes only.
 * There is deliberately no cross-page attribution persistence —
 * that needs a consent/privacy decision first (see
 * docs/growth-measurement.md), so a source is measured at the
 * entry stage it landed on, never stitched to a later signup.
 */

/** Ordered funnel stages: landing -> discovery -> create ->
 *  account (sign-in/register wall) -> publish (open funnel). */
export const GROWTH_FUNNEL_STAGES = [
  "landing",
  "discovery",
  "create",
  "account",
  "publish",
] as const;
export type GrowthStage = (typeof GROWTH_FUNNEL_STAGES)[number];

/** Non-funnel buckets: counted apart, never converted. */
export type GrowthBucket =
  | GrowthStage
  | "trust"
  | "organizer"
  | "guest-door"
  | "operator"
  | "other";

/** Small-cell suppression: a positive count below this is
 *  reported as suppressed, never as a number, so an aggregate
 *  can never single out a handful of identifiable visits. */
export const GROWTH_MIN_CELL = 5;

const ROUTE_BUCKETS: Record<string, GrowthBucket> = {
  "/": "landing",
  "/templates": "discovery",
  "/templates/sample/[key]": "discovery",
  "/solutions": "discovery",
  "/solutions/[slug]": "discovery",
  "/solutions/egypt": "discovery",
  "/solutions/egypt/[occasion]": "discovery",
  "/pricing": "discovery", // price evaluation before signup
  "/studio": "create",
  "/events/new": "create",
  "/halls/new": "create",
  "/home": "account",
  "/events/[id]/open": "publish",
  "/help": "trust",
  "/privacy": "trust",
  "/docs": "trust",
  "/home/profile": "organizer",
  "/events": "organizer",
  "/halls": "organizer",
  "/team": "organizer",
  "/events/[id]": "organizer",
  "/events/[id]/guests": "organizer",
  "/events/[id]/settings": "organizer",
  "/events/[id]/duplicate": "organizer",
  "/events/[id]/guest-view": "organizer",
  "/events/[id]/report": "organizer",
  "/invite": "guest-door",
  "/invite/recover": "guest-door",
  "/invite/[token]": "guest-door",
  "/invite/general/[eventId]": "guest-door",
  "/door": "guest-door",
  "/checkin": "guest-door",
  "/operator": "operator",
  "/agent": "organizer",
  "/prepared": "organizer",
  "/automation": "organizer",
  "/settings/integrations": "organizer",
  "/agent/approvals": "operator",
};

/**
 * Bucket for a redacted route template (the analytics-url
 * output shape). Anything not an exact known template — a raw
 * event id, a guest token, an unknown path — is "other", so a
 * caller feeding unredacted rows can never leak a segment
 * through the result. Query/hash are stripped unread.
 */
/** Public templates that exist under a /ar or /en prefix
 *  (Transform6: the URL owns the language on the public face).
 *  Only these may shed the prefix; a prefixed app/guest/door
 *  template is not a real route and stays unrecognised. */
const LANG_PREFIXED_PUBLIC = new Set([
  "/", "/templates", "/solutions", "/solutions/[slug]",
  "/solutions/egypt", "/solutions/egypt/[occasion]",
  "/help", "/privacy", "/docs", "/pricing",
]);

export function normalizeGrowthRoute(route: string): string {
  const path = route.split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  const match = /^\/(?:ar|en)(\/.*)?$/.exec(path);
  if (!match) return path;
  const rest = match[1] ?? "/";
  return LANG_PREFIXED_PUBLIC.has(rest) ? rest : path;
}

export function growthBucketForRoute(route: string): GrowthBucket {
  return ROUTE_BUCKETS[normalizeGrowthRoute(route)] ?? "other";
}

export function isGrowthStage(bucket: GrowthBucket): bucket is GrowthStage {
  return (GROWTH_FUNNEL_STAGES as readonly string[]).includes(bucket);
}

/** Routes whose pageview may carry bucketed UTM attribution:
 *  public entry, discovery, create and the account wall.
 *  Publish/organizer/guest/door/operator routes never carry it,
 *  so attribution cannot be correlated with a known event. */
const ATTRIBUTION_ROUTES = new Set([
  "/",
  "/templates",
  "/templates/sample/[key]",
  "/solutions",
  "/solutions/[slug]",
  "/pricing",
  "/events/new",
  "/halls/new",
  "/studio",
  "/home",
]);

export function growthAttributionAllowed(routeTemplate: string): boolean {
  return ATTRIBUTION_ROUTES.has(normalizeGrowthRoute(routeTemplate));
}

/** Persona doors are a fixed vocabulary; the value is kept only
 *  on the two routes that read it, only when it is exactly one
 *  of these words. Anything else is dropped. */
const PERSONA_WORDS = new Set(["weddings", "halls", "conferences", "companies"]);
const PERSONA_ROUTES = new Set(["/templates", "/events/new"]);

export function growthPersonaQuery(
  routeTemplate: string,
  persona: string | null | undefined,
): string {
  if (!PERSONA_ROUTES.has(normalizeGrowthRoute(routeTemplate))) return "";
  return persona && PERSONA_WORDS.has(persona) ? `persona=${persona}` : "";
}

export type GrowthSource =
  | "google" | "bing" | "search-other" | "facebook" | "instagram"
  | "meta" | "whatsapp" | "tiktok" | "youtube" | "social-other"
  | "email" | "qr" | "partner" | "referral" | "direct" | "other";

export type GrowthMedium =
  | "organic" | "paid" | "social" | "email" | "referral" | "offline" | "other";

export type GrowthCampaignTheme =
  | "weddings" | "companies" | "conferences" | "venues" | "templates"
  | "demo" | "launch" | "expo" | "partner" | "seasonal" | "birthday"
  | "graduation" | "other";

export interface GrowthAttribution {
  source: GrowthSource;
  medium: GrowthMedium;
  /** Coarse theme only; null when no campaign parameter arrived. */
  campaignTheme: GrowthCampaignTheme | null;
}

const SOURCE_ALIASES: Record<string, GrowthSource> = {
  google: "google", "google-ads": "google", adwords: "google",
  bing: "bing", duckduckgo: "search-other", ddg: "search-other",
  yahoo: "search-other", ecosia: "search-other", brave: "search-other",
  facebook: "facebook", fb: "facebook", "facebook-ads": "facebook",
  instagram: "instagram", ig: "instagram", meta: "meta",
  whatsapp: "whatsapp", wa: "whatsapp",
  tiktok: "tiktok", youtube: "youtube", yt: "youtube",
  x: "social-other", twitter: "social-other", linkedin: "social-other",
  snapchat: "social-other", pinterest: "social-other",
  threads: "social-other", telegram: "social-other",
  email: "email", mail: "email", newsletter: "email",
  mailchimp: "email", sendgrid: "email",
  qr: "qr", qrcode: "qr", "qr-code": "qr", print: "qr",
  flyer: "qr", poster: "qr",
  partner: "partner", affiliate: "partner",
  referral: "referral", ref: "referral", "word-of-mouth": "referral",
  direct: "direct", none: "direct", "(direct)": "direct",
};

const MEDIUM_ALIASES: Record<string, GrowthMedium> = {
  organic: "organic", seo: "organic", search: "organic",
  cpc: "paid", ppc: "paid", paid: "paid", "paid-search": "paid",
  "paid-social": "paid", display: "paid", banner: "paid",
  ads: "paid", ad: "paid",
  social: "social", "social-media": "social", "organic-social": "social",
  email: "email", newsletter: "email", mail: "email",
  referral: "referral", ref: "referral",
  qr: "offline", print: "offline", offline: "offline",
  flyer: "offline", poster: "offline", event: "offline", expo: "offline",
};

const CAMPAIGN_THEMES: Record<string, GrowthCampaignTheme> = {
  wedding: "weddings", weddings: "weddings",
  company: "companies", companies: "companies", corporate: "companies",
  conference: "conferences", conferences: "conferences",
  venue: "venues", venues: "venues", hall: "venues", halls: "venues",
  template: "templates", templates: "templates",
  demo: "demo", launch: "launch", expo: "expo", exhibition: "expo",
  partner: "partner", partners: "partner",
  ramadan: "seasonal", christmas: "seasonal", eid: "seasonal",
  seasonal: "seasonal", birthday: "birthday", graduation: "graduation",
};

function normaliseWord(raw: string | null | undefined): string {
  return (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/^www\./, "")
    .replace(/\.(com|net|org|io|co)$/, "")
    .replace(/[\s_]+/g, "-");
}

function campaignTheme(raw: string | null | undefined): GrowthCampaignTheme {
  for (const token of normaliseWord(raw).split(/[^a-z]+/)) {
    const theme = CAMPAIGN_THEMES[token];
    if (theme) return theme;
  }
  return "other";
}

type AttributionInput =
  | URLSearchParams
  | Record<string, string | null | undefined>;

function readParam(input: AttributionInput, key: string): string | null {
  const value =
    input instanceof URLSearchParams ? input.get(key) : input[key];
  return value == null || value === "" ? null : value;
}

/**
 * Bucketed attribution from raw UTM parameters, or null when no
 * utm_source / utm_medium / utm_campaign arrived at all (a bare
 * utm_term/content is dropped and counts as no attribution).
 * Unrecognised values become "other" — the signal that a tagged
 * link arrived survives, the value itself never does. Medium is
 * never inferred from source; absent medium stays "other".
 */
export function sanitizeGrowthAttribution(
  input: AttributionInput,
): GrowthAttribution | null {
  const source = readParam(input, "utm_source");
  const medium = readParam(input, "utm_medium");
  const campaign = readParam(input, "utm_campaign");
  if (source === null && medium === null && campaign === null) return null;
  return {
    source: SOURCE_ALIASES[normaliseWord(source)] ?? "other",
    medium: MEDIUM_ALIASES[normaliseWord(medium)] ?? "other",
    campaignTheme: campaign === null ? null : campaignTheme(campaign),
  };
}

/** Fixed-order query fragment of bucket values only, or "". */
export function growthAttributionQuery(
  attribution: GrowthAttribution | null,
): string {
  if (!attribution) return "";
  const parts = [
    `utm_source=${attribution.source}`,
    `utm_medium=${attribution.medium}`,
  ];
  if (attribution.campaignTheme !== null) {
    parts.push(`utm_campaign=${attribution.campaignTheme}`);
  }
  return parts.join("&");
}

function cleanCount(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.floor(n), 10_000_000);
}

function suppress(count: number, minCell: number): number | null {
  return count > 0 && count < minCell ? null : count;
}

function ratio(numerator: number | null, denominator: number | null) {
  if (numerator === null || denominator === null || denominator === 0) {
    return null;
  }
  return Math.round((numerator / denominator) * 10_000) / 10_000;
}

export interface GrowthStageSummary {
  stage: GrowthStage;
  /** Null when suppressed as a small cell. */
  count: number | null;
  suppressed: boolean;
  /** Count over the landing count; null when either is
   *  suppressed or landing is zero. Pageviews are not people
   *  and stages admit direct entry, so this may exceed 1. */
  shareOfLanding: number | null;
  /** Count over the previous stage; same caveats. */
  stepFromPrevious: number | null;
  exceedsPrevious: boolean;
}

export interface GrowthFunnelSummary {
  minCell: number;
  stages: GrowthStageSummary[];
}

/**
 * Aggregate funnel from stage counts (pageviews by redacted
 * route, or operator milestone counts — the caller says which;
 * this leaf only does the arithmetic honestly). Counts are
 * clamped, small positive cells suppressed, and ratios touching
 * a suppressed cell are null rather than estimated.
 */
export function summarizeGrowthFunnel(
  counts: Partial<Record<GrowthStage, number>>,
  options: { minCell?: number } = {},
): GrowthFunnelSummary {
  const minCell = Math.max(1, Math.floor(options.minCell ?? GROWTH_MIN_CELL));
  const raw = GROWTH_FUNNEL_STAGES.map((stage) => cleanCount(counts[stage]));
  const shown = raw.map((count) => suppress(count, minCell));
  return {
    minCell,
    stages: GROWTH_FUNNEL_STAGES.map((stage, index) => ({
      stage,
      count: shown[index],
      suppressed: shown[index] === null,
      shareOfLanding: ratio(shown[index], shown[0]),
      stepFromPrevious:
        index === 0 ? null : ratio(shown[index], shown[index - 1]),
      exceedsPrevious: index > 0 && raw[index] > raw[index - 1],
    })),
  };
}

export interface GrowthSourceRow {
  source?: string | null;
  medium?: string | null;
  campaign?: string | null;
  count: number;
}

export interface GrowthSourceSummary extends GrowthAttribution {
  count: number | null;
  suppressed: boolean;
}

/**
 * Source mix from raw rows: every row is re-bucketed through
 * the sanitizer, so a caller holding raw UTM values cannot echo
 * them into an operator view. Rows with no UTM at all group as
 * direct. Small groups are suppressed; order is by raw count.
 */
export function summarizeGrowthSources(
  rows: readonly GrowthSourceRow[],
  options: { minCell?: number } = {},
): GrowthSourceSummary[] {
  const minCell = Math.max(1, Math.floor(options.minCell ?? GROWTH_MIN_CELL));
  const groups = new Map<string, { attribution: GrowthAttribution; total: number }>();
  for (const row of rows.slice(0, 10_000)) {
    const attribution =
      sanitizeGrowthAttribution({
        utm_source: row.source,
        utm_medium: row.medium,
        utm_campaign: row.campaign,
      }) ?? { source: "direct", medium: "other", campaignTheme: null };
    const key = `${attribution.source}|${attribution.medium}|${attribution.campaignTheme ?? ""}`;
    const group = groups.get(key) ?? { attribution, total: 0 };
    group.total += cleanCount(row.count);
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort((a, b) => b.total - a.total)
    .map(({ attribution, total }) => ({
      ...attribution,
      count: suppress(total, minCell),
      suppressed: suppress(total, minCell) === null,
    }));
}

export interface GrowthPageviewRow {
  /** Redacted route template; raw paths bucket as "other". */
  route: string;
  count: number;
  utm?: Record<string, string | null | undefined>;
}

export interface GrowthPageviewSummary {
  funnel: GrowthFunnelSummary;
  /** Non-funnel buckets, small cells suppressed the same way. */
  nonFunnel: Partial<Record<GrowthBucket, number | null>>;
  sources: GrowthSourceSummary[];
  truncated: boolean;
}

/**
 * One operator-safe read over pageview rows (e.g. an analytics
 * export grouped by redacted route): funnel stages, the
 * non-funnel remainder apart, and the entry source mix.
 * Attribution is read only on attribution-allowed routes, so a
 * tagged guest/door link contributes no source signal.
 */
export function summarizeGrowthPageviews(
  rows: readonly GrowthPageviewRow[],
  options: { minCell?: number } = {},
): GrowthPageviewSummary {
  const minCell = Math.max(1, Math.floor(options.minCell ?? GROWTH_MIN_CELL));
  const stageCounts: Partial<Record<GrowthStage, number>> = {};
  const otherCounts = new Map<GrowthBucket, number>();
  const sourceRows: GrowthSourceRow[] = [];
  for (const row of rows.slice(0, 10_000)) {
    const bucket = growthBucketForRoute(row.route);
    const count = cleanCount(row.count);
    if (isGrowthStage(bucket)) {
      stageCounts[bucket] = (stageCounts[bucket] ?? 0) + count;
    } else {
      otherCounts.set(bucket, (otherCounts.get(bucket) ?? 0) + count);
    }
    if (row.utm && growthAttributionAllowed(row.route)) {
      sourceRows.push({
        source: row.utm.utm_source,
        medium: row.utm.utm_medium,
        campaign: row.utm.utm_campaign,
        count,
      });
    }
  }
  const nonFunnel: Partial<Record<GrowthBucket, number | null>> = {};
  for (const [bucket, total] of otherCounts) {
    nonFunnel[bucket] = suppress(total, minCell);
  }
  return {
    funnel: summarizeGrowthFunnel(stageCounts, { minCell }),
    nonFunnel,
    sources: summarizeGrowthSources(sourceRows, { minCell }),
    truncated: rows.length > 10_000,
  };
}
