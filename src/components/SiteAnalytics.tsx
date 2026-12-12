"use client";

/**
 * Vercel Web Analytics (free tier) — visitor counts, countries,
 * pages and referrers for the operator. Cookieless by design
 * (daily request hash, aggregated data only).
 *
 * This wrapper exists for one reason: beforeSend. Page URLs here
 * carry credentials (guest token in the path, host secret in the
 * query), so every event's URL is rebuilt by redactAnalyticsUrl
 * before anything leaves the browser; an unparseable URL drops
 * the event entirely. No custom events are sent anywhere.
 */
import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { redactAnalyticsUrl } from "@/lib/shared/analytics-url";

function beforeSend(event: BeforeSendEvent): BeforeSendEvent | null {
  const url = redactAnalyticsUrl(event.url);
  return url ? { ...event, url } : null;
}

export function SiteAnalytics() {
  return <Analytics beforeSend={beforeSend} />;
}
