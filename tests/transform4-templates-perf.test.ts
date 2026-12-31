/**
 * Transform4 /templates performance (Egypt+Gulf phones, Slow 4G).
 * Measured live: CLS ~0.15, throttled LCP 4.6s photo-starved.
 *
 * Honest accounting (review defect3): the card hero box was
 * ALREADY reserved before this slice — globals.css fixes
 * .world-preview .world-hero at 8.5rem (arch-top 9.5rem,
 * frame-top 8rem) and .ds-band at 10rem — so no inline
 * aspect-ratio/min-height reservation is claimed or kept; it
 * only duplicated globals and could drift from it. The real
 * wins here are:
 * 1. Skeleton shape: the loading skeleton mirrors the real
 *    gallery (masthead lede, 4 launch cards, 2-abreast shelf)
 *    instead of a ghost pill row + 6 short cards, and each
 *    skeleton hero uses the FIXED globals height for its card
 *    (wedding arch 9.5rem, engagement/birthday 8.5rem,
 *    graduation frame 8rem). An aspect-[5/2] hero scaled with
 *    card width (~178px on desktop vs the real fixed 136px),
 *    so everything below shifted up on swap.
 * 2. LCP/bandwidth: only the first card photo is priority
 *    (eager + preload); the rest stay lazy. `sizes` matches the
 *    real card width (phone calc, desktop cap) instead of
 *    100vw/340px, so Slow-4G phones stop downloading a wider
 *    srcset step than the card can show.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getDict } from "@/lib/i18n";
import TemplateLiveCard from "@/components/templates/TemplateLiveCard";
import { catalogueEntry } from "@/components/templates/template-catalogue";
import RouteSkeleton from "@/components/shared/RouteSkeleton";

Object.assign(globalThis, { React });

const card = (priority: boolean) =>
  renderToStaticMarkup(
    React.createElement(TemplateLiveCard, {
      entry: catalogueEntry("wedding")!,
      dict: getDict("en"),
      lang: "en",
      priority,
    }),
  );

describe("transform4 templates perf", () => {
  it("hero reservation is the pre-existing globals fixed height, not inline", () => {
    const globals = readFileSync("src/app/globals.css", "utf8");
    expect(globals).toContain(".world-preview .world-hero { height: 8.5rem; }");
    expect(globals).toContain(
      ".world-preview .world-hero-arch-top { margin: .9rem 3.4rem 0; height: 9.5rem; }",
    );
    expect(globals).toContain(".world-preview .world-hero-frame-top { height: 8rem; }");
    // No duplicated inline box that can drift from globals.
    const html = card(false);
    expect(html).not.toContain("aspect-ratio");
    expect(html).not.toContain("min-height:9.5rem");
  });

  it("first card photo is priority/eager, later cards lazy", () => {
    // next/image priority = preload link + no lazy loading
    expect(card(true)).toContain('rel="preload" as="image"');
    expect(card(true)).not.toContain('loading="lazy"');
    expect(card(false)).toContain('loading="lazy"');
  });

  it("sizes matches the real card width, not 100vw/340px", () => {
    const html = card(false);
    expect(html).toContain("calc(100vw - 76px)");
    expect(html).not.toContain('sizes="(max-width:640px) 100vw, 340px"');
  });

  it("page marks only the first card priority; halls band box is globals'", () => {
    const page = readFileSync("src/app/templates/page.tsx", "utf8");
    expect(page).toContain("priority={i === 0}");
    // .ds-band already fixes height: 10rem in globals.css.
    expect(readFileSync("src/app/globals.css", "utf8")).toMatch(
      /\.ds-band \{[^}]*height: 10rem;/,
    );
    expect(page).not.toContain("aspectRatio");
    expect(page).not.toContain('minHeight: "10rem"');
  });

  it("templates skeleton mirrors the real gallery shape", () => {
    const html = renderToStaticMarkup(
      React.createElement(RouteSkeleton, { variant: "templates" }),
    );
    expect(html).toContain("data-skeleton-gallery");
    expect(html.match(/data-skeleton-card/g)).toHaveLength(4);
    // no ghost pill row: the real gallery renders none
    expect(html).not.toContain("w-28 shrink-0 rounded-full");
  });

  it("skeleton heroes are fixed globals heights per launch card, never aspect-scaled", () => {
    const html = renderToStaticMarkup(
      React.createElement(RouteSkeleton, { variant: "templates" }),
    );
    // aspect-[5/2] grew with card width (~178px desktop) over
    // the real fixed 136px hero and shifted the shelf up.
    expect(html).not.toContain("aspect-");
    expect(html).not.toContain("min-h-[8.5rem]");
    // Launch order wedding/engagement/birthday/graduation:
    // arch-top 9.5rem, then 8.5rem, 8.5rem, frame-top 8rem.
    expect(html.match(/h-\[(?:9\.5|8\.5|8)rem\]/g)).toEqual([
      "h-[9.5rem]",
      "h-[8.5rem]",
      "h-[8.5rem]",
      "h-[8rem]",
    ]);
  });
});
