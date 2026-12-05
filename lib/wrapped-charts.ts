// Cashford Wrapped — pure chart geometry for the hand-rolled SVG charts in
// components/wrapped/WrappedCharts.tsx (no chart library). Scales, gap-aware line paths and
// direct-label collision nudging live here so they can be unit-tested without a DOM.

export type Scale = (v: number) => number;

export function linearScale(d0: number, d1: number, r0: number, r1: number): Scale {
  if (d1 === d0) return () => (r0 + r1) / 2;
  return (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
}

/** A padded [min, max] that always includes `include` (e.g. the zero line). */
export function paddedDomain(values: readonly number[], include?: number, padFrac = 0.08): [number, number] {
  const xs = values.filter((v) => Number.isFinite(v));
  if (include != null) xs.push(include);
  if (!xs.length) return [0, 1];
  let lo = Math.min(...xs);
  let hi = Math.max(...xs);
  if (lo === hi) {
    lo -= 1;
    hi += 1;
  }
  const pad = (hi - lo) * padFrac;
  return [lo - pad, hi + pad];
}

/** Path data for each unbroken run of points; null values break the line. Lone points are kept
 * as a zero-length segment so a round cap still draws a dot. */
export function segmentPaths(points: readonly { x: number; y: number | null }[], sx: Scale, sy: Scale): string[] {
  const out: string[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length === 1) out.push(`${run[0]} l0.01 0`);
    else if (run.length > 1) out.push(run.join(" "));
    run = [];
  };
  for (const p of points) {
    if (p.y == null || !Number.isFinite(p.y)) {
      flush();
      continue;
    }
    const cmd = `${run.length ? "L" : "M"}${round(sx(p.x))} ${round(sy(p.y))}`;
    run.push(cmd);
  }
  flush();
  return out;
}

/** A stepped (hold-then-jump) path, for running balances that change only at settlement. */
export function stepPath(points: readonly { x: number; y: number }[], sx: Scale, sy: Scale): string {
  if (!points.length) return "";
  const parts = [`M${round(sx(points[0].x))} ${round(sy(points[0].y))}`];
  for (let i = 1; i < points.length; i++) {
    parts.push(`H${round(sx(points[i].x))}`, `V${round(sy(points[i].y))}`);
  }
  return parts.join(" ");
}

/** Nudge label y positions apart (keeping order) so direct labels never overlap. */
export function spreadLabels(ys: readonly number[], minGap: number, lo: number, hi: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const placed = order.map((o) => o.y);
  for (let k = 1; k < placed.length; k++) placed[k] = Math.max(placed[k], placed[k - 1] + minGap);
  const overflow = placed.length ? placed[placed.length - 1] - hi : 0;
  if (overflow > 0) for (let k = 0; k < placed.length; k++) placed[k] -= overflow;
  for (let k = placed.length - 2; k >= 0; k--) placed[k] = Math.min(placed[k], placed[k + 1] - minGap);
  if (placed.length && placed[0] < lo) {
    const shift = lo - placed[0];
    for (let k = 0; k < placed.length; k++) placed[k] += shift;
  }
  const out = new Array<number>(ys.length);
  order.forEach((o, k) => (out[o.i] = placed[k]));
  return out;
}

/** Last non-null point of a series (for its end label). */
export function lastPoint<T extends { y: number | null }>(points: readonly T[]): T | null {
  for (let i = points.length - 1; i >= 0; i--) if (points[i].y != null && Number.isFinite(points[i].y)) return points[i];
  return null;
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
