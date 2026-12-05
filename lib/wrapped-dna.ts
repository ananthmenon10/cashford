// Cashford Wrapped — prediction DNA: the scoreline fingerprint and the member's habits of mind
// (goal optimism, draw courage, home lean, clean-sheet belief, near misses).

import type { FingerprintCell, WrappedDna } from "./wrapped-view";
import { WRAPPED_MIN } from "./wrapped-rules";
import { graded, scoreSign, type LedgerRow, type WrappedCtx } from "./wrapped-ledger";
import { gate, noteNull, rate, type NullLog } from "./wrapped-util";

const key = (h: number, a: number) => `${h}-${a}`;

export function fingerprint(rows: readonly LedgerRow[]): FingerprintCell[] {
  const cells = new Map<string, FingerprintCell>();
  const cell = (h: number, a: number) => {
    const k = key(h, a);
    let c = cells.get(k);
    if (!c) { c = { home: h, away: a, called: 0, occurred: 0, hits: 0 }; cells.set(k, c); }
    return c;
  };
  for (const r of rows) {
    const c = cell(r.predHome, r.predAway);
    c.called++;
    if (r.exact) c.hits++;
    if (r.graded) cell(r.ftHome!, r.ftAway!).occurred++;
  }
  return [...cells.values()].sort(
    (x, y) => y.called - x.called || y.occurred - x.occurred || x.home - y.home || x.away - y.away,
  );
}

type ScorelineCalls = { home: number; away: number; called: number; graded: number; hits: number; points: number };

export function scorelineCalls(rows: readonly LedgerRow[]): ScorelineCalls[] {
  const m = new Map<string, ScorelineCalls>();
  for (const r of rows) {
    const k = key(r.predHome, r.predAway);
    let s = m.get(k);
    if (!s) { s = { home: r.predHome, away: r.predAway, called: 0, graded: 0, hits: 0, points: 0 }; m.set(k, s); }
    s.called++;
    if (r.graded) { s.graded++; s.points += r.points!; if (r.exact) s.hits++; }
  }
  return [...m.values()].sort((x, y) => y.called - x.called || x.home - y.home || x.away - y.away);
}

export function mostCalled(rows: readonly LedgerRow[]) {
  const top = scorelineCalls(rows)[0];
  return top ? { home: top.home, away: top.away, called: top.called, hits: top.hits } : null;
}

/** Among scorelines called at least `min` (graded) times, the lowest hit rate; more calls break ties. */
export function wastedFavourite(rows: readonly LedgerRow[], min: number = WRAPPED_MIN.scorelineCalls) {
  const eligible = scorelineCalls(rows).filter((s) => s.graded >= min);
  if (!eligible.length) return null;
  const s = [...eligible].sort((x, y) => x.hits / x.graded - y.hits / y.graded || y.graded - x.graded || x.home - y.home || x.away - y.away)[0];
  return { home: s.home, away: s.away, called: s.graded, hits: s.hits, hitRate: s.hits / s.graded };
}

/** Among scorelines called at least `min` (graded) times, the highest points per call. */
export function bestReturning(rows: readonly LedgerRow[], min: number = WRAPPED_MIN.scorelineCalls) {
  const eligible = scorelineCalls(rows).filter((s) => s.graded >= min);
  if (!eligible.length) return null;
  const s = [...eligible].sort((x, y) => y.points / y.graded - x.points / x.graded || y.graded - x.graded || x.home - y.home || x.away - y.away)[0];
  return { home: s.home, away: s.away, called: s.graded, points: s.points, pointsPerCall: s.points / s.graded };
}

export function goalOptimism(ctx: WrappedCtx, rows: readonly LedgerRow[]) {
  const g = graded(rows);
  const pred = (xs: LedgerRow[]) => xs.reduce((t, r) => t + r.predHome + r.predAway, 0);
  const real = (xs: LedgerRow[]) => xs.reduce((t, r) => t + r.ftHome! + r.ftAway!, 0);
  return {
    graded: g.length,
    predictedPerPick: pred(g) / g.length,
    scoredPerPick: real(g) / g.length,
    diffPerPick: (pred(g) - real(g)) / g.length,
    byMonth: ctx.months.map((month) => {
      const m = g.filter((r) => r.month === month);
      return {
        month,
        graded: m.length,
        predictedPerPick: rate(pred(m), m.length, WRAPPED_MIN.monthForm),
        scoredPerPick: rate(real(m), m.length, WRAPPED_MIN.monthForm),
      };
    }),
  };
}

/** Draw picks are by scoreline (predHome = predAway); actual draws by the 90' score. */
export function drawCourage(rows: readonly LedgerRow[]) {
  const g = graded(rows);
  const draws = g.filter((r) => r.predHome === r.predAway);
  return {
    graded: g.length,
    drawPicks: draws.length,
    drawPickRate: draws.length / g.length,
    actualDrawRate: g.filter((r) => r.ftHome === r.ftAway).length / g.length,
    drawPickHitRate: rate(draws.filter((r) => r.points! > 0).length, draws.length),
  };
}

export function homeLean(rows: readonly LedgerRow[]) {
  const g = graded(rows);
  const pick = { home: 0, draw: 0, away: 0 };
  const actual = { home: 0, draw: 0, away: 0 };
  for (const r of g) {
    pick[scoreSign(r.predHome, r.predAway)]++;
    actual[scoreSign(r.ftHome!, r.ftAway!)]++;
  }
  const n = g.length;
  return {
    graded: n,
    pick: { home: pick.home / n, draw: pick.draw / n, away: pick.away / n },
    actual: { home: actual.home / n, draw: actual.draw / n, away: actual.away / n },
  };
}

export function cleanSheetBelief(rows: readonly LedgerRow[]) {
  const g = graded(rows);
  let zeroPicks = 0, zeroSides = 0, zeroHeld = 0;
  for (const r of g) {
    if (r.predHome === 0 || r.predAway === 0) zeroPicks++;
    if (r.predHome === 0) { zeroSides++; if (r.ftHome === 0) zeroHeld++; }
    if (r.predAway === 0) { zeroSides++; if (r.ftAway === 0) zeroHeld++; }
  }
  return { picks: g.length, zeroPicks, zeroPickRate: zeroPicks / g.length, zeroSides, zeroHeld, zeroHeldRate: rate(zeroHeld, zeroSides) };
}

/** Right goal margin (pred diff = real diff) but not the exact score. */
export const rightMarginWrongScore = (rows: readonly LedgerRow[]): number =>
  graded(rows).filter((r) => !r.exact && r.predHome - r.predAway === r.ftHome! - r.ftAway!).length;

/** Exact missed by a single goal in total across both sides. */
export const isOneGoalAway = (r: LedgerRow): boolean =>
  r.graded && Math.abs(r.predHome - r.ftHome!) + Math.abs(r.predAway - r.ftAway!) === 1;

export const oneGoalAway = (rows: readonly LedgerRow[]): number => rows.filter(isOneGoalAway).length;

export function halfRight(rows: readonly LedgerRow[]) {
  const g = graded(rows);
  return {
    graded: g.length,
    homeGoalsRate: g.filter((r) => r.predHome === r.ftHome).length / g.length,
    awayGoalsRate: g.filter((r) => r.predAway === r.ftAway).length / g.length,
  };
}

export function buildDna(ctx: WrappedCtx, userId: string, log: NullLog): WrappedDna {
  const rows = ctx.byUser.get(userId) ?? [];
  const g = graded(rows).length;
  const fp = fingerprint(rows);
  const mc = mostCalled(rows);
  if (!mc) noteNull(log, userId, "dna.mostCalled", "no_data");
  const maxCalls = Math.max(0, ...scorelineCalls(rows).map((s) => s.graded));
  const scope = userId;
  return {
    fingerprint: fp,
    range: new Set(rows.map((r) => key(r.predHome, r.predAway))).size,
    mostCalled: mc,
    wastedFavourite: gate(log, scope, "dna.wastedFavourite", maxCalls, WRAPPED_MIN.scorelineCalls, () => wastedFavourite(rows)),
    bestReturning: gate(log, scope, "dna.bestReturning", maxCalls, WRAPPED_MIN.scorelineCalls, () => bestReturning(rows)),
    goalOptimism: gate(log, scope, "dna.goalOptimism", g, WRAPPED_MIN.dna, () => goalOptimism(ctx, rows)),
    drawCourage: gate(log, scope, "dna.drawCourage", g, WRAPPED_MIN.dna, () => drawCourage(rows)),
    homeLean: gate(log, scope, "dna.homeLean", g, WRAPPED_MIN.dna, () => homeLean(rows)),
    cleanSheetBelief: gate(log, scope, "dna.cleanSheetBelief", g, WRAPPED_MIN.dna, () => cleanSheetBelief(rows)),
    rightMarginWrongScore: rightMarginWrongScore(rows),
    oneGoalAway: oneGoalAway(rows),
    halfRight: gate(log, scope, "dna.halfRight", g, WRAPPED_MIN.dna, () => halfRight(rows)),
  };
}

