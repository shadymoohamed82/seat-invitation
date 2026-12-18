/**
 * Webhook sender — the only network code in the delivery path
 * (S5b), built on node built-ins only (dns/https/crypto via the
 * ops-webhooks contract; no new dependency, low-cost law).
 *
 * SSRF posture, resolve-and-pin: the hostname is resolved to ALL
 * A/AAAA answers first and the attempt is refused if ANY answer
 * is private/loopback/link-local/CGNAT/reserved — a name that
 * mixes one public and one private answer is rebinding-shaped,
 * not a fallback. The connection then goes to the pinned public
 * IP with SNI + Host set to the original hostname and TLS
 * verification on, so DNS cannot change its answer between the
 * check and the connect. Redirects are never followed: a 3xx is
 * a permanent failure the organizer sees, named in the audit.
 * Timeout 5s end to end; the response body is discarded unread
 * beyond draining — only the status code is ever recorded.
 *
 * Resolver and fetcher are injected so tests prove the pinning
 * and classification with no real network. The default fetcher
 * is the pinned https request below.
 */
import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import {
  classifyDeliveryOutcome, signWebhook, validateWebhookEndpoint,
} from "../ops-webhooks";

export const WEBHOOK_TIMEOUT_MS = 5_000;

export interface WebhookFetchRequest {
  pinnedIp: string;
  hostname: string;
  port: number;
  path: string;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
}
export type WebhookResolver = (hostname: string) => Promise<string[]>;
export type WebhookFetcher = (
  req: WebhookFetchRequest,
) => Promise<{ status: number }>;

export interface WebhookSendOutcome {
  status: number | null;
  outcome: "succeeded" | "retryable" | "permanent";
  errorCode: string | null;
}

function ipv4Parts(ip: string): number[] | null {
  const parts = ip.split(".").map(Number);
  return parts.length === 4
    && parts.every((p) => Number.isInteger(p) && p >= 0 && p <= 255)
    ? parts : null;
}

function isPublicIpv4(ip: string): boolean {
  const parts = ipv4Parts(ip);
  if (!parts) return false;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
  if (a === 169 && b === 254) return false; // link-local
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && c === 0) return false; // IETF special
  if (a === 192 && b === 0 && c === 2) return false; // TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a === 198 && b === 51 && c === 100) return false; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return false; // TEST-NET-3
  return true;
}

function isPublicIpv6(ip: string): boolean {
  const host = ip.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  if (host === "::" || host === "::1") return false;
  // IPv4-mapped / compatible: judge the embedded IPv4.
  const mapped = /^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(host);
  if (mapped) return isPublicIpv4(mapped[1]);
  const head = host.split(":")[0];
  const first = parseInt(head || "0", 16);
  if ((first & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((first & 0xfe00) === 0xfc00) return false; // fc00::/7 unique-local
  if ((first & 0xff00) === 0xff00) return false; // multicast
  if (host.startsWith("2001:db8:") || host === "2001:db8::") return false;
  if (host.startsWith("2001:") && host.split(":")[1] === "0") return false;
  // Only global unicast 2000::/3 is public.
  return (first & 0xe000) === 0x2000;
}

/** True only for a globally routable unicast address. */
export function isPublicIpAddress(ip: string): boolean {
  const kind = isIP(ip.replace(/^\[|\]$/g, ""));
  if (kind === 4) return isPublicIpv4(ip);
  if (kind === 6) return isPublicIpv6(ip);
  return false;
}

const defaultResolver: WebhookResolver = async (hostname) => {
  if (isIP(hostname)) return [hostname];
  const answers = await lookup(hostname, { all: true, verbatim: true });
  return answers.map((a) => a.address);
};

/** Pinned https POST: connect to the checked IP, verify for the name. */
const defaultFetcher: WebhookFetcher = (req) => new Promise((resolve, reject) => {
  const deadline = setTimeout(
    () => call.destroy(new Error("webhook timeout")), req.timeoutMs);
  const call = httpsRequest({
    host: req.pinnedIp,
    servername: req.hostname,
    port: req.port,
    path: req.path,
    method: "POST",
    headers: {
      ...req.headers,
      host: req.port === 443 ? req.hostname : `${req.hostname}:${req.port}`,
    },
    rejectUnauthorized: true,
    timeout: req.timeoutMs,
  }, (res) => {
    // Status only: drain and discard, never store the body.
    res.resume();
    res.on("end", () => {
      clearTimeout(deadline);
      resolve({ status: res.statusCode ?? 0 });
    });
    res.on("error", (err) => { clearTimeout(deadline); reject(err); });
  });
  call.on("timeout", () => call.destroy(new Error("webhook timeout")));
  call.on("error", (err) => { clearTimeout(deadline); reject(err); });
  call.end(req.body);
});

/**
 * One delivery attempt. Refusals (unsafe endpoint, private DNS)
 * are permanent and happen before any fetch; network failures
 * and 5xx/429 are retryable via the shared ops-jobs policy;
 * 3xx/4xx are permanent. The delivery id and body are stable
 * across retries so the receiver can dedupe.
 */
export async function sendWebhookOnce(input: {
  url: string;
  body: string;
  secret: string;
  deliveryId: string;
  nowMs: number;
  resolver?: WebhookResolver;
  fetcher?: WebhookFetcher;
}): Promise<WebhookSendOutcome> {
  const verdict = validateWebhookEndpoint(input.url);
  if (!verdict.ok) {
    return { status: null, outcome: "permanent", errorCode: "endpoint_refused" };
  }
  const url = new URL(verdict.url);
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  let addresses: string[];
  try {
    addresses = await (input.resolver ?? defaultResolver)(hostname);
  } catch {
    return { status: null, outcome: "retryable", errorCode: "dns_failed" };
  }
  if (addresses.length === 0 || addresses.some((a) => !isPublicIpAddress(a))) {
    return { status: null, outcome: "permanent", errorCode: "dns_private" };
  }
  const timestampSeconds = Math.floor(input.nowMs / 1000);
  try {
    const { status } = await (input.fetcher ?? defaultFetcher)({
      pinnedIp: addresses[0],
      hostname,
      port: url.port ? Number(url.port) : 443,
      path: `${url.pathname}${url.search}`,
      headers: {
        "content-type": "application/json",
        "content-length": String(Buffer.byteLength(input.body)),
        "user-agent": "SeatInvitation-Webhooks/1",
        "x-seat-delivery-id": input.deliveryId,
        "x-seat-signature": signWebhook({
          secret: input.secret, timestampSeconds, body: input.body,
        }),
      },
      body: input.body,
      timeoutMs: WEBHOOK_TIMEOUT_MS,
    });
    const outcome = classifyDeliveryOutcome(status);
    return {
      status, outcome,
      errorCode: outcome === "succeeded" ? null
        : status >= 300 && status < 400 ? "redirect_refused"
        : `http_${status}`,
    };
  } catch {
    return { status: null, outcome: "retryable", errorCode: "network_failed" };
  }
}
