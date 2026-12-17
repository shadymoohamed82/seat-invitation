import { llmsTxt } from "@/lib/shared/seo";

/**
 * /llms.txt — agent orientation file (llmstxt.org proposal),
 * generated from the seo leaf so its links cannot drift from
 * the public face. Static: it changes only when PUBLIC_PATHS
 * or its copy changes, i.e. on deploy. It grants and blocks
 * nothing; robots.txt is the access signal. See llmsTxt() in
 * seo.ts for the honest adoption status.
 */
export const dynamic = "force-static";

export function GET(): Response {
  return new Response(llmsTxt(), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
