/** Night viz — pure segment math (real stats only, no series invented). */
export interface VizSegment { key: string; value: number; fraction: number; start: number }

export function donutSegments(
  parts: { key: string; value: number }[],
): VizSegment[] {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  let acc = 0;
  return parts.map((p) => {
    const value = Math.max(0, p.value);
    const fraction = total > 0 ? value / total : 0;
    const seg = { key: p.key, value, fraction, start: acc };
    acc += fraction;
    return seg;
  });
}

/** SVG stroke-dasharray for one donut segment on a circle of radius r. */
export function segmentDash(seg: VizSegment, r: number): { dash: string; offset: number } {
  const c = 2 * Math.PI * r;
  const len = Math.max(0, seg.fraction * c - (seg.fraction > 0 ? 2 : 0));
  return { dash: `${len} ${c - len}`, offset: -seg.start * c };
}

export function mealBars(meals: Record<string, number>): { name: string; count: number; pct: number }[] {
  const rows = Object.entries(meals)
    .filter(([, n]) => n > 0)
    .map(([name, count]) => ({ name, count, pct: 0 }))
    .sort((a, b) => b.count - a.count);
  const max = rows[0]?.count ?? 0;
  for (const r of rows) r.pct = max > 0 ? Math.round((r.count / max) * 100) : 0;
  return rows;
}
